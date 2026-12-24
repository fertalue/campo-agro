import React, { useState, useEffect, useRef } from 'react'
import { supabase, llamarFuncion } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import BalanzaTab from '../components/BalanzaTab'
import { cargarMaestro, asegurarMaestro } from '../lib/maestros'
import { campanhaDeFecha } from '../lib/campanha'
import { cultivoDe } from '../lib/margen'

// Listas sincronizadas con datos maestros (mutación in-place: los componentes
// ven la lista actualizada al siguiente render; offline queda el fallback local)
const CAMPANHAS   = ['26-27','25-26','24-25','23-24','22-23']
cargarMaestro('campanha', CAMPANHAS)
const GRANOS      = ['Maíz','Soja','Soja semilla','Trigo','Girasol']
cargarMaestro('grano', GRANOS)
const TIPOS       = ['Venta','Alquiler','Prestamo']
const TITULARES   = ['Fer','Leo','Giaguaro','Ketopy S.A','Dari','Dario']
cargarMaestro('titular', TITULARES)
const COMPRADORES = ['FYO Acopio S.A.','Tecnocampo','Oro verde','conci srl','Monsanto','MAS AGRO','DARIO ROSSI','6 hermanos','Eslava Gustavo']
cargarMaestro('comprador', COMPRADORES)

const ALQUILER_PCT = 0.27
const PROD_COLORS   = { 'Soja':'#4A7C3F','Maíz':'#C8A96E','Trigo':'#A0714F','Girasol':'#EF9F27','Sorgo':'#7A9EAD','Soja semilla':'#6A9E58' }
const COMPRADORES_CT = COMPRADORES  // unificado: mismo maestro 'comprador'
const GRANO_COLOR = { 'Maíz':'#C8A96E', 'Soja':'#4A7C3F', 'Soja semilla':'#9DC87A', 'Trigo':'#A0714F', 'Girasol':'#EF9F27' }
const TIPO_CHIP   = { 'Venta':'chip-green', 'Alquiler':'chip-amber', 'Prestamo':'chip-sky', 'Cosecha':'chip-muted' }

function fmtTn(n) { if (!n) return '—'; return (n/1000).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' tn' }
function fmtKg(n) { if (!n) return '—'; return Math.round(n).toLocaleString('es-AR') + ' kg' }
function fmtPct(n) { if (!n && n!==0) return '—'; return parseFloat(n).toFixed(1) + '%' }
function fmtFecha(f) { if (!f) return '—'; return new Date(f+'T12:00:00').toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'2-digit'}) }
// Monto de contrato normalizado a USD: los contratos en ARS se convierten con su tipo_cambio
function ctMontoUSD(ct) {
  const m = parseFloat(ct.monto_total) || 0
  if (ct.moneda !== 'ARS') return m
  const tc = parseFloat(ct.tipo_cambio) || 0
  return tc > 0 ? m / tc : 0
}

const CSS = `
.vt-tabs{display:flex;gap:4px;margin-bottom:16px;border-bottom:1px solid #D8C9A8;}
.vt-tab{padding:8px 16px;font-size:12px;cursor:pointer;border-radius:8px 8px 0 0;color:#A08060;border:1px solid transparent;border-bottom:none;transition:all .15s;margin-bottom:-1px;background:transparent;font-family:inherit;}
.vt-tab.on{background:#FDFAF4;border-color:#D8C9A8;color:#3B2E1E;font-weight:500;}
.vt-stat{background:#FDFAF4;border:1px solid #D8C9A8;border-radius:10px;padding:12px 14px;}
.vt-sl{font-size:10px;color:#A08060;font-weight:500;letter-spacing:.06em;text-transform:uppercase;margin-bottom:5px;}
.vt-sv{font-size:18px;font-weight:600;color:#3B2E1E;line-height:1;}
.vt-ss{font-size:11px;color:#A08060;margin-top:4px;}
.vt-bar{height:3px;background:#E8D5A3;border-radius:2px;margin-top:8px;}
.vt-fill{height:3px;border-radius:2px;}
.vt-tbl{width:100%;border-collapse:collapse;font-size:12px;}
.vt-tbl th{text-align:left;padding:7px 10px;font-size:10px;font-weight:600;color:#A08060;letter-spacing:.05em;text-transform:uppercase;border-bottom:1px solid #D8C9A8;white-space:nowrap;}
.vt-tbl td{padding:8px 10px;border-bottom:1px solid #EDE0C8;color:#3B2E1E;vertical-align:middle;white-space:nowrap;}
.vt-tbl tr:last-child td{border-bottom:none;}
.vt-tbl tr:hover td{background:#FDFAF0;}
.cc{display:inline-flex;align-items:center;padding:2px 7px;border-radius:20px;font-size:10px;font-weight:500;}
.chip-green{background:#EBF4E8;color:#2E4F26;}
.chip-amber{background:#F5EDD8;color:#6B3E22;}
.chip-sky{background:#E4F0F4;color:#2C5A6A;}
.chip-muted{background:#EFECE4;color:#7A6040;}
.chip-red{background:#FCEBEB;color:#993C1D;}
.vt-prog-wrap{background:#E8D5A3;border-radius:6px;height:12px;overflow:hidden;flex:1;}
.vt-prog-fill{height:12px;border-radius:6px;transition:width .5s;}
`

function StatCard({ label, value, sub, color, pct }) {
  return (
    <div className="vt-stat">
      <div className="vt-sl">{label}</div>
      <div className="vt-sv">{value}</div>
      <div className="vt-ss">{sub}</div>
      <div className="vt-bar"><div className="vt-fill" style={{ width: `${Math.min(pct||70,100)}%`, background: color }} /></div>
    </div>
  )
}

// ── Fila de edición de viaje ────────────────────────────────────────────────
function EditRowViaje({ viaje, onSave, onDelete, onCancel, puedeEliminar, deBalanza }) {
  const [form, setForm] = useState({
    fecha:             viaje.fecha || '',
    campanha:          viaje.campanha || '25-26',
    tipo:              viaje.tipo || 'Venta',
    ncp:               viaje.ncp || '',
    ctg:               viaje.ctg || '',
    grano:             viaje.grano || 'Maíz',
    titular:           viaje.titular || '',
    comprador:         viaje.comprador || '',
    flete_pagador:     viaje.flete_pagador || '',
    patente:           viaje.patente || '',
    transporte:        viaje.transporte || '',
    bruto:             viaje.bruto ?? '',
    tara:              viaje.tara ?? '',
    kg_descargados:    viaje.kg_descargados ?? '',
    merma_vol:         viaje.merma_vol ?? '',
    merma_h:           viaje.merma_h ?? '',
    merma_s:           viaje.merma_s ?? '',
    neto_romaneo:      viaje.neto_romaneo ?? '',
    h_pct:             viaje.h_pct ?? '',
    contrato_aplicado: viaje.contrato_aplicado || '',
  })
  const f = (k,v) => setForm(p => ({...p,[k]:v}))
  const [saving, setSaving]       = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [deleting, setDeleting]   = useState(false)

  const netoCalc = (parseFloat(form.bruto)||0) - (parseFloat(form.tara)||0)
  const difCalc  = form.kg_descargados === '' ? null : (parseFloat(form.kg_descargados)||0) - netoCalc

  async function save() {
    setSaving(true)
    await onSave(form)
    setSaving(false)
  }
  async function doDelete() {
    setDeleting(true)
    await onDelete(viaje.id)
    setDeleting(false)
  }

  const si  = { padding:'4px 6px', border:'1px solid #D8C9A8', borderRadius:5, fontSize:11, fontFamily:'inherit', width:'100%', background:'#FDFAF4' }
  const ro  = { ...si, background:'#EEF2F5', color:'var(--lluvia)', fontWeight:600, cursor:'default' }
  const num = (k) => <input type="number" value={form[k]} onChange={e=>f(k,e.target.value)} style={si} />
  const txt = (k, list) => <input value={form[k]} onChange={e=>f(k,e.target.value)} style={si} list={list} />

  return (
    <tr style={{ background:'#FFF9EE' }}>
      {/* Fecha */}
      <td><input type="date" value={form.fecha} onChange={e=>f('fecha',e.target.value)} style={si} /></td>
      {/* Campaña */}
      <td><select value={form.campanha} onChange={e=>f('campanha',e.target.value)} style={si}>{CAMPANHAS.map(o=><option key={o}>{o}</option>)}</select></td>
      {/* Tipo */}
      <td><select value={form.tipo} onChange={e=>f('tipo',e.target.value)} style={si}>{TIPOS.map(o=><option key={o}>{o}</option>)}</select></td>
      {/* N° CP */}
      <td>{txt('ncp')}</td>
      {/* CTG */}
      <td>{txt('ctg')}</td>
      {/* Grano */}
      <td><select value={form.grano} onChange={e=>f('grano',e.target.value)} style={si}>{GRANOS.map(o=><option key={o}>{o}</option>)}</select></td>
      {/* Titular */}
      <td>
        {txt('titular','er-titulares')}
        <datalist id="er-titulares">{TITULARES.map(t=><option key={t} value={t}/>)}</datalist>
      </td>
      {/* Comprador */}
      <td>
        {txt('comprador','er-compradores')}
        <datalist id="er-compradores">{COMPRADORES.map(c=><option key={c} value={c}/>)}</datalist>
      </td>
      {/* Flete pagador */}
      <td>{txt('flete_pagador')}</td>
      {/* Patente */}
      <td>{txt('patente')}</td>
      {/* Transportista (chofer/empresa de la CP) */}
      <td>{txt('transporte')}</td>
      {/* Bruto / Tara: si hay pesaje vinculado salen de la Balanza (solo lectura) */}
      <td>{deBalanza ? <input readOnly value={form.bruto} style={ro} title="Dato de Balanza — editar en la pestaña Balanza" /> : num('bruto')}</td>
      <td>{deBalanza ? <input readOnly value={form.tara} style={ro} title="Dato de Balanza — editar en la pestaña Balanza" /> : num('tara')}</td>
      {/* Neto campo — calculado */}
      <td><input readOnly value={netoCalc ? Math.round(netoCalc).toLocaleString('es-AR')+' kg' : '—'} style={ro} /></td>
      {/* Kg desc. */}
      <td>{num('kg_descargados')}</td>
      {/* Dif. — calculada */}
      <td><input readOnly value={difCalc ? (difCalc>0?'+':'')+Math.round(difCalc).toLocaleString('es-AR') : '—'} style={{...ro, color: difCalc < 0 ? '#993C1D' : 'var(--musgo)'}} /></td>
      {/* Mermas */}
      <td>{num('merma_vol')}</td>
      <td>{num('merma_h')}</td>
      <td>{num('merma_s')}</td>
      {/* Neto Romaneo */}
      <td>{num('neto_romaneo')}</td>
      {/* H% */}
      <td><input type="number" value={form.h_pct} onChange={e=>f('h_pct',e.target.value)} style={{...si,width:55}} /></td>
      {/* Contrato */}
      <td>{txt('contrato_aplicado')}</td>
      {/* Acciones */}
      <td>
        <div style={{ display:'flex', gap:4, flexWrap:'wrap', minWidth:120 }}>
          <button onClick={save} disabled={saving}
            style={{ background:'var(--pasto)', color:'white', border:'none', borderRadius:5, padding:'4px 8px', fontSize:11, cursor:'pointer', whiteSpace:'nowrap' }}>
            {saving ? '...' : '✓ OK'}
          </button>
          <button onClick={onCancel}
            style={{ background:'transparent', border:'1px solid var(--border)', borderRadius:5, padding:'4px 8px', fontSize:11, cursor:'pointer' }}>✕</button>
          {puedeEliminar && !confirmDel && (
            <button onClick={() => setConfirmDel(true)}
              style={{ background:'#FAECE7', border:'1px solid #F0997B', borderRadius:5, padding:'4px 8px', fontSize:11, cursor:'pointer', color:'#993C1D' }}>🗑</button>
          )}
          {puedeEliminar && confirmDel && (
            <div style={{ display:'flex', gap:4, alignItems:'center' }}>
              <span style={{ fontSize:10, color:'#993C1D', whiteSpace:'nowrap' }}>¿Eliminar?</span>
              <button onClick={doDelete} disabled={deleting}
                style={{ background:'#993C1D', color:'white', border:'none', borderRadius:5, padding:'4px 8px', fontSize:11, cursor:'pointer' }}>
                {deleting ? '...' : 'Sí'}
              </button>
              <button onClick={() => setConfirmDel(false)}
                style={{ background:'transparent', border:'1px solid var(--border)', borderRadius:5, padding:'4px 6px', fontSize:11, cursor:'pointer' }}>No</button>
            </div>
          )}
        </div>
      </td>
    </tr>
  )
}

