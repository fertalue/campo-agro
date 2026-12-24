import { useState, useEffect, useMemo, Fragment } from 'react'
import { supabase } from '../lib/supabase'
import { idsEnTexto } from '../data/lotes'
import MargenPorHa from './MargenPorHa'

// Categoría -> destino por defecto
const CATEGORIAS = {
  'Semilla': 'ciclo', 'Curasemilla / inoculante': 'ciclo', 'Fertilizante': 'ciclo',
  'Preparación del suelo': 'ciclo', 'Siembra': 'ciclo', 'Pulverización': 'ciclo', 'Cosecha': 'ciclo',
  'Herbicida': 'almacen', 'Insecticida': 'almacen', 'Fungicida': 'almacen', 'Coadyuvante': 'almacen', 'Biológico': 'almacen',
  'Combustible': 'general', 'Asesoramiento': 'general', 'Análisis': 'general', 'Silobolsa': 'general',
  'Maquinaria y repuestos': 'general', 'Otros generales': 'general',
  'Financiero': 'fuera', 'Inversión': 'fuera', 'Administrativo': 'fuera', 'Mantenimiento': 'fuera',
}
const DESTINOS = {
  ciclo: 'Lote / cultivo',
  general: 'General de producción (por ha)',
  almacen: 'Almacén (cuenta al aplicarse)',
  fuera: 'Fuera del costo de producción',
}
// 'Semilla propia' no sale de una factura: son toneladas guardadas de la cosecha anterior, a precio de grano (Supuestos)
const DIRECTOS = Object.keys(CATEGORIAS).filter(k => CATEGORIAS[k] === 'ciclo').flatMap(k => k === 'Semilla' ? [k, 'Semilla propia'] : [k])
const AGRO = ['Herbicida', 'Insecticida', 'Fungicida', 'Coadyuvante', 'Biológico', 'Otros agroquímicos']
const CATEGORIAS_MARGEN = [...DIRECTOS.filter(k => k !== 'Cosecha'), ...AGRO, 'Cosecha', 'Sin categoría']
const ESTADO = {
  revisar: { txt: 'A revisar', cls: 'chip-amber' },
  propuesta: { txt: 'Propuesta', cls: 'chip-sky' },
  confirmada: { txt: 'Confirmada', cls: 'chip-green' },
  sin: { txt: 'Sin clasificar', cls: 'chip-muted' },
}
const ORDEN_ESTADO = { revisar: 0, sin: 1, propuesta: 2, confirmada: 3 }

const num = v => parseFloat(v) || 0
const fmt = (n, d = 0) => n ? n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—'
const fFecha = f => f ? f.split('-').reverse().join('/') : ''
const normCamp = c => (c || '').replace('/', '-')
// Las notas de crédito siempre restan, aunque se hayan cargado en positivo
const usdDe = c => c.concepto === 'NC' ? -Math.abs(num(c.precio_total_sin_iva)) : num(c.precio_total_sin_iva)

function tipoAgro(producto) {
  const p = (producto || '').toUpperCase()
  if (/TIAMETOX|CLORANTRAN|ABAMEC|LAMBDA|DELTAMET|LUFENUR|PROFENO/.test(p)) return 'Insecticida'
  if (/AZOXI|CIPROCON|TEBUCON/.test(p)) return 'Fungicida'
  if (/COADYUV|ACEITE|SULFATO DE AMONIO/.test(p)) return 'Coadyuvante'
  if (/NITROBAC/.test(p)) return 'Biológico'
  if (/2,4|GLIFO|CLETOD|PINOXAD|DICAMBA|ATRAZ|SULFENTR|DICLOSUL|FLUMIO|PIROXA|IMAZ|NICOSUL|METSULF|PARAQ|PICOL|BICICLO|SAFLU|TOPRAM/.test(p)) return 'Herbicida'
  return 'Otros agroquímicos'
}

// Supabase devuelve hasta 1000 filas por consulta: se pide por páginas
async function traerTodo(armar) {
  const out = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}

