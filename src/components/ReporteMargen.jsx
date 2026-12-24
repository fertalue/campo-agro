import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import Plano, { lotesDe } from './Plano'
import { cultivoInfo, fmtNum, mayuscula } from '../lib/colores'

const num = v => parseFloat(v) || 0
const suma = (x, ks) => ks.reduce((a, k) => a + num(x[k]), 0)
const VENTA = ['flete', 'secado', 'secadoExtra', 'comision']
const ESTR = ['admin', 'mantenimiento', 'financiero', 'contador', 'movilidad']
const neto = x => num(x.ingreso) - x.produccion - x.alquiler - suma(x, VENTA) - suma(x, ESTR)
const final = x => neto(x) - x.amortizacion - x.ganancias
// Mismo cálculo que la app, con precio y rinde multiplicados por f: lo que es por hectárea queda fijo
const conCaida = (x, f) => (num(x.ingreso) - x.alquiler - x.comision) * f * f - (x.flete + x.secado + x.secadoExtra) * f - x.produccion - suma(x, ESTR)
const H = { fontFamily: 'var(--titulo)', fontWeight: 600, lineHeight: 1.05 }

const CSS = `
.rep-fondo{position:fixed;inset:0;z-index:1000;overflow:auto;background:#D9D5C8;}
.rep-barra{position:sticky;top:0;left:0;z-index:2;display:flex;gap:10px;flex-wrap:wrap;justify-content:center;padding:12px;background:#1F3A1B;color:#fff;align-items:center;}
.rep-hoja{width:794px;height:1123px;margin:20px auto;background:#fff;color:#26251C;font-size:16px;line-height:1.45;display:flex;flex-direction:column;box-shadow:0 2px 14px rgba(0,0,0,.18);overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.rep-t{width:100%;border-collapse:collapse;}
.rep-t th,.rep-t td{padding:9px 0 9px 8px;text-align:right;border-bottom:1px solid #DAD5C3;font-weight:400;}
.rep-t th:first-child{text-align:left;padding-left:0;}
.rep-t thead th{border-bottom:2px solid #26251C;font-weight:600;vertical-align:bottom;}
.rep-t tfoot th,.rep-t tfoot td{background:#FBEFC6;font-weight:600;border:none;}
.rep-t tfoot th:first-child{padding-left:10px;}.rep-t tfoot td:last-child{padding-right:10px;}
@media (max-width:840px){.rep-hoja{zoom:.46;margin:16px auto;}}
@page{size:A4;margin:0;}
@media print{
  html,body{height:auto!important;background:#fff!important;}
  #root,.rep-barra{display:none!important;}
  .rep-fondo{position:static;overflow:visible;background:#fff;}
  .rep-hoja{zoom:1;margin:0;box-shadow:none;break-after:page;width:210mm;height:296.5mm;}
  .rep-hoja:last-child{break-after:auto;}
}`