// ── Formulario nuevo viaje ──────────────────────────────────────────────────
function FormViaje({ onSave, onCancel }) {
  const empty = {
    fecha:'', campanha:'25-26', tipo:'Venta', ncp:'', grano:'Maíz',
    titular:'Fer', ctg:'', comprador:'FYO Acopio S.A.', transporte:'',
    patente:'', bruto:'', tara:'', neto:'', kg_descargados:'',
    merma_vol:'', merma_h:'', merma_s:'', neto_romaneo:'',
    h_pct:'', kg_sin_contrato:'', contrato_aplicado:'', flete_pagador:'',
  }
  const [form, setForm] = useState({ ...empty, fecha: new Date().toISOString().split('T')[0] })
  const f = (k,v) => setForm(p => ({...p,[k]:v}))
  const [saving, setSaving]       = useState(false)
  const [archivo, setArchivo]     = useState(null)
  const [leyendoIA, setLeyendoIA] = useState(false)
  const [iaMsg, setIaMsg]         = useState('')
  const fileRef = useRef()
  const [pesajes, setPesajes] = useState([])
  const [pesajeId, setPesajeId] = useState('')
  useEffect(() => {
    supabase.from('granos_pesajes').select('*').eq('estado', 'pendiente_cp').order('ticket_numero', { ascending: false })
      .then(({ data }) => setPesajes(data || []))
  }, [])
  const normP = s => (s || '').toUpperCase().replace(/\s+/g, '')
  const sugeridoPz = (!pesajeId && form.patente) ? pesajes.find(p => normP(p.patente) === normP(form.patente)) : null
  function vincularPesaje(id) {
    setPesajeId(id)
    const pz = pesajes.find(p => p.id === id)
    if (!pz) return
    setForm(prev => ({
      ...prev,
      patente: prev.patente || pz.patente || '',
      transporte: prev.transporte || pz.chofer || pz.transporte || '',
      bruto:   pz.kilos_bruto != null ? String(pz.kilos_bruto) : '',
      tara:    pz.tara != null ? String(pz.tara) : '',
    }))
  }

  const neto = (parseFloat(form.bruto)||0) - (parseFloat(form.tara)||0)
  const dif  = (parseFloat(form.kg_descargados)||0) - neto
  const mermaTotal      = (parseFloat(form.merma_vol)||0) + (parseFloat(form.merma_h)||0) + (parseFloat(form.merma_s)||0)
  const netoRomaneoCalc = (parseFloat(form.kg_descargados)||0) - mermaTotal

  async function leerCartaDePorte() {
    if (!archivo) return
    setLeyendoIA(true); setIaMsg('Leyendo archivo...')
    try {
      const base64 = await new Promise((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(r.result.split(',')[1])
        r.onerror = rej
        r.readAsDataURL(archivo)
      })
      const mediaType = archivo.type || (archivo.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')
      setIaMsg('Analizando con IA...')
      const resp = await llamarFuncion('/api/analizar-carta-porte', { base64, mediaType })
      const data = await resp.json()
      if (!resp.ok) throw new Error(`API ${resp.status}: ${JSON.stringify(data?.error)}`)
      const text   = data.content?.[0]?.text || ''
      const parsed = JSON.parse(text.replace(/```json|```/g, '').trim())
      setIaMsg('✓ Datos cargados')
      if (parsed.titular)       f('titular',       parsed.titular)
      if (parsed.ncp)           f('ncp',           parsed.ncp)
      if (parsed.ctg)           f('ctg',           parsed.ctg)
      if (parsed.fecha) { const yr = parseInt(parsed.fecha.slice(0,4)); if (yr >= 2024 && yr <= 2030) f('fecha', parsed.fecha) }
      if (parsed.campanha)      f('campanha',      parsed.campanha)
      if (parsed.grano)         f('grano',         parsed.grano)
      if (parsed.comprador)     f('comprador',     parsed.comprador)
      if (parsed.flete_pagador) f('flete_pagador', parsed.flete_pagador)
      if (parsed.patente)       f('patente',       parsed.patente)
      if (parsed.transporte)    f('transporte',    parsed.transporte)
      // Bruto/tara de la CP solo si no hay pesaje de balanza vinculado (la balanza manda)
      if (!pesajeId && parsed.bruto) f('bruto', String(parsed.bruto))
      if (!pesajeId && parsed.tara)  f('tara',  String(parsed.tara))
      setTimeout(() => setIaMsg(''), 5000)
    } catch(err) {
      setIaMsg('Error: ' + (err?.message || String(err)))
      setTimeout(() => setIaMsg(''), 8000)
    }
    setLeyendoIA(false)
  }

  async function submit(e) {
    e.preventDefault(); setSaving(true)
    asegurarMaestro('comprador', form.comprador, COMPRADORES)
    asegurarMaestro('titular', form.titular, TITULARES)
    const { data: nuevoViaje } = await supabase.from('granos_viajes').insert({
      ...form,
      bruto: parseFloat(form.bruto)||null, tara: parseFloat(form.tara)||null,
      neto: neto||null, kg_descargados: parseFloat(form.kg_descargados)||null,
      dif_puerto: dif||null,
      merma_vol: parseFloat(form.merma_vol)||null,
      merma_h: parseFloat(form.merma_h)||null,
      merma_s: parseFloat(form.merma_s)||null,
      neto_romaneo: parseFloat(form.neto_romaneo)||netoRomaneoCalc||null,
      h_pct: parseFloat(form.h_pct)||null,
      kg_sin_contrato: parseFloat(form.kg_sin_contrato)||null,
      flete_pagador: form.flete_pagador || null,
    }).select().single()
    if (pesajeId && nuevoViaje) {
      await supabase.from('granos_pesajes')
        .update({ viaje_id: nuevoViaje.id, estado: 'con_cp', ncp: form.ncp || null })
        .eq('id', pesajeId)
    }
    setSaving(false); onSave()
  }

  const inp = (k, type='text', ph='') => (
    <input className="input" type={type} value={form[k]} placeholder={ph}
      onChange={e => f(k, e.target.value)} style={{ width:'100%' }} />
  )
  const sel = (k, opts) => (
    <select className="select" value={form[k]} onChange={e => f(k, e.target.value)} style={{ width:'100%' }}>
      {opts.map(o => <option key={o}>{o}</option>)}
    </select>
  )

  return (
    <div className="card mb-3" style={{ background:'#F9F6EE', borderColor:'var(--paja)' }}>
      <h3 style={{ marginBottom:16 }}>Nuevo viaje</h3>

      {/* Upload carta de porte con IA */}
      <div style={{ marginBottom:14 }}>
        <div onClick={() => fileRef.current.click()}
          style={{ border:`1.5px dashed ${archivo ? 'var(--pasto)' : 'var(--border)'}`, borderRadius:8, padding:'12px 16px', textAlign:'center', cursor:'pointer', background: archivo ? 'var(--verde-light)' : 'transparent', fontSize:12, color: archivo ? 'var(--musgo)' : 'var(--text-muted)' }}>
          {archivo ? `✓ ${archivo.name}` : '📄 Subir Carta de Porte (PDF o imagen) — autocompletar con IA'}
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" style={{ display:'none' }}
          onChange={e => { setArchivo(e.target.files[0]); setIaMsg('') }} />
        {archivo && (
          <div style={{ display:'flex', alignItems:'center', gap:10, marginTop:8 }}>
            <button type="button" onClick={leerCartaDePorte} disabled={leyendoIA}
              style={{ padding:'8px 16px', borderRadius:7, fontSize:13, cursor: leyendoIA ? 'wait' : 'pointer', border:'1px solid', fontFamily:'inherit', background: leyendoIA ? '#F5F0E4' : 'var(--pasto)', color: leyendoIA ? 'var(--arcilla)' : '#F5F0E4', borderColor: leyendoIA ? 'var(--border)' : 'var(--pasto)', fontWeight:500, transition:'all .2s' }}>
              {leyendoIA ? '⏳ Analizando...' : '✨ Analizar con IA'}
            </button>
            {iaMsg && <span style={{ fontSize:12, color: iaMsg.startsWith('✓') ? 'var(--musgo)' : iaMsg.startsWith('Error') ? '#993C1D' : 'var(--arcilla)' }}>{iaMsg}</span>}
          </div>
        )}
      </div>

      <form onSubmit={submit} style={{ display:'flex', flexDirection:'column', gap:12 }}>
        <div className="grid-2">
          <div className="field"><label className="label">Fecha</label>{inp('fecha','date')}</div>
          <div className="field"><label className="label">Campaña</label>{sel('campanha', CAMPANHAS)}</div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Tipo</label>{sel('tipo', TIPOS)}</div>
          <div className="field"><label className="label">N° CP</label>{inp('ncp','text','07878-00000001')}</div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Grano</label>{sel('grano', GRANOS)}</div>
          <div className="field"><label className="label">Titular</label>
            <input className="input" value={form.titular} onChange={e=>f('titular',e.target.value)}
              list="titulares-list" style={{width:'100%'}} />
            <datalist id="titulares-list">{TITULARES.map(t=><option key={t} value={t}/>)}</datalist>
          </div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Comprador</label>
            <input className="input" value={form.comprador} onChange={e=>f('comprador',e.target.value)}
              list="compradores-list" style={{width:'100%'}} />
            <datalist id="compradores-list">{COMPRADORES.map(c=><option key={c} value={c}/>)}</datalist>
          </div>
          <div className="field"><label className="label">Patente</label>{inp('patente')}</div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">CTG</label>{inp('ctg')}</div>
          <div className="field"><label className="label">Flete pagador</label>{inp('flete_pagador','text','Tecnocampo S.A.')}</div>
        </div>
        <div className="field"><label className="label">Transporte / Chofer</label>{inp('transporte')}</div>

        {/* Pesaje de balanza */}
        <div style={{ background:'#EAF2F8', border:'1px solid #7A9EAD', borderRadius:8, padding:'12px 14px' }}>
          <div style={{ fontSize:11, fontWeight:500, color:'#2C5A6A', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:8 }}>Pesaje de balanza (opcional)</div>
          <select className="select" value={pesajeId}
            onChange={e => e.target.value ? vincularPesaje(e.target.value) : setPesajeId('')} style={{ width:'100%' }}>
            <option value="">— Sin vincular —</option>
            {pesajes.map(p => {
              const n = (p.kilos_bruto != null && p.tara != null) ? p.kilos_bruto - p.tara : null
              return <option key={p.id} value={p.id}>N° {p.ticket_numero} · {p.patente || 's/patente'} · {fmtFecha(p.fecha)}{n != null ? ` · ${(n/1000).toFixed(1)} tn` : ' · sin bruto'}</option>
            })}
          </select>
          {sugeridoPz && (
            <div style={{ marginTop:6, fontSize:11, color:'#2C5A6A' }}>
              Coincide por patente:{' '}
              <button type="button" onClick={() => vincularPesaje(sugeridoPz.id)}
                style={{ background:'#E4F0F4', border:'1px solid #7A9EAD', borderRadius:5, padding:'2px 8px', fontSize:11, cursor:'pointer', color:'#2C5A6A', fontFamily:'inherit' }}>
                Vincular N° {sugeridoPz.ticket_numero}
              </button>
            </div>
          )}
          {pesajeId && <div style={{ marginTop:6, fontSize:11, color:'var(--musgo)' }}>✓ Se traen los kilos de balanza. Al guardar, sale de "pendientes" en la Balanza.</div>}
        </div>

        {/* Pesada campo */}
        <div style={{ background:'#F0F6FA', border:'1px solid #B8D0D8', borderRadius:8, padding:'12px 14px' }}>
          <div style={{ fontSize:11, fontWeight:500, color:'var(--lluvia)', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:10 }}>Pesada campo</div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8 }}>
            <div className="field"><label className="label">Bruto (kg){pesajeId ? ' · balanza' : ''}</label>{pesajeId
              ? <input className="input" type="number" value={form.bruto} readOnly style={{ width:'100%', background:'#E8EFF3', color:'var(--lluvia)', fontWeight:600 }} />
              : inp('bruto','number')}</div>
            <div className="field"><label className="label">Tara (kg){pesajeId ? ' · balanza' : ''}</label>{pesajeId
              ? <input className="input" type="number" value={form.tara} readOnly style={{ width:'100%', background:'#E8EFF3', color:'var(--lluvia)', fontWeight:600 }} />
              : inp('tara','number')}</div>
            <div className="field"><label className="label">Neto (kg)</label>
              <input className="input" type="number" value={neto||''} readOnly
                style={{ width:'100%', background:'#E8EFF3', color:'var(--lluvia)', fontWeight:600 }} />
            </div>
          </div>
        </div>

        {/* Descarga puerto */}
        <div style={{ background:'#F5F0E8', border:'1px solid #D8C9A8', borderRadius:8, padding:'12px 14px' }}>
          <div style={{ fontSize:11, fontWeight:500, color:'var(--arcilla)', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:10 }}>Descarga puerto</div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:8 }}>
            <div className="field"><label className="label">Kg descargados</label>{inp('kg_descargados','number')}</div>
            <div className="field"><label className="label">Diferencia campo/puerto</label>
              <input className="input" type="number" value={dif||''} readOnly
                style={{ width:'100%', background:'#F0EAE0', color: dif < 0 ? '#993C1D':'var(--arcilla)', fontWeight:600 }} />
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8 }}>
            <div className="field"><label className="label">Merma vol.</label>{inp('merma_vol','number')}</div>
            <div className="field"><label className="label">Merma H.</label>{inp('merma_h','number')}</div>
            <div className="field"><label className="label">Merma S.</label>{inp('merma_s','number')}</div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginTop:8 }}>
            <div className="field"><label className="label">H%</label>{inp('h_pct','number')}</div>
            <div className="field"><label className="label">Neto Romaneo (kg)</label>
              <input className="input" type="number" value={form.neto_romaneo||netoRomaneoCalc||''}
                onChange={e=>f('neto_romaneo',e.target.value)}
                style={{ width:'100%', fontWeight:600, color:'var(--musgo)' }}
                placeholder={netoRomaneoCalc ? String(Math.round(netoRomaneoCalc)) : '0'} />
            </div>
          </div>
        </div>

        <div className="grid-2">
          <div className="field"><label className="label">Kg sin contrato</label>{inp('kg_sin_contrato','number')}</div>
          <div className="field"><label className="label">Contrato aplicado</label>{inp('contrato_aplicado')}</div>
        </div>

        <div style={{ display:'flex', gap:8 }}>
          <button className="btn btn-primary" type="submit" disabled={saving}>{saving?'Guardando...':'Guardar viaje'}</button>
          <button className="btn btn-secondary" type="button" onClick={onCancel}>Cancelar</button>
        </div>
      </form>
    </div>
  )
}

