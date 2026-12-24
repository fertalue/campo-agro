import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { cargarMargen } from '../lib/costosCultivo'
import { cultivoInfo, mayuscula } from '../lib/colores'
import ReporteMargen from './ReporteMargen'
import { calcularMargen, supuestoDe } from '../lib/margen'

const COLOR = { ingreso: '#1F3A1B', costo: '#BFB595', detalle: '#D6CEB5', resultado: '#8FA584', margen: '#F2C230', perdida: '#A32D2D' }
const RAYADO = c => `repeating-linear-gradient(45deg, ${c} 0 3px, #FFFFFF 3px 6px)`
const num = v => parseFloat(v) || 0
const fmt = (n, d = 0) => n == null || !isFinite(n) ? '—' : (Math.abs(n) < 0.5 && !d ? 0 : n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d })

const CAMPOS_GRANO = [
  ['precio_pendiente', 'Precio de lo no vendido (USD/t)'],
  ['semilla_propia_t', 'Semilla propia (t)'],
  ['semilla_propia_usd_t', 'Precio de la semilla propia (USD/t)'],
  ['flete_usd_t', 'Flete (USD/t)'],
  ['secado_usd_t', 'Secado (USD/t)'],
  ['secado_extra_usd_t', 'Secado extraordinario (USD/t)'],
  ['comision_pct', 'Comisión (%)'],
  ['alquiler_pct', 'Alquiler (%)'],
]
const CAMPOS_CAMP = [
  ['contador_ars', 'Contador y liquidaciones (ARS por año)'], ['dolar', 'Dólar para pasarlo a USD'],
  ['viajes_semana', 'Viajes al campo por semana'], ['km_viaje', 'Km por viaje, ida y vuelta'], ['usd_km', 'Costo de la camioneta (USD/km)'],
  ['amort_anios', 'Años de amortización'], ['ganancias_pct', 'Ganancias, tasa efectiva (%)'],
]
const GENERALES_PRESUP = ['Generales', 'Administración', 'Mantenimiento', 'Financieros']

// Arma los renglones de la cascada (USD/ha). Cada costo baja desde el acumulado anterior.
function renglones(r, abiertos) {
  const con = r.ingreso != null
  const out = []
  let acum = con ? r.ingreso : 0
  const costo = (id, nombre, usd, { hijos, falta = 0, nivel = 0, padreDesde } = {}) => {
    const desde = padreDesde ?? acum
    const hasta = con ? desde - usd : desde + usd
    const abre = hijos?.some(h => Math.abs(h.usd) > 0.05)
    out.push({ id, nombre, valor: con ? -usd : usd, falta, desde, hasta, tipo: nivel ? 'detalle' : 'costo', nivel, abre })
    if (abre && abiertos[id]) {
      let p = desde
      hijos.filter(h => Math.abs(h.usd) > 0.05).forEach(h => {
        costo(`${id}/${h.nombre}`, h.nombre, h.usd, { hijos: h.hijos, falta: h.falta, nivel: nivel + 1, padreDesde: p })
        p = con ? p - h.usd : p + h.usd
      })
    }
    if (!nivel) acum = hasta
  }
  const subtotal = (id, nombre) => out.push({ id, nombre, valor: acum, falta: 0, desde: 0, hasta: acum, tipo: 'resultado', nivel: 0 })
  if (con) out.push({ id: 'ingreso', nombre: 'Ingreso', valor: r.ingreso, falta: 0, desde: 0, hasta: r.ingreso, tipo: 'ingreso', nivel: 0 })
  costo('prod', 'Costo de producción', r.produccion, { hijos: r.detalle, falta: r.falta.prod })
  if (con) {
    subtotal('mb', 'Margen bruto')
    costo('alq', 'Alquiler', r.alquiler)
    costo('com', 'Gastos comerciales (teóricos)', r.flete + r.secado + r.secadoExtra + r.comision, { hijos: [{ nombre: 'Flete', usd: r.flete }, { nombre: 'Secado', usd: r.secado }, { nombre: 'Secado extraordinario', usd: r.secadoExtra }, { nombre: 'Comisión', usd: r.comision }] })
    subtotal('rae', 'Resultado antes de estructura')
  }
  costo('adm', 'Gastos de administración', r.admin, { falta: r.falta.admin })
  costo('man', 'Gastos de mantenimiento', r.mantenimiento, { falta: r.falta.mantenimiento })
  costo('fin', 'Gastos financieros', r.financiero, { falta: r.falta.financiero })
  costo('cont', 'Contador (estimado)', r.contador)
  costo('mov', 'Movilidad (estimada)', r.movilidad)
  subtotal('neto', con ? 'Margen neto' : 'Costo total')
  if (con) {
    costo('amo', 'Amortización de inversiones', r.amortizacion)
    subtotal('antes', 'Resultado antes de Ganancias')
    costo('gan', `Ganancias (estimado ${fmt(r.gananciasPct)}%)`, r.ganancias)
    subtotal('final', 'Resultado final')
  }
  return out
}