function EditorReparto({ ciclos, valor, onChange }) {
  const elegidos = ciclos.filter(c => valor[c.id] !== undefined)
  const suma = Object.values(valor).reduce((a, v) => a + num(v), 0)
  const porHa = ids => {
    const sel = ciclos.filter(c => ids.includes(c.id))
    const ha = sel.reduce((a, c) => a + num(c.ha), 0)
    return Object.fromEntries(sel.map(c => [c.id, (num(c.ha) / ha * 100).toFixed(4)]))
  }
  const alternar = id => {
    const ids = elegidos.map(c => c.id)
    onChange(porHa(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
  }
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 6 }}>
        {ciclos.map(c => {
          const on = valor[c.id] !== undefined
          return (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 6, border: `1px solid ${on ? '#4A7C3F' : '#D8C9A8'}`, background: on ? '#EBF4E8' : '#FDFAF4' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, cursor: 'pointer', fontSize: 12 }}>
                <input type="checkbox" checked={on} onChange={() => alternar(c.id)} />
                <span>{c.campanha} · {c.lote} · {c.cultivo} <span style={{ color: '#A08060' }}>({fmt(num(c.ha))} ha)</span></span>
              </label>
              {on && <>
                <input type="number" step="0.01" value={valor[c.id]} aria-label={`Porcentaje ${c.lote} ${c.cultivo}`}
                  onChange={e => onChange({ ...valor, [c.id]: e.target.value })}
                  style={{ width: 74, padding: '3px 5px', border: '1px solid #D8C9A8', borderRadius: 5, fontSize: 12 }} />
                <span style={{ fontSize: 11 }}>%</span>
              </>}
            </div>
          )
        })}
      </div>
      <div style={{ fontSize: 11, marginTop: 6, color: Math.abs(suma - 100) <= 0.05 ? '#2E4F26' : '#A32D2D' }}>
        Suma {suma.toFixed(2)}% · al tildar se reparte por hectárea
        {elegidos.length > 1 && <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 8 }} onClick={() => onChange(porHa(elegidos.map(c => c.id)))}>Volver a repartir por ha</button>}
      </div>
    </div>
  )
}

const aLista = reparto => Object.entries(reparto).filter(([, p]) => num(p) > 0).map(([ciclo_id, pct]) => ({ ciclo_id, pct: num(pct) }))
const sumaOk = reparto => Math.abs(aLista(reparto).reduce((a, r) => a + r.pct, 0) - 100) <= 0.05

