import { campanhaDeFecha } from './campanha.js'

const num = v => parseFloat(v) || 0
const norm = c => (c || '').replace('/', '-')
const suma = (l, f) => l.reduce((a, x) => a + f(x), 0)
const usdDe = c => c.concepto === 'NC' ? -Math.abs(num(c.precio_total_sin_iva)) : num(c.precio_total_sin_iva)
export const cultivoDe = grano => /^soja/i.test(grano || '') ? 'Soja' : grano
export const campanhaSiguiente = c => {
  const n = parseInt(c), dos = x => String(x % 100).padStart(2, '0')
  return `${dos(n + 1)}-${dos(n + 2)}`
}

// El precio es de cada campaña; el resto se toma de la última campaña que lo tenga
const HEREDA = ['flete_usd_t', 'secado_usd_t', 'secado_extra_usd_t', 'comision_pct', 'alquiler_pct', 'contador_ars', 'dolar', 'viajes_semana', 'km_viaje', 'usd_km', 'amort_anios', 'ganancias_pct']
export function supuestoDe(supuestos, camp, grano, campo) {
  const s = supuestos
    .filter(x => x.grano === grano && x[campo] != null && (x.campanha === camp || (HEREDA.includes(campo) && x.campanha < camp)))
    .sort((a, b) => b.campanha.localeCompare(a.campanha))[0]
  return s ? num(s[campo]) : null
}

// Toneladas de cada lote por grano: { [cicloId]: { [grano]: { t, alq, propias } } }
// Mientras la cosecha no esté terminada, lo que falta hasta el rinde esperado se completa con la estimación.
function toneladasPorLote({ cs, cultivo, cosechas, alqPct }) {
  const out = Object.fromEntries(cs.map(c => [c.id, {}]))
  const sumar = (id, g, t, alq, propias) => {
    const x = out[id][g] = out[id][g] || { t: 0, alq: 0, propias: 0 }
    x.t += t; x.alq += alq; x.propias += propias
  }
  const filas = cosechas.filter(r => cultivoDe(r.grano) === cultivo && num(r.neto_romaneo) > 0)
  // Si el alquiler está cargado en kg en alguna cosecha del cultivo, ya cubre todo el cultivo
  const alqCargado = filas.some(r => r.kg_alquiler != null)
  const ha = suma(cs, c => num(c.ha))
  filas.forEach(r => {
    const t = num(r.neto_romaneo) / 1000
    const alq = alqCargado ? num(r.kg_alquiler) / 1000 : t * alqPct
    const propias = (num(r.kg_fer) + num(r.kg_leo)) / 1000 || t - alq
    const dest = cs.filter(c => c.id === r.ciclo_id)
    ;(dest.length ? dest : cs).forEach(c => {
      const p = dest.length ? 1 : num(c.ha) / ha
      sumar(c.id, r.grano, t * p, alq * p, propias * p)
    })
  })
  cs.forEach(c => {
    if (c.cosecha_terminada) return
    const falta = num(c.rinde_estimado) * num(c.ha) - suma(Object.values(out[c.id]), x => x.t)
    if (falta > 0) sumar(c.id, cultivo, falta, falta * alqPct, falta * (1 - alqPct))
  })
  return out
}

// Precio de lo propio: contratos (sin las toneladas de alquiler) y, para lo que falta vender, el precio esperado
function precioPropio({ grano, camp, contratos, viajes, supuestos, vendibles, terminada }) {
  const conPrecio = contratos.filter(c => norm(c.campanha) === camp && c.producto === grano && num(c.precio) && num(c.volumen) && (c.moneda !== 'ARS' || num(c.tipo_cambio)))
  const ton = c => Math.max(0, num(c.volumen) * (c.unidad === 'kg' ? 0.001 : c.unidad === 'qq' ? 0.1 : 1) - num(c.t_alquiler))
  const tCon = suma(conPrecio, ton)
  const usdCon = suma(conPrecio, c => ton(c) * (num(c.precio) / (c.moneda === 'ARS' ? num(c.tipo_cambio) : 1) + num(c.ajuste_usd_t)))
  const pend = num(supuestoDe(supuestos, camp, grano, 'precio_pendiente'))
  const entregadas = suma(viajes.filter(v => norm(v.campanha) === camp && v.grano === grano), v => num(v.neto_romaneo) || num(v.kg_descargados) || num(v.neto)) / 1000
  const stock = pend ? Math.max(0, vendibles - (terminada ? entregadas : tCon)) : 0
  return { precio: tCon + stock > 0 ? (usdCon + stock * pend) / (tCon + stock) : pend, sinVender: stock, precioSinVender: pend }
}

