// Solo usuarios con sesión de la app: valida el token contra Supabase (la clave anon es pública)
const SUPABASE_URL = 'https://bfzngmxlucgdqhjzatqr.supabase.co'
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmem5nbXhsdWNnZHFoanphdHFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQwMTA4MDksImV4cCI6MjA4OTU4NjgwOX0.g9XZxhoBQFDxreOCnGyxTgxCZKgi8hcn6yH1ZWDaCYA'

async function tieneSesion(req) {
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer \S+$/i.test(auth)) return false
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON, Authorization: auth } })
    if (!r.ok) return false
    const usuario = await r.json()
    return Boolean(usuario?.id)
  } catch {
    return false
  }
}

const sinSesion = () => new Response(
  JSON.stringify({ error: 'Iniciá sesión para usar esta función', eiq: null, fuente: 'Sin sesión' }),
  { status: 401, headers: { 'Content-Type': 'application/json' } }
)
export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }
  if (!(await tieneSesion(req))) return sinSesion()

  try {
    const { base64, mediaType } = await req.json()

    // PDFs se envían como "document", imágenes como "image"
    const isPDF = mediaType === 'application/pdf'
    const contentBlock = isPDF
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
      : { type: 'image',    source: { type: 'base64', media_type: mediaType,          data: base64 } }

    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.VITE_ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 4000,
        messages: [{
          role: 'user',
          content: [
            contentBlock,
            { type: 'text', text: `Analizá esta factura argentina y respondé SOLO con JSON válido (sin markdown), con estos campos exactos:
{
  "proveedor": "nombre del proveedor",
  "fecha": "YYYY-MM-DD",
  "factura_numero": "número de factura o tique",
  "producto_servicio": "descripción del producto o servicio principal",
  "precio_unitario": número o null,
  "cantidad": número o null,
  "moneda": "ARS" o "USD oficial",
  "iva_pct": 0 o 0.105 o 0.21,
  "iva_incluido": true o false,
  "monto_total_factura": número total de la factura sin puntos de miles (ej: 315866.18),
  "iva_total": número total del IVA o null,
  "otros_impuestos_total": número de otros impuestos o null,
  "tiene_items_no_campo": true o false,
  "comentarios": "observación breve si hay algo relevante" o null
}

REGLAS CRÍTICAS:
- Las facturas son de Argentina, el año SIEMPRE es 2024, 2025 o 2026. NUNCA uses 2020, 2021, 2022, 2023.
- El formato de fecha en facturas argentinas es DD/MM/YYYY. Ejemplo: "09/04/2026" → fecha: "2026-04-09".
- Si ves "09/04/26" o "09/04/2026", la fecha es 2026-04-09, NO 2020-04-09.
- Los números en Argentina usan punto como separador de miles y coma para decimales. Ejemplo: "315.866,18" → 315866.18.
- Si hay múltiples productos (ej: combustible), en producto_servicio escribí el primero o el más importante.
- monto_total_factura es el TOTAL final de la factura (lo que se paga).
- otros_impuestos_total es la SUMA de todo lo que no es neto ni IVA: ITC / impuesto a los combustibles, impuesto al dióxido de carbono, impuestos internos, tasas y percepciones. Usá los importes totales en pesos, no los valores por litro. Nunca los pongas como producto.
- Si la factura discrimina IVA, precio_unitario es el precio NETO por unidad (sin IVA, ITC ni otros impuestos) e iva_incluido es false. En tickets de surtidor el precio por litro suele incluir todo: en ese caso calculá precio_unitario = neto gravado / cantidad.
- Verificá que neto + iva_total + otros_impuestos_total = monto_total_factura. Si no cierra, aclaralo en comentarios.` }
          ]
        }]
      })
    })

    const data = await resp.json()
    if (!resp.ok) {
      return new Response(JSON.stringify({ error: data }), { status: resp.status, headers: { 'Content-Type': 'application/json' } })
    }

    const soloTexto = { ...data, content: (data.content || []).filter(b => b.type === 'text') }
    return new Response(JSON.stringify(soloTexto), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
}

export const config = { path: '/api/analizar-factura' }
