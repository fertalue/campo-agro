// Catálogos de lotes por campaña (GeoJSON WGS84, exportados de QGIS: Campo 3 esquinas/GIS/Lotes.shp)
// Cada orden guarda en `catalogo_lotes` con qué catálogo se interpreta su texto de lote.
import lotes2526 from './lotes_25_26.json'
import lotes2627 from './lotes_26_27.json'

export const CATALOGO_ACTUAL = '26-27'

export const CATALOGOS = {
  '25-26': lotes2526,
  '26-27': lotes2627,
}

export function catalogoLotes(cat) {
  return CATALOGOS[cat] || CATALOGOS[CATALOGO_ACTUAL]
}

// Lista simple { id, nombre, area_ha } para selectores
export function listaLotes(cat) {
  return catalogoLotes(cat).features.map(f => ({ ...f.properties }))
}

// IDs mencionados en el texto libre del lote. Sin coincidencias -> []
export function idsEnTexto(txt, cat = CATALOGO_ACTUAL) {
  const t = (txt || '').toLowerCase()
  const validos = new Set(catalogoLotes(cat).features.map(f => f.properties.id))
  const ids = new Set()
  for (const m of t.matchAll(/lote\s*(\d+)\b/g)) ids.add(parseInt(m[1]))
  const inicio = t.match(/^\s*(\d+)\b(?!\s*esquinas)/)
  if (inicio) ids.add(parseInt(inicio[1]))
  if (cat === '25-26') {
    // Alias usados en la campaña 25-26
    // Casco grande = lote 1 + parte del 2; Casco chico = resto del 2; 3 Esquinas = lote 3
    if (t.includes('casco grande')) { ids.add(1); ids.add(2) }
    if (t.includes('casco chico')) ids.add(2)
    if (t.includes('esquinas')) ids.add(3)
  }
  return [...ids].filter(id => validos.has(id)).sort((a, b) => a - b)
}