const ESTRUCTURA = { admin: 'Administración', mantenimiento: 'Mantenimiento', financiero: 'Financieros' }

export function calcularMargen({ camp, ciclos, matriz, categorias, generales, contratos, cosechas, viajes, estructura, asig, supuestos, presupuesto = [], proyectar = true }) {
  const cultivos = [...new Set(ciclos.map(c => c.cultivo))]
  const haProd = suma(ciclos, c => num(c.ha) * num(c.factor_general))
  const deCamp = cosechas.filter(c => norm(c.campanha) === camp)
  const granos = [...new Set([...cultivos, ...deCamp.map(c => c.grano)])].filter(g => cultivos.includes(cultivoDe(g)))
  const gral = c => num(supuestoDe(supuestos, camp, '*', c))
  const presup = (g, k) => proyectar ? num(presupuesto.find(p => p.campanha === camp && p.grano === g && p.categoria === k)?.usd_ha) : 0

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
  const faltaEst = Object.fromEntries(Object.entries(ESTRUCTURA).map(([k, n]) => [k, Math.max(0, presup('*', n) * haProd - est[k])]))
  est.contador = gral('dolar') ? gral('contador_ars') / gral('dolar') : 0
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
  const faltaGen = Math.max(0, presup('*', 'Generales') * haProd - suma(Object.values(genPorCat), v => v))
  if (faltaGen) genPorCat['Falta según presupuesto'] = faltaGen

  const sinVender = []
  // Cada lote por separado; los cultivos y el total son sumas de lotes
  const lotes = cultivos.flatMap(cultivo => {
    const cs = ciclos.filter(c => c.cultivo === cultivo)
    const ha = suma(cs, c => num(c.ha))
    const ton = toneladasPorLote({ cs, cultivo, cosechas: deCamp, alqPct: num(supuestoDe(supuestos, camp, cultivo, 'alquiler_pct')) / 100 })
    const terminada = cs.every(c => c.cosecha_terminada)
    const porGrano = {}
    granos.filter(g => cultivoDe(g) === cultivo).forEach(g => {
      const propias = suma(cs, c => ton[c.id][g]?.propias || 0)
      if (!suma(cs, c => ton[c.id][g]?.t || 0)) return
      // Lo guardado como semilla para la campaña siguiente no se vende: no paga flete, secado ni comisión
      const semilla = g === cultivo ? num(supuestos.find(s => s.campanha === campanhaSiguiente(camp) && s.grano === g)?.semilla_propia_t) : 0
      const vendibles = Math.max(0, propias - semilla)
      const p = precioPropio({ grano: g, camp, contratos, viajes, supuestos, vendibles, terminada })
      if (terminada && p.sinVender > 0) sinVender.push({ grano: g, t: p.sinVender, precio: p.precioSinVender })
      porGrano[g] = {
        precio: p.precio,
        vende: propias ? vendibles / propias : 0, s: c => num(supuestoDe(supuestos, camp, g, c)),
      }
    })
    const faltaDir = Object.fromEntries(categorias.map(n => [n, Math.max(0, presup(cultivo, n) * ha - suma(cs, c => matriz[n]?.[c.id] || 0))]))
    return cs.map(c => {
      const filas = Object.entries(ton[c.id]).map(([g, x]) => ({ ...x, ...porGrano[g] }))
      const parte = haProd ? num(c.ha) * num(c.factor_general) / haProd : 0
      const hay = filas.length > 0 && filas.every(f => f.precio > 0)
      const com = campo => suma(filas, f => f.propias * f.vende * f.s(campo))
      return {
        id: c.id, cultivo, nombre: `${c.lote} · ${cultivo}`, ha: num(c.ha),
        ingreso: hay ? suma(filas, f => f.t * f.precio) : null, t: suma(filas, f => f.t),
        alquiler: hay ? suma(filas, f => f.alq * f.precio) : 0,
        flete: com('flete_usd_t'), secado: com('secado_usd_t'), secadoExtra: com('secado_extra_usd_t'),
        comision: hay ? suma(filas, f => f.propias * f.vende * f.precio * f.s('comision_pct') / 100) : 0,
        directos: categorias.map(nombre => {
          const falta = faltaDir[nombre] * num(c.ha) / ha
          return { nombre, usd: (matriz[nombre]?.[c.id] || 0) + falta, falta }
        }),
        gen: Object.entries(genPorCat).map(([nombre, usd]) => ({ nombre, usd: usd * parte, falta: nombre === 'Falta según presupuesto' ? usd * parte : 0 })),
        ...Object.fromEntries(Object.entries(est).map(([k, v]) => [k, (v + (faltaEst[k] || 0)) * parte])),
        faltaEst: Object.fromEntries(Object.entries(faltaEst).map(([k, v]) => [k, v * parte])),
      }
    })
  })

  const armar = (l, ha) => {
    const s = f => suma(l, f) / (ha || 1)
    const unir = campo => {
      const m = {}
      l.forEach(b => b[campo].forEach(x => {
        const y = m[x.nombre] = m[x.nombre] || { nombre: x.nombre, usd: 0, falta: 0 }
        y.usd += x.usd / (ha || 1); y.falta += x.falta / (ha || 1)
      }))
      return Object.values(m)
    }
    const gen = unir('gen').sort((a, b) => b.usd - a.usd)
    const detalle = [...unir('directos'), { nombre: 'Generales', usd: suma(gen, x => x.usd), falta: suma(gen, x => x.falta), hijos: gen }]
    const produccion = suma(detalle, x => x.usd)
    const con = l.length > 0 && l.every(b => b.ingreso != null)
    const campos = ['alquiler', 'flete', 'secado', 'secadoExtra', 'comision', 'admin', 'mantenimiento', 'financiero', 'contador', 'movilidad', 'amortizacion', 'inversion']
    const r = Object.fromEntries(campos.map(k => [k, s(b => b[k])]))
    const ingreso = con ? s(b => b.ingreso) : null
    const estr = r.admin + r.mantenimiento + r.financiero + r.contador + r.movilidad
    const deVenta = r.alquiler + r.flete + r.secado + r.secadoExtra + r.comision
    const antes = num(ingreso) - deVenta - produccion - estr - r.amortizacion
    const unCultivo = con && new Set(l.map(b => b.cultivo)).size === 1
    const t = s(b => b.t)
    // Rinde con el que el margen neto da cero: costos fijos sobre lo que deja limpio cada tonelada
    const porTonelada = unCultivo && t ? (ingreso - deVenta) / t : 0
    return {
      ...r, ha, detalle, produccion, ingreso,
      falta: Object.fromEntries([['prod', suma(detalle, x => x.falta)], ...Object.keys(faltaEst).map(k => [k, s(b => b.faltaEst[k])])]),
      gananciasPct: gral('ganancias_pct'), ganancias: con ? Math.max(0, antes) * gral('ganancias_pct') / 100 : 0,
      rinde: unCultivo ? t : null, precio: unCultivo && t ? ingreso / t : null,
      indiferencia: porTonelada > 0 ? (produccion + estr) / porTonelada : null,
    }
  }
  const grupos = Object.fromEntries(cultivos.map(c => [c, lotes.filter(b => b.cultivo === c)]))
  return {
    cultivos, granos, sinVender, lotes: lotes.map(b => b.nombre),
    faltan: cultivos.filter(c => grupos[c].some(b => b.ingreso == null)),
    hayPresupuesto: presupuesto.some(p => p.campanha === camp && num(p.usd_ha) > 0),
    grupo: {
      Total: armar(lotes, haProd),
      ...Object.fromEntries(cultivos.map(c => [c, armar(grupos[c], suma(grupos[c], b => b.ha))])),
      ...Object.fromEntries(lotes.map(b => [b.nombre, armar([b], b.ha)])),
    },
  }
}
