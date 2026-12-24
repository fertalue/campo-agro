import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { calcularMargen, supuestoDe } from '../lib/margen'

const COLOR = { ingreso: '#2F6B2A', costo: '#D08A3C', detalle: '#E3B27C', resultado: '#2F6B2A', perdida: '#A32D2D' }
const fmt = (n, d = 0) => n == null || !isFinite(n) ? '—' : (Math.abs(n) < 0.5 && !d ? 0 : n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d })

const CAMPOS_GRANO = [
  ['rinde_estimado', 'Rinde esperado (t/ha)', false],
  ['precio_pendiente', 'Precio de lo no vendido (USD/t)', false],
  ['semilla_propia_t', 'Semilla propia (t)', false],
  ['semilla_propia_usd_t', 'Precio de la semilla propia (USD/t)', false],
  ['flete_usd_t', 'Flete (USD/t)', true],
  ['secado_usd_t', 'Secado (USD/t)', true],
  ['secado_extra_usd_t', 'Secado extraordinario (USD/t)', true],
  ['comision_pct', 'Comisión (%)', true],
  ['alquiler_pct', 'Alquiler (%)', true],
]
const CAMPOS_CAMP = [
  ['contador_ars', 'Contador y liquidaciones (ARS por año)'], ['dolar', 'Dólar para pasarlo a USD'],
  ['viajes_semana', 'Viajes al campo por semana'], ['km_viaje', 'Km por viaje, ida y vuelta'], ['usd_km', 'Costo de la camioneta (USD/km)'],
  ['amort_anios', 'Años de amortización'], ['ganancias_pct', 'Ganancias, tasa efectiva (%)'],
]

async function traerTodo(armar) {
  const out = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}

// Arma los renglones de la cascada (USD/ha). Cada costo baja desde el acumulado anterior.
function renglones(r, abiertos) {
  const con = r.ingreso != null
  const out = []
  let acum = con ? r.ingreso : 0
  const costo = (id, nombre, usd, hijos, nivel = 0, padreDesde) => {
    const desde = padreDesde ?? acum
    const hasta = con ? desde - usd : desde + usd
    const abre = hijos?.some(h => Math.abs(h.usd) > 0.05)
    out.push({ id, nombre, valor: con ? -usd : usd, desde, hasta, tipo: nivel ? 'detalle' : 'costo', nivel, abre })
    if (abre && abiertos[id]) {
      let p = desde
      hijos.filter(h => Math.abs(h.usd) > 0.05).forEach(h => {
        costo(`${id}/${h.nombre}`, h.nombre, h.usd, h.hijos, nivel + 1, p)
        p = con ? p - h.usd : p + h.usd
      })
    }
    if (!nivel) acum = hasta
  }
  const subtotal = (id, nombre) => out.push({ id, nombre, valor: acum, desde: 0, hasta: acum, tipo: 'resultado', nivel: 0 })
  if (con) out.push({ id: 'ingreso', nombre: 'Ingreso', valor: r.ingreso, desde: 0, hasta: r.ingreso, tipo: 'ingreso', nivel: 0 })
  costo('prod', 'Costo de producción', r.produccion, r.detalle)
  if (con) {
    subtotal('mb', 'Margen bruto')
    costo('alq', 'Alquiler', r.alquiler)
    costo('com', 'Gastos comerciales (teóricos)', r.flete + r.secado + r.secadoExtra + r.comision, [{ nombre: 'Flete', usd: r.flete }, { nombre: 'Secado', usd: r.secado }, { nombre: 'Secado extraordinario', usd: r.secadoExtra }, { nombre: 'Comisión', usd: r.comision }])
    subtotal('rae', 'Resultado antes de estructura')
  }
  costo('adm', 'Gastos de administración', r.admin)
  costo('man', 'Gastos de mantenimiento', r.mantenimiento)
  costo('fin', 'Gastos financieros', r.financiero)
  costo('cont', 'Contador (estimado)', r.contador)
  costo('mov', 'Movilidad (estimada)', r.movilidad)
  subtotal('neto', con ? 'Margen neto' : 'Costo total cargado')
  if (con) {
    costo('amo', 'Amortización de inversiones', r.amortizacion)
    subtotal('antes', 'Resultado antes de Ganancias')
    costo('gan', `Ganancias (estimado ${fmt(r.gananciasPct)}%)`, r.ganancias)
    subtotal('final', 'Resultado final')
  }
  return out
}

