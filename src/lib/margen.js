import { campanhaDeFecha } from './campanha.js'

const num = v => parseFloat(v) || 0
const norm = c => (c || '').replace('/', '-')
const suma = (l, f) => l.reduce((a, x) => a + f(x), 0)
const usdDe = c => c.concepto === 'NC' ? -Math.abs(num(c.precio_total_sin_iva)) : num(c.precio_total_sin_iva)
export const cultivoDe = grano => /^soja/i.test(grano || '') ? 'Soja' : grano

// Rinde y precio son de cada campaña; el resto se toma de la última campaña que lo tenga
const HEREDA = ['flete_usd_t', 'secado_usd_t', 'secado_extra_usd_t', 'comision_pct', 'alquiler_pct', 'contador_ars', 'dolar', 'viajes_semana', 'km_viaje', 'usd_km', 'amort_anios', 'ganancias_pct']
export function supuestoDe(supuestos, camp, grano, campo) {
  const s = supuestos
    .filter(x => x.grano === grano && x[campo] != null && (x.campanha === camp || (HEREDA.includes(campo) && x.campanha < camp)))
    .sort((a, b) => b.campanha.localeCompare(a.campanha))[0]
  return s ? num(s[campo]) : null
}

function ingresoDeGrano({ grano, ha, camp, contratos, cosechas, viajes, supuestos, estimar }) {
  const sup = c => supuestoDe(supuestos, camp, grano, c)
  const cos = cosechas.filter(c => norm(c.campanha) === camp && c.grano === grano)
  let t = suma(cos, c => num(c.neto_romaneo)) / 1000
  let propias = suma(cos, c => num(c.kg_fer) + num(c.kg_leo)) / 1000
  const alqCargado = cos.some(c => c.kg_alquiler != null)
  const alqPct = (sup('alquiler_pct') || 0) / 100
  const conCosecha = t > 0
  if (!conCosecha) {
    if (!estimar) return null
    t = num(sup('rinde_estimado')) * ha
    if (!t) return null
  }
  if (!propias) propias = t * (1 - alqPct)

  const conPrecio = contratos.filter(c => norm(c.campanha) === camp && c.producto === grano && num(c.precio) && num(c.volumen) && (c.moneda !== 'ARS' || num(c.tipo_cambio)))
  const ton = c => num(c.volumen) * (c.unidad === 'kg' ? 0.001 : c.unidad === 'qq' ? 0.1 : 1)
  const tCon = suma(conPrecio, ton)
  const usdCon = suma(conPrecio, c => ton(c) * num(c.precio) / (c.moneda === 'ARS' ? num(c.tipo_cambio) : 1))
  const pend = sup('precio_pendiente')
  const entregadas = suma(viajes.filter(v => norm(v.campanha) === camp && v.grano === grano), v => num(v.neto_romaneo) || num(v.kg_descargados) || num(v.neto)) / 1000
  const stock = pend ? Math.max(0, conCosecha ? propias - entregadas : t - tCon) : 0
  const precio = tCon + stock > 0 ? (usdCon + stock * num(pend)) / (tCon + stock) : num(pend)
  if (!precio) return null
  return {
    t, precio, alqCargado, alqPct,
    ingreso: t * precio,
    tAlquiler: alqCargado ? suma(cos, c => num(c.kg_alquiler)) / 1000 : null,
    flete: propias * num(sup('flete_usd_t')),
    secado: propias * num(sup('secado_usd_t')),
    secadoExtra: propias * num(sup('secado_extra_usd_t')),
    comision: propias * precio * num(sup('comision_pct')) / 100,
  }
}