export default function CostosPorCultivo({ canEdit }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [camp, setCamp] = useState('25-26')
  const [vista, setVista] = useState('margen')
  const [porHa, setPorHa] = useState(true)
  const [filtro, setFiltro] = useState('pendientes')
  const [busca, setBusca] = useState('')
  const [edit, setEdit] = useState(null)
  const [guardando, setGuardando] = useState(false)

  async function cargar() {
    try {
      const [costos, ciclos, asig, reparto, ordenes, movs, supuestos] = await Promise.all([
        traerTodo(() => supabase.from('costos').select('id,fecha,campanha,concepto,producto_servicio,proveedor,factura_nombre,factura_numero,cantidad,unidad,precio_total_sin_iva,comentarios').eq('centro_costos', 'Producción').order('fecha').order('id')),
        traerTodo(() => supabase.from('ciclos').select('*').order('campanha', { ascending: false }).order('orden').order('id')),
        traerTodo(() => supabase.from('costos_asignacion').select('*').order('costo_id')),
        traerTodo(() => supabase.from('asignacion_ciclos').select('*').order('id')),
        traerTodo(() => supabase.from('ordenes_agroquimicos').select('id,fecha,lote,superficie_ha,tipo_aplicacion,cultivo_actual,catalogo_lotes,descontado_almacen').order('fecha').order('id')),
        traerTodo(() => supabase.from('almacen_movimientos').select('id,aplicacion_id,producto,marca,cantidad,unidad,precio_total').eq('tipo', 'salida_aplicacion').order('id')),
        traerTodo(() => supabase.from('margen_supuestos').select('campanha,grano,semilla_propia_t,semilla_propia_usd_t').order('campanha').order('grano')),
      ])
      setD({ costos, ciclos, asig, reparto, ordenes, movs, supuestos })
      setError('')
    } catch (e) {
      setError('No se pudieron cargar los datos: ' + (e.message || e))
    }
  }
  useEffect(() => { cargar() }, [])

  const m = useMemo(() => {
    if (!d) return null
    const cicloPor = Object.fromEntries(d.ciclos.map(c => [c.id, c]))
    const asigPor = Object.fromEntries(d.asig.map(a => [a.costo_id, a]))
    const repCosto = {}, repOrden = {}
    d.reparto.forEach(r => {
      const [mapa, k] = r.costo_id ? [repCosto, r.costo_id] : [repOrden, r.orden_id]
      ;(mapa[k] = mapa[k] || []).push(r)
    })
    const movPor = {}
    d.movs.forEach(x => { if (x.aplicacion_id) (movPor[x.aplicacion_id] = movPor[x.aplicacion_id] || []).push(x) })
    const costos = d.costos.map(c => {
      const a = asigPor[c.id]
      return { ...c, usd: usdDe(c), a, rep: repCosto[c.id] || [], estado: a ? a.estado : 'sin', camp: normCamp(a?.campanha || c.campanha) }
    })
    const ordenes = d.ordenes.map(o => {
      const movs = movPor[o.id] || []
      return { ...o, movs, rep: repOrden[o.id] || [], usd: movs.reduce((s, x) => s + num(x.precio_total), 0), sinPrecio: movs.filter(x => !num(x.precio_total)) }
    })
    return { cicloPor, costos, ordenes }
  }, [d])

  if (error && !d) return <div className="c-panel" style={{ color: '#A32D2D' }}>{error} <button className="btn btn-secondary btn-sm" onClick={cargar}>Reintentar</button></div>
  if (!m) return <div className="c-panel">Cargando...</div>

  const campanhas = [...new Set(d.ciclos.map(c => c.campanha))].sort().reverse()
  const ciclos = d.ciclos.filter(c => c.campanha === camp)
  const esDeCamp = rep => rep.some(r => m.cicloPor[r.ciclo_id]?.campanha === camp)
  const costosCamp = m.costos.filter(c => c.a?.destino === 'ciclo' && c.rep.length ? esDeCamp(c.rep) : c.camp === camp)
  // Una orden sin asignar cuenta solo si es posterior a la primera del ciclo (las previas son de campañas sin ciclos)
  const inicioCamp = m.ordenes.find(o => esDeCamp(o.rep))?.fecha || ''
  const ordenesCamp = m.ordenes.filter(o => o.rep.length ? esDeCamp(o.rep) : o.catalogo_lotes === camp && o.fecha >= inicioCamp)

  // ---- Matriz categoría x ciclo
  const matriz = {}
  const sumar = (cat, ciclo, usd) => { matriz[cat] = matriz[cat] || {}; matriz[cat][ciclo] = (matriz[cat][ciclo] || 0) + usd }
  costosCamp.forEach(c => { if (c.a?.destino === 'ciclo') c.rep.forEach(r => sumar(c.a.categoria || 'Sin categoría', r.ciclo_id, c.usd * num(r.pct) / 100)) })
  ordenesCamp.forEach(o => o.rep.forEach(r => o.movs.forEach(x => sumar(tipoAgro(x.producto), r.ciclo_id, num(x.precio_total) * num(r.pct) / 100))))
  ciclos.forEach(c => {
    const s = d.supuestos.find(x => x.campanha === camp && x.grano === c.cultivo)
    const usd = num(s?.semilla_propia_t) * num(s?.semilla_propia_usd_t)
    const haCultivo = ciclos.filter(x => x.cultivo === c.cultivo).reduce((a, x) => a + num(x.ha), 0)
    if (usd && haCultivo) sumar('Semilla propia', c.id, usd * num(c.ha) / haCultivo)
  })
  const generales = costosCamp.filter(c => c.a?.destino === 'general')
  const totGeneral = generales.reduce((s, c) => s + c.usd, 0)
  const haProd = ciclos.reduce((s, c) => s + num(c.ha) * num(c.factor_general), 0)
  ciclos.forEach(c => sumar('Generales', c.id, haProd ? totGeneral * num(c.ha) * num(c.factor_general) / haProd : 0))

  const filaTot = cats => Object.fromEntries(ciclos.map(c => [c.id, cats.reduce((s, k) => s + (matriz[k]?.[c.id] || 0), 0)]))
  const directos = [...DIRECTOS, 'Sin categoría'].filter(k => matriz[k])
  const agro = AGRO.filter(k => matriz[k])
  const total = filaTot([...directos, ...agro, 'Generales'])
  const haTotal = ciclos.reduce((s, c) => s + num(c.ha) * num(c.factor_general), 0)
  const celda = (fila, c) => fmt((fila?.[c.id] || 0) / (porHa ? num(c.ha) : 1), porHa ? 1 : 0)
  const celdaTot = fila => fmt(ciclos.reduce((s, c) => s + (fila?.[c.id] || 0), 0) / (porHa ? haTotal || 1 : 1), porHa ? 1 : 0)

  const movsCamp = ordenesCamp.flatMap(o => o.movs)
  const movsSinPrecio = movsCamp.filter(x => !num(x.precio_total)).length
  const ordSinCiclo = ordenesCamp.filter(o => !o.rep.length).length
  const cuenta = e => costosCamp.filter(c => c.estado === e).length
  const compradoAgro = costosCamp.filter(c => c.a?.destino === 'almacen').reduce((s, c) => s + c.usd, 0)
  const fuera = costosCamp.filter(c => c.a?.destino === 'fuera').reduce((s, c) => s + c.usd, 0)

  const destinoTxt = c => {
    if (!c.a?.destino) return 'Elegir destino'
    if (c.a.destino !== 'ciclo') return DESTINOS[c.a.destino]
    return repTxt(c.rep)
  }
  function repTxt(rep) {
    return rep.map(r => {
      const k = m.cicloPor[r.ciclo_id]
      return k ? `${k.campanha !== camp ? k.campanha + ' ' : ''}${k.lote} ${k.cultivo.toLowerCase()}${rep.length > 1 ? ' ' + fmt(num(r.pct), 1) + '%' : ''}` : '?'
    }).join(' · ')
  }

  const q = busca.toLowerCase().trim()
  const lista = costosCamp
    .filter(c => filtro === 'todos' || (filtro === 'pendientes' ? c.estado !== 'confirmada' : c.estado === filtro))
    .filter(c => !q || [c.producto_servicio, c.proveedor, c.factura_nombre, c.a?.categoria, c.a?.nota, c.factura_numero].some(v => (v || '').toLowerCase().includes(q)))
    .sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || (a.fecha || '').localeCompare(b.fecha || ''))

  const mitad = c => m.costos.find(x => x.id !== c.id && x.fecha === c.fecha && x.proveedor === c.proveedor && x.factura_nombre !== c.factura_nombre
    && x.concepto === c.concepto && (x.producto_servicio || '').toLowerCase() === (c.producto_servicio || '').toLowerCase())

  const abrirCosto = c => setEdit({
    tipo: 'costo', id: c.id, categoria: c.a?.categoria || '', destino: c.a?.destino || '', campanha: c.camp || camp,
    reparto: Object.fromEntries(c.rep.map(r => [r.ciclo_id, String(r.pct)])), mitad: true,
  })
  const abrirOrden = o => {
    let rep = Object.fromEntries(o.rep.map(r => [r.ciclo_id, String(r.pct)]))
    if (!o.rep.length) {
      const ids = idsEnTexto(o.lote, o.catalogo_lotes || camp)
      const sug = d.ciclos.filter(c => c.campanha === o.catalogo_lotes && c.cultivo === o.cultivo_actual && (c.lotes_mapa || []).some(l => ids.includes(l)))
      const ha = sug.reduce((s, c) => s + num(c.ha), 0)
      rep = Object.fromEntries(sug.map(c => [c.id, (num(c.ha) / ha * 100).toFixed(4)]))
    }
    setEdit({ tipo: 'orden', id: o.id, reparto: rep })
  }

  async function ejecutar(fn) {
    setGuardando(true); setError('')
    try {
      const res = await fn()
      const mal = [].concat(res).find(r => r?.error)
      if (mal) throw mal.error
      setEdit(null)
    } catch (e) {
      setError('No se guardó: ' + (e.message || e))
    }
    await cargar()
    setGuardando(false)
  }

  const guardarCosto = c => ejecutar(async () => {
    const otra = edit.mitad ? mitad(c) : null
    const res = []
    for (const x of [c, otra].filter(Boolean)) {
      res.push(await supabase.rpc('guardar_asignacion_costo', {
        p_costo: x.id, p_categoria: edit.categoria, p_destino: edit.destino, p_campanha: edit.campanha,
        p_estado: 'confirmada', p_nota: x.a?.nota || null, p_ciclos: edit.destino === 'ciclo' ? aLista(edit.reparto) : [],
      }))
    }
    return res
  })
  const confirmar = ids => ejecutar(async () => {
    const res = []
    for (let i = 0; i < ids.length; i += 100) {
      res.push(await supabase.from('costos_asignacion').update({ estado: 'confirmada', updated_at: new Date().toISOString() }).in('costo_id', ids.slice(i, i + 100)))
    }
    return res
  })
  const guardarOrden = o => ejecutar(() => supabase.rpc('guardar_asignacion_orden', { p_orden: o.id, p_ciclos: aLista(edit.reparto) }))

  const propuestasVisibles = lista.filter(c => c.estado === 'propuesta').map(c => c.id)
  const ciclosEdit = [...d.ciclos].sort((a, b) => (b.campanha === camp) - (a.campanha === camp))
  const thR = { textAlign: 'right' }
  const sel = { padding: '6px 8px', border: '1px solid #D8C9A8', borderRadius: 6, fontSize: 12, background: '#FDFAF4', color: '#3B2E1E', fontFamily: 'inherit', textTransform: 'none', letterSpacing: 'normal' }

  const Fila = ({ titulo, fila, fuerte, sub }) => (
    <tr style={fuerte ? { background: '#EDE0C8', fontWeight: 600 } : undefined}>
      <td style={sub ? { paddingLeft: 22 } : undefined}>{titulo}</td>
      {ciclos.map(c => <td key={c.id} style={thR}>{celda(fila, c)}</td>)}
      <td style={{ ...thR, fontWeight: 600 }}>{celdaTot(fila)}</td>
    </tr>
  )

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <select aria-label="Campaña" style={sel} value={camp} onChange={e => { setCamp(e.target.value); setEdit(null) }}>
          {campanhas.map(c => <option key={c} value={c}>Campaña {c}</option>)}
        </select>
        <div className="iva-tog">
          {[['margen', 'Margen por ha'], ['resumen', 'Costo por cultivo'], ['costos', `Revisar facturas (${costosCamp.filter(c => c.estado !== 'confirmada').length})`], ['aplicaciones', `Aplicaciones (${ordenesCamp.length})`]].map(([id, l]) =>
            <button key={id} className={`iva-b${vista === id ? ' on' : ''}`} onClick={() => { setVista(id); setEdit(null) }}>{l}</button>)}
        </div>
      </div>
      {error && <div className="c-panel" style={{ color: '#A32D2D' }}>{error}</div>}

      {vista === 'margen' && <MargenPorHa camp={camp} ciclos={ciclos} matriz={matriz} categorias={CATEGORIAS_MARGEN} generales={generales} canEdit={canEdit} onGuardado={cargar} />}

      {(vista === 'resumen' || vista === 'margen') && <>
        {(movsSinPrecio > 0 || ordSinCiclo > 0 || cuenta('sin') > 0 || cuenta('revisar') > 0) && (
          <div className="c-panel" style={{ background: '#F5EDD8', borderColor: '#C8A96E', fontSize: 12, color: '#6B3E22' }}>
            <b>Costo todavía incompleto:</b>
            <ul style={{ margin: '4px 0 0 18px' }}>
              {movsSinPrecio > 0 && <li>{movsSinPrecio} de {movsCamp.length} productos aplicados no tienen precio y suman 0</li>}
              {ordSinCiclo > 0 && <li>{ordSinCiclo} aplicaciones sin lote / cultivo asignado</li>}
              {cuenta('revisar') > 0 && <li>{cuenta('revisar')} facturas con dudas para revisar</li>}
              {cuenta('sin') > 0 && <li>{cuenta('sin')} facturas sin clasificar</li>}
            </ul>
          </div>
        )}
      </>}

      {vista === 'resumen' && <>
        <div className="c-panel" style={{ overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <div className="c-pt" style={{ marginBottom: 0 }}>Costo de producción {camp} · USD {porHa ? 'por ha' : 'totales'}, sin IVA</div>
            <div className="iva-tog">
              <button className={`iva-b${porHa ? ' on' : ''}`} onClick={() => setPorHa(true)}>USD/ha</button>
              <button className={`iva-b${!porHa ? ' on' : ''}`} onClick={() => setPorHa(false)}>USD total</button>
            </div>
          </div>
          <table className="c-tbl">
            <thead><tr>
              <th></th>
              {ciclos.map(c => <th key={c.id} style={thR}>{c.lote}<br />{c.cultivo} · {fmt(num(c.ha))} ha</th>)}
              <th style={thR}>Total<br />{fmt(haTotal)} ha prod.</th>
            </tr></thead>
            <tbody>
              {directos.map(k => <Fila key={k} titulo={k} fila={matriz[k]} />)}
              {agro.length > 0 && <Fila titulo="Agroquímicos aplicados" fila={filaTot(agro)} />}
              {agro.map(k => <Fila key={k} titulo={k} fila={matriz[k]} sub />)}
              <Fila titulo="Generales de producción" fila={matriz['Generales']} />
              <Fila titulo="Costo de producción" fila={total} fuerte />
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: '#A08060', lineHeight: 1.7 }}>
          Agroquímicos comprados en facturas {camp}: USD {fmt(compradoAgro)} (informativo: el costo sale de lo descontado en Aplicaciones).<br />
          Cargado en Producción pero fuera del costo (intereses, inversiones, otros): USD {fmt(fuera)}.<br />
          No incluye comercialización, administrativos, mantenimiento, inversiones ni alquiler.
        </div>
      </>}

      {vista === 'costos' && <>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <select aria-label="Estado" style={sel} value={filtro} onChange={e => setFiltro(e.target.value)}>
            <option value="pendientes">Pendientes</option>
            <option value="revisar">A revisar ({cuenta('revisar')})</option>
            <option value="propuesta">Propuestas ({cuenta('propuesta')})</option>
            <option value="sin">Sin clasificar ({cuenta('sin')})</option>
            <option value="confirmada">Confirmadas ({cuenta('confirmada')})</option>
            <option value="todos">Todas</option>
          </select>
          <input className="input" style={{ width: 240 }} placeholder="Buscar producto, proveedor, categoría" value={busca} onChange={e => setBusca(e.target.value)} />
          {canEdit && propuestasVisibles.length > 0 && (
            <button className="btn btn-secondary btn-sm" disabled={guardando}
              onClick={() => { if (window.confirm(`¿Confirmar las ${propuestasVisibles.length} propuestas de esta lista? Las marcadas "A revisar" no se tocan.`)) confirmar(propuestasVisibles) }}>
              Confirmar {propuestasVisibles.length} propuestas de la lista
            </button>
          )}
        </div>
        <div className="c-panel" style={{ overflowX: 'auto' }}>
          <table className="c-tbl">
            <thead><tr><th>Fecha</th><th>Producto / servicio</th><th>A nombre</th><th style={thR}>USD s/IVA</th><th>Categoría</th><th>Destino</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {lista.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', color: '#A08060' }}>No hay facturas en esta lista</td></tr>}
              {lista.map(c => {
                const abierto = edit?.tipo === 'costo' && edit.id === c.id
                const otra = abierto ? mitad(c) : null
                const listo = abierto && edit.categoria && edit.destino && (edit.destino !== 'ciclo' || sumaOk(edit.reparto))
                return (
                  <Fragment key={c.id}>
                    <tr>
                      <td style={{ whiteSpace: 'nowrap' }}>{fFecha(c.fecha)}</td>
                      <td>
                        {c.concepto && c.concepto !== 'Compra' ? c.concepto + ' · ' : ''}{c.producto_servicio || '(sin nombre)'}
                        <div style={{ fontSize: 10, color: '#A08060' }}>{c.proveedor}</div>
                        {c.a?.nota && <div style={{ fontSize: 11, color: '#6B3E22' }}>{c.a.nota}</div>}
                      </td>
                      <td>{c.factura_nombre}</td>
                      <td style={thR}>{fmt(c.usd)}</td>
                      <td>{c.a?.categoria || '—'}</td>
                      <td>{destinoTxt(c)}</td>
                      <td><span className={'cc ' + ESTADO[c.estado].cls}>{ESTADO[c.estado].txt}</span></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {canEdit && c.a?.destino && c.a?.categoria && c.estado !== 'confirmada' && <button className="btn btn-secondary btn-sm" disabled={guardando} onClick={() => confirmar([c.id])}>Confirmar</button>}{' '}
                        {canEdit && <button className="btn btn-secondary btn-sm" disabled={guardando} onClick={() => abierto ? setEdit(null) : abrirCosto(c)}>{abierto ? 'Cerrar' : 'Editar'}</button>}
                      </td>
                    </tr>
                    {abierto && (
                      <tr><td colSpan={8} style={{ background: '#F5F0E4' }}>
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                          <label className="c-fl">Categoría<br />
                            <select style={sel} value={edit.categoria} onChange={e => setEdit(p => ({ ...p, categoria: e.target.value, destino: CATEGORIAS[e.target.value] || p.destino }))}>
                              <option value="">Elegir</option>
                              {Object.keys(CATEGORIAS).map(k => <option key={k}>{k}</option>)}
                            </select>
                          </label>
                          <label className="c-fl">Destino<br />
                            <select style={sel} value={edit.destino} onChange={e => setEdit(p => ({ ...p, destino: e.target.value }))}>
                              <option value="">Elegir</option>
                              {Object.entries(DESTINOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                          </label>
                          {edit.destino && edit.destino !== 'ciclo' && (
                            <label className="c-fl">Campaña<br />
                              <select style={sel} value={edit.campanha} onChange={e => setEdit(p => ({ ...p, campanha: e.target.value }))}>
                                {[...new Set([...campanhas, edit.campanha])].map(k => <option key={k}>{k}</option>)}
                              </select>
                            </label>
                          )}
                        </div>
                        {edit.destino === 'ciclo' && <EditorReparto ciclos={ciclosEdit} valor={edit.reparto} onChange={reparto => setEdit(p => ({ ...p, reparto }))} />}
                        {otra && (
                          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, marginTop: 10 }}>
                            <input type="checkbox" checked={edit.mitad} onChange={e => setEdit(p => ({ ...p, mitad: e.target.checked }))} />
                            Aplicar también a la factura de {otra.factura_nombre} (misma fecha y producto, USD {fmt(otra.usd)})
                          </label>
                        )}
                        <div style={{ marginTop: 10 }}>
                          <button className="btn btn-primary btn-sm" disabled={!listo || guardando} onClick={() => guardarCosto(c)}>{guardando ? 'Guardando...' : 'Guardar y confirmar'}</button>
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </>}

      {vista === 'aplicaciones' && (
        <div className="c-panel" style={{ overflowX: 'auto' }}>
          <table className="c-tbl">
            <thead><tr><th>Fecha</th><th>Lote en la orden</th><th>Tipo</th><th style={thR}>Ha</th><th style={thR}>USD descontados</th><th>Sin precio</th><th>Lote / cultivo que paga</th><th></th></tr></thead>
            <tbody>
              {ordenesCamp.map(o => {
                const abierto = edit?.tipo === 'orden' && edit.id === o.id
                return (
                  <Fragment key={o.id}>
                    <tr>
                      <td style={{ whiteSpace: 'nowrap' }}>{fFecha(o.fecha)}</td>
                      <td>{o.lote}<div style={{ fontSize: 10, color: '#A08060' }}>{o.cultivo_actual}</div></td>
                      <td>{o.tipo_aplicacion}</td>
                      <td style={thR}>{fmt(num(o.superficie_ha))}</td>
                      <td style={thR}>{o.descontado_almacen ? fmt(o.usd) : 'sin descontar'}</td>
                      <td style={{ fontSize: 11, color: o.sinPrecio.length ? '#6B3E22' : '#A08060', maxWidth: 260 }}>{o.sinPrecio.length ? o.sinPrecio.map(x => x.producto).join(', ') : '—'}</td>
                      <td>{o.rep.length ? repTxt(o.rep) : <span className="cc chip-amber">Sin asignar</span>}</td>
                      <td>{canEdit && <button className="btn btn-secondary btn-sm" disabled={guardando} onClick={() => abierto ? setEdit(null) : abrirOrden(o)}>{abierto ? 'Cerrar' : 'Editar'}</button>}</td>
                    </tr>
                    {abierto && (
                      <tr><td colSpan={8} style={{ background: '#F5F0E4' }}>
                        <EditorReparto ciclos={ciclosEdit} valor={edit.reparto} onChange={reparto => setEdit(p => ({ ...p, reparto }))} />
                        <div style={{ marginTop: 10 }}>
                          <button className="btn btn-primary btn-sm" disabled={!sumaOk(edit.reparto) || guardando} onClick={() => guardarOrden(o)}>{guardando ? 'Guardando...' : 'Guardar'}</button>
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
