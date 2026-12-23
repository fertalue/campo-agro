// La campaña cambia el 1 de julio: del 1/7/2026 al 30/6/2027 es la 26-27.
// Recibe la fecha como 'YYYY-MM-DD' (sin Date, para que no la corra la zona horaria).
export function campanhaDeFecha(fecha) {
  const m = /^(\d{4})-(\d{2})/.exec(fecha || '')
  if (!m) return null
  const inicio = parseInt(m[2]) >= 7 ? parseInt(m[1]) : parseInt(m[1]) - 1
  const dos = n => String(n % 100).padStart(2, '0')
  return `${dos(inicio)}-${dos(inicio + 1)}`
}
