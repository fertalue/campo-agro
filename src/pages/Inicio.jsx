import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import Plano, { lotesDe } from '../components/Plano'
import { calcularMargen } from '../lib/margen'
import { cargarCostos, cargarMargen, prepararCostos, costosDeCampanha, CATEGORIAS_MARGEN } from '../lib/costosCultivo'
import { campanhaDeFecha } from '../lib/campanha'
import { fmtNum, mayuscula } from '../lib/colores'

const num = v => parseFloat(v) || 0
const hoyISO = () => new Date().toLocaleDateString('sv-SE')   // AAAA-MM-DD en hora local
const anterior = c => { const n = parseInt(c), dos = x => String((x + 100) % 100).padStart(2, '0'); return `${dos(n - 1)}-${dos(n)}` }
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const corta = f => `${+f.slice(8, 10)} ${MESES[+f.slice(5, 7) - 1].toLowerCase()}`
const titulo = { fontFamily: 'var(--titulo)', fontWeight: 600, lineHeight: 1 }

// Lo último calculado, para que volver a Inicio sea inmediato. Es de cada usuario.
let guardado = { usuario: null }

async function datosMargen(camp) {
  const [dc, dm] = await Promise.all([cargarCostos(), cargarMargen()])
  const m = prepararCostos(dc)
  const calcular = c => {
    const x = costosDeCampanha(dc, m, c)
    return x.ciclos.length ? { ...x, r: calcularMargen({ ...dm, camp: c, ciclos: x.ciclos, matriz: x.matriz, categorias: CATEGORIAS_MARGEN, generales: x.generales }) } : null
  }
  const act = calcular(camp), ant = calcular(anterior(camp))
  const pend = x => x ? x.costosCamp.filter(c => c.estado !== 'confirmada').length : 0
  const resolver = []
  ;[[anterior(camp), ant], [camp, act]].forEach(([c, x]) => { if (pend(x)) resolver.push({ n: fmtNum(pend(x)), txt: `facturas de producción ${c} sin confirmar`, ir: ['costos', `facturas:${c}`] }) })
  ;(ant?.r.sinVender || []).filter(s => s.t > 20).forEach(s => resolver.push({ n: `${fmtNum(Math.round(s.t / 10) * 10)} t`, txt: `de ${s.grano.toLowerCase()} ${anterior(camp)} sin vender`, ir: ['ventas', 'contratos'] }))
  const sinPrecio = act ? act.ordenesCamp.flatMap(o => o.sinPrecio).length : 0
  if (sinPrecio) resolver.push({ n: sinPrecio, txt: `productos aplicados en la ${camp} sin precio`, ir: ['almacen'] })
  return { act: act && { ciclos: act.ciclos, r: act.r }, resolver }
}

function resumenLluvias(filas, hoy) {
  const camp = campanhaDeFecha(hoy), haceUnAnio = `${+hoy.slice(0, 4) - 1}${hoy.slice(4)}`
  // Lo medido por separado en cada campo se promedia
  const mm = f => num(f.mm) * (f.campo === 'casco' || f.campo === 'tres esquinas' ? 0.5 : 1)
  const suma = l => l.reduce((a, f) => a + mm(f), 0)
  const deCamp = filas.filter(f => campanhaDeFecha(f.fecha) === camp && f.fecha <= hoy)
  const meses = []
  for (let i = 0, y = +hoy.slice(0, 4) - (+hoy.slice(5, 7) >= 7 ? 0 : 1), m = 7; i < 12; i++) {
    const clave = `${y}-${String(m).padStart(2, '0')}`
    if (clave > hoy.slice(0, 7)) break
    meses.push({ mes: MESES[m - 1], mm: suma(deCamp.filter(f => f.fecha.startsWith(clave))) })
    if (++m > 12) { m = 1; y++ }
  }
  const ultima = [...filas].filter(f => num(f.mm) > 0 && f.fecha <= hoy).sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
  return { total: suma(deCamp), antes: suma(filas.filter(f => campanhaDeFecha(f.fecha) === anterior(camp) && f.fecha <= haceUnAnio)), meses, ultima }
}