// ── Formulario cosecha ──────────────────────────────────────────────────────
function FormCosecha({ onSave, onCancel, cosechaEdit }) {
  const esNueva = !cosechaEdit
  const [form, setForm] = useState(cosechaEdit ? {
    fecha:        cosechaEdit.fecha || new Date().toISOString().split('T')[0],
    campanha:     cosechaEdit.campanha || '25-26',
    grano:        cosechaEdit.grano || 'Maíz',
    neto_romaneo: cosechaEdit.neto_romaneo || '',
    kg_alquiler:  cosechaEdit.kg_alquiler || '',
    kg_fer:       cosechaEdit.kg_fer || '',
    kg_leo:       cosechaEdit.kg_leo || '',
    ciclo_id:     cosechaEdit.ciclo_id || '',
  } : { fecha: new Date().toISOString().split('T')[0], campanha: campanhaDeFecha(new Date().toISOString()), grano:'Maíz', neto_romaneo:'', kg_alquiler:'', kg_fer:'', kg_leo:'', ciclo_id:'' })
  const [ciclos, setCiclos] = useState([])
  useEffect(() => { supabase.from('ciclos').select('id,campanha,lote,cultivo,ha,orden').order('orden').then(({ data }) => setCiclos(data || [])) }, [])
  const ciclosGrano = ciclos.filter(c => c.campanha === form.campanha && c.cultivo === cultivoDe(form.grano))
  const cicloElegido = ciclosGrano.some(c => c.id === form.ciclo_id) ? form.ciclo_id : ''
  const f = (k,v) => setForm(p => ({...p,[k]:v}))
  const [saving, setSaving] = useState(false)

  const total = parseFloat(form.neto_romaneo) || 0
  const sumDist = (parseFloat(form.kg_alquiler)||0) + (parseFloat(form.kg_fer)||0) + (parseFloat(form.kg_leo)||0)
  const diff = total - sumDist
  const distOk = total === 0 || Math.abs(diff) < 1

  async function submit(e) {
    e.preventDefault()
    if (!distOk) { alert('La suma de la distribución no cierra con el total. Diferencia: ' + Math.round(diff) + ' kg'); return }
    setSaving(true)
    const payload = {
      fecha: form.fecha, campanha: form.campanha, grano: form.grano,
      neto_romaneo: parseFloat(form.neto_romaneo) || null,
      kg_alquiler:  parseFloat(form.kg_alquiler)  || null,
      kg_fer:       parseFloat(form.kg_fer)        || null,
      kg_leo:       parseFloat(form.kg_leo)        || null,
      // Hasta que cargue la lista de lotes se conserva el que tenía
      ciclo_id:     (ciclos.length ? cicloElegido : form.ciclo_id) || null,
    }
    if (cosechaEdit) {
      await supabase.from('granos_cosecha').update(payload).eq('id', cosechaEdit.id)
    } else {
      await supabase.from('granos_cosecha').insert(payload)
    }
    setSaving(false); onSave()
  }

  const si = { padding:'6px 8px', border:'1px solid #D8C9A8', borderRadius:6, fontSize:13, fontFamily:'inherit', width:'100%', background:'#FDFAF4' }
  const campanha2526 = form.campanha === '25-26'

  return (
    <div className="card mb-3" style={{ background:'#F5F9F0', borderColor:'var(--brote)' }}>
      <h3 style={{ marginBottom:14 }}>{esNueva ? 'Registrar cosecha' : `Editar cosecha — ${cosechaEdit.grano} ${cosechaEdit.campanha}`}</h3>
      <form onSubmit={submit} style={{ display:'flex', flexDirection:'column', gap:12 }}>
        <div className="grid-2">
          <div className="field"><label className="label">Fecha</label>
            <input className="input" type="date" value={form.fecha} onChange={e=>f('fecha',e.target.value)} style={{width:'100%'}}/>
          </div>
          <div className="field"><label className="label">Campaña</label>
            <select className="select" value={form.campanha} onChange={e=>f('campanha',e.target.value)} style={{width:'100%'}}>
              {CAMPANHAS.map(c=><option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Grano</label>
            <select className="select" value={form.grano} onChange={e=>f('grano',e.target.value)} style={{width:'100%'}}>
              {GRANOS.map(g=><option key={g}>{g}</option>)}
            </select>
          </div>
          <div className="field"><label className="label">Total cosechado (kg)</label>
            <input className="input" type="number" value={form.neto_romaneo} onChange={e=>f('neto_romaneo',e.target.value)} style={{width:'100%'}} required/>
          </div>
        </div>

        {ciclosGrano.length > 0 && (
          <div className="field"><label className="label">Lote</label>
            <select className="select" value={cicloElegido} onChange={e=>f('ciclo_id',e.target.value)} style={{width:'100%'}}>
              <option value="">Sin lote: se reparte por hectárea</option>
              {ciclosGrano.map(c=><option key={c.id} value={c.id}>{c.lote} · {c.cultivo} ({parseFloat(c.ha)} ha)</option>)}
            </select>
          </div>
        )}

        {/* Distribución por kg */}
        <div style={{ background: campanha2526 ? '#EAF2F8' : '#F5F0E8', border:`1px solid ${campanha2526 ? '#7A9EAD' : '#D8C9A8'}`, borderRadius:8, padding:'12px 14px' }}>
          <div style={{ fontSize:11, fontWeight:600, color: campanha2526 ? '#2C5A6A' : '#7A6040', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:10 }}>
            {campanha2526 ? 'Distribución personalizada (kg)' : 'Distribución — calculada automáticamente (27% / 50% / 50%)'}
          </div>
          {campanha2526 ? (
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10 }}>
              {[['kg_alquiler','Alquiler (padre)','#A0714F'],['kg_fer','Fer','#4A7C3F'],['kg_leo','Leo','#C8A96E']].map(([k,lbl,col]) => (
                <div key={k}>
                  <div style={{ fontSize:10, color: col, fontWeight:600, textTransform:'uppercase', marginBottom:4 }}>{lbl}</div>
                  <input type="number" value={form[k]} onChange={e=>f(k,e.target.value)} placeholder="0"
                    style={{ ...si, borderColor: col + '88', borderWidth:1.5 }} />
                  {form[k] && <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:2 }}>{((parseFloat(form[k])||0)/1000).toFixed(1)} tn</div>}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10 }}>
              {[['Alquiler (padre)','#A0714F', total * 0.27],['Fer','#4A7C3F', total * 0.365],['Leo','#C8A96E', total * 0.365]].map(([lbl,col,kg]) => (
                <div key={lbl} style={{ background:'white', borderRadius:6, padding:'8px 10px', border:`1px solid ${col}44` }}>
                  <div style={{ fontSize:10, color:col, fontWeight:600, textTransform:'uppercase', marginBottom:4 }}>{lbl}</div>
                  <div style={{ fontSize:16, fontWeight:600, color:col }}>{(kg/1000).toFixed(1)} tn</div>
                  <div style={{ fontSize:10, color:'var(--text-muted)' }}>{Math.round(kg).toLocaleString('es-AR')} kg</div>
                </div>
              ))}
            </div>
          )}
          {campanha2526 && total > 0 && (
            <div style={{ marginTop:10, padding:'6px 10px', background: distOk ? '#EBF4E8' : '#FAECE7', borderRadius:6, border:`1px solid ${distOk ? '#9DC87A' : '#F0997B'}`, fontSize:12, display:'flex', justifyContent:'space-between' }}>
              <span style={{ color: distOk ? 'var(--musgo)' : '#993C1D' }}>
                {distOk ? '✓ La distribución cierra' : `⚠ Diferencia: ${Math.round(diff).toLocaleString('es-AR')} kg`}
              </span>
              <span style={{ color:'var(--text-muted)' }}>Total: {(sumDist/1000).toFixed(1)} / {(total/1000).toFixed(1)} tn</span>
            </div>
          )}
        </div>

        <div style={{display:'flex',gap:8}}>
          <button className="btn btn-primary" type="submit" disabled={saving}>{saving?'Guardando...':'Guardar cosecha'}</button>
          <button className="btn btn-secondary" type="button" onClick={onCancel}>Cancelar</button>
        </div>
      </form>
    </div>
  )
}

