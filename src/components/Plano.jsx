import { catalogoLotes } from '../data/lotes'
import { cultivoInfo, fmtNum } from '../lib/colores'

const num = v => parseFloat(v) || 0

// En la 25-26 Casco chico era el actual Lote 3 (60 ha) y Casco grande, los Lotes 1 y 2
const FORMAS = { '25-26': { 'Casco grande': [1, 2], 'Casco chico': [3], '3 Esquinas': [4] } }

function centro(p) {
  let a = 0, x = 0, y = 0
  p.forEach(([x1, y1], i) => {
    const [x2, y2] = p[(i + 1) % p.length], c = x1 * y2 - x2 * y1
    a += c; x += (x1 + x2) * c; y += (y1 + y2) * c
  })
  return [x / (3 * a), y / (3 * a)]
}

// Pasa los lotes a un dibujo de 1000 de ancho. Los grupos que están lejos se acercan para que se vean grandes.
const DIBUJO = (() => {
  const fs = catalogoLotes('26-27').features.map(f => ({ id: f.properties.id, ha: num(f.properties.area_ha), c: f.geometry.coordinates[0] }))
  const pts = fs.flatMap(f => f.c)
  const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y1 = Math.max(...pts.map(p => p[1])), y0 = Math.min(...pts.map(p => p[1]))
  const cos = Math.cos((y0 + y1) / 2 * Math.PI / 180), s = 1000 / ((x1 - x0) * cos)
  const formas = fs.map(f => ({ id: f.id, ha: f.ha, p: f.c.map(([x, y]) => [(x - x0) * cos * s, (y1 - y) * s]) }))
    .map(f => ({ ...f, izq: Math.min(...f.p.map(q => q[0])), der: Math.max(...f.p.map(q => q[0])) }))
    .sort((a, b) => a.izq - b.izq)
  let borde = 0, corre = 0
  formas.forEach(f => {
    const hueco = f.izq - corre - borde
    if (borde && hueco > 75) corre += hueco - 75
    f.p = f.p.map(([x, y]) => [x - corre, y])
    borde = Math.max(borde, f.der - corre)
  })
  return {
    ancho: Math.round(borde), alto: Math.round((y1 - y0) * s),
    formas: Object.fromEntries(formas.map(f => [f.id, { ha: f.ha, d: 'M' + f.p.map(q => q.map(v => Math.round(v)).join(' ')).join('L') + 'Z', c: centro(f.p) }])),
  }
})()

// Un renglón por lote, con el cultivo que está hoy en el campo (o el último, si ya se cosechó todo)
export function lotesDe(ciclos, camp) {
  const m = {}
  ciclos.forEach(c => { (m[c.lote] = m[c.lote] || []).push(c) })
  return Object.entries(m).map(([lote, cs]) => {
    const actual = cs.find(c => !c.cosecha_terminada) || cs[cs.length - 1]
    return { lote, ciclos: cs, cultivo: actual.cultivo, ha: Math.max(...cs.map(c => num(c.ha))), ids: FORMAS[camp]?.[lote] || actual.lotes_mapa || [] }
  })
}

export default function Plano({ camp, ciclos, sel, onSel, claro, soloNumero, style }) {
  const lotes = lotesDe(ciclos, camp)
  const usados = new Set(lotes.flatMap(l => l.ids))
  const cultivos = [...new Set(lotes.map(l => l.cultivo))]
  const color = c => cultivoInfo(c)[claro ? 'color' : 'sobreVerde']
  const fondo = claro ? '#F2CF63' : '#2B4A25'
  const { ancho, alto, formas } = DIBUJO
  return (
    <svg viewBox={`-6 -6 ${ancho + 12} ${alto + 12}`} role="img" aria-label={'Plano: ' + lotes.map(l => `${l.lote} ${l.cultivo.toLowerCase()}`).join(', ')} style={{ display: 'block', width: '100%', height: 'auto', ...style }}>
      {Object.entries(formas).filter(([id]) => !usados.has(+id)).map(([id, f]) => <path key={id} d={f.d} fill={claro ? '#1F3A1B' : '#FFFFFF'} fillOpacity="0.12" />)}
      {lotes.map(l => {
        const visibles = l.ids.filter(id => formas[id])
        const mayor = [...visibles].sort((a, b) => formas[b].ha - formas[a].ha)[0]
        const apagado = sel && sel !== l.lote
        const tinta = claro ? cultivoInfo(l.cultivo).tinta : '#1B2E17'
        return (
          <g key={l.lote} opacity={apagado ? 0.45 : 1} onClick={onSel ? () => onSel(sel === l.lote ? null : l.lote) : undefined} style={{ cursor: onSel ? 'pointer' : 'default' }}>
            {visibles.map(id => <path key={id} d={formas[id].d} fill={color(l.cultivo)} stroke={fondo} strokeWidth="4" />)}
            {mayor && (soloNumero
              ? <text x={formas[mayor].c[0]} y={formas[mayor].c[1] + 16} textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="600" fontSize="46" fill={tinta}>{(/\d+$/.exec(l.lote) || [l.lote])[0]}</text>
              : mayor === 1
                ? <text x={formas[1].c[0]} y={328} textAnchor="middle" fontFamily="Barlow, sans-serif" fontWeight="600" fontSize="19" fill={tinta}>{l.lote} · {fmtNum(l.ha)} ha</text>
                : <text x={formas[mayor].c[0]} y={formas[mayor].c[1] - 4} textAnchor="middle" fontFamily="Barlow, sans-serif" fontWeight="600" fontSize="19" fill={tinta}>{l.lote}<tspan x={formas[mayor].c[0]} dy="24">{fmtNum(l.ha)} ha</tspan></text>)}
          </g>
        )
      })}
      {!soloNumero && cultivos.map((c, i) => (
        <g key={c} fontFamily="Barlow, sans-serif" fontSize="18" fontWeight={claro ? 600 : 400} fill={claro ? '#1F3A1B' : '#DDE3CF'}>
          <rect x={i * 92} y="14" width="18" height="18" rx="3" fill={color(c)} /><text x={i * 92 + 26} y="30">{c}</text>
        </g>
      ))}
    </svg>
  )
}
