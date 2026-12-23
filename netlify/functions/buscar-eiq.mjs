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
    const { producto, marca } = await req.json()

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': Netlify.env.get('VITE_ANTHROPIC_API_KEY'),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 2000,
        messages: [{
          role: 'user',
          content: `What is the EIQ (Environmental Impact Quotient) field value for the pesticide active ingredient "${producto}"${marca ? ' (brand: ' + marca + ')' : ''}? Use the Cornell University EIQ database values (Kovach et al.). Common examples: glyphosate=15.3, 2,4-D=18.4, atrazine=22.0, chlorpyrifos=134.3, lambda-cyhalothrin=37.5, imidacloprid=74.7. If you know the specific value from Cornell's database, return it. If uncertain, return null. Respond ONLY with valid JSON, no extra text: {"eiq": number_or_null, "fuente": "Cornell EIQ database"}`
        }]
      })
    })

    const data = await res.json()
    const txt = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
    const match = txt.match(/\{[\s\S]*?"eiq"[\s\S]*?\}/)
    let result = { eiq: null, fuente: 'No encontrado' }
    if (match) {
      try { result = JSON.parse(match[0]) } catch {}
    }

    return new Response(JSON.stringify(result), {
      headers: {
        'Content-Type': 'application/json',
      }
    })
  } catch (err) {
    return new Response(JSON.stringify({ eiq: null, fuente: 'Error: ' + err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
}

export const config = {
  path: '/api/buscar-eiq'
}