function VtMultiSelect({ label, options, selected, onChange, placeholder }) {
  const [open, setOpen] = React.useState(false)
  const ref = useRef()

  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const toggle = (opt) => onChange(selected.includes(opt) ? selected.filter(s=>s!==opt) : [...selected, opt])
  const label_ = selected.length === 0 ? placeholder : selected.length === 1 ? selected[0] : `${selected.length} selec.`

  return (
    <div style={{ position:'relative' }} ref={ref}>
      <button type="button" onClick={() => setOpen(o=>!o)}
        style={{ display:'flex', alignItems:'center', gap:6, padding:'6px 10px', border:'1px solid', borderRadius:6, fontSize:12, cursor:'pointer', fontFamily:'inherit', whiteSpace:'nowrap', background: selected.length > 0 ? '#EBF4E8' : '#F5F0E4', color: selected.length > 0 ? '#2E4F26' : '#3B2E1E', borderColor: selected.length > 0 ? '#9DC87A' : '#D8C9A8', fontWeight: selected.length > 0 ? 500 : 400 }}>
        <span style={{ fontSize:10, color: selected.length > 0 ? '#4A7C3F' : '#A08060', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', marginRight:2 }}>{label}</span>
        {label_}
        {selected.length > 1 && <span style={{ background:'#4A7C3F', color:'#F5F0E4', borderRadius:10, padding:'1px 5px', fontSize:10, fontWeight:600 }}>{selected.length}</span>}
        <span style={{ fontSize:9, color:'#A08060', marginLeft:2 }}>▾</span>
      </button>
      {open && (
        <div style={{ position:'absolute', top:'calc(100% + 3px)', left:0, zIndex:200, background:'#FDFAF4', border:'1px solid #D8C9A8', borderRadius:8, padding:4, minWidth:170, boxShadow:'0 4px 16px rgba(59,46,30,.13)' }}>
          {options.map(opt => (
            <div key={opt} onClick={() => toggle(opt)}
              style={{ display:'flex', alignItems:'center', gap:8, padding:'7px 10px', borderRadius:5, cursor:'pointer', fontSize:12, color:'#3B2E1E', background: selected.includes(opt) ? '#EBF4E8' : 'transparent' }}>
              <div style={{ width:14, height:14, border:'1px solid', borderColor: selected.includes(opt) ? '#4A7C3F' : '#C8B89A', borderRadius:3, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:9, background: selected.includes(opt) ? '#4A7C3F' : 'transparent', color:'#fff' }}>
                {selected.includes(opt) && '✓'}
              </div>
              {opt}
            </div>
          ))}
          {selected.length > 0 && (
            <div onClick={() => { onChange([]); setOpen(false) }}
              style={{ padding:'6px 10px', fontSize:11, color:'#A0714F', cursor:'pointer', textAlign:'center', borderTop:'1px solid #EDE0C8', marginTop:2 }}>
              Limpiar
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Componente principal ────────────────────────────────────────────────────

// ── FormContrato — componente separado para evitar hooks en IIFE ─────────────
function FormContrato({ contrato, onSave, onCancel, fetchAll, supabase, CAMPANHAS, COMPRADORES_CT }) {
  const PRODUCTOS_CT = GRANOS
  const isEdit = !!contrato
  const emptyForm = { fecha_cierre:new Date().toISOString().split('T')[0], campanha:'25-26', producto:'Soja', numero_contrato:'', volumen:'', unidad:'tn', precio:'', moneda:'USD', tipo_cambio:'', fecha_entrega:'', a_nombre:'ambos', comprador:'', observaciones:'' }
  const [form, setForm] = useState(isEdit ? {
    fecha_cierre:    contrato.fecha_cierre || new Date().toISOString().split('T')[0],
    campanha:        contrato.campanha || '25-26',
    producto:        contrato.producto || 'Soja',
    numero_contrato: contrato.numero_contrato || '',
    volumen:         contrato.volumen ?? '',
    unidad:          contrato.unidad || 'tn',
    precio:          contrato.precio ?? '',
    moneda:          contrato.moneda || 'USD',
    tipo_cambio:     contrato.tipo_cambio ?? '',
    fecha_entrega:   contrato.fecha_entrega || '',
    a_nombre:        contrato.a_nombre || 'ambos',
    comprador:       contrato.comprador || '',
    observaciones:   contrato.observaciones || '',
  } : emptyForm)
  const f = (k,v) => setForm(p => ({...p,[k]:v}))
  const [saving, setSaving] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [tcMsg, setTcMsg] = useState('')
  const esARS = form.moneda === 'ARS'
  const montoCalc = (parseFloat(form.volumen)||0) * (parseFloat(form.precio)||0)
  const tcNum = parseFloat(form.tipo_cambio) || 0
  const montoUSDCalc = esARS ? (tcNum > 0 ? montoCalc / tcNum : 0) : montoCalc

  // Autocompletar tipo de cambio: cotización oficial más cercana anterior a la fecha de cierre
  useEffect(() => {
    if (!esARS || !form.fecha_cierre) { setTcMsg(''); return }
    supabase.from('cotizaciones_usd').select('fecha,venta').eq('tipo','oficial')
      .lte('fecha', form.fecha_cierre).order('fecha', { ascending:false }).limit(1).maybeSingle()
      .then(({ data }) => {
        if (data?.venta) {
          setForm(p => p.tipo_cambio ? p : { ...p, tipo_cambio: data.venta })
          setTcMsg(`Oficial ${fmtFecha(data.fecha)}: $${parseFloat(data.venta).toLocaleString('es-AR')}`)
        } else setTcMsg('Sin cotización guardada para esa fecha — ingresala manualmente')
      })
  }, [esARS, form.fecha_cierre])

  async function handleSave(e) {
    e.preventDefault()
    if (form.moneda === 'ARS' && !(parseFloat(form.tipo_cambio) > 0)) { alert('Falta el tipo de cambio del contrato en pesos.'); return }
    setSaving(true)
    asegurarMaestro('comprador', form.comprador, COMPRADORES)
    const payload = { ...form, volumen:parseFloat(form.volumen)||null, precio:parseFloat(form.precio)||null, monto_total:montoCalc||null, tipo_cambio: form.moneda==='ARS' ? (parseFloat(form.tipo_cambio)||null) : null }
    if (isEdit) {
      await supabase.from('contratos').update(payload).eq('id', contrato.id)
    } else {
      await supabase.from('contratos').insert(payload)
    }
    setSaving(false); onSave()
  }
  async function handleDelete() {
    setSaving(true)
    await supabase.from('contratos').delete().eq('id', contrato.id)
    setSaving(false); onSave()
  }

  return (
    <div className="card mb-3" style={{ background: isEdit ? '#FFF9EE' : '#F9F6EE', borderColor: isEdit ? '#C8A96E' : 'var(--paja)' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
        <h3 style={{ margin:0 }}>{isEdit ? `Editando contrato${contrato.numero_contrato ? ' #'+contrato.numero_contrato : ''}` : 'Nuevo contrato'}</h3>
        {isEdit && !confirmDel && (
          <button onClick={()=>setConfirmDel(true)} style={{ background:'#FAECE7', border:'1px solid #F0997B', borderRadius:6, padding:'5px 10px', fontSize:12, cursor:'pointer', color:'#993C1D' }}>
            🗑 Eliminar
          </button>
        )}
        {isEdit && confirmDel && (
          <div style={{ display:'flex', gap:6, alignItems:'center' }}>
            <span style={{ fontSize:12, color:'#993C1D' }}>¿Eliminar?</span>
            <button onClick={handleDelete} disabled={saving} style={{ background:'#993C1D', color:'white', border:'none', borderRadius:6, padding:'5px 10px', fontSize:12, cursor:'pointer' }}>Sí</button>
            <button onClick={()=>setConfirmDel(false)} style={{ background:'transparent', border:'1px solid var(--border)', borderRadius:6, padding:'5px 10px', fontSize:12, cursor:'pointer' }}>No</button>
          </div>
        )}
      </div>
      <form onSubmit={handleSave} style={{ display:'flex', flexDirection:'column', gap:14 }}>
        <div className="grid-2">
          <div className="field"><label className="label">Fecha cierre</label>
            <input className="input" type="date" value={form.fecha_cierre} onChange={e=>f('fecha_cierre',e.target.value)} style={{width:'100%'}}/>
          </div>
          <div className="field"><label className="label">Campaña</label>
            <select className="select" value={form.campanha} onChange={e=>f('campanha',e.target.value)} style={{width:'100%'}}>
              {CAMPANHAS.map(c=><option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Producto</label>
            <select className="select" value={form.producto} onChange={e=>f('producto',e.target.value)} style={{width:'100%'}}>
              {PRODUCTOS_CT.map(p=><option key={p}>{p}</option>)}
            </select>
          </div>
          <div className="field"><label className="label">N° de contrato</label>
            <input className="input" value={form.numero_contrato} onChange={e=>f('numero_contrato',e.target.value)} placeholder="ej: 12345 / FYO-2025-001" style={{width:'100%'}}/>
          </div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Comprador</label>
            <input className="input" value={form.comprador} onChange={e=>f('comprador',e.target.value)} placeholder="FYO, Bunge..." list="ct-compradores" style={{width:'100%'}}/>
            <datalist id="ct-compradores">{COMPRADORES_CT.map(c=><option key={c} value={c}/>)}</datalist>
          </div>
          <div className="field"><label className="label">A nombre de</label>
            <div style={{display:'flex',gap:6}}>
              {['Fer','Leo','ambos'].map(o=>(
                <button key={o} type="button" onClick={()=>f('a_nombre',o)}
                  style={{ flex:1, padding:'8px 4px', borderRadius:6, fontSize:12, cursor:'pointer', border:'1px solid', fontFamily:'inherit', background:form.a_nombre===o?'var(--pasto)':'transparent', color:form.a_nombre===o?'#F5F0E4':'var(--arcilla)', borderColor:form.a_nombre===o?'var(--pasto)':'var(--border)' }}>{o}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid-2">
          <div className="field"><label className="label">Volumen</label>
            <div style={{display:'flex',gap:6}}>
              <input className="input" type="number" value={form.volumen} onChange={e=>f('volumen',e.target.value)} placeholder="0" style={{width:'100%'}}/>
              <select className="select" value={form.unidad} onChange={e=>f('unidad',e.target.value)} style={{width:80,flexShrink:0}}>
                {['tn','qq','kg'].map(o=><option key={o}>{o}</option>)}
              </select>
            </div>
          </div>
          <div className="field"><label className="label">Precio</label>
            <div style={{display:'flex',gap:6}}>
              <input className="input" type="number" value={form.precio} onChange={e=>f('precio',e.target.value)} placeholder="0.00" style={{width:'100%'}}/>
              <select className="select" value={form.moneda} onChange={e=>f('moneda',e.target.value)} style={{width:80,flexShrink:0}}>
                {['USD','ARS'].map(o=><option key={o}>{o}</option>)}
              </select>
            </div>
          </div>
        </div>
        {esARS && (
          <div className="field"><label className="label">Tipo de cambio (ARS/USD)</label>
            <input className="input" type="number" step="0.01" value={form.tipo_cambio} onChange={e=>f('tipo_cambio',e.target.value)} placeholder="1400" style={{width:'100%'}}/>
            {tcMsg && <div style={{fontSize:11,color:'var(--text-muted)',marginTop:4}}>{tcMsg}</div>}
          </div>
        )}
        {montoCalc > 0 && (
          <div style={{ background:'var(--verde-light)', border:'1px solid var(--brote)', borderRadius:8, padding:'10px 14px', display:'flex', justifyContent:'space-between' }}>
            <span style={{ fontSize:12, color:'var(--musgo)' }}>Monto total</span>
            <span style={{ textAlign:'right' }}>
              <span style={{ fontSize:18, fontWeight:600, color:'var(--musgo)' }}>{form.moneda==='USD'?'U$S ':'$ '}{montoCalc.toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:0})}</span>
              {esARS && tcNum > 0 && <div style={{ fontSize:11, color:'var(--text-muted)' }}>≈ U$S {Math.round(montoUSDCalc).toLocaleString('es-AR')} · U$S {((parseFloat(form.precio)||0)/tcNum).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}/{form.unidad}</div>}
            </span>
          </div>
        )}
        <div className="grid-2">
          <div className="field"><label className="label">Fecha entrega</label>
            <input className="input" type="date" value={form.fecha_entrega} onChange={e=>f('fecha_entrega',e.target.value)} style={{width:'100%'}}/>
          </div>
          <div className="field"><label className="label">Observaciones</label>
            <input className="input" value={form.observaciones} onChange={e=>f('observaciones',e.target.value)} placeholder="Condiciones, aclaraciones..." style={{width:'100%'}}/>
          </div>
        </div>
        <div style={{display:'flex',gap:8}}>
          <button className="btn btn-primary" type="submit" disabled={saving}>{saving?'Guardando...':(isEdit?'Guardar cambios':'Guardar contrato')}</button>
          <button className="btn btn-secondary" type="button" onClick={onCancel}>Cancelar</button>
        </div>
      </form>
    </div>
  )
}

export default function Ventas() {
  const [viajes,  setViajes]  = useState([])
  const [contratos, setContratos] = useState([])
  const [cosecha, setCosecha] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab]         = useState('resumen')
  const [showForm,    setShowForm]    = useState(false)
  const [showCosecha, setShowCosecha] = useState(false)
  const [cosechaEdit, setCosechaEdit] = useState(null)
  const [showFormCt, setShowFormCt] = useState(false)
  const [ctEditando, setCtEditando] = useState(null)
  const [fCtCampanha, setFCtCampanha] = useState('Todas')
  const [fCtProducto, setFCtProducto] = useState('Todos')
  const [fCtNombre, setFCtNombre]     = useState('Todos')
  const [fCampanha, setFCampanha] = useState([])
  const [fGrano,    setFGrano]    = useState([])
  const [agrupSoja, setAgrupSoja] = useState(() => { try { return localStorage.getItem('ventas_agrup_soja') === '1' } catch { return false } })
  const [fTipo,     setFTipo]     = useState([])
  const [fTitular,  setFTitular]  = useState([])
  const [busqueda,  setBusqueda]  = useState('')
  const [editando,  setEditando]  = useState(null)
  // viaje_id -> { transporte (empresa), chofer } del pesaje de Balanza vinculado
  const [viajesBalanza, setViajesBalanza] = useState(() => new Map())

  const { puedeEditar, isAdmin } = useAuth()
  const puedeEditar_ = isAdmin || puedeEditar('ventas')

  useEffect(() => { fetchAll() }, [])
  // Al volver a Viajes se refresca: los pesos editados en Balanza se propagan por trigger en la base
  useEffect(() => { if (tab === 'viajes') fetchAll() }, [tab])

  async function fetchAll() {
    setLoading(true)
    try {
      const [v, ct, c, pz] = await Promise.all([
        supabase.from('granos_viajes').select('*').order('fecha', { ascending: false }),
        supabase.from('contratos').select('*').order('fecha_cierre', { ascending: false }),
        supabase.from('granos_cosecha').select('*').order('fecha', { ascending: false }),
        supabase.from('granos_pesajes').select('viaje_id, transporte, chofer, ticket_numero').not('viaje_id', 'is', null),
      ])
      setViajes(v.data || [])
      if (pz.data) setViajesBalanza(new Map(pz.data.map(p => [p.viaje_id, { transporte: p.transporte, chofer: p.chofer, ticket_numero: p.ticket_numero }])))
      setContratos(ct.data || [])
      setCosecha(c.data || [])
    } catch (e) {
      // Sin conexión u otro error de red: se mantiene lo que haya y la página abre igual (la tab Balanza funciona offline)
    } finally {
      setLoading(false)
    }
  }

  async function saveViaje(id, form) {
    asegurarMaestro('comprador', form.comprador, COMPRADORES)
    asegurarMaestro('titular', form.titular, TITULARES)
    const netoCalc = (parseFloat(form.bruto)||0) - (parseFloat(form.tara)||0)
    const difCalc  = (form.kg_descargados === '' || form.kg_descargados == null) ? null : (parseFloat(form.kg_descargados)||0) - netoCalc
    const clean    = v => (v === '' || v === undefined) ? null : v
    const num      = v => { const n = parseFloat(v); return isNaN(n) ? null : n }
    // Neto Romaneo: si no se cargó a mano, se calcula con lo que haya (mermas ausentes = 0)
    const kgDesc   = num(form.kg_descargados)
    const mermaTot = (num(form.merma_vol)||0) + (num(form.merma_h)||0) + (num(form.merma_s)||0)
    const netoRomaneoFinal = num(form.neto_romaneo) ?? (kgDesc != null ? kgDesc - mermaTot : null)
    await supabase.from('granos_viajes').update({
      fecha:             clean(form.fecha),
      campanha:          clean(form.campanha),
      tipo:              clean(form.tipo),
      ncp:               clean(form.ncp),
      ctg:               clean(form.ctg),
      grano:             clean(form.grano),
      titular:           clean(form.titular),
      comprador:         clean(form.comprador),
      flete_pagador:     clean(form.flete_pagador),
      patente:           clean(form.patente),
      transporte:        clean(form.transporte),
      bruto:             num(form.bruto),
      tara:              num(form.tara),
      neto:              netoCalc || null,
      kg_descargados:    num(form.kg_descargados),
      dif_puerto:        difCalc || null,
      merma_vol:         num(form.merma_vol),
      merma_h:           num(form.merma_h),
      merma_s:           num(form.merma_s),
      neto_romaneo:      netoRomaneoFinal,
      h_pct:             num(form.h_pct),
      contrato_aplicado: clean(form.contrato_aplicado),
    }).eq('id', id)
    setEditando(null)
    await fetchAll()
  }

  async function desvincularBalanza(v) {
    const pzB = viajesBalanza.get(v.id)
    if (!window.confirm(`¿Desvincular la CP ${v.ncp || ''} del pesaje de Balanza${pzB?.ticket_numero ? ' N° ' + pzB.ticket_numero : ''}?\nLa CP queda sin kilos de balanza (bruto/tara/neto vacíos) y el pesaje vuelve a "Pendiente CP" para vincularlo con la correcta.`)) return
    const { error } = await supabase.from('granos_pesajes')
      .update({ viaje_id: null, estado: 'pendiente_cp', ncp: null }).eq('viaje_id', v.id)
    if (error) { alert('Error al desvincular: ' + error.message); return }
    await fetchAll()
  }

  async function deleteViaje(id) {
    await supabase.from('granos_viajes').delete().eq('id', id)
    setEditando(null)
    await fetchAll()
  }

  // Filtros
  const matchArr = (arr, val) => arr.length === 0 || arr.includes(val)
  // Agrupar Soja + Soja semilla: gk() lleva 'Soja semilla' a 'Soja' cuando el agrupado está activo
  const gk = g => (agrupSoja && g === 'Soja semilla') ? 'Soja' : g
  const gLabel = g => (agrupSoja && g === 'Soja') ? 'Soja + semilla' : g
  function toggleAgrupSoja(on) {
    setAgrupSoja(on)
    try { localStorage.setItem('ventas_agrup_soja', on ? '1' : '0') } catch { /* sin storage */ }
    if (on) setFGrano(prev => [...new Set(prev.map(x => x === 'Soja semilla' ? 'Soja' : x))])
  }
  const filtered = viajes.filter(v => {
    if (!matchArr(fCampanha, v.campanha)) return false
    if (!(fGrano.length === 0 || fGrano.map(gk).includes(gk(v.grano)))) return false
    if (!matchArr(fTipo, v.tipo))         return false
    if (!matchArr(fTitular, v.titular))   return false
    if (busqueda) {
      const b = busqueda.toLowerCase()
      const pzB = viajesBalanza.get(v.id)
      return [v.titular, v.comprador, v.grano, v.ncp, v.ctg, v.contrato_aplicado, v.patente, v.flete_pagador, v.transporte, pzB?.transporte, pzB?.chofer]
        .some(x => x && x.toLowerCase().includes(b))
    }
    return true
  })

  const cosechaFiltrada = cosecha.filter(c => matchArr(fCampanha, c.campanha))

  // Totales
  const totalRomaneo = filtered.reduce((a,b) => a + (b.neto_romaneo||0), 0)
  const totalNeto    = filtered.reduce((a,b) => a + (b.neto||0), 0)
  const totalDif     = filtered.reduce((a,b) => a + (b.dif_puerto||0), 0)
  const totalViajes  = filtered.length

  // Por grano
  const byGrano = {}
  filtered.forEach(v => {
    if (!byGrano[gk(v.grano)]) byGrano[gk(v.grano)] = { vendido: 0, count: 0 }
    byGrano[gk(v.grano)].vendido += v.neto_romaneo || 0
    byGrano[gk(v.grano)].count   += 1
  })
  cosechaFiltrada.forEach(c => {
    if (!byGrano[gk(c.grano)]) byGrano[gk(c.grano)] = { vendido: 0, count: 0 }
    byGrano[gk(c.grano)].cosecha = (byGrano[gk(c.grano)].cosecha||0) + (c.neto_romaneo||0)
  })

  // Por titular
  const byTitular = {}
  filtered.forEach(v => {
    const t = v.titular || 'Sin titular'
    if (!byTitular[t]) byTitular[t] = 0
    byTitular[t] += v.neto_romaneo || 0
  })

  const granos = Object.keys(byGrano)

  // Distribución — por grano individual (no agrupado en categorias)
  const distrib = [...new Set(GRANOS.map(gk))].map(grano => {
    const cosechasGrano = cosechaFiltrada.filter(c => gk(c.grano) === grano)
    const cosechaTotal  = cosechasGrano.reduce((a,b) => a + (b.neto_romaneo||0), 0)
    if (cosechaTotal === 0) return null
    // Si algún registro tiene kg personalizados, usarlos (suma de todos los registros del grano)
    const tieneKgPersonalizado = cosechasGrano.some(c => c.kg_alquiler != null || c.kg_fer != null || c.kg_leo != null)
    let alquiler, cuotaFer, cuotaLeo
    if (tieneKgPersonalizado) {
      alquiler  = cosechasGrano.reduce((a,b) => a + (b.kg_alquiler||0), 0)
      cuotaFer  = cosechasGrano.reduce((a,b) => a + (b.kg_fer||0), 0)
      cuotaLeo  = cosechasGrano.reduce((a,b) => a + (b.kg_leo||0), 0)
    } else {
      alquiler  = cosechaTotal * ALQUILER_PCT
      const disponible = cosechaTotal * (1 - ALQUILER_PCT)
      cuotaFer  = disponible / 2
      cuotaLeo  = disponible / 2
    }
    const viajesCat  = viajes.filter(v => matchArr(fCampanha, v.campanha) && gk(v.grano) === grano && v.tipo === 'Venta')
    const vendidoFer = viajesCat.filter(v => v.titular === 'Fer').reduce((a,b) => a + (b.neto_romaneo||0), 0)
    const vendidoLeo = viajesCat.filter(v => v.titular === 'Leo').reduce((a,b) => a + (b.neto_romaneo||0), 0)
    const viajesAlq  = viajes.filter(v => matchArr(fCampanha, v.campanha) && gk(v.grano) === grano && v.tipo === 'Alquiler')
    const entregadoAlquiler = viajesAlq.reduce((a,b) => a + (b.neto_romaneo||0), 0)
    // Contratos por persona (tn/qq/kg -> kg). "ambos" se reparte 50/50
    const toKgCt = ct => { const vv = ct.volumen||0; return ct.unidad==='qq' ? vv*100 : ct.unidad==='kg' ? vv : vv*1000 }
    const ctGrano = contratos.filter(ct => matchArr(fCampanha, ct.campanha) && gk(ct.producto) === grano)
    const ctFerKg = ctGrano.filter(ct=>ct.a_nombre==='Fer').reduce((a,c)=>a+toKgCt(c),0)
                  + ctGrano.filter(ct=>ct.a_nombre==='ambos').reduce((a,c)=>a+toKgCt(c)/2,0)
    const ctLeoKg = ctGrano.filter(ct=>ct.a_nombre==='Leo').reduce((a,c)=>a+toKgCt(c),0)
                  + ctGrano.filter(ct=>ct.a_nombre==='ambos').reduce((a,c)=>a+toKgCt(c)/2,0)
    return {
      grano, cosechaTotal, alquiler, cuotaFer, cuotaLeo,
      vendidoFer, vendidoLeo, entregadoAlquiler,
      tieneKgPersonalizado, ctFerKg, ctLeoKg,
      restanteFer:      cuotaFer  - vendidoFer,
      restanteLeo:      cuotaLeo  - vendidoLeo,
      restanteAlquiler: alquiler  - entregadoAlquiler,
    }
  }).filter(Boolean)


  return (
    <div>
      <style>{CSS}</style>

      <div className="flex-between mb-2">
        <div>
          <h2>Ventas / Granos</h2>
          <p style={{ fontSize:12, color:'var(--arcilla)', marginTop:2 }}>
            {totalViajes} viajes · {fmtTn(totalRomaneo)} neto romaneo
          </p>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => setShowCosecha(v=>!v)}>
            {showCosecha ? 'Cancelar' : '+ Cosecha'}
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowForm(v=>!v)}>
            {showForm ? 'Cancelar' : '+ Viaje'}
          </button>
        </div>
      </div>

      {showCosecha && <FormCosecha onSave={async()=>{setShowCosecha(false);await fetchAll()}} onCancel={()=>setShowCosecha(false)} />}
      {showForm    && <FormViaje  onSave={async()=>{setShowForm(false);  await fetchAll()}} onCancel={()=>setShowForm(false)} />}

      {/* Filtros globales - ocultar en tab contratos y balanza */}
      {tab !== 'contratos' && tab !== 'balanza' && (
      <div style={{ display:'flex', gap:8, marginBottom:14, flexWrap:'wrap', alignItems:'center' }}>
        <VtMultiSelect label="Campaña"  options={CAMPANHAS}  selected={fCampanha}  onChange={setFCampanha}  placeholder="Todas" />
        <VtMultiSelect label="Grano"    options={[...new Set(viajes.map(v=>gk(v.grano)).filter(Boolean))].sort()} selected={fGrano} onChange={setFGrano} placeholder="Todos" />
        <label title="Suma Soja y Soja semilla como un solo grano en Resumen, Distribución y Pesada vs Puerto" style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, cursor:'pointer', color:'var(--arcilla)', userSelect:'none' }}>
          <input type="checkbox" checked={agrupSoja} onChange={e => toggleAgrupSoja(e.target.checked)} />
          Agrupar Soja + Soja semilla
        </label>
        <VtMultiSelect label="Tipo"     options={TIPOS}      selected={fTipo}      onChange={setFTipo}      placeholder="Todos" />
        <VtMultiSelect label="Titular"  options={[...new Set(viajes.map(v=>v.titular).filter(Boolean))].sort()} selected={fTitular} onChange={setFTitular} placeholder="Todos" />
        {(fCampanha.length + fGrano.length + fTipo.length + fTitular.length) > 0 && (
          <button onClick={() => { setFCampanha([]); setFGrano([]); setFTipo([]); setFTitular([]) }}
            style={{ padding:'6px 10px', border:'1px solid #D8C9A8', borderRadius:6, fontSize:11, cursor:'pointer', background:'transparent', color:'var(--arcilla)', fontFamily:'inherit' }}>
            Limpiar filtros
          </button>
        )}
      </div>
      )}

      {/* Tabs */}
      <div className="vt-tabs">
        {[['resumen','Resumen'],['cosecha','Cosecha'],['distribucion','Distribución'],['viajes','Viajes'],['contratos','Contratos'],['mermas','Pesada vs Puerto'],['balanza','Balanza']].map(([id,lbl]) => (
          <button key={id} className={`vt-tab${tab===id?' on':''}`} onClick={()=>setTab(id)}>{lbl}</button>
        ))}
      </div>

      {/* Stats */}
      {tab !== 'balanza' && (
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,minmax(0,1fr))', gap:10, marginBottom:16 }}>
        <StatCard label="Neto Romaneo"      value={fmtTn(totalRomaneo)} sub={`${totalViajes} viajes`} color="#4A7C3F" pct={80} />
        <StatCard label="Pesada campo"      value={fmtTn(totalNeto)}    sub="neto campo"              color="#7A9EAD" pct={85} />
        <StatCard label="Dif. campo/puerto" value={fmtKg(Math.abs(totalDif))} sub={totalDif > 0 ? 'a favor' : 'en contra'} color={totalDif >= 0 ? '#4A7C3F' : '#A0714F'} pct={40} />
        <StatCard label="Camiones"          value={totalViajes.toString()} sub={`${filtered.length} viajes`} color="#C8A96E" pct={60} />
      </div>
      )}

      {/* ─────────── RESUMEN ─────────── */}
      {tab === 'resumen' && (
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
          <div className="card">
            <h3 style={{ fontSize:14, marginBottom:14 }}>Por grano — % cosecha vendida</h3>
            {granos.length === 0
              ? <div style={{ fontSize:13, color:'var(--arcilla)' }}>Sin datos</div>
              : granos.map(g => {
                const data = byGrano[g]
                const pct  = data.cosecha ? Math.min((data.vendido/data.cosecha)*100,100) : null
                const col  = GRANO_COLOR[g] || '#888'
                return (
                  <div key={g} style={{ marginBottom:14 }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                        <div style={{ width:10, height:10, borderRadius:'50%', background:col, flexShrink:0 }}/>
                        <span style={{ fontSize:13, fontWeight:500 }}>{gLabel(g)}</span>
                        <span style={{ fontSize:11, color:'var(--text-muted)' }}>({data.count} viajes)</span>
                      </div>
                      <div style={{ textAlign:'right' }}>
                        <span style={{ fontSize:13, fontWeight:600 }}>{fmtTn(data.vendido)}</span>
                        {data.cosecha && <span style={{ fontSize:11, color:'var(--text-muted)', marginLeft:6 }}>de {fmtTn(data.cosecha)}</span>}
                      </div>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <div className="vt-prog-wrap">
                        <div className="vt-prog-fill" style={{ width: pct ? `${pct}%`:'100%', background: col, opacity: pct ? 1 : 0.3 }}/>
                      </div>
                      <span style={{ fontSize:12, fontWeight:600, color:col, width:40, textAlign:'right', flexShrink:0 }}>
                        {pct ? `${Math.round(pct)}%` : '—'}
                      </span>
                    </div>
                    {data.cosecha && (
                      <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:3 }}>
                        Queda: {fmtTn(data.cosecha - data.vendido)} · Cosecha total: {fmtTn(data.cosecha)}
                      </div>
                    )}
                  </div>
                )
              })}
          </div>
          <div className="card">
            <h3 style={{ fontSize:14, marginBottom:14 }}>Por titular</h3>
            {Object.entries(byTitular).sort((a,b)=>b[1]-a[1]).map(([tit, vol]) => (
              <div key={tit} style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 0', borderBottom:'1px solid #EDE0C8' }}>
                <div style={{ width:32, height:32, borderRadius:'50%', background:'var(--verde-light)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:600, color:'var(--musgo)', flexShrink:0 }}>
                  {tit.slice(0,2).toUpperCase()}
                </div>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:13, fontWeight:500 }}>{tit}</div>
                  <div style={{ height:6, background:'#E8D5A3', borderRadius:3, marginTop:4, overflow:'hidden' }}>
                    <div style={{ height:6, borderRadius:3, background:'var(--pasto)', width:`${vol/totalRomaneo*100}%` }}/>
                  </div>
                </div>
                <div style={{ textAlign:'right', flexShrink:0 }}>
                  <div style={{ fontSize:14, fontWeight:600 }}>{fmtTn(vol)}</div>
                  <div style={{ fontSize:11, color:'var(--text-muted)' }}>{totalRomaneo ? Math.round(vol/totalRomaneo*100) : 0}%</div>
                </div>
              </div>
            ))}
          </div>

        {/* ── Panel contratos en resumen ── */}
        {(() => {
          const ctRes = contratos.filter(ct => fCampanha.length === 0 || fCampanha.includes(ct.campanha))
          if (ctRes.length === 0 && distrib.length === 0) return null

          // Para cada grano en distrib, calcular contratos y entregas por persona
          const granoData = distrib.map(d => {
            const grano = d.grano

            // Contratos por persona (tn -> kg). "ambos" se parte 50/50
            const toKg = ct => {
              const v = ct.volumen || 0
              return ct.unidad === 'qq' ? v * 100 : ct.unidad === 'kg' ? v : v * 1000
            }
            const ctGrano = ctRes.filter(ct => gk(ct.producto) === grano)
            const ctFerKg   = ctGrano.filter(ct => ct.a_nombre === 'Fer').reduce((a,c) => a + toKg(c), 0)
                            + ctGrano.filter(ct => ct.a_nombre === 'ambos').reduce((a,c) => a + toKg(c) / 2, 0)
            const ctLeoKg   = ctGrano.filter(ct => ct.a_nombre === 'Leo').reduce((a,c) => a + toKg(c), 0)
                            + ctGrano.filter(ct => ct.a_nombre === 'ambos').reduce((a,c) => a + toKg(c) / 2, 0)
            const nCtFer = ctGrano.filter(ct => ct.a_nombre === 'Fer' || ct.a_nombre === 'ambos').length
            const nCtLeo = ctGrano.filter(ct => ct.a_nombre === 'Leo' || ct.a_nombre === 'ambos').length

            return {
              grano,
              cosechaTotal: d.cosechaTotal,
              // Fer
              cuotaFer:   d.cuotaFer,
              ctFerKg,
              nCtFer,
              dispFer:    d.cuotaFer - ctFerKg,
              entregFer:  d.vendidoFer,
              restFer:    ctFerKg - d.vendidoFer,
              // Leo
              cuotaLeo:   d.cuotaLeo,
              ctLeoKg,
              nCtLeo,
              dispLeo:    d.cuotaLeo - ctLeoKg,
              entregLeo:  d.vendidoLeo,
              restLeo:    ctLeoKg - d.vendidoLeo,
            }
          }).filter(d => d.cosechaTotal > 0)

          if (granoData.length === 0) return null

          const col = { Fer:'#4A7C3F', Leo:'#C8A96E' }
          const bg  = { Fer:'#F0F7EE', Leo:'#FAF5EC' }
          const bd  = { Fer:'#9DC87A', Leo:'#D8C9A8' }

          return (
            <div style={{ marginTop:14, gridColumn:'1/-1' }}>
              <h3 style={{ fontSize:14, margin:'0 0 12px 0' }}>Contratos y distribución</h3>
              {granoData.map(d => (
                <div key={d.grano} className="card" style={{ marginBottom:14, padding:'16px 18px' }}>
                  {/* Header grano */}
                  <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14 }}>
                    <div style={{ width:12, height:12, borderRadius:'50%', background:PROD_COLORS[d.grano]||'#888', flexShrink:0 }}/>
                    <span style={{ fontSize:15, fontWeight:600, color:'var(--tierra)' }}>{gLabel(d.grano)}</span>
                    <span style={{ fontSize:11, color:'var(--text-muted)' }}>Cosecha total: {fmtTn(d.cosechaTotal)}</span>
                  </div>
                  {/* Dos columnas Fer | Leo */}
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                    {[
                      { nombre:'Fer', cuota:d.cuotaFer, ct:d.ctFerKg, nCt:d.nCtFer, disp:d.dispFer, entreg:d.entregFer, rest:d.restFer },
                      { nombre:'Leo', cuota:d.cuotaLeo, ct:d.ctLeoKg, nCt:d.nCtLeo, disp:d.dispLeo, entreg:d.entregLeo, rest:d.restLeo },
                    ].map(p => (
                      <div key={p.nombre} style={{ background:bg[p.nombre], border:`1px solid ${bd[p.nombre]}`, borderRadius:10, padding:'14px 16px' }}>
                        {/* Nombre */}
                        <div style={{ fontSize:13, fontWeight:700, color:col[p.nombre], marginBottom:12, textTransform:'uppercase', letterSpacing:'0.06em' }}>{p.nombre}</div>

                        {/* Le corresponde */}
                        <div style={{ marginBottom:10 }}>
                          <div style={{ fontSize:10, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:3 }}>Le corresponde</div>
                          <div style={{ fontSize:20, fontWeight:700, color:col[p.nombre] }}>{fmtTn(p.cuota)}</div>
                        </div>

                        {/* Separador */}
                        <div style={{ height:1, background:bd[p.nombre], margin:'10px 0' }}/>

                        {/* Contratos */}
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:6 }}>
                          <div>
                            <div style={{ fontSize:10, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:2 }}>Contratos ({p.nCt})</div>
                            <div style={{ fontSize:15, fontWeight:600, color:'var(--tierra)' }}>{fmtTn(p.ct)}</div>
                          </div>
                          <div style={{ textAlign:'right' }}>
                            <div style={{ fontSize:10, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:2 }}>Disponible</div>
                            <div style={{ fontSize:13, fontWeight:600, color: p.disp >= 0 ? col[p.nombre] : '#993C1D' }}>
                              {p.disp >= 0 ? `+ ${fmtTn(p.disp)}` : `- ${fmtTn(Math.abs(p.disp))}`}
                            </div>
                          </div>
                        </div>

                        {/* Barra contratos vs corresponde */}
                        <div style={{ height:6, background:'#E8D5A3', borderRadius:3, overflow:'hidden', marginBottom:10 }}>
                          <div style={{ height:6, borderRadius:3, background:col[p.nombre], width:`${Math.min(p.cuota > 0 ? p.ct/p.cuota*100 : 0, 100)}%`, opacity:0.8 }}/>
                        </div>

                        {/* Separador */}
                        <div style={{ height:1, background:bd[p.nombre], margin:'10px 0' }}/>

                        {/* Entregado y quedan */}
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                          <div>
                            <div style={{ fontSize:10, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:2 }}>Entregado</div>
                            <div style={{ fontSize:15, fontWeight:600, color:'var(--musgo)' }}>{fmtTn(p.entreg)}</div>
                          </div>
                          <div style={{ textAlign:'right' }}>
                            <div style={{ fontSize:10, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:2 }}>Quedan de entregar</div>
                            <div style={{ fontSize:13, fontWeight:600, color: p.rest > 0 ? '#993C1D' : 'var(--musgo)' }}>
                              {p.rest > 0 ? fmtTn(p.rest) : '✓ Completo'}
                            </div>
                          </div>
                        </div>

                        {/* Barra entregado vs contratos */}
                        {p.ct > 0 && (
                          <div style={{ height:6, background:'#E8D5A3', borderRadius:3, overflow:'hidden', marginTop:8 }}>
                            <div style={{ height:6, borderRadius:3, background:'var(--musgo)', width:`${Math.min(p.ct > 0 ? p.entreg/p.ct*100 : 0, 100)}%` }}/>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        })()}
        </div>
      )}

        {/* Panel contratos en resumen */}
        {(() => {
          const ctRes = contratos.filter(ct => fCampanha.length === 0 || fCampanha.includes(ct.campanha))
          if (ctRes.length === 0) return null
          const porGrano = {}
          ctRes.forEach(ct => {
            if (!porGrano[ct.producto]) porGrano[ct.producto] = { contractuado:0, monto:0, n:0, entregado:0 }
            porGrano[ct.producto].contractuado += ct.volumen||0
            porGrano[ct.producto].monto        += ct.monto_total||0
            porGrano[ct.producto].n            += 1
          })
          filtered.forEach(v => {
            if (!v.contrato_aplicado) return
            if (!porGrano[v.grano]) porGrano[v.grano] = { contractuado:0, monto:0, n:0, entregado:0 }
            porGrano[v.grano].entregado += v.neto_romaneo||0
          })
          const porComp = { Fer:0, Leo:0, ambos:0 }
          ctRes.forEach(ct => { if (ct.a_nombre in porComp) porComp[ct.a_nombre] += ct.volumen||0 })
          const totalCt = ctRes.reduce((a,b) => a+(b.volumen||0), 0)
          const totalCtM = ctRes.reduce((a,b) => a+(b.monto_total||0), 0)
          return (
            <div style={{ gridColumn:'1/-1', marginTop:4 }}>
              <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
                <h3 style={{ fontSize:14, margin:0 }}>Contratos</h3>
                <span style={{ fontSize:11, color:'var(--text-muted)' }}>{ctRes.length} · {totalCt.toLocaleString('es-AR')} tn · U$S {Math.round(totalCtM).toLocaleString('es-AR')}</span>
                <button className="btn btn-secondary btn-sm" style={{marginLeft:'auto'}} onClick={()=>setTab('contratos')}>Ver todos</button>
              </div>
            </div>
          )
        })()}

      {/* ─────────── VIAJES (con edición inline) ─────────── */}
      {tab === 'viajes' && (
        <div>
          <div style={{ marginBottom:10, position:'relative' }}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--arcilla)" strokeWidth="1.5" strokeLinecap="round" style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', pointerEvents:'none' }}>
              <circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>
            </svg>
            <input value={busqueda} onChange={e=>setBusqueda(e.target.value)}
              placeholder="Buscar por titular, comprador, CTG, contrato, patente, transportista, flete..."
              style={{ width:'100%', padding:'9px 12px 9px 32px', border:'1px solid #D8C9A8', borderRadius:8, fontSize:13, background:'#FDFAF4', fontFamily:'inherit' }} />
          </div>

          <div className="card" style={{ padding:0, overflowX:'auto' }}>
            {loading
              ? <div style={{ padding:32, textAlign:'center', fontSize:13, color:'var(--arcilla)' }}>Cargando...</div>
              : filtered.length === 0
              ? <div style={{ padding:32, textAlign:'center', fontSize:13, color:'var(--arcilla)' }}>Sin viajes</div>
              : <table className="vt-tbl">
                  <thead><tr>
                    <th>Fecha</th><th>Campaña</th><th>Tipo</th><th>N°CP</th><th>CTG</th><th>Grano</th>
                    <th>Titular</th><th>Comprador</th><th>Flete pag.</th><th>Patente</th><th>Transportista</th>
                    <th>Bruto</th><th>Tara</th><th>Neto campo</th>
                    <th>Kg desc.</th><th>Dif.</th>
                    <th>M.vol</th><th>M.H</th><th>M.S</th>
                    <th>Neto Romaneo</th><th>H%</th><th>Contrato</th>
                    {puedeEditar_ && <th></th>}
                  </tr></thead>
                  <tbody>
                    {filtered.map(v => {
                      if (editando === v.id) {
                        return (
                          <EditRowViaje key={v.id} viaje={v}
                            puedeEliminar={puedeEditar_}
                            deBalanza={viajesBalanza.has(v.id)}
                            onSave={form => saveViaje(v.id, form)}
                            onDelete={deleteViaje}
                            onCancel={() => setEditando(null)} />
                        )
                      }
                      return (
                        <tr key={v.id}>
                          <td style={{ color:'var(--text-muted)' }}>{fmtFecha(v.fecha)}</td>
                          <td style={{ color:'var(--text-muted)' }}>{v.campanha}</td>
                          <td><span className={`cc ${TIPO_CHIP[v.tipo]||'chip-muted'}`}>{v.tipo}</span></td>
                          <td style={{ color:'var(--text-muted)', fontSize:11 }}>{v.ncp || '—'}</td>
                          <td style={{ color:'var(--text-muted)', fontSize:11 }}>{v.ctg || '—'}</td>
                          <td>
                            <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                              <div style={{ width:8, height:8, borderRadius:'50%', background:GRANO_COLOR[v.grano]||'#888', flexShrink:0 }}/>
                              {v.grano}
                            </div>
                          </td>
                          <td style={{ fontWeight:500 }}>{v.titular}</td>
                          <td style={{ color:'var(--suelo)' }}>{v.comprador}</td>
                          <td style={{ fontSize:11, color:'var(--text-muted)' }}>{v.flete_pagador || '—'}</td>
                          <td style={{ fontSize:11, color:'var(--text-muted)' }}>{v.patente || '—'}</td>
                          {(() => {
                            const pzB = viajesBalanza.get(v.id)
                            const empresa = pzB?.transporte || null
                            const chofer  = pzB?.chofer || v.transporte || null
                            if (!empresa && !chofer) return <td style={{ fontSize:11, color:'var(--text-muted)' }}>—</td>
                            return (
                              <td style={{ fontSize:11, lineHeight:1.25, whiteSpace:'nowrap' }} title={empresa ? `Empresa: ${empresa}${chofer ? ' · Chofer: ' + chofer : ''}` : `Chofer: ${chofer}`}>
                                {empresa && <div style={{ fontWeight:600, color:'var(--suelo)' }}>{empresa}</div>}
                                {chofer && <div style={{ color:'var(--text-muted)' }}>{chofer}</div>}
                              </td>
                            )
                          })()}
                          <td style={{ fontFamily:'monospace' }} title={viajesBalanza.has(v.id) ? 'Dato de Balanza' : 'Cargado a mano / CP'}>{viajesBalanza.has(v.id) ? '⚖ ' : ''}{fmtKg(v.bruto)}</td>
                          <td style={{ fontFamily:'monospace' }}>{fmtKg(v.tara)}</td>
                          <td style={{ fontFamily:'monospace', fontWeight:500 }}>{fmtKg(v.neto)}</td>
                          <td style={{ fontFamily:'monospace' }}>{fmtKg(v.kg_descargados)}</td>
                          <td style={{ fontFamily:'monospace', color: (v.dif_puerto||0) > 0 ? 'var(--musgo)' : '#993C1D' }}>
                            {v.dif_puerto ? `${v.dif_puerto > 0 ? '+':''}${Math.round(v.dif_puerto).toLocaleString('es-AR')}` : '—'}
                          </td>
                          <td style={{ fontFamily:'monospace', color:'var(--text-muted)' }}>{fmtKg(v.merma_vol)}</td>
                          <td style={{ fontFamily:'monospace', color:'var(--text-muted)' }}>{fmtKg(v.merma_h)}</td>
                          <td style={{ fontFamily:'monospace', color:'var(--text-muted)' }}>{fmtKg(v.merma_s)}</td>
                          <td style={{ fontFamily:'monospace', fontWeight:600, color:'var(--musgo)' }}>{fmtKg(v.neto_romaneo)}</td>
                          <td style={{ color:'var(--text-muted)' }}>{fmtPct(v.h_pct)}</td>
                          <td style={{ fontSize:11, color:'var(--text-muted)' }}>{v.contrato_aplicado || '—'}</td>
                          {puedeEditar_ && (
                            <td>
                              <div style={{ display:'flex', gap:4 }}>
                              <button onClick={() => setEditando(v.id)}
                                style={{ background:'transparent', border:'1px solid var(--border)', borderRadius:5, padding:'3px 8px', fontSize:11, cursor:'pointer', color:'var(--arcilla)', whiteSpace:'nowrap' }}>
                                Editar
                              </button>
                              {viajesBalanza.has(v.id) && (
                                <button onClick={() => desvincularBalanza(v)}
                                  title={`Vinculada al pesaje de Balanza${viajesBalanza.get(v.id)?.ticket_numero ? ' N° ' + viajesBalanza.get(v.id).ticket_numero : ''}`}
                                  style={{ background:'transparent', border:'1px solid #7A9EAD', borderRadius:5, padding:'3px 8px', fontSize:11, cursor:'pointer', color:'#2C5A6A', whiteSpace:'nowrap' }}>
                                  Desvincular ⚖
                                </button>
                              )}
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background:'#F5F0E4', fontWeight:600 }}>
                      <td colSpan={11} style={{ padding:'10px', fontSize:11, color:'var(--text-muted)' }}>{filtered.length} viajes</td>
                      <td colSpan={2}></td>
                      <td style={{ padding:'10px', fontFamily:'monospace' }}>{fmtKg(totalNeto)}</td>
                      <td></td>
                      <td style={{ padding:'10px', fontFamily:'monospace', color: totalDif >= 0 ? 'var(--musgo)' : '#993C1D' }}>
                        {totalDif ? `${totalDif>0?'+':''}${Math.round(totalDif).toLocaleString('es-AR')}` : '—'}
                      </td>
                      <td colSpan={3}></td>
                      <td style={{ padding:'10px', fontFamily:'monospace', color:'var(--musgo)' }}>{fmtKg(totalRomaneo)}</td>
                      <td colSpan={puedeEditar_ ? 3 : 2}></td>
                    </tr>
                  </tfoot>
                </table>}
          </div>
        </div>
      )}

      {/* ─────────── MERMAS ─────────── */}

      {/* ─────────── CONTRATOS ─────────── */}

      {/* ─────────── CONTRATOS ─────────── */}
      {tab === 'contratos' && (() => {
        const PRODUCTOS_CT = GRANOS
        const emptyCtForm = { fecha_cierre:new Date().toISOString().split('T')[0], campanha:'25-26', producto:'Soja', numero_contrato:'', volumen:'', unidad:'tn', precio:'', moneda:'USD', fecha_entrega:'', a_nombre:'ambos', comprador:'', observaciones:'' }

        const ctFiltrados = contratos.filter(ct => {
          if (fCtCampanha !== 'Todas' && ct.campanha !== fCtCampanha) return false
          if (fCtProducto !== 'Todos' && ct.producto !== fCtProducto) return false
          if (fCtNombre   !== 'Todos' && ct.a_nombre  !== fCtNombre)  return false
          return true
        })
        const totalCtVol    = ctFiltrados.reduce((a,b) => a+(b.volumen||0), 0)
        const totalCtMonto  = ctFiltrados.reduce((a,b) => a+ctMontoUSD(b), 0)
        const precioMedioCt = totalCtVol > 0 ? totalCtMonto/totalCtVol : 0

        const porGranoCt = {}
        ctFiltrados.forEach(ct => {
          if (!porGranoCt[ct.producto]) porGranoCt[ct.producto] = { contractuado:0, monto:0, n:0, entregado:0 }
          porGranoCt[ct.producto].contractuado += ct.volumen||0
          porGranoCt[ct.producto].monto        += ctMontoUSD(ct)
          porGranoCt[ct.producto].n            += 1
        })
        viajes.filter(v => fCtCampanha==='Todas' || v.campanha===fCtCampanha).forEach(v => {
          if (!v.contrato_aplicado) return
          if (!porGranoCt[v.grano]) porGranoCt[v.grano] = { contractuado:0, monto:0, n:0, entregado:0 }
          porGranoCt[v.grano].entregado += v.neto_romaneo||0
        })

        return (
          <div>
            {/* Filtros + boton */}
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14, flexWrap:'wrap', gap:8 }}>
              <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                {[['fCtCampanha',setFCtCampanha,fCtCampanha,['Todas',...CAMPANHAS]],
                  ['fCtProducto',setFCtProducto,fCtProducto,['Todos',...PRODUCTOS_CT]],
                  ['fCtNombre',setFCtNombre,fCtNombre,['Todos','Fer','Leo','ambos']]
                ].map(([key,setter,val,opts]) => (
                  <select key={key} value={val} onChange={e=>setter(e.target.value)}
                    style={{ padding:'6px 8px', border:'1px solid #D8C9A8', borderRadius:6, fontSize:12, background:'#F5F0E4', color:'#3B2E1E', fontFamily:'inherit' }}>
                    {opts.map(o=><option key={o}>{o}</option>)}
                  </select>
                ))}
              </div>
              <button className="btn btn-primary btn-sm" onClick={()=>{ setCtEditando(null); setShowFormCt(v=>!v) }}>
                {showFormCt && !ctEditando ? 'Cancelar' : '+ Nuevo contrato'}
              </button>
            </div>

            {/* Stats */}
            <div style={{ display:'grid', gridTemplateColumns:'repeat(3,minmax(0,1fr))', gap:10, marginBottom:14 }}>
              {[
                ['Volumen total', totalCtVol.toLocaleString('es-AR')+' tn', ctFiltrados.length+' contratos', '#4A7C3F'],
                ['Precio medio', 'U$S '+precioMedioCt.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}), 'por tonelada', '#7A9EAD'],
                ['Monto total', 'U$S '+Math.round(totalCtMonto).toLocaleString('es-AR'), 'todos los contratos', '#A0714F'],
              ].map(([l,v,s,col]) => (
                <div className="vt-stat" key={l}>
                  <div className="vt-sl">{l}</div>
                  <div style={{ fontSize:16, fontWeight:600, color:'#3B2E1E', marginBottom:4 }}>{v}</div>
                  <div className="vt-ss">{s}</div>
                  <div className="vt-bar"><div className="vt-fill" style={{ width:'70%', background:col }}/></div>
                </div>
              ))}
            </div>

            {/* Form nuevo / editar contrato */}
            {(showFormCt || ctEditando) && (
              <FormContrato
                key={ctEditando?.id || 'new'}
                contrato={ctEditando}
                onSave={async () => { setShowFormCt(false); setCtEditando(null); await fetchAll() }}
                onCancel={() => { setShowFormCt(false); setCtEditando(null) }}
                fetchAll={fetchAll}
                supabase={supabase}
                CAMPANHAS={CAMPANHAS}
                COMPRADORES_CT={COMPRADORES_CT}
              />
            )}

            {/* Tabla */}
            <div className="card" style={{ padding:0, overflowX:'auto' }}>
              {ctFiltrados.length === 0
                ? <div style={{ padding:32, textAlign:'center', fontSize:13, color:'var(--arcilla)' }}>Sin contratos con estos filtros</div>
                : <table className="vt-tbl">
                    <thead><tr>
                      <th>N° Contrato</th><th>Cierre</th><th>Campaña</th><th>Producto</th><th>Comprador</th>
                      <th style={{textAlign:'right'}}>Volumen</th>
                      <th style={{textAlign:'right'}}>Precio</th>
                      <th style={{textAlign:'right'}}>Monto</th>
                      <th>Entrega</th><th>Compañía</th><th>Obs.</th><th></th>
                    </tr></thead>
                    <tbody>
                      {ctFiltrados.map(ct => (
                        <tr key={ct.id} style={{ background: ctEditando?.id===ct.id ? '#FFF9EE' : 'transparent' }}>
                          <td style={{ fontWeight:600, color:'var(--tierra)', whiteSpace:'nowrap' }}>
                            {ct.numero_contrato ? <span style={{ background:'#F5EDD8', border:'1px solid #C8A96E', borderRadius:5, padding:'2px 7px', fontSize:11 }}>#{ct.numero_contrato}</span> : <span style={{ color:'var(--text-muted)', fontSize:11 }}>—</span>}
                          </td>
                          <td style={{color:'var(--text-muted)',whiteSpace:'nowrap'}}>{ct.fecha_cierre?new Date(ct.fecha_cierre+'T12:00:00').toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'2-digit'}):'—'}</td>
                          <td><span className="cc chip-muted">{ct.campanha}</span></td>
                          <td>
                            <div style={{display:'flex',alignItems:'center',gap:6}}>
                              <div style={{width:10,height:10,borderRadius:'50%',background:PROD_COLORS[ct.producto]||'#888',flexShrink:0}}/>
                              <span style={{fontWeight:500}}>{ct.producto}</span>
                            </div>
                          </td>
                          <td style={{color:'var(--suelo)'}}>{ct.comprador}</td>
                          <td style={{textAlign:'right',fontFamily:'monospace',fontWeight:500}}>{ct.volumen?.toLocaleString('es-AR')} {ct.unidad}</td>
                          <td style={{textAlign:'right',fontFamily:'monospace'}}>
                            {ct.moneda==='USD'?'U$S ':'$ '}{ct.precio?.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}/{ct.unidad}
                            {ct.moneda==='ARS' && parseFloat(ct.tipo_cambio)>0 && <div style={{fontSize:10,color:'var(--text-muted)'}}>≈ U$S {((parseFloat(ct.precio)||0)/parseFloat(ct.tipo_cambio)).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}/{ct.unidad}</div>}
                          </td>
                          <td style={{textAlign:'right',fontFamily:'monospace',fontWeight:500,color:'var(--musgo)'}}>
                            {ct.moneda==='USD'?'U$S ':'$ '}{Math.round(ct.monto_total||0).toLocaleString('es-AR')}
                            {ct.moneda==='ARS' && parseFloat(ct.tipo_cambio)>0 && <div style={{fontSize:10,color:'var(--text-muted)'}}>≈ U$S {Math.round(ctMontoUSD(ct)).toLocaleString('es-AR')}</div>}
                          </td>
                          <td style={{color:'var(--text-muted)',whiteSpace:'nowrap'}}>{ct.fecha_entrega?new Date(ct.fecha_entrega+'T12:00:00').toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'2-digit'}):'—'}</td>
                          <td><span className={`cc ${ct.a_nombre==='Fer'?'chip-green':ct.a_nombre==='Leo'?'chip-amber':'chip-sky'}`}>{ct.a_nombre}</span></td>
                          <td style={{fontSize:11,color:'var(--text-muted)',maxWidth:120,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={ct.observaciones}>{ct.observaciones||'—'}</td>
                          <td>
                            <button onClick={()=>{ setCtEditando(ct); setShowFormCt(false) }}
                              style={{ background:'transparent', border:'1px solid var(--border)', borderRadius:5, padding:'3px 8px', fontSize:11, cursor:'pointer', color:'var(--arcilla)', whiteSpace:'nowrap' }}>
                              Editar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{background:'#F5F0E4',fontWeight:600}}>
                        <td colSpan={5} style={{padding:'10px',fontSize:11,color:'var(--text-muted)'}}>{ctFiltrados.length} contratos</td>
                        <td style={{padding:'10px',fontFamily:'monospace',textAlign:'right'}}>{totalCtVol.toLocaleString('es-AR')} tn</td>
                        <td style={{padding:'10px',fontFamily:'monospace',textAlign:'right',color:'var(--text-muted)'}}>U$S {precioMedioCt.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}/tn</td>
                        <td style={{padding:'10px',fontFamily:'monospace',textAlign:'right',color:'var(--musgo)'}}>U$S {Math.round(totalCtMonto).toLocaleString('es-AR')}</td>
                        <td colSpan={4}></td>
                      </tr>
                    </tfoot>
                  </table>}
            </div>
          </div>
        )
      })()}

      {tab === 'mermas' && (
        <div>
          {granos.map(g => {
            const gViajes = filtered.filter(v => gk(v.grano) === g && v.neto)
            if (!gViajes.length) return null
            const gNeto     = gViajes.reduce((a,b) => a+(b.neto||0), 0)
            const gDescarg  = gViajes.reduce((a,b) => a+(b.kg_descargados||0), 0)
            const gRomaneo  = gViajes.reduce((a,b) => a+(b.neto_romaneo||0), 0)
            const gMermaVol = gViajes.reduce((a,b) => a+(b.merma_vol||0), 0)
            const gMermaH   = gViajes.reduce((a,b) => a+(b.merma_h||0), 0)
            const gMermaS   = gViajes.reduce((a,b) => a+(b.merma_s||0), 0)
            const pctMerma  = gNeto > 0 ? ((gNeto - gRomaneo) / gNeto * 100) : 0
            const col       = GRANO_COLOR[g] || '#888'
            return (
              <div key={g} className="card" style={{ marginBottom:14 }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <div style={{ width:12, height:12, borderRadius:'50%', background:col }}/>
                    <h3 style={{ fontSize:14 }}>{gLabel(g)}</h3>
                    <span style={{ fontSize:11, color:'var(--text-muted)' }}>{gViajes.length} viajes</span>
                  </div>
                  <span style={{ fontSize:12, color: pctMerma > 3 ? '#993C1D' : 'var(--musgo)', fontWeight:600 }}>
                    Pérdida total: {pctMerma.toFixed(2)}%
                  </span>
                </div>
                <div style={{ display:'flex', height:32, borderRadius:8, overflow:'hidden', marginBottom:12, fontSize:11, fontWeight:500 }}>
                  <div style={{ background:col, flex: gRomaneo, display:'flex', alignItems:'center', justifyContent:'center', color:'white', minWidth:60 }}>Romaneo</div>
                  {gMermaVol > 0 && <div style={{ background:'#A0714F', flex:gMermaVol, display:'flex', alignItems:'center', justifyContent:'center', color:'white', minWidth:30 }}>vol</div>}
                  {gMermaH > 0 && <div style={{ background:'#7A9EAD', flex:gMermaH, display:'flex', alignItems:'center', justifyContent:'center', color:'white', minWidth:30 }}>H</div>}
                  {gMermaS > 0 && <div style={{ background:'#C8A96E', flex:gMermaS, display:'flex', alignItems:'center', justifyContent:'center', color:'white', minWidth:30 }}>S</div>}
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(6,1fr)', gap:8 }}>
                  {[['Neto campo',fmtTn(gNeto),'#7A9EAD'],['Descargado',fmtTn(gDescarg),'#4E7A8A'],['Merma vol.',fmtTn(gMermaVol),'#A0714F'],['Merma H.',fmtTn(gMermaH),'#7A9EAD'],['Merma S.',fmtTn(gMermaS),'#C8A96E'],['Neto Romaneo',fmtTn(gRomaneo),col]].map(([lbl,val,c]) => (
                    <div key={lbl} style={{ background:'#FAF7F0', borderRadius:8, padding:'10px', textAlign:'center' }}>
                      <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:500, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:4 }}>{lbl}</div>
                      <div style={{ fontSize:13, fontWeight:600, color:c }}>{val}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ─────────── DISTRIBUCIÓN ─────────── */}

      {tab === 'cosecha' && (
        <div>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
            <div style={{ fontSize:13, color:'var(--arcilla)' }}>
              {cosecha.length} registros · {cosechaFiltrada.length} en filtro actual
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => { setCosechaEdit(null); setShowCosecha(v => !v) }}>
              {showCosecha && !cosechaEdit ? 'Cancelar' : '+ Nueva cosecha'}
            </button>
          </div>

          {showCosecha && !cosechaEdit && (
            <FormCosecha
              onSave={async () => { setShowCosecha(false); await fetchAll() }}
              onCancel={() => setShowCosecha(false)} />
          )}
          {cosechaEdit && (
            <FormCosecha
              cosechaEdit={cosechaEdit}
              onSave={async () => { setCosechaEdit(null); await fetchAll() }}
              onCancel={() => setCosechaEdit(null)} />
          )}

          {/* Tabla de cosechas */}
          <div className="card" style={{ padding:0, overflowX:'auto' }}>
            <table className="vt-tbl">
              <thead><tr>
                <th>Campaña</th><th>Fecha</th><th>Grano</th>
                <th style={{ textAlign:'right' }}>Total (tn)</th>
                <th style={{ textAlign:'right', color:'#A0714F' }}>Alquiler</th>
                <th style={{ textAlign:'right', color:'#4A7C3F' }}>Fer</th>
                <th style={{ textAlign:'right', color:'#C8A96E' }}>Leo</th>
                <th style={{ textAlign:'center' }}>Tipo dist.</th>
                <th></th>
              </tr></thead>
              <tbody>
                {cosecha.map(c => {
                  const total = c.neto_romaneo || 0
                  const esPersonalizado = c.kg_alquiler != null || c.kg_fer != null || c.kg_leo != null
                  const kgAlq = esPersonalizado ? (c.kg_alquiler||0) : total * ALQUILER_PCT
                  const kgFer = esPersonalizado ? (c.kg_fer||0)     : total * (1-ALQUILER_PCT) / 2
                  const kgLeo = esPersonalizado ? (c.kg_leo||0)     : total * (1-ALQUILER_PCT) / 2
                  return (
                    <tr key={c.id}>
                      <td><span className="cc chip-muted">{c.campanha}</span></td>
                      <td style={{ color:'var(--text-muted)' }}>{fmtFecha(c.fecha)}</td>
                      <td>
                        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                          <div style={{ width:10, height:10, borderRadius:'50%', background: GRANO_COLOR[c.grano]||'#888', flexShrink:0 }}/>
                          {c.grano}
                        </div>
                      </td>
                      <td style={{ textAlign:'right', fontWeight:600 }}>{fmtTn(total)}</td>
                      <td style={{ textAlign:'right', color:'#A0714F' }}>{fmtTn(kgAlq)}</td>
                      <td style={{ textAlign:'right', color:'#4A7C3F' }}>{fmtTn(kgFer)}</td>
                      <td style={{ textAlign:'right', color:'#C8A96E' }}>{fmtTn(kgLeo)}</td>
                      <td style={{ textAlign:'center' }}>
                        <span className={`cc ${esPersonalizado ? 'chip-sky' : 'chip-muted'}`}>
                          {esPersonalizado ? 'Manual' : '27/50/50'}
                        </span>
                      </td>
                      <td>
                        <button onClick={() => { setCosechaEdit(c); setShowCosecha(false) }}
                          style={{ background:'transparent', border:'1px solid var(--border)', borderRadius:5, padding:'3px 8px', fontSize:11, cursor:'pointer', color:'var(--arcilla)' }}>
                          Editar
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'distribucion' && (
        <div>
          {fCampanha.length !== 1 && (
            <div style={{ padding:'10px 14px', background:'#F5EDD8', border:'1px solid #C8A96E', borderRadius:8, marginBottom:14, fontSize:12, color:'#6B3E22' }}>
              Seleccioná una campaña específica para ver la distribución correcta.
            </div>
          )}
          {distrib.length === 0 ? (
            <div className="card" style={{ textAlign:'center', fontSize:13, color:'var(--arcilla)' }}>
              No hay datos de cosecha para {fCampanha.join(', ')||'la campaña'}. Registrá la cosecha primero con el botón "+ Cosecha".
            </div>
          ) : distrib.map(d => (
            <div key={d.cat} className="card" style={{ marginBottom:16 }}>
              <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:16 }}>
                <div style={{ width:14, height:14, borderRadius:'50%', background: GRANO_COLOR[d.grano] || '#4A7C3F' }}/>
                <h3 style={{ fontSize:15 }}>{gLabel(d.grano)}</h3>
                <span style={{ fontSize:12, color:'var(--text-muted)' }}>Cosecha total: {fmtTn(d.cosechaTotal)}</span>
              </div>
              <div style={{ display:'flex', height:36, borderRadius:8, overflow:'hidden', marginBottom:16, fontSize:11, fontWeight:500 }}>
                <div style={{ flex: d.alquiler, background:'#A0714F', display:'flex', alignItems:'center', justifyContent:'center', color:'white', gap:4, minWidth:60 }}><span>{d.tieneKgPersonalizado ? 'Alquiler' : 'Alquiler 27%'}</span></div>
                <div style={{ flex: d.cuotaFer, background:'#4A7C3F', display:'flex', alignItems:'center', justifyContent:'center', color:'white', gap:4, minWidth:50 }}><span>Fer</span></div>
                <div style={{ flex: d.cuotaLeo, background:'#C8A96E', display:'flex', alignItems:'center', justifyContent:'center', color:'white', gap:4, minWidth:50 }}><span>Leo</span></div>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:12 }}>
                <div style={{ background:'#FAF3EC', border:'1px solid #D8C9A8', borderRadius:10, padding:'14px' }}>
                  <div style={{ fontSize:10, fontWeight:600, color:'#A0714F', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:8 }}>Alquiler — Padre</div>
                  <div style={{ fontSize:10, color:'var(--text-muted)', marginBottom:10 }}>Ketopy · Giaguaro · Dario</div>
                  <div style={{ marginBottom:8 }}><div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:2 }}>Le corresponde</div><div style={{ fontSize:18, fontWeight:600, color:'#A0714F' }}>{fmtTn(d.alquiler)}</div></div>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:6 }}>
                    <div><div style={{ fontSize:11, color:'var(--text-muted)' }}>Entregado</div><div style={{ fontSize:14, fontWeight:600, color:'#4A7C3F' }}>{fmtTn(d.entregadoAlquiler)}</div></div>
                    <div style={{ textAlign:'right' }}><div style={{ fontSize:11, color:'var(--text-muted)' }}>Pendiente</div><div style={{ fontSize:14, fontWeight:600, color: d.restanteAlquiler > 0 ? '#993C1D' : '#4A7C3F' }}>{d.restanteAlquiler > 0 ? fmtTn(d.restanteAlquiler) : '✓ Completo'}</div></div>
                  </div>
                  <div style={{ height:8, background:'#E8D5A3', borderRadius:4, overflow:'hidden' }}><div style={{ height:8, borderRadius:4, background:'#A0714F', width:`${Math.min(d.alquiler > 0 ? d.entregadoAlquiler/d.alquiler*100 : 0, 100)}%`, transition:'width .5s' }}/></div>
                  <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:4, textAlign:'right' }}>{d.alquiler > 0 ? Math.round(d.entregadoAlquiler/d.alquiler*100) : 0}% entregado</div>
                </div>
                {[
                  { nombre:'Fer', cuota: d.cuotaFer, vendido: d.vendidoFer, restante: d.restanteFer, ct: d.ctFerKg, col:'#4A7C3F', bg:'#F0F7EE', border:'#9DC87A' },
                  { nombre:'Leo', cuota: d.cuotaLeo, vendido: d.vendidoLeo, restante: d.restanteLeo, ct: d.ctLeoKg, col:'#C8A96E', bg:'#FAF5EC', border:'#D8C9A8' },
                ].map(p => (
                  <div key={p.nombre} style={{ background: p.bg, border:`1px solid ${p.border}`, borderRadius:10, padding:'14px' }}>
                    <div style={{ fontSize:10, fontWeight:600, color: p.col, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:8 }}>{p.nombre}</div>
                    <div style={{ fontSize:10, color:'var(--text-muted)', marginBottom:10 }}>{d.tieneKgPersonalizado ? 'kg asignados' : '50% del disponible'}</div>
                    <div style={{ marginBottom:8 }}><div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:2 }}>Le corresponde</div><div style={{ fontSize:18, fontWeight:600, color: p.col }}>{fmtTn(p.cuota)}</div></div>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:6 }}>
                      <div><div style={{ fontSize:11, color:'var(--text-muted)' }}>Ya vendió</div><div style={{ fontSize:14, fontWeight:600, color:'#4A7C3F' }}>{fmtTn(p.vendido)}</div></div>
                      <div style={{ textAlign:'right' }}><div style={{ fontSize:11, color:'var(--text-muted)' }}>Le queda</div><div style={{ fontSize:14, fontWeight:600, color: p.restante > 0 ? '#993C1D' : '#4A7C3F' }}>{p.restante > 0 ? fmtTn(p.restante) : '✓ Todo vendido'}</div></div>
                    </div>
                    <div style={{ height:8, background:'#E8D5A3', borderRadius:4, overflow:'hidden' }}><div style={{ height:8, borderRadius:4, background: p.col, width:`${Math.min(p.cuota > 0 ? p.vendido/p.cuota*100 : 0, 100)}%`, transition:'width .5s' }}/></div>
                    <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:4, textAlign:'right' }}>{p.cuota > 0 ? Math.round(p.vendido/p.cuota*100) : 0}% vendido</div>
                    {p.ct > 0 && (() => {
                      const tn      = n => ((n||0)/1000).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})+' tn'
                      const queda   = Math.max(0, p.restante)
                      const pend    = Math.max(0, (p.ct||0) - p.vendido)
                      const bajo    = Math.min(pend, queda)
                      const libre   = Math.max(0, queda - pend)
                      const deficit = Math.max(0, pend - queda)
                      return (
                        <div style={{ marginTop:10, paddingTop:8, borderTop:`1px dashed ${p.border}` }}>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:4 }}>
                            <span style={{ fontSize:10, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em' }}>De lo que queda</span>
                            <span style={{ fontSize:11, color:'var(--text-muted)' }}>{tn(p.ct)} en contratos</span>
                          </div>
                          <div style={{ display:'flex', height:8, borderRadius:4, overflow:'hidden', background:'#E8D5A3' }}>
                            <div style={{ width:`${queda > 0 ? bajo/queda*100 : 0}%`, background:p.col, transition:'width .5s' }}/>
                          </div>
                          <div style={{ display:'flex', justifyContent:'space-between', marginTop:4, fontSize:11 }}>
                            <span style={{ color:p.col, fontWeight:600 }}>{tn(bajo)} bajo contrato</span>
                            <span style={{ color: deficit > 0 ? '#993C1D' : 'var(--text-muted)' }}>{deficit > 0 ? `⚠ faltan ${tn(deficit)}` : `${tn(libre)} libre`}</span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─────────── BALANZA ─────────── */}
      {tab === 'balanza' && (
        <BalanzaTab canEdit={puedeEditar_} GRANOS={GRANOS} TITULARES={TITULARES} COMPRADORES={COMPRADORES} CAMPANHAS={CAMPANHAS} />
      )}
    </div>
  )
}
