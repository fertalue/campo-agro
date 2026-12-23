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
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!(await tieneSesion(req))) return sinSesion()

  try {
    const { base64, mediaType } = await req.json()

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
            { type: 'text', text: `Esta es una Carta de Porte Electrónica (CPE) argentina. Extraé los datos y respondé SOLO con JSON válido (sin markdown ni backticks):
{
  "titular": "nombre normalizado del Titular Carta de Porte (ver reglas de normalización abajo)",
  "ncp": "número de CPE completo con guión (ej: 07878-00000025)",
  "ctg": "número de CTG",
  "fecha": "YYYY-MM-DD (convertir de DD/MM/YYYY del documento)",
  "campanha": "campaña en formato XX-XX (ej: 2526 → 25-26)",
  "grano": "Maíz, Soja, Soja semilla, Trigo o Girasol",
  "comprador": "nombre del Remitente Comercial Venta Primaria (sin CUIT)",
  "flete_pagador": "nombre del Flete pagador (sin CUIT)",
  "patente": "dominios separados por guión (ej: ABC123-DEF456)",
  "bruto": número entero kg bruto o null,
  "tara": número entero kg tara o null,
  "neto": número entero kg neto (Peso Neto) o null,
  "transporte": "nombre del chofer o empresa transportista (sin CUIT)"
}

REGLAS CRÍTICAS:
- "titular" = campo "Titular Carta de Porte", NO el remitente ni productor
- "comprador" = campo "Remitente Comercial Venta Primaria" (si el documento no usa ese rótulo exacto, tomar "Remitente Comercial"). NO usar el Destinatario ni el Destino
- "campanha": el campo dice "2526" → escribir "25-26"; "2425" → "24-25"
- Fechas: DD/MM/YYYY del documento → YYYY-MM-DD. El año es siempre 2024, 2025 o 2026
- Sin CUIT, solo el nombre de la empresa o persona
- "patente" = campo Dominios del transporte

NORMALIZACIÓN DE TITULARES (aplicar siempre):
- Si el titular contiene "FERNANDO", "Fernando" o "ROSSI FERNANDO" → escribir exactamente "Fer"
- Si el titular contiene "LEONARDO", "Leonardo", "JUAN LEONARDO" o "ROSSI JUAN" → escribir exactamente "Leo"
- Si el titular contiene "DARIO", "Darío", "ROSSI DARIO" → escribir exactamente "Dari"
- Para cualquier otro titular, usar solo el nombre sin CUIT` }
          ]
        }]
      })
    })

    const data = await resp.json()
    if (!resp.ok) return new Response(JSON.stringify({ error: data }), { status: resp.status, headers: { 'Content-Type': 'application/json' } })
    const soloTexto = { ...data, content: (data.content || []).filter(b => b.type === 'text') }
    return new Response(JSON.stringify(soloTexto), { status: 200, headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
}

export const config = { path: '/api/analizar-carta-porte' }