export default function MargenPorHa({ camp, ciclos, matriz, categorias, generales, canEdit, onGuardado }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [sel, setSel] = useState('Total')
  const [abiertos, setAbiertos] = useState({})
  const [verSup, setVerSup] = useState(false)
  const [form, setForm] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [hover, setHover] = useState(null)

  async function cargar() {
    try {
      const [contratos, cosechas, viajes, estructura, asig, supuestos] = await Promise.all([
        traerTodo(() => supabase.from('contratos').select('id,campanha,producto,volumen,unidad,precio,moneda,tipo_cambio').order('id')),
        traerTodo(() => supabase.from('granos_cosecha').select('id,campanha,grano,neto_romaneo,kg_alquiler,kg_fer,kg_leo').order('id')),
        traerTodo(() => supabase.from('granos_viajes').select('id,campanha,grano,tipo,neto_romaneo,kg_descargados,neto').eq('tipo', 'Venta').order('id')),
        traerTodo(() => supabase.from('costos').select('id,fecha,centro_costos,concepto,precio_total_sin_iva').in('centro_costos', ['Administrativo', 'Mantenimiento de infraestructura', 'Producción', 'Inversiones / infraestructura']).order('id')),
        traerTodo(() => supabase.from('costos_asignacion').select('costo_id,categoria,destino').eq('destino', 'fuera').order('costo_id')),
        traerTodo(() => supabase.from('margen_supuestos').select('*').order('campanha').order('grano')),
      ])
      setD({ contratos, cosechas, viajes, estructura, asig, supuestos })
      setError('')
    } catch (e) {
      setError('No se pudo calcular el margen: ' + (e.message || e))
    }
  }
  useEffect(() => { cargar() }, [])
  useEffect(() => { setForm({}); setSel('Total') }, [camp])

  const r = useMemo(() => d && calcularMargen({ ...d, camp, ciclos, matriz, categorias, generales }), [d, camp, ciclos, matriz, categorias, generales])

  if (!d) return <div className="c-panel" style={error ? { color: '#A32D2D' } : undefined}>{error || 'Calculando...'} {error && <button className="btn btn-secondary btn-sm" onClick={cargar}>Reintentar</button>}</div>

  const opciones = ['Total', ...r.cultivos]
  const actual = r.porCultivo[sel] ? sel : 'Total'
  const datos = r.porCultivo[actual]
  const filas = renglones(datos, abiertos)
  const min = Math.min(0, ...filas.flatMap(f => [f.desde, f.hasta]))
  const max = Math.max(1, ...filas.flatMap(f => [f.desde, f.hasta]))
  const x = v => (v - min) / (max - min) * 100
  const alternar = id => setAbiertos(a => ({ ...a, [id]: !a[id] }))
  const todoAbierto = abiertos.prod && abiertos['prod/Generales']

  // Tabla: mismos renglones para cada cultivo (se une por id, porque no todos tienen las mismas categorías)
  const tablas = Object.fromEntries(opciones.map(o => [o, Object.fromEntries(renglones(r.porCultivo[o], abiertos).map(f => [f.id, f]))]))
  const filasTabla = renglones(r.porCultivo.Total, abiertos)
  const mezcla = new Set(opciones.map(o => r.porCultivo[o].ingreso != null)).size > 1

  const clave = (g, c) => `${g}|${c}`
  const propio = (g, c) => d.supuestos.find(s => s.campanha === camp && s.grano === g)?.[c]
  const valorForm = (g, c) => form[clave(g, c)] ?? (propio(g, c) ?? '')
  const heredado = (g, c) => { const v = supuestoDe(d.supuestos, camp, g, c); return v == null ? '' : String(v) }
  const hayCambios = Object.keys(form).length > 0

  async function guardar() {
    setGuardando(true); setError('')
    const porGrano = {}
    Object.entries(form).forEach(([k, v]) => {
      const [g, c] = k.split('|')
      const n = parseFloat(String(v).replace(',', '.'))
      ;(porGrano[g] = porGrano[g] || {})[c] = String(v).trim() === '' || isNaN(n) ? null : n
    })
    for (const [grano, cambios] of Object.entries(porGrano)) {
      const { error: e } = await supabase.from('margen_supuestos').upsert({ campanha: camp, grano, ...cambios, updated_at: new Date().toISOString() }, { onConflict: 'campanha,grano' })
      if (e) { setError('No se guardó: ' + e.message); setGuardando(false); return }
    }
    setForm({})
    await Promise.all([cargar(), onGuardado?.()])
    setGuardando(false)
  }

  const inp = { width: 92, padding: '4px 6px', border: '1px solid #D8C9A8', borderRadius: 5, fontSize: 12, textAlign: 'right', background: '#FFF', color: '#3B2E1E', fontFamily: 'inherit' }
  const campo = (g, c, etiqueta) => (
    <input type="number" min="0" step="any" style={inp} disabled={!canEdit} aria-label={`${etiqueta} ${g === '*' ? '' : g}`}
      value={valorForm(g, c)} placeholder={heredado(g, c)} onChange={e => setForm(f => ({ ...f, [clave(g, c)]: e.target.value }))} />
  )
  const nombreFila = f => (
    <span style={{ paddingLeft: f.nivel * 14, fontWeight: f.tipo === 'resultado' || f.tipo === 'ingreso' ? 600 : 400 }}>
      {f.abre
        ? <button type="button" aria-expanded={!!abiertos[f.id]} onClick={() => alternar(f.id)}
            style={{ border: 'none', background: 'none', padding: '4px 0', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
            <span aria-hidden="true" style={{ display: 'inline-block', width: 14, color: '#6B3E22' }}>{abiertos[f.id] ? '▾' : '▸'}</span>
            <span style={{ textDecoration: 'underline', textDecorationColor: '#C8A96E', textUnderlineOffset: 3 }}>{f.nombre}</span>
          </button>
        : f.nombre}
    </span>
  )

  return (
    <>
      {error && <div className="c-panel" style={{ color: '#A32D2D' }}>{error}</div>}
      <div className="c-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <div className="c-pt" style={{ marginBottom: 0 }}>Margen por hectárea {camp} · USD/ha, sin IVA</div>
          <div className="iva-tog" style={{ flexWrap: 'wrap' }}>
            {opciones.map(o => <button key={o} className={`iva-b${actual === o ? ' on' : ''}`} onClick={() => setSel(o)}>{o}</button>)}
          </div>
        </div>
        {datos.ingreso == null && (
          <div style={{ fontSize: 12, color: '#6B3E22', background: '#F5EDD8', borderRadius: 6, padding: '8px 10px', marginBottom: 10 }}>
            Falta el ingreso de {r.faltan.filter(c => actual === 'Total' || c === actual).join(', ').toLowerCase()}: se ven solo los costos cargados. Para ver el margen, cargá el rinde y el precio esperados en Supuestos.
          </div>
        )}
        <button className="btn btn-secondary btn-sm" style={{ marginBottom: 8 }} onClick={() => setAbiertos(todoAbierto ? {} : { prod: true, 'prod/Generales': true, com: true })}>
          {todoAbierto ? 'Cerrar detalle' : 'Desplegar costos'}
        </button>
        {filas.map(f => {
          const a = x(Math.min(f.desde, f.hasta)), b = x(Math.max(f.desde, f.hasta))
          const color = f.tipo === 'resultado' && datos.ingreso == null ? COLOR.costo : f.tipo === 'resultado' && f.valor < 0 ? COLOR.perdida : COLOR[f.tipo]
          return (
            <div key={f.id} onMouseEnter={() => setHover(f.id)} onMouseLeave={() => setHover(null)}
              style={{ display: 'grid', gridTemplateColumns: 'clamp(118px, 28%, 210px) 1fr 48px', gap: 8, alignItems: 'center', minHeight: 28, fontSize: 12, color: '#3B2E1E', borderTop: f.tipo === 'resultado' ? '1px solid #EDE0C8' : 'none', background: hover === f.id ? '#F5F0E4' : 'transparent' }}>
              <div>{nombreFila(f)}</div>
              <div style={{ position: 'relative', height: 28 }}>
                <div style={{ position: 'absolute', left: `${x(0)}%`, top: 0, bottom: 0, width: 1, background: '#D8C9A8' }} />
                <div style={{ position: 'absolute', left: `${a}%`, width: `max(2px, ${b - a}%)`, top: f.nivel ? 9 : 6, height: f.nivel ? 10 : 16, background: color, borderRadius: 3 }} />
                {hover === f.id && (
                  <div style={{ position: 'absolute', right: 0, top: -24, zIndex: 5, background: '#3B2E1E', color: '#F5F0E4', fontSize: 11, padding: '4px 8px', borderRadius: 5, whiteSpace: 'nowrap', pointerEvents: 'none' }}>
                    {fmt(f.valor, 1)} USD/ha · {fmt(f.valor * datos.ha)} USD{datos.ingreso ? ` · ${fmt(Math.abs(f.valor) / datos.ingreso * 100, 1)}% del ingreso` : ''}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: f.tipo === 'resultado' || f.tipo === 'ingreso' ? 600 : 400 }}>{fmt(f.valor)}</div>
            </div>
          )
        })}
      </div>

      <div className="c-panel" style={{ overflowX: 'auto' }}>
        <div className="c-pt">Comparación por cultivo · USD/ha</div>
        <table className="c-tbl">
          <thead><tr><th></th>{opciones.map(o => <th key={o} style={{ textAlign: 'right' }}>{o}<br />{fmt(r.porCultivo[o].ha)} ha</th>)}</tr></thead>
          <tbody>
            <tr><td>Rinde (t/ha)</td>{opciones.map(o => <td key={o} style={{ textAlign: 'right' }}>{r.porCultivo[o].rinde ? fmt(r.porCultivo[o].rinde, 2) : '—'}</td>)}</tr>
            <tr><td>Precio promedio (USD/t)</td>{opciones.map(o => <td key={o} style={{ textAlign: 'right' }}>{r.porCultivo[o].precio ? fmt(r.porCultivo[o].precio, 1) : '—'}</td>)}</tr>
            {filasTabla.map(f => (
              <tr key={f.id} style={f.tipo === 'resultado' ? { background: '#EDE0C8', fontWeight: 600 } : undefined}>
                <td>{nombreFila(f)}</td>
                {opciones.map(o => {
                  const t = tablas[o][f.id]
                  return <td key={o} style={{ textAlign: 'right' }}>{t ? fmt(mezcla && f.tipo !== 'ingreso' && f.tipo !== 'resultado' ? Math.abs(t.valor) : t.valor) : '—'}{mezcla && t && f.id === 'neto' && r.porCultivo[o].ingreso != null ? ' (margen)' : ''}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r.porCultivo.Total.ingreso != null && (() => {
        const t = r.porCultivo.Total
        const final = renglones(t, {}).find(f => f.id === 'final').valor
        const caja = [['Resultado final', final], ['+ Amortización (no es un pago)', t.amortizacion], ['− Inversiones compradas en la campaña', -t.inversion], ['Lo que queda después de invertir', final + t.amortizacion - t.inversion]]
        return (
          <div className="c-panel" style={{ overflowX: 'auto' }}>
            <div className="c-pt">Caja {camp} · todo el campo</div>
            <table className="c-tbl">
              <thead><tr><th></th><th style={{ textAlign: 'right' }}>USD/ha</th><th style={{ textAlign: 'right' }}>USD</th></tr></thead>
              <tbody>{caja.map(([l, v], i) => (
                <tr key={l} style={i === 3 ? { background: '#EDE0C8', fontWeight: 600 } : undefined}>
                  <td>{l}</td><td style={{ textAlign: 'right' }}>{fmt(v)}</td><td style={{ textAlign: 'right' }}>{fmt(v * t.ha)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )
      })()}

      <div className="c-panel">
        <button className="btn btn-secondary btn-sm" aria-expanded={verSup} onClick={() => setVerSup(v => !v)}>{verSup ? 'Ocultar supuestos' : 'Ver supuestos'}</button>
        {verSup && <>
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table className="c-tbl">
              <thead><tr><th>Grano</th>{CAMPOS_GRANO.map(([c, l]) => <th key={c}>{l}</th>)}</tr></thead>
              <tbody>{r.granos.map(g => <tr key={g}><td>{g}</td>{CAMPOS_GRANO.map(([c, l]) => <td key={c}>{campo(g, c, l)}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '10px 0' }}>
            {CAMPOS_CAMP.map(([c, l]) => <label key={c} style={{ fontSize: 12 }}>{l}<br />{campo('*', c, l)}</label>)}
          </div>
          <div style={{ fontSize: 11, color: '#7A5C3E', marginBottom: 8 }}>En gris, lo que se toma de la campaña anterior. El rinde esperado se usa solo mientras no haya cosecha cargada.</div>
          {canEdit && <button className="btn btn-primary btn-sm" disabled={!hayCambios || guardando} onClick={guardar}>{guardando ? 'Guardando...' : 'Guardar supuestos'}</button>}
        </>}
      </div>
      <div style={{ fontSize: 11, color: '#7A5C3E', lineHeight: 1.7 }}>
        El ingreso es la cosecha por el precio promedio de los contratos; lo que queda sin entregar va al precio de Supuestos.<br />
        Los gastos comerciales son teóricos: valores generales por tonelada propia (Supuestos), sin importar en qué campaña se vendió o se facturó.<br />
        Administración, mantenimiento y financieros salen de Costos por fecha de factura (1 de julio a 30 de junio) y se reparten por hectárea.<br />
        La movilidad es viajes por semana × 52 × km × USD/km. Las inversiones entran al resultado en cuotas iguales (amortización) y enteras en la caja.<br />
        Ganancias es una estimación con una tasa única: la liquidación real es por persona y por año calendario.
      </div>
    </>
  )
}
