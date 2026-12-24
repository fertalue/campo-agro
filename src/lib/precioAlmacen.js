// Precio de lo que sale del almacén: sale primero lo comprado primero (FIFO).
// Una entrada sin precio nunca cuenta como cero: toma el precio conocido más cercano (la compra anterior o, si no hay, la siguiente).
const FACTOR = { g: 0.001, gr: 0.001, kg: 1, tn: 1000, mg: 0.000001, cc: 0.001, ml: 0.001, cm3: 0.001, l: 1, lt: 1, unidad: 1 }
const factor = u => FACTOR[(u || '').toString().trim().toLowerCase()] || 1
const num = v => parseFloat(v) || 0
const esEntrada = m => m.tipo === 'compra' || m.tipo === 'stock_inicial'
const ORDEN = { stock_inicial: 0, compra: 1, ajuste: 2, salida_aplicacion: 3 }

// Devuelve { precio, estimado }: precio por `unidad` (null si no hay ningún precio cargado)
// y estimado = true si parte de la cantidad no tenía precio de compra propio.
export function precioSalida({ producto, cantidad, unidad, fecha, movs, aplicacionId }) {
  const clave = (producto || '').trim().toLowerCase()
  const propios = movs
    .filter(m => (m.producto || '').trim().toLowerCase() === clave && !(aplicacionId && m.aplicacion_id === aplicacionId))
    .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || ORDEN[a.tipo] - ORDEN[b.tipo])

  const conPrecio = propios.filter(m => esEntrada(m) && num(m.precio_unitario) > 0)
  if (!conPrecio.length) return { precio: null, estimado: false }
  const base = m => num(m.precio_unitario) / factor(m.unidad)
  const cercano = f => base([...conPrecio].reverse().find(m => (m.fecha || '') <= (f || '')) || conPrecio[0])

  const lotes = []
  const sacar = q => {
    const partes = []
    while (q > 1e-9 && lotes.length) {
      const usa = Math.min(q, lotes[0].q)
      partes.push({ q: usa, precio: lotes[0].precio, estimado: lotes[0].estimado })
      lotes[0].q -= usa
      q -= usa
      if (lotes[0].q <= 1e-9) lotes.shift()
    }
    return { partes, falta: q > 1e-9 ? q : 0 }
  }
  // Las entradas cuentan todas, aunque se hayan cargado con fecha posterior al uso
  const entradas = propios.filter(m => esEntrada(m) || (m.tipo === 'ajuste' && num(m.cantidad) > 0))
  entradas.forEach(m => {
    const tiene = esEntrada(m) && num(m.precio_unitario) > 0
    lotes.push({ q: Math.abs(num(m.cantidad)) * factor(m.unidad), precio: tiene ? base(m) : cercano(m.fecha), estimado: !tiene })
  })
  propios
    .filter(m => (m.tipo === 'salida_aplicacion' || (m.tipo === 'ajuste' && num(m.cantidad) < 0)) && (!fecha || (m.fecha || '') <= fecha))
    .forEach(m => sacar(Math.abs(num(m.cantidad)) * factor(m.unidad)))

  const total = num(cantidad) * factor(unidad)
  if (!(total > 0)) return { precio: cercano(fecha) * factor(unidad), estimado: false }
  const { partes, falta } = sacar(total)
  const usd = partes.reduce((s, p) => s + p.q * p.precio, 0) + falta * base(conPrecio[conPrecio.length - 1])
  return { precio: usd / total * factor(unidad), estimado: falta > 0 || partes.some(p => p.estimado) }
}