export function calcularMargen({ camp, ciclos, matriz, categorias, generales, contratos, cosechas, viajes, estructura, asig, supuestos }) {
  const cultivos = [...new Set(ciclos.map(c => c.cultivo))]
  const haProd = suma(ciclos, c => num(c.ha) * num(c.factor_general))
  const granosCosecha = cosechas.filter(c => norm(c.campanha) === camp).map(c => c.grano)
  const granos = [...new Set([...cultivos, ...granosCosecha])].filter(g => cultivos.includes(cultivoDe(g)))

  // Estructura: por fecha de factura, no por la campaña cargada
  const cat = Object.fromEntries(asig.map(a => [a.costo_id, a.categoria]))
  const est = { admin: 0, mantenimiento: 0, financiero: 0 }
  estructura.forEach(c => {
    if (campanhaDeFecha(c.fecha) !== camp) return
    const k = c.centro_costos === 'Administrativo' || cat[c.id] === 'Administrativo' ? 'admin'
      : c.centro_costos === 'Mantenimiento de infraestructura' || cat[c.id] === 'Mantenimiento' ? 'mantenimiento'
      : cat[c.id] === 'Financiero' ? 'financiero' : null
    if (k) est[k] += usdDe(c)
  })
  const dolar = supuestoDe(supuestos, camp, '*', 'dolar')
  const gral = c => num(supuestoDe(supuestos, camp, '*', c))
  est.contador = dolar ? gral('contador_ars') / dolar : 0
  est.movilidad = gral('viajes_semana') * 52 * gral('km_viaje') * gral('usd_km')

  // Inversiones: la compra entera va a caja; al resultado, una cuota por campaña desde la de la compra
  const anios = gral('amort_anios') || 10
  const inicio = parseInt(camp)
  est.inversion = 0
  est.amortizacion = 0
  estructura.forEach(c => {
    if (!/^Inversiones/.test(c.centro_costos || '') && cat[c.id] !== 'Inversión') return
    const desde = parseInt(campanhaDeFecha(c.fecha))
    if (desde === inicio) est.inversion += usdDe(c)
    if (inicio >= desde && inicio < desde + anios) est.amortizacion += usdDe(c) / anios
  })

  const genPorCat = {}
  generales.forEach(c => { const k = c.a?.categoria || 'Otros generales'; genPorCat[k] = (genPorCat[k] || 0) + c.usd })

  const bruto = cultivos.map(cultivo => {
    const cs = ciclos.filter(c => c.cultivo === cultivo)
    const ha = suma(cs, c => num(c.ha))
    const parte = haProd ? suma(cs, c => num(c.ha) * num(c.factor_general)) / haProd : 0
    const hayCosecha = granosCosecha.some(g => cultivoDe(g) === cultivo)
    const ing = granos.filter(g => cultivoDe(g) === cultivo)
      .map(grano => ingresoDeGrano({ grano, ha, camp, contratos, cosechas, viajes, supuestos, estimar: !hayCosecha && grano === cultivo }))
      .filter(Boolean)
    // Si el alquiler está cargado en kg en alguna cosecha del cultivo, ya cubre todo el cultivo
    const cargado = ing.some(i => i.alqCargado)
    const directos = categorias.map(nombre => ({ nombre, usd: suma(cs, c => matriz[nombre]?.[c.id] || 0) }))
    const gen = Object.entries(genPorCat).map(([nombre, usd]) => ({ nombre, usd: usd * parte })).sort((a, b) => b.usd - a.usd)
    return {
      cultivo, ha, haPond: suma(cs, c => num(c.ha) * num(c.factor_general)),
      ingreso: ing.length ? suma(ing, i => i.ingreso) : null, t: suma(ing, i => i.t),
      alquiler: suma(ing, i => (cargado ? num(i.tAlquiler) : i.t * i.alqPct) * i.precio),
      flete: suma(ing, i => i.flete), secado: suma(ing, i => i.secado), secadoExtra: suma(ing, i => i.secadoExtra), comision: suma(ing, i => i.comision),
      directos, gen,
      ...Object.fromEntries(Object.entries(est).map(([k, v]) => [k, v * parte])),
    }
  })

  const armar = (l, ha) => {
    const s = f => suma(l, f) / (ha || 1)
    const unir = campo => {
      const m = {}
      l.forEach(b => b[campo].forEach(x => { m[x.nombre] = (m[x.nombre] || 0) + x.usd / (ha || 1) }))
      return Object.entries(m).map(([nombre, usd]) => ({ nombre, usd }))
    }
    const gen = unir('gen')
    const detalle = [...unir('directos'), { nombre: 'Generales', usd: suma(gen, x => x.usd), hijos: gen }]
    const con = l.length > 0 && l.every(b => b.ingreso != null)
    const t = suma(l, b => b.t)
    const antes = suma(l, b => num(b.ingreso) - b.alquiler - b.flete - b.secado - b.secadoExtra - b.comision
      - b.admin - b.mantenimiento - b.financiero - b.contador - b.movilidad - b.amortizacion) / (ha || 1) - suma(detalle, x => x.usd)
    return {
      gananciasPct: gral('ganancias_pct'), ganancias: con ? Math.max(0, antes) * gral('ganancias_pct') / 100 : 0,
      movilidad: s(b => b.movilidad), amortizacion: s(b => b.amortizacion), inversion: s(b => b.inversion),
      ha, detalle, produccion: suma(detalle, x => x.usd),
      ingreso: con ? s(b => b.ingreso) : null,
      rinde: con && l.length === 1 ? t / ha : null,
      precio: con && l.length === 1 ? l[0].ingreso / t : null,
      alquiler: s(b => b.alquiler), flete: s(b => b.flete), secado: s(b => b.secado), secadoExtra: s(b => b.secadoExtra), comision: s(b => b.comision),
      admin: s(b => b.admin), mantenimiento: s(b => b.mantenimiento), financiero: s(b => b.financiero), contador: s(b => b.contador),
    }
  }
  return {
    cultivos, granos, faltan: bruto.filter(b => b.ingreso == null).map(b => b.cultivo),
    porCultivo: { Total: armar(bruto, haProd), ...Object.fromEntries(bruto.map(b => [b.cultivo, armar([b], b.ha)])) },
  }
}