export default function ReporteMargen({ camp, ciclos, r, onCerrar }) {
  useEffect(() => {
    const tecla = e => { if (e.key === 'Escape') onCerrar() }
    const titulo = document.title
    document.title = `Margen por hectarea ${camp}`   // nombre sugerido del PDF
    window.addEventListener('keydown', tecla)
    return () => { window.removeEventListener('keydown', tecla); document.title = titulo }
  }, [])

  const T = r.grupo.Total, ha = T.ha
  const terminada = ciclos.every(c => c.cosecha_terminada)
  const deja = terminada ? 'dejó' : 'dejaría'
  const cultivos = r.cultivos.map(c => ({ c, x: r.grupo[c], neto: neto(r.grupo[c]) })).sort((a, b) => b.neto - a.neto)
  const mejor = cultivos[0], peor = cultivos[cultivos.length - 1]
  const lotes = lotesDe(ciclos, camp).flatMap(l => l.ciclos.map(c => ({ lote: l.lote, cultivo: c.cultivo, x: r.grupo[`${l.lote} · ${c.cultivo}`] })))
  const cien = (v, x) => num(x.ingreso) ? v / x.ingreso * 100 : 0
  const fecha = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })

  const ideas = []
  if (cultivos.length > 1) ideas.push({ color: cultivoInfo(mejor.c).color, t: `${mayuscula(cultivoInfo(mejor.c).en)} ${deja} más que ${cultivoInfo(peor.c).en}`, p: `${fmtNum(mejor.neto)} contra ${fmtNum(peor.neto)} USD/ha.` })
  ideas.push({ color: '#26251C', t: `El alquiler se lleva ${fmtNum(cien(T.alquiler, T))} de cada 100 dólares`, p: `${fmtNum(T.alquiler)} USD/ha, contra ${fmtNum(T.produccion)} de producir.` })
  const stock = r.sinVender.filter(s => s.t > 20)[0]
  if (stock) ideas.push({ color: cultivoInfo(/^soja/i.test(stock.grano) ? 'Soja' : stock.grano).color, t: `Queda ${stock.grano.toLowerCase()} sin vender`, p: `Unas ${fmtNum(Math.round(stock.t / 10) * 10)} t, valuadas a ${fmtNum(stock.precio)} USD/t.` })
  else ideas.push({ color: '#A4471B', t: `Estructura: ${fmtNum(suma(T, ESTR))} USD/ha`, p: 'Administración, mantenimiento, financieros, contador y movilidad.' })

  const maxRinde = Math.max(...cultivos.map(k => k.x.rinde || 0))
  const caidas = cultivos.map(k => ({ ...k, v: conCaida(k.x, 0.8) }))
  const pierden = caidas.filter(k => k.v < 0), ganan = caidas.filter(k => k.v >= 0)
  const lista = l => l.map(k => `${cultivoInfo(k.c).en} (${fmtNum(k.v)} USD/ha)`).join(' y ')
  const textoCaida = pierden.length && ganan.length
    ? `Con precio y rinde 20% más bajos, ${pierden.length > 1 ? 'perderían' : 'perdería'} ${lista(pierden)} y todavía ${ganan.length > 1 ? 'ganarían' : 'ganaría'} ${lista(ganan)}.`
    : `Con precio y rinde 20% más bajos, el margen sería: ${lista(caidas)}.`

  const Seg = ({ v, fondo, fuerte }) => v < 0.05 ? null : <div style={{ width: `${Math.max(0, v)}%`, background: fondo, display: 'flex', alignItems: 'center', justifyContent: fuerte ? 'flex-end' : 'flex-start', padding: fuerte ? '0 12px 0 0' : '0 0 0 9px', overflow: 'hidden', borderRight: '2px solid #fff', ...(fuerte ? { ...H, fontSize: 28 } : { fontWeight: 600 }) }}>{v >= 4 ? fmtNum(v) : ''}</div>

  return createPortal(
    <div className="rep-fondo" role="dialog" aria-label="Reporte de margen">
      <style>{CSS}</style>
      <div className="rep-barra">
        <button className="btn" style={{ background: '#F2CF63', color: '#1F3A1B' }} onClick={() => window.print()}>Imprimir o guardar PDF</button>
        <button className="btn" style={{ background: 'transparent', color: '#fff', borderColor: '#7C9674' }} onClick={onCerrar}>Cerrar</button>
      </div>

      <div className="rep-hoja">
        <div style={{ background: '#F2CF63', padding: '52px 72px 34px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, marginBottom: 24 }}><span>Campo</span><span>{fecha}</span></div>
          <h1 style={{ ...H, fontSize: 64, lineHeight: 0.98, color: '#1F3A1B', marginBottom: 24 }}>Margen por hectárea<br />Campaña {camp}</h1>
          <Plano camp={camp} ciclos={ciclos} claro style={{ width: 610, margin: '0 auto' }} />
        </div>
        <div style={{ padding: '34px 72px 0', flex: 1, display: 'flex', flexDirection: 'column', gap: 26 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '250px 1fr', gap: 32, alignItems: 'center' }}>
            <div><div style={{ ...H, fontSize: 144, lineHeight: 0.82, color: neto(T) < 0 ? '#A32D2D' : '#1F3A1B' }}>{fmtNum(neto(T))}</div><div style={{ marginTop: 14, fontWeight: 600 }}>USD/ha de margen neto{terminada ? '' : ' proyectado'}</div></div>
            <p style={{ fontSize: 19 }}>La campaña {deja} USD {fmtNum(neto(T) * ha)} en las {fmtNum(ha)} hectáreas. Después de Ganancias, estimado en {fmtNum(T.gananciasPct)}%, quedan {fmtNum(final(T))} USD/ha.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${ideas.length}, minmax(0, 1fr))`, gap: 24 }}>
            {ideas.map(i => <div key={i.t} style={{ borderTop: `3px solid ${i.color}`, paddingTop: 12 }}><h2 style={{ ...H, fontSize: 24, marginBottom: 5 }}>{i.t}</h2><p style={{ lineHeight: 1.4 }}>{i.p}</p></div>)}
          </div>
        </div>
        <div style={{ padding: '0 72px 42px', display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#5E5A48' }}><span>Valores en dólares, sin IVA</span><span>1 de 2</span></div>
      </div>

      <div className="rep-hoja" style={{ padding: '50px 72px 42px', gap: lotes.length > 3 ? 28 : 36 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 600, borderBottom: '3px solid #F2C230', paddingBottom: 10 }}><span>Margen por hectárea</span><span>Campaña {camp}</span></div>
        <section>
          <h2 style={{ ...H, fontSize: 31, marginBottom: 12 }}>De cada 100 dólares, {cultivos.map((k, i) => `${cultivoInfo(k.c).en} ${i ? '' : deja + ' '}${fmtNum(cien(k.neto, k.x))}`).join(', ').replace(/, (?=[^,]*$)/, ' y ')}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', fontSize: 13, color: '#5E5A48', margin: '0 0 8px 62px' }}>
            {[['#D3CBB2', 'Producción'], ['#DFD9C6', 'Alquiler'], ['#EBE7DA', 'Venta y estructura'], ['#F2C230', 'Margen neto']].map(([c, t]) => <span key={t}><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: c, marginRight: 6 }} />{t}</span>)}
          </div>
          {cultivos.map(({ c, x, neto: n }) => (
            <div key={c} style={{ display: 'grid', gridTemplateColumns: '50px 1fr', gap: 12, alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontWeight: 600 }}>{c}</strong>
              <div style={{ display: 'flex', height: 42 }}><Seg v={cien(x.produccion, x)} fondo="#D3CBB2" /><Seg v={cien(x.alquiler, x)} fondo="#DFD9C6" /><Seg v={cien(suma(x, VENTA) + suma(x, ESTR), x)} fondo="#EBE7DA" /><Seg v={cien(n, x)} fondo="#F2C230" fuerte /></div>
            </div>
          ))}
        </section>
        <section>
          <h2 style={{ ...H, fontSize: 31, marginBottom: 8 }}>Lote por lote</h2>
          <table className="rep-t" style={{ fontSize: lotes.length > 3 ? 14 : 16 }}>
            <thead><tr><th style={{ fontWeight: 400, color: '#5E5A48' }}>USD por hectárea</th>{lotes.map(l => <th key={l.lote + l.cultivo}>{l.lote}<br /><span style={{ fontWeight: 400 }}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: cultivoInfo(l.cultivo).color, marginRight: 5 }} />{l.cultivo}</span></th>)}</tr></thead>
            <tbody>
              {[['Rinde, t/ha', x => fmtNum(x.rinde, 1)], ['Ingreso', x => fmtNum(x.ingreso)], ['Producción', x => fmtNum(x.produccion)], ['Alquiler', x => fmtNum(x.alquiler)], ['Venta y estructura', x => fmtNum(suma(x, VENTA) + suma(x, ESTR))]].map(([t, f]) => <tr key={t}><th>{t}</th>{lotes.map(l => <td key={l.lote + l.cultivo}>{f(l.x)}</td>)}</tr>)}
            </tbody>
            <tfoot><tr><th>Margen neto</th>{lotes.map(l => <td key={l.lote + l.cultivo}>{fmtNum(neto(l.x))}</td>)}</tr></tfoot>
          </table>
        </section>
        <section>
          <h2 style={{ ...H, fontSize: 31, marginBottom: 12 }}>Cuánto {terminada ? 'podía' : 'puede'} caer el rinde</h2>
          {cultivos.filter(k => k.x.indiferencia && k.x.rinde).map(({ c, x }) => {
            const a = Math.min(x.indiferencia, x.rinde) / maxRinde * 52, b = Math.max(0, x.rinde - x.indiferencia) / maxRinde * 52
            return (
              <div key={c} style={{ display: 'grid', gridTemplateColumns: '50px 1fr', gap: 12, alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontWeight: 600 }}>{c}</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}><div style={{ width: `${a}%`, height: 30, background: '#D3CBB2' }} /><div style={{ width: `${b}%`, height: 30, background: cultivoInfo(c).color }} /><span style={{ paddingLeft: 10, fontSize: 15, whiteSpace: 'nowrap' }}>cubre costos con <strong style={{ fontWeight: 600 }}>{fmtNum(x.indiferencia, 1)}</strong> y {terminada ? 'rindió' : 'da'} <strong style={{ fontWeight: 600 }}>{fmtNum(x.rinde, 1)} t/ha</strong></span></div>
              </div>
            )
          })}
          <p style={{ marginTop: 10 }}>{textoCaida}</p>
        </section>
        <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', gap: 20, fontSize: 13, color: '#5E5A48' }}><span>Fuente: campo-agro. Gastos comerciales, contador, movilidad y Ganancias son estimados{terminada ? '' : '; lo que falta gastar sale del presupuesto'}.</span><span style={{ whiteSpace: 'nowrap' }}>2 de 2</span></div>
      </div>
    </div>, document.body)
}
