import { supabase } from './supabase'

// Categoría -> destino por defecto
export const CATEGORIAS = {
  'Semilla': 'ciclo', 'Curasemilla / inoculante': 'ciclo', 'Fertilizante': 'ciclo',
  'Preparación del suelo': 'ciclo', 'Siembra': 'ciclo', 'Pulverización': 'ciclo', 'Cosecha': 'ciclo',
  'Herbicida': 'almacen', 'Insecticida': 'almacen', 'Fungicida': 'almacen', 'Coadyuvante': 'almacen', 'Biológico': 'almacen',
  'Combustible': 'general', 'Asesoramiento': 'general', 'Análisis': 'general', 'Silobolsa': 'general',
  'Maquinaria y repuestos': 'general', 'Otros generales': 'general',
  'Financiero': 'fuera', 'Inversión': 'fuera', 'Administrativo': 'fuera', 'Mantenimiento': 'fuera',
}
export const DESTINOS = {
  ciclo: 'Lote / cultivo',
  general: 'General de producción (por ha)',
  almacen: 'Almacén (cuenta al aplicarse)',
  fuera: 'Fuera del costo de producción',
}
// 'Semilla propia' no sale de una factura: son toneladas guardadas de la cosecha anterior, a precio de grano (Supuestos)
export const DIRECTOS = Object.keys(CATEGORIAS).filter(k => CATEGORIAS[k] === 'ciclo').flatMap(k => k === 'Semilla' ? [k, 'Semilla propia'] : [k])
export const AGRO = ['Herbicida', 'Insecticida', 'Fungicida', 'Coadyuvante', 'Biológico', 'Otros agroquímicos']
export const CATEGORIAS_MARGEN = [...DIRECTOS.filter(k => k !== 'Cosecha'), ...AGRO, 'Cosecha', 'Sin categoría']

export const num = v => parseFloat(v) || 0
export const fmt = (n, d = 0) => n ? n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—'
export const fFecha = f => f ? f.split('-').reverse().join('/') : ''
export const normCamp = c => (c || '').replace('/', '-')
// Las notas de crédito siempre restan, aunque se hayan cargado en positivo
export const usdDe = c => c.concepto === 'NC' ? -Math.abs(num(c.precio_total_sin_iva)) : num(c.precio_total_sin_iva)

export function tipoAgro(producto) {
  const p = (producto || '').toUpperCase()
  if (/TIAMETOX|CLORANTRAN|ABAMEC|LAMBDA|DELTAMET|LUFENUR|PROFENO/.test(p)) return 'Insecticida'
  if (/AZOXI|CIPROCON|TEBUCON/.test(p)) return 'Fungicida'
  if (/COADYUV|ACEITE|SULFATO DE AMONIO/.test(p)) return 'Coadyuvante'
  if (/NITROBAC/.test(p)) return 'Biológico'
  if (/2,4|GLIFO|CLETOD|PINOXAD|DICAMBA|ATRAZ|SULFENTR|DICLOSUL|FLUMIO|PIROXA|IMAZ|NICOSUL|METSULF|PARAQ|PICOL|BICICLO|SAFLU|TOPRAM/.test(p)) return 'Herbicida'
  return 'Otros agroquímicos'
}

// Supabase devuelve hasta 1000 filas por consulta: se pide por páginas
export async function traerTodo(armar) {
  const out = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}


export async function cargarCostos() {
  const [costos, ciclos, asig, reparto, ordenes, movs, supuestos] = await Promise.all([
    traerTodo(() => supabase.from('costos').select('id,fecha,campanha,concepto,producto_servicio,proveedor,factura_nombre,factura_numero,cantidad,unidad,precio_total_sin_iva,comentarios').eq('centro_costos', 'Producción').order('fecha').order('id')),
    traerTodo(() => supabase.from('ciclos').select('*').order('campanha', { ascending: false }).order('orden').order('id')),
    traerTodo(() => supabase.from('costos_asignacion').select('*').order('costo_id')),
    traerTodo(() => supabase.from('asignacion_ciclos').select('*').order('id')),
    traerTodo(() => supabase.from('ordenes_agroquimicos').select('id,fecha,lote,superficie_ha,tipo_aplicacion,cultivo_actual,catalogo_lotes,descontado_almacen').order('fecha').order('id')),
    traerTodo(() => supabase.from('almacen_movimientos').select('id,aplicacion_id,producto,marca,cantidad,unidad,precio_total').eq('tipo', 'salida_aplicacion').order('id')),
    traerTodo(() => supabase.from('margen_supuestos').select('campanha,grano,semilla_propia_t,semilla_propia_usd_t').order('campanha').order('grano')),
  ])
  return { costos, ciclos, asig, reparto, ordenes, movs, supuestos }
}

// Todo lo que necesita el margen además de los costos
export async function cargarMargen() {
  const [contratos, cosechas, viajes, estructura, asig, supuestos, presupuesto] = await Promise.all([
    traerTodo(() => supabase.from('contratos').select('id,campanha,producto,volumen,unidad,precio,moneda,tipo_cambio,t_alquiler,ajuste_usd_t').order('id')),
    traerTodo(() => supabase.from('granos_cosecha').select('id,campanha,grano,neto_romaneo,kg_alquiler,kg_fer,kg_leo,ciclo_id').order('id')),
    traerTodo(() => supabase.from('granos_viajes').select('id,campanha,grano,tipo,neto_romaneo,kg_descargados,neto').eq('tipo', 'Venta').order('id')),
    traerTodo(() => supabase.from('costos').select('id,fecha,centro_costos,concepto,precio_total_sin_iva').in('centro_costos', ['Administrativo', 'Mantenimiento de infraestructura', 'Producción', 'Inversiones / infraestructura']).order('id')),
    traerTodo(() => supabase.from('costos_asignacion').select('costo_id,categoria,destino').eq('destino', 'fuera').order('costo_id')),
    traerTodo(() => supabase.from('margen_supuestos').select('*').order('campanha').order('grano')),
    traerTodo(() => supabase.from('presupuesto_costos').select('*').order('campanha').order('grano').order('categoria')),
  ])
  return { contratos, cosechas, viajes, estructura, asig, supuestos, presupuesto }
}

// Une cada factura y cada aplicación con el cultivo que la paga
export function prepararCostos(d) {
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
}

export function costosDeCampanha(d, m, camp) {
  const ciclos = d.ciclos.filter(c => c.campanha === camp)
  const esDeCamp = rep => rep.some(r => m.cicloPor[r.ciclo_id]?.campanha === camp)
  const costosCamp = m.costos.filter(c => c.a?.destino === 'ciclo' && c.rep.length ? esDeCamp(c.rep) : c.camp === camp)
  // Una orden sin asignar cuenta solo si es posterior a la primera del ciclo (las previas son de campañas sin ciclos)
  const inicioCamp = m.ordenes.find(o => esDeCamp(o.rep))?.fecha || ''
  const ordenesCamp = m.ordenes.filter(o => o.rep.length ? esDeCamp(o.rep) : o.catalogo_lotes === camp && o.fecha >= inicioCamp)

  // Matriz categoría x ciclo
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
  return { ciclos, costosCamp, ordenesCamp, matriz, generales }
}