export default function Inicio({ ir, isMobile }) {
  const { user, puedeVer, puedeEditar } = useAuth()
  const hoy = hoyISO(), camp = campanhaDeFecha(hoy)
  const [d, setD] = useState(guardado.usuario === user?.id ? guardado : {})
  const [errores, setErrores] = useState([])
  const [sel, setSel] = useState(null)

  useEffect(() => {
    let vivo = true
    if (guardado.usuario !== user?.id) guardado = { usuario: user?.id }
    const pedir = (nombre, fn) => fn().then(v => {
      guardado = { ...guardado, ...v }
      if (vivo) setD(guardado)
    }).catch(() => { if (vivo) setErrores(e => [...e, nombre]) })
    const filas = async q => { const { data, error } = await q; if (error) throw error; return data }
    if (puedeVer('costos')) pedir('el margen', async () => ({ margen: await datosMargen(camp) }))
    if (puedeVer('lluvias')) pedir('las lluvias', async () => ({ lluvia: resumenLluvias(await filas(supabase.from('precipitaciones').select('fecha,mm,campo').gte('fecha', `20${anterior(camp).slice(0, 2)}-07-01`).order('fecha')), hoy) }))
    if (puedeVer('aplicaciones')) pedir('las aplicaciones', async () => ({ aplic: await filas(supabase.from('ordenes_agroquimicos').select('id,fecha,lote,superficie_ha,tipo_aplicacion,cultivo_actual').order('fecha', { ascending: false }).limit(4)) }))
    if (puedeVer('trabajos')) pedir('los trabajos', async () => ({ tareas: await filas(supabase.from('trabajos_tareas').select('id,titulo').eq('estado', 'en_progreso').order('updated_at', { ascending: false }).limit(3)) }))
    return () => { vivo = false }
  }, [])

  const fecha = mayuscula(new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''))
  const act = d.margen?.act, r = act?.r
  const lotes = act ? lotesDe(act.ciclos, camp) : []
  const lote = lotes.find(l => l.lote === sel)
  const g = !r ? null : lote ? (() => {
    // Un lote con dos cultivos en el año: se suman sobre la misma hectárea
    const gs = lote.ciclos.map(c => ({ cultivo: c.cultivo, terminado: c.cosecha_terminada, ...r.grupo[`${lote.lote} · ${c.cultivo}`] }))
    const s = k => gs.reduce((a, x) => a + num(x[k]) * x.ha, 0) / lote.ha
    return { gs, neto: s('ingreso') - s('produccion') - deVenta(s) - estructura(s) }
  })() : (() => { const t = r.grupo.Total, s = k => num(t[k]); return { t, neto: s('ingreso') - s('produccion') - deVenta(s) - estructura(s) } })()
  const falta = r && r.grupo.Total.ingreso == null
  const terminada = act?.ciclos.every(c => c.cosecha_terminada)
  const filasDato = !g || falta ? [] : g.t
    ? [['Ingreso', fmtNum(g.t.ingreso)], ['Producción', fmtNum(g.t.produccion)], ['Alquiler', fmtNum(g.t.alquiler)], ['Después de Ganancias', fmtNum(g.neto - g.t.amortizacion - g.t.ganancias)]]
    : g.gs.length > 1
      ? g.gs.flatMap(x => [[`${x.cultivo}, ${x.terminado ? 'cosechado' : 'esperado'}`, `${fmtNum(x.rinde, 1)} t/ha`]]).concat(g.gs.map(x => [`Margen ${x.cultivo.toLowerCase()}`, fmtNum(netoDe(x))]))
      : [[g.gs[0].terminado ? 'Rinde' : 'Rinde esperado', `${fmtNum(g.gs[0].rinde, 1)} t/ha`], ['Cubre costos con', `${fmtNum(g.gs[0].indiferencia, 1)} t/ha`], ['Ingreso', fmtNum(g.gs[0].ingreso)], ['Producción', fmtNum(g.gs[0].produccion)]]

  const acciones = [['Pesar camión', 'ventas', 'balanza'], ['Cargar gasto', 'costos', 'nuevo'], ['Cargar lluvia', 'lluvias', 'nuevo'], ['Aplicación', 'aplicaciones', 'nuevo']].filter(([, m]) => puedeEditar(m))
  const resolver = [...(d.margen?.resolver || []), ...(d.tareas || []).map(t => ({ n: '→', txt: `${mayuscula(t.titulo.trim().toLowerCase())}, en marcha`, ir: ['trabajos'], verde: true }))]
  const linea = { borderTop: '1px solid var(--border)', padding: '12px 0' }
  const maxMm = Math.max(1, ...(d.lluvia?.meses || []).map(m => m.mm))

  return (
    <div style={{ margin: isMobile ? '-16px' : '-20px -24px' }}>
      {puedeVer('costos') && (
        <section aria-label="Plano del campo" style={{ background: '#2B4A25', color: '#FFFFFF', padding: isMobile ? '20px 16px' : '24px 28px 28px' }}>
          <h1 style={{ color: '#FFFFFF', fontSize: isMobile ? 26 : 30, marginBottom: 16 }}>{fecha}</h1>
          {!act ? (
            <div style={{ minHeight: isMobile ? 200 : 320, color: '#DDE3CF' }}>{errores.includes('el margen') ? 'No se pudo calcular el margen. Revisá la conexión.' : d.margen ? `Todavía no hay cultivos cargados en la ${camp}.` : 'Calculando el margen...'}</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: isMobile ? 18 : '24px 40px' }}>
              <div style={{ flex: '3 1 420px', minWidth: 0 }}>
                {!isMobile && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                    {[null, ...lotes.map(l => l.lote)].map(l => (
                      <button key={l || 'todo'} aria-pressed={sel === l} onClick={() => setSel(l)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 6, fontFamily: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', border: `1px solid ${sel === l ? '#F2CF63' : '#7C9674'}`, background: sel === l ? '#F2CF63' : 'transparent', color: sel === l ? '#1F3A1B' : '#FFFFFF' }}>{l || 'Todo el campo'}</button>
                    ))}
                  </div>
                )}
                <Plano camp={camp} ciclos={act.ciclos} sel={sel} onSel={setSel} soloNumero={isMobile} style={{ maxWidth: 640 }} />
              </div>
              <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: isMobile ? 8 : 16 }}>
                <div>
                  <div style={{ color: '#DDE3CF', fontSize: 16 }}>{lote ? `${lote.lote}, ${lote.ciclos.map(c => c.cultivo.toLowerCase()).join(' y ')}` : `Todo el campo, ${fmtNum(r.grupo.Total.ha)} ha`}</div>
                  <div style={{ ...titulo, fontSize: isMobile ? 76 : 92, lineHeight: 0.95, color: g.neto < 0 ? '#F0997B' : '#F2CF63' }}>{falta ? '—' : fmtNum(g.neto)}</div>
                  <div style={{ fontSize: 16 }}>{falta ? 'Falta cargar rinde o precio esperados' : `USD/ha de margen neto${terminada ? '' : ' proyectado'}`}</div>
                </div>
                {filasDato.length > 0 && (!isMobile || lote) && (
                  <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 20 }}>
                    {filasDato.map(([k, v]) => (
                      <div key={k} style={{ borderTop: '1px solid #56734F', padding: '9px 0' }}><dt style={{ color: '#DDE3CF', fontSize: 14 }}>{k}</dt><dd style={{ ...titulo, fontSize: 25, lineHeight: 1.15 }}>{v}</dd></div>
                    ))}
                  </dl>
                )}
                <button onClick={() => ir('costos', `margen:${camp}`)} style={{ alignSelf: 'flex-start', minHeight: isMobile ? 36 : 44, background: 'none', border: 'none', padding: 0, color: '#F2CF63', fontFamily: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Ver el margen completo →</button>
              </div>
            </div>
          )}
        </section>
      )}

      <div style={{ padding: isMobile ? 16 : 28 }}>
        {!puedeVer('costos') && <h1 style={{ marginBottom: 20 }}>{fecha}</h1>}
        {isMobile && acciones.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 26 }}>
            {acciones.map(([t, m, a], i) => <button key={t} className={`btn ${i ? 'btn-secondary' : 'btn-primary'}`} style={{ minHeight: 60, fontSize: 17 }} onClick={() => ir(m, a)}>{t}</button>)}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? 260 : 280}px, 1fr))`, gap: '30px 40px' }}>
          {puedeVer('lluvias') && (
            <section>
              <div className="flex-between" style={{ alignItems: 'baseline', marginBottom: 10 }}><h2 style={{ fontSize: 24 }}>Lluvias</h2><span style={{ fontSize: 14, color: 'var(--text-muted)' }}>desde julio</span></div>
              {!d.lluvia ? <p style={{ color: 'var(--text-muted)' }}>{errores.includes('las lluvias') ? 'No se pudieron cargar.' : 'Cargando...'}</p> : <>
                <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 10px', marginBottom: 12 }}><span style={{ ...titulo, fontSize: 50, color: 'var(--lluvia)' }}>{fmtNum(d.lluvia.total)} mm</span><span style={{ fontSize: 14, color: 'var(--text-muted)' }}>{fmtNum(d.lluvia.antes)} a esta altura del año pasado</span></div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 146 }}>
                  {d.lluvia.meses.map(m => (
                    <div key={m.mes} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 13 }}><div style={{ fontWeight: 600 }}>{fmtNum(m.mm)}</div><div style={{ height: Math.max(2, m.mm / maxMm * 100), background: 'var(--cielo)', borderRadius: '3px 3px 0 0', margin: '3px 0' }} /><div style={{ color: 'var(--text-muted)' }}>{m.mes}</div></div>
                  ))}
                </div>
                {d.lluvia.ultima && <div style={{ ...linea, marginTop: 10, color: 'var(--text-muted)' }}>Última: {corta(d.lluvia.ultima.fecha)}, {fmtNum(num(d.lluvia.ultima.mm))} mm</div>}
              </>}
            </section>
          )}

          {(puedeVer('costos') || puedeVer('trabajos')) && (
            <section>
              <h2 style={{ fontSize: 24, marginBottom: 12 }}>Para resolver</h2>
              {resolver.map(x => (
                <button key={x.n + x.txt} onClick={() => ir(...x.ir)} style={{ display: 'flex', gap: 14, alignItems: 'baseline', width: '100%', textAlign: 'left', background: 'none', padding: '12px 0', borderWidth: '1px 0 0', borderStyle: 'solid', borderColor: 'var(--border)', fontFamily: 'inherit', fontSize: 15, color: 'inherit', cursor: 'pointer' }}>
                  <strong style={{ ...titulo, fontSize: 27, minWidth: 46, color: x.verde ? 'var(--pasto)' : '#A4471B' }}>{x.n}</strong><span>{x.txt}</span>
                </button>
              ))}
              {!resolver.length && <p style={{ color: 'var(--text-muted)' }}>{puedeVer('costos') && !d.margen && !errores.includes('el margen') ? 'Cargando...' : 'Nada pendiente.'}</p>}
            </section>
          )}

          {puedeVer('aplicaciones') && (
            <section>
              <h2 style={{ fontSize: 24, marginBottom: 12 }}>Últimas aplicaciones</h2>
              {!d.aplic && <p style={{ color: 'var(--text-muted)' }}>{errores.includes('las aplicaciones') ? 'No se pudieron cargar.' : 'Cargando...'}</p>}
              {(d.aplic || []).map(o => (
                <div key={o.id} style={{ ...linea, display: 'grid', gridTemplateColumns: '58px minmax(0, 1fr) auto', gap: 10 }}>
                  <span style={{ color: 'var(--text-muted)' }}>{corta(o.fecha)}</span>
                  <span><strong style={{ fontWeight: 600 }}>{mayuscula(o.lote)}</strong>{[o.cultivo_actual, o.tipo_aplicacion === 'cultivo' ? 'en cultivo' : o.tipo_aplicacion].filter(Boolean).map(t => ', ' + t.toLowerCase())}</span>
                  <span>{fmtNum(num(o.superficie_ha))} ha</span>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function deVenta(s) { return s('alquiler') + s('flete') + s('secado') + s('secadoExtra') + s('comision') }
function estructura(s) { return s('admin') + s('mantenimiento') + s('financiero') + s('contador') + s('movilidad') }
function netoDe(x) { const s = k => num(x[k]); return s('ingreso') - s('produccion') - deVenta(s) - estructura(s) }
