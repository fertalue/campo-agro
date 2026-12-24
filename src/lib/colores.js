// Cada cultivo tiene su color, siempre el mismo: plano, gráficos, tablas y reportes
export const CULTIVO = {
  Trigo: { color: '#E3B23C', sobreVerde: '#F2CF63', tinta: '#26251C', en: 'el trigo' },
  Soja: { color: '#3F7A34', sobreVerde: '#8CC270', tinta: '#FFFFFF', en: 'la soja' },
  'Maíz': { color: '#C8641A', sobreVerde: '#E98A2E', tinta: '#FFFFFF', en: 'el maíz' },
}
const OTRO = { color: '#6B6450', sobreVerde: '#BFB595', tinta: '#FFFFFF' }
export const cultivoInfo = c => CULTIVO[c] || { ...OTRO, en: (c || '').toLowerCase() }
export const mayuscula = t => t ? t[0].toUpperCase() + t.slice(1) : ''
export const fmtNum = (n, d = 0) => n == null || !isFinite(n) ? '—' : (Math.abs(n) < 0.5 && !d ? 0 : n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d })