export default function MargenPorHa({ camp, ciclos, matriz, categorias, generales, canEdit, onGuardado, sinConfirmar, onRevisar }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [sel, setSel] = useState('Total')
  const [porLote, setPorLote] = useState(false)
  const [proyectar, setProyectar] = useState(true)
  const [abiertos, setAbiertos] = useState({})
  const [panel, setPanel] = useState('')
  const [form, setForm] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [hover, setHover] = useState(null)
  const [reporte, setReporte] = useState(false)

  async function cargar() {
    try {
      setD(await cargarMargen())
      setError('')
    } catch (e) {
      setError('No se pudo calcular el margen: ' + (e.message || e))
    }
  }
  useEffect(() => { cargar() }, [])
  useEffect(() => { setForm({}); setSel('Total') }, [camp])

  const r = useMemo(() => d && calcularMargen({ ...d, camp, ciclos, matriz, categorias, generales, proyectar }), [d, camp, ciclos, matriz, categorias, generales, proyectar])

  if (!d) return <div className="c-panel" style={error ? { color: '#A32D2D' } : undefined}>{error || 'Calculando...'} {error && <button className="btn btn-secondary btn-sm" onClick={cargar}>Reintentar</button>}</div>

  const opciones = ['Total', ...(porLote ? r.lotes : r.cultivos)]
  const actual = opciones.includes(sel) ? sel : 'Total'
  const datos = r.grupo[actual]
  const filas = renglones(datos, abiertos)
  const min = Math.min(0, ...filas.flatMap(f => [f.desde, f.hasta]))
  const max = Math.max(1, ...filas.flatMap(f => [f.desde, f.hasta]))
  const x = v => (v - min) / (max - min) * 100
  const alternar = id => setAbiertos(a => ({ ...a, [id]: !a[id] }))
  const todoAbierto = abiertos.prod && abiertos['prod/Generales']
  const conFalta = filas.some(f => f.falta > 0.05)
  const terminada = ciclos.length > 0 && ciclos.every(c => c.cosecha_terminada)
  const netoSel = filas.find(f => f.id === 'neto')?.valor
  const quien = actual === 'Total' ? `La ${camp}` : r.cultivos.includes(actual) ? mayuscula(cultivoInfo(actual).en) : actual.replace(' · ', ', ')
  const titular = datos.ingreso == null ? `Costos de la ${camp}` : `${quien} ${terminada ? 'dejó' : 'proyecta'} ${fmt(netoSel)} USD por hectárea`
  const rubros = [...datos.detalle].filter(x => x.usd > 0.5).sort((a, b) => b.usd - a.usd)

  // Tabla: mismos renglones para cada columna (se une por id, porque no todas tienen las mismas categorías)
  const tablas = Object.fromEntries(opciones.map(o => [o, Object.fromEntries(renglones(r.grupo[o], abiertos).map(f => [f.id, f]))]))
  const filasTabla = renglones(r.grupo.Total, abiertos)
  const mezcla = new Set(opciones.map(o => r.grupo[o].ingreso != null)).size > 1

  // Clave del formulario: tipo|quién|campo
  const guardado = k => {
    const [tipo, g, c] = k.split('|')
    if (tipo === 'sup') return d.supuestos.find(s => s.campanha === camp && s.grano === g)?.[c]
    if (tipo === 'pre') return d.presupuesto.find(p => p.campanha === camp && p.grano === g && p.categoria === c)?.usd_ha
    return ciclos.find(z => z.id === g)?.[c]
  }
  const hayCambios = Object.keys(form).length > 0

  async function guardar() {
    setGuardando(true); setError('')
    const ahora = new Date().toISOString()
    const sup = {}, lote = {}, ops = []
    Object.entries(form).forEach(([k, v]) => {
      const [tipo, g, c] = k.split('|')
      const n = typeof v === 'boolean' ? v : parseFloat(String(v).replace(',', '.'))
      const valor = typeof n === 'boolean' ? n : isNaN(n) ? null : n
      if (tipo === 'sup') (sup[g] = sup[g] || {})[c] = valor
      else if (tipo === 'lote') (lote[g] = lote[g] || {})[c] = valor
      else if (valor == null) ops.push(() => supabase.from('presupuesto_costos').delete().eq('campanha', camp).eq('grano', g).eq('categoria', c))
      else ops.push(() => supabase.from('presupuesto_costos').upsert({ campanha: camp, grano: g, categoria: c, usd_ha: valor, updated_at: ahora }, { onConflict: 'campanha,grano,categoria' }))
    })
    Object.entries(sup).forEach(([grano, c]) => ops.push(() => supabase.from('margen_supuestos').upsert({ campanha: camp, grano, ...c, updated_at: ahora }, { onConflict: 'campanha,grano' })))
    Object.entries(lote).forEach(([id, c]) => ops.push(() => supabase.from('ciclos').update(c).eq('id', id)))
    let fallo = ''
    for (const op of ops) {
      const { error: e } = await op()
      if (e) { fallo = 'No se guardó todo: ' + e.message; break }
    }
    if (!fallo) setForm({})
    await Promise.all([cargar(), onGuardado?.()])
    if (fallo) setError(fallo)
    setGuardando(false)
  }

  const inp = { width: 84, padding: '4px 6px', border: '1px solid #DAD5C3', borderRadius: 5, fontSize: 13, textAlign: 'right', background: '#FFF', color: '#26251C', fontFamily: 'inherit' }
  const campo = (k, etiqueta, gris) => (
    <input type="number" min="0" step="any" style={inp} disabled={!canEdit} aria-label={etiqueta}
      value={form[k] ?? guardado(k) ?? ''} placeholder={gris ?? ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
  )
  const heredado = (g, c) => { const v = supuestoDe(d.supuestos, camp, g, c); return v == null ? '' : String(v) }
  const botonGuardar = canEdit && <button className="btn btn-primary btn-sm" disabled={!hayCambios || guardando} onClick={guardar}>{guardando ? 'Guardando...' : 'Guardar'}</button>
  const der = { textAlign: 'right' }

  const nombreFila = f => (
    <span style={{ paddingLeft: f.nivel * 14, fontWeight: f.tipo === 'resultado' || f.tipo === 'ingreso' ? 600 : 400 }}>
      {f.abre
        ? <button type="button" aria-expanded={!!abiertos[f.id]} onClick={() => alternar(f.id)}
            style={{ border: 'none', background: 'none', padding: '4px 0', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
            <span aria-hidden="true" style={{ display: 'inline-block', width: 14, color: '#6B3E22' }}>{abiertos[f.id] ? '▾' : '▸'}</span>
            <span style={{ textDecoration: 'underline', textDecorationColor: '#E3B23C', textUnderlineOffset: 3 }}>{f.nombre}</span>
          </button>
        : f.nombre}
    </span>
  )

  const gastadoDe = (g, c) => {
    if (g !== '*') {
      const cs = ciclos.filter(z => z.cultivo === g)
      const ha = cs.reduce((s, z) => s + num(z.ha), 0)
      return ha ? cs.reduce((s, z) => s + (matriz[c]?.[z.id] || 0), 0) / ha : 0
    }
    const t = r.grupo.Total
    if (c === 'Generales') { const z = t.detalle.find(k => k.nombre === 'Generales'); return z.usd - z.falta }
    const k = { 'Administración': 'admin', 'Mantenimiento': 'mantenimiento', 'Financieros': 'financiero' }[c]
    return t[k] - t.falta[k]
  }
  const catsPresup = categorias.filter(c => !['Semilla propia', 'Sin categoría', 'Preparación del suelo', 'Otros agroquímicos'].includes(c))

  return (
    <>
      {reporte && <ReporteMargen camp={camp} ciclos={ciclos} r={r} onCerrar={() => setReporte(false)} />}
      {error && <div className="c-panel" style={{ color: '#A32D2D' }}>{error}</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '14px 28px', margin: '6px 0 16px' }}>
        <div>
          <h2 style={{ fontSize: 'clamp(30px, 4vw, 44px)', lineHeight: 1.02 }}>{titular}</h2>
          <p style={{ margin: '6px 0 0', fontSize: 16, color: 'var(--text-muted)' }}>{datos.ingreso == null ? 'USD por hectárea, sin IVA' : `Margen neto en ${fmt(datos.ha)} ha: USD ${fmt(netoSel * datos.ha)}, sin IVA`}</p>
        </div>
        {r.grupo.Total.ingreso != null && <button className="btn btn-primary" onClick={() => setReporte(true)}>Armar reporte</button>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 22px', marginBottom: 14 }}>
        <div className="iva-tog" style={{ flexWrap: 'wrap' }}>
          {opciones.map(o => <button key={o} className={`iva-b${actual === o ? ' on' : ''}`} onClick={() => setSel(o)}>{o === 'Total' ? 'Todo el campo' : o}</button>)}
        </div>
        <div className="iva-tog">
          <button className={`iva-b${!porLote ? ' on' : ''}`} onClick={() => setPorLote(false)}>Por cultivo</button>
          <button className={`iva-b${porLote ? ' on' : ''}`} onClick={() => setPorLote(true)}>Por lote</button>
        </div>
        {r.hayPresupuesto && !terminada && (
          <div className="iva-tog">
            <button className={`iva-b${proyectar ? ' on' : ''}`} onClick={() => setProyectar(true)}>Proyectado</button>
            <button className={`iva-b${!proyectar ? ' on' : ''}`} onClick={() => setProyectar(false)}>Solo cargado</button>
          </div>
        )}
      </div>
      {sinConfirmar > 0 && (
        <div style={{ background: 'var(--aviso)', borderRadius: 8, padding: '12px 16px', marginBottom: 14, fontSize: 15 }}>
          Faltan confirmar <strong style={{ fontWeight: 600 }}>{sinConfirmar} facturas</strong>. Hasta entonces estos números pueden cambiar.{' '}
          <button onClick={onRevisar} style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', fontWeight: 600, color: 'var(--pasto)', textDecoration: 'underline', cursor: 'pointer' }}>Revisarlas</button>
        </div>
      )}
      <div className="c-panel" style={{ padding: '20px 22px' }}>
        {datos.ingreso == null && (
          <div style={{ fontSize: 13, color: '#6B3E22', background: '#FBEFC6', borderRadius: 6, padding: '8px 10px', marginBottom: 10 }}>
            Falta el ingreso ({r.faltan.join(', ').toLowerCase()}): se ven solo los costos. Para ver el margen, cargá el rinde y el precio esperados en Supuestos.
          </div>
        )}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => setAbiertos(todoAbierto ? {} : { prod: true, 'prod/Generales': true, com: true })}>
            {todoAbierto ? 'Cerrar detalle' : 'Desplegar costos'}
          </button>
          {conFalta && (
            <span style={{ fontSize: 13, color: '#6B3E22', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span><span style={{ display: 'inline-block', width: 12, height: 10, background: COLOR.costo, borderRadius: 2, marginRight: 4 }} />Gastado</span>
              <span><span style={{ display: 'inline-block', width: 12, height: 10, background: RAYADO(COLOR.costo), border: `1px solid ${COLOR.costo}`, borderRadius: 2, marginRight: 4 }} />Falta, según presupuesto</span>
            </span>
          )}
        </div>
        {filas.map(f => {
          const a = x(Math.min(f.desde, f.hasta)), b = x(Math.max(f.desde, f.hasta))
          const color = f.tipo === 'resultado' && datos.ingreso == null ? COLOR.costo : f.tipo === 'resultado' && f.valor < 0 ? COLOR.perdida : f.id === 'neto' || f.id === 'final' ? COLOR.margen : COLOR[f.tipo]
          const fuerte = f.tipo === 'resultado' || f.tipo === 'ingreso'
          const parteFalta = f.falta > 0.05 && f.valor ? Math.min(1, f.falta / Math.abs(f.valor)) : 0
          const barra = { position: 'absolute', top: f.nivel ? 11 : 5, height: f.nivel ? 12 : 26, borderRadius: 3 }
          const anchoFalta = (b - a) * parteFalta
          const izqFalta = datos.ingreso == null ? b - anchoFalta : a
          return (
            <div key={f.id} onMouseEnter={() => setHover(f.id)} onMouseLeave={() => setHover(null)}
              style={{ display: 'grid', gridTemplateColumns: 'clamp(118px, 28%, 230px) 1fr 58px', gap: 10, alignItems: 'center', minHeight: 36, fontSize: 15, color: '#26251C', borderTop: f.tipo === 'resultado' ? '1px solid #E9E4D4' : 'none', background: hover === f.id ? '#F6F4EC' : 'transparent' }}>
              <div>{nombreFila(f)}</div>
              <div style={{ position: 'relative', height: 36 }}>
                <div style={{ position: 'absolute', left: `${x(0)}%`, top: 0, bottom: 0, width: 1, background: '#DAD5C3' }} />
                {parteFalta < 1 && <div style={{ ...barra, left: `${datos.ingreso == null ? a : a + anchoFalta}%`, width: `max(2px, ${b - a - anchoFalta}%)`, background: color }} />}
                {parteFalta > 0 && <div style={{ ...barra, left: `${izqFalta}%`, width: `max(2px, ${anchoFalta}%)`, background: RAYADO(color), border: `1px solid ${color}`, boxSizing: 'border-box' }} />}
                {hover === f.id && (
                  <div style={{ position: 'absolute', right: 0, top: -24, zIndex: 5, background: '#26251C', color: '#F6F4EC', fontSize: 13, padding: '4px 8px', borderRadius: 5, whiteSpace: 'nowrap', pointerEvents: 'none' }}>
                    {fmt(f.valor, 1)} USD/ha · {fmt(f.valor * datos.ha)} USD{parteFalta ? ` · falta ${fmt(f.falta, 1)}` : ''}{datos.ingreso ? ` · ${fmt(Math.abs(f.valor) / datos.ingreso * 100, 1)}% del ingreso` : ''}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right', ...(f.nivel ? {} : { fontFamily: 'var(--titulo)', fontWeight: 600, lineHeight: 1 }), fontSize: f.id === 'neto' ? 32 : f.nivel ? 15 : fuerte ? 24 : 21 }}>{fmt(f.valor)}</div>
            </div>
          )
        })}
      </div>

      {rubros.length > 0 && (
        <div className="c-panel">
          <div className="c-pt">En qué se va la producción</div>
          {rubros.map(x => (
            <div key={x.nombre} style={{ display: 'grid', gridTemplateColumns: 'clamp(118px, 28%, 190px) 1fr 44px', gap: 12, alignItems: 'center', minHeight: 30, fontSize: 15 }}>
              <span>{x.nombre}</span>
              <div style={{ height: 16, background: '#EAE5D5', borderRadius: 3 }}><div style={{ height: 16, width: `${x.usd / rubros[0].usd * 100}%`, background: '#8A7F5F', borderRadius: 3 }} /></div>
              <strong style={{ fontWeight: 600, textAlign: 'right' }}>{fmt(x.usd)}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="c-panel" style={{ overflowX: 'auto' }}>
        <div className="c-pt">Comparación por {porLote ? 'lote' : 'cultivo'} · USD/ha</div>
        <table className="c-tbl">
          <thead><tr><th></th>{opciones.map(o => <th key={o} style={der}>{o !== 'Total' && <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: cultivoInfo(o.split(' · ').pop()).color, marginRight: 6 }} />}{o}<br />{fmt(r.grupo[o].ha)} ha</th>)}</tr></thead>
          <tbody>
            <tr><td>Rinde (t/ha)</td>{opciones.map(o => <td key={o} style={der}>{r.grupo[o].rinde ? fmt(r.grupo[o].rinde, 2) : '—'}</td>)}</tr>
            <tr><td>Rinde de indiferencia (t/ha)</td>{opciones.map(o => <td key={o} style={der}>{r.grupo[o].indiferencia ? fmt(r.grupo[o].indiferencia, 2) : '—'}</td>)}</tr>
            <tr><td>Precio promedio (USD/t)</td>{opciones.map(o => <td key={o} style={der}>{r.grupo[o].precio ? fmt(r.grupo[o].precio, 1) : '—'}</td>)}</tr>
            {filasTabla.map(f => (
              <tr key={f.id} style={f.tipo === 'resultado' ? { background: '#E9E4D4', fontWeight: 600 } : undefined}>
                <td>{nombreFila(f)}</td>
                {opciones.map(o => {
                  const t = tablas[o][f.id]
                  return <td key={o} style={der}>{t ? fmt(mezcla && f.tipo !== 'ingreso' && f.tipo !== 'resultado' ? Math.abs(t.valor) : t.valor) : '—'}{mezcla && t && f.id === 'neto' && r.grupo[o].ingreso != null ? ' (margen)' : ''}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r.grupo.Total.ingreso != null && (() => {
        const t = r.grupo.Total
        const final = renglones(t, {}).find(f => f.id === 'final').valor
        const caja = [['Resultado final', final], ['+ Amortización (no es un pago)', t.amortizacion], ['− Inversiones compradas en la campaña', -t.inversion], ['Lo que queda después de invertir', final + t.amortizacion - t.inversion]]
        return (
          <div className="c-panel" style={{ overflowX: 'auto' }}>
            <div className="c-pt">Caja {camp} · todo el campo</div>
            <table className="c-tbl">
              <thead><tr><th></th><th style={der}>USD/ha</th><th style={der}>USD</th></tr></thead>
              <tbody>{caja.map(([l, v], i) => (
                <tr key={l} style={i === 3 ? { background: '#E9E4D4', fontWeight: 600 } : undefined}>
                  <td>{l}</td><td style={der}>{fmt(v)}</td><td style={der}>{fmt(v * t.ha)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )
      })()}

      <div className="c-panel">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {[['sup', 'supuestos'], ['pre', 'presupuesto']].map(([k, l]) => (
            <button key={k} className="btn btn-secondary btn-sm" aria-expanded={panel === k} onClick={() => setPanel(p => p === k ? '' : k)}>{panel === k ? 'Ocultar' : 'Ver'} {l}</button>
          ))}
        </div>
        {panel === 'sup' && <>
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table className="c-tbl">
              <thead><tr><th>Lote</th><th>Rinde esperado (t/ha)</th><th>Cosecha terminada</th></tr></thead>
              <tbody>{ciclos.map(c => {
                const k = `lote|${c.id}|cosecha_terminada`
                return (
                  <tr key={c.id}>
                    <td>{c.lote} · {c.cultivo} ({fmt(num(c.ha))} ha)</td>
                    <td>{campo(`lote|${c.id}|rinde_estimado`, `Rinde esperado ${c.lote} ${c.cultivo}`)}</td>
                    <td><input type="checkbox" disabled={!canEdit} aria-label={`Cosecha terminada ${c.lote} ${c.cultivo}`} checked={!!(form[k] ?? c.cosecha_terminada)} onChange={e => setForm(f => ({ ...f, [k]: e.target.checked }))} /></td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
          <div style={{ fontSize: 13, color: '#5E5A48', margin: '6px 0 12px' }}>Hasta tildar "Cosecha terminada", lo que falta cosechar se completa con el rinde esperado.</div>
          <div style={{ overflowX: 'auto' }}>
            <table className="c-tbl">
              <thead><tr><th>Grano</th>{CAMPOS_GRANO.map(([c, l]) => <th key={c}>{l}</th>)}</tr></thead>
              <tbody>{r.granos.map(g => <tr key={g}><td>{g}</td>{CAMPOS_GRANO.map(([c, l]) => <td key={c}>{campo(`sup|${g}|${c}`, `${l} ${g}`, heredado(g, c))}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '10px 0' }}>
            {CAMPOS_CAMP.map(([c, l]) => <label key={c} style={{ fontSize: 13 }}>{l}<br />{campo(`sup|*|${c}`, l, heredado('*', c))}</label>)}
          </div>
          <div style={{ fontSize: 13, color: '#5E5A48', marginBottom: 8 }}>En gris, lo que se toma de la campaña anterior.</div>
          {botonGuardar}
        </>}
        {panel === 'pre' && <>
          <div style={{ fontSize: 13, color: '#26251C', margin: '10px 0' }}>Gasto total que esperás en la campaña, en USD/ha. Mientras lo gastado sea menor, el margen proyectado cuenta la diferencia; si ya lo pasó, cuenta lo gastado.</div>
          <div style={{ overflowX: 'auto' }}>
            <table className="c-tbl">
              <thead>
                <tr><th></th>{r.cultivos.map(c => <th key={c} colSpan={2} style={{ textAlign: 'center' }}>{c}</th>)}</tr>
                <tr><th>Categoría</th>{r.cultivos.flatMap(c => [<th key={c + 'p'} style={der}>Presupuesto</th>, <th key={c + 'g'} style={der}>Gastado</th>])}</tr>
              </thead>
              <tbody>{catsPresup.map(k => (
                <tr key={k}><td>{k}</td>{r.cultivos.flatMap(c => [
                  <td key={c + 'p'} style={der}>{campo(`pre|${c}|${k}`, `Presupuesto ${k} ${c}`)}</td>,
                  <td key={c + 'g'} style={der}>{fmt(gastadoDe(c, k), 1)}</td>,
                ])}</tr>
              ))}</tbody>
            </table>
            <table className="c-tbl" style={{ marginTop: 12, maxWidth: 460 }}>
              <thead><tr><th>Todo el campo</th><th style={der}>Presupuesto</th><th style={der}>Gastado</th></tr></thead>
              <tbody>{GENERALES_PRESUP.map(k => (
                <tr key={k}><td>{k === 'Generales' ? 'Generales de producción' : k}</td><td style={der}>{campo(`pre|*|${k}`, `Presupuesto ${k}`)}</td><td style={der}>{fmt(gastadoDe('*', k), 1)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div style={{ marginTop: 10 }}>{botonGuardar}</div>
        </>}
      </div>
      <div style={{ fontSize: 13, color: '#5E5A48', lineHeight: 1.7 }}>
        El ingreso es la cosecha por el precio promedio de lo propio; lo que queda sin entregar va al precio de Supuestos.<br />
        Los gastos comerciales son teóricos: valores generales por tonelada propia que se vende, sin importar en qué campaña se vendió o se facturó.<br />
        Administración, mantenimiento y financieros salen de Costos por fecha de factura (1 de julio a 30 de junio) y se reparten por hectárea.<br />
        La movilidad es viajes por semana × 52 × km × USD/km. Las inversiones entran al resultado en cuotas iguales (amortización) y enteras en la caja.<br />
        El rinde de indiferencia es el que deja el margen neto en cero.<br />
        Ganancias es una estimación con una tasa única: la liquidación real es por persona y por año calendario.
      </div>
    </>
  )
}
