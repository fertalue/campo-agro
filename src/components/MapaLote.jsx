import { useState, useRef, forwardRef, useImperativeHandle } from 'react'
import { catalogoLotes, idsEnTexto, CATALOGO_ACTUAL } from '../data/lotes'

// Texto libre del lote ("Lote 3", "Lote2", "casco grande", "1 (parte sur)"...) -> IDs del mapa
// Sin coincidencias -> todos los lotes del catálogo
export function lotesDeTexto(txt, cat = CATALOGO_ACTUAL) {
  const ids = idsEnTexto(txt, cat)
  return ids.length ? ids : catalogoLotes(cat).features.map(f => f.properties.id)
}

// Área en ha de un polígono [[lng,lat],...] (equirectangular local, sobra para lotes)
export function areaHaLngLat(coords) {
  if (!coords || coords.length < 3) return 0
  const lat0 = coords.reduce((s, c) => s + c[1], 0) / coords.length
  const kx = 111.32 * Math.cos(lat0 * Math.PI / 180), ky = 111.32
  let a = 0
  for (let i = 0; i < coords.length; i++) {
    const [x1, y1] = coords[i], [x2, y2] = coords[(i + 1) % coords.length]
    a += (x1 * kx) * (y2 * ky) - (x2 * kx) * (y1 * ky)
  }
  return Math.abs(a) / 2 * 100
}

// Sugerencias rápidas para anotaciones
export const NOTAS_RAPIDAS = ['Soja nacida', 'Maíz nacido', 'Bajo / anegado', 'Línea eléctrica', 'Cultivo vecino sensible', 'Casa / personas', 'Molino / aguada', 'No aplicar']

function calcBbox(features) {
  let minLng=Infinity, maxLng=-Infinity, minLat=Infinity, maxLat=-Infinity
  features.forEach(f => {
    f.geometry.coordinates[0].forEach(([lng, lat]) => {
      if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat
    })
  })
  return { minLng, maxLng, minLat, maxLat }
}

// Transformación lng/lat <-> px (ida y vuelta), con corrección de aspecto por latitud
function makeTransform(bbox, W, H, pad = 20) {
  const rng_lng = bbox.maxLng - bbox.minLng || 0.001
  const rng_lat = bbox.maxLat - bbox.minLat || 0.001
  const cos = Math.cos((bbox.minLat + bbox.maxLat) / 2 * Math.PI / 180)
  const usableW = W - 2*pad, usableH = H - 2*pad
  let s, offX = pad, offY = pad
  if ((rng_lng * cos) / rng_lat > usableW / usableH) {
    s = usableW / (rng_lng * cos)
    offY = pad + (usableH - rng_lat * s) / 2
  } else {
    s = usableH / rng_lat
    offX = pad + (usableW - rng_lng * cos * s) / 2
  }
  return {
    fwd: (lng, lat) => [offX + (lng - bbox.minLng) * cos * s, offY + (bbox.maxLat - lat) * s],
    inv: (x, y) => [bbox.minLng + (x - offX) / (cos * s), bbox.maxLat - (y - offY) / s],
  }
}

function centroLL(coords) {
  const n = coords.length
  return coords.reduce(([a, b], [x, y]) => [a + x / n, b + y / n], [0, 0])
}

const C = { highlight:'#4A7C3F', trabajo:'#2B7BB9', precaucion:'#D0342C' }

// ── Componente principal ─────────────────────────────────────────────────────
// Guarda todo en lng/lat, así la zona y las notas no dependen del tamaño del mapa.
const MapaLote = forwardRef(function MapaLote({
  lotesResaltados = [],
  catalogo = CATALOGO_ACTUAL,
  editable = false,
  zonaInicial = null,          // [[lng,lat],...] zona a trabajar
  anotacionesIniciales = null, // [{tipo:'zona'|'punto', texto, coords:[[lng,lat],...]}]
  onChange = null,             // ({ zona, anotaciones, zonaHa }) al terminar cada acción
  width = 500,
  height = 340,
}, ref) {
  const svgRef = useRef()
  const [zona, setZona]       = useState(Array.isArray(zonaInicial) && zonaInicial.length >= 3 ? zonaInicial : null)
  const [anots, setAnots]     = useState(Array.isArray(anotacionesIniciales) ? anotacionesIniciales : [])
  const [modo, setModo]       = useState('ver')   // 'ver' | 'zona' | 'precaucion' | 'punto'
  const [vertices, setVertices] = useState([])    // en curso, lng/lat
  const [pendiente, setPendiente] = useState(null) // {tipo, coords, idx?} esperando texto
  const [texto, setTexto]     = useState('')
  const [drag, setDrag]       = useState(null)    // { t:'zona'|idx, i }
  const latest = useRef({ zona, anots })
  latest.current = { zona, anots }

  const features = catalogoLotes(catalogo).features
  const target = lotesResaltados.length ? features.filter(f => lotesResaltados.includes(f.properties.id)) : features
  const bbox = calcBbox(target.length ? target : features)
  const padLng = (bbox.maxLng - bbox.minLng) * 0.12
  const padLat = (bbox.maxLat - bbox.minLat) * 0.12
  const bboxPad = { minLng: bbox.minLng - padLng, maxLng: bbox.maxLng + padLng, minLat: bbox.minLat - padLat, maxLat: bbox.maxLat + padLat }
  const T = makeTransform(bboxPad, width, height)
  const P = ([lng, lat]) => T.fwd(lng, lat)
  const pathLL = (coords) => coords.map(P).map(([x, y], i) => `${i===0?'M':'L'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ') + ' Z'
  const ptsLL  = (coords) => coords.map(P).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

  const kmPerLng = 111.32 * Math.cos((bboxPad.minLat+bboxPad.maxLat)/2*Math.PI/180)
  const kmTot    = (bboxPad.maxLng - bboxPad.minLng) * kmPerLng
  const scaleKm  = kmTot > 4 ? 2 : 0.5
  const scaleW   = (scaleKm / kmTot) * width

  const zonaHa = zona ? areaHaLngLat(zona) : null

  function emit(z = latest.current.zona, a = latest.current.anots) {
    onChange?.({ zona: z, anotaciones: a, zonaHa: z ? areaHaLngLat(z) : null })
  }

  function evtLL(e) {
    const rect = svgRef.current.getBoundingClientRect()
    const x = (e.clientX - rect.left) * width / rect.width
    const y = (e.clientY - rect.top) * height / rect.height
    return T.inv(x, y)
  }

  // --- Dibujo ---
  function handleSvgClick(e) {
    if (modo === 'zona' || modo === 'precaucion') setVertices(v => [...v, evtLL(e)])
    else if (modo === 'punto') { setPendiente({ tipo:'punto', coords:[evtLL(e)] }); setTexto(''); setModo('ver') }
  }
  function cerrarPoligono() {
    if (vertices.length < 3) return
    const nueva = [...vertices]
    setVertices([])
    if (modo === 'zona') { setZona(nueva); setModo('ver'); emit(nueva, anots) }
    else { setPendiente({ tipo:'zona', coords:nueva }); setTexto(''); setModo('ver') }
  }
  function handleSvgDblClick(e) {
    if ((modo === 'zona' || modo === 'precaucion') && vertices.length >= 3) {
      e.preventDefault()
      // el doble click también disparó un click extra: sacarlo
      setVertices(v => v.slice(0, -1))
      setTimeout(cerrarPoligonoRef.current, 0)
    }
  }
  const cerrarPoligonoRef = useRef()
  cerrarPoligonoRef.current = cerrarPoligono

  function iniciar(m) { setModo(m); setVertices([]); setPendiente(null) }
  function cancelarDibujo() { setModo('ver'); setVertices([]) }
  function borrarZona() { setZona(null); emit(null, anots) }

  function guardarPendiente() {
    const t = texto.trim()
    if (!t) return
    let nuevas
    if (pendiente.idx != null) nuevas = anots.map((a, i) => i === pendiente.idx ? { ...a, texto: t } : a)
    else nuevas = [...anots, { tipo: pendiente.tipo, texto: t, coords: pendiente.coords }]
    setAnots(nuevas); setPendiente(null); setTexto(''); emit(zona, nuevas)
  }
  function borrarAnot(i) { const n = anots.filter((_, j) => j !== i); setAnots(n); emit(zona, n) }
  function editarAnot(i) { setPendiente({ ...anots[i], idx: i }); setTexto(anots[i].texto) }

  // --- Arrastrar vértices (mouse y touch) ---
  function startDrag(e, t, i) { e.stopPropagation(); e.preventDefault(); setDrag({ t, i }) }
  function onPointerMove(e) {
    if (!drag) return
    const ll = evtLL(e)
    if (drag.t === 'zona') setZona(z => z.map((v, i) => i === drag.i ? ll : v))
    else setAnots(as => as.map((a, j) => j !== drag.t ? a : { ...a, coords: a.coords.map((v, i) => i === drag.i ? ll : v) }))
  }
  function stopDrag() { if (drag) { setDrag(null); setTimeout(() => emit(), 0) } }

  // --- Exportar PNG (sin manijas de edición) ---
  useImperativeHandle(ref, () => ({
    async capturar() {
      const svg = svgRef.current
      if (!svg) return null
      const clone = svg.cloneNode(true)
      clone.querySelectorAll('[data-handle]').forEach(n => n.remove())
      const svgStr = new XMLSerializer().serializeToString(clone)
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' })
      const url  = URL.createObjectURL(blob)
      return new Promise((resolve) => {
        const img = new Image()
        img.onload = () => {
          const canvas = document.createElement('canvas')
          canvas.width = width * 2; canvas.height = height * 2
          const ctx = canvas.getContext('2d')
          ctx.scale(2, 2)
          ctx.fillStyle = '#f8f5f0'
          ctx.fillRect(0, 0, width, height)
          ctx.drawImage(img, 0, 0, width, height)
          URL.revokeObjectURL(url)
          resolve(canvas.toDataURL('image/png'))
        }
        img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
        img.src = url
      })
    },
    getZona: () => latest.current.zona,
    getZonaHa: () => latest.current.zona ? areaHaLngLat(latest.current.zona) : null,
    getAnotaciones: () => latest.current.anots,
  }))

  const dibujando = modo === 'zona' || modo === 'precaucion'
  const colDib = modo === 'zona' ? C.trabajo : C.precaucion
  const btn = (bg, bd, col) => ({ padding:'4px 10px', border:`1px solid ${bd}`, borderRadius:5, fontSize:11, background:bg, color:col, cursor:'pointer', fontFamily:'inherit' })
  const haloTxt = { paintOrder:'stroke', stroke:'white', strokeWidth:3, strokeLinejoin:'round', pointerEvents:'none' }

  return (
    <div style={{ userSelect:'none' }}>
      {/* Controles de edición */}
      {editable && (
        <div style={{ display:'flex', gap:6, marginBottom:6, flexWrap:'wrap', alignItems:'center' }}>
          {modo === 'ver' && !pendiente && (
            <>
              <button type="button" onClick={()=>iniciar('zona')} style={btn('#E3EEF7','#7FA9CC','#1F5A87')}>
                ✏ {zona ? 'Redibujar' : 'Dibujar'} zona a trabajar
              </button>
              <button type="button" onClick={()=>iniciar('precaucion')} style={btn('#FBE9E7','#E8968F','#A32820')}>⚠ Zona de precaución</button>
              <button type="button" onClick={()=>iniciar('punto')} style={btn('#FBE9E7','#E8968F','#A32820')}>📍 Nota en el mapa</button>
            </>
          )}
          {dibujando && (
            <>
              <span style={{ fontSize:11, color:colDib, padding:'4px 8px', background:'#F5F5F5', borderRadius:5 }}>
                {modo==='zona'?'Zona a trabajar':'Zona de precaución'}: tocá para agregar vértices ({vertices.length})
              </span>
              <button type="button" onClick={()=>setVertices(v=>v.slice(0,-1))} disabled={!vertices.length} style={btn('white','#ccc','#555')}>↶ Deshacer</button>
              <button type="button" onClick={cerrarPoligono} disabled={vertices.length<3} style={{...btn('#EBF4E8','#9DC87A','#2E4F26'),opacity:vertices.length<3?0.5:1}}>✓ Cerrar zona</button>
              <button type="button" onClick={cancelarDibujo} style={btn('white','#ccc','#555')}>Cancelar</button>
            </>
          )}
          {modo === 'punto' && (
            <>
              <span style={{ fontSize:11, color:C.precaucion, padding:'4px 8px', background:'#F5F5F5', borderRadius:5 }}>Tocá el mapa donde va la nota</span>
              <button type="button" onClick={cancelarDibujo} style={btn('white','#ccc','#555')}>Cancelar</button>
            </>
          )}
          {zona && modo === 'ver' && !pendiente && (
            <>
              <span style={{ fontSize:11, color:'#1F5A87', padding:'4px 8px', background:'#E3EEF7', borderRadius:5 }}>~{zonaHa?.toFixed(1)} ha a trabajar</span>
              <button type="button" onClick={borrarZona} style={btn('#FAECE7','#F0997B','#993C1D')}>✕ Borrar zona</button>
            </>
          )}
        </div>
      )}

      {/* Texto para la anotación recién dibujada / en edición */}
      {editable && pendiente && (
        <div style={{ padding:'8px 10px', marginBottom:6, background:'#FFF6F5', border:'1px solid #E8968F', borderRadius:8 }}>
          <div style={{ fontSize:11, fontWeight:600, color:'#A32820', marginBottom:5 }}>
            {pendiente.tipo==='zona'?'⚠ ¿Qué hay en esta zona?':'📍 Texto de la nota'}
          </div>
          <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginBottom:6 }}>
            {NOTAS_RAPIDAS.map(n => (
              <button type="button" key={n} onClick={()=>setTexto(t => t ? `${t} · ${n}` : n)}
                style={{ padding:'2px 8px', borderRadius:20, fontSize:10, border:'1px solid #E8968F', background:'white', color:'#A32820', cursor:'pointer', fontFamily:'inherit' }}>{n}</button>
            ))}
          </div>
          <div style={{ display:'flex', gap:6 }}>
            <input autoFocus value={texto} onChange={e=>setTexto(e.target.value)} placeholder="Ej: Ojo, soja nacida — no pisar"
              onKeyDown={e=>{ if(e.key==='Enter'){e.preventDefault();guardarPendiente()} if(e.key==='Escape'){setPendiente(null)} }}
              style={{ flex:1, padding:'5px 8px', border:'1px solid #E8968F', borderRadius:5, fontSize:12, fontFamily:'inherit' }}/>
            <button type="button" onClick={guardarPendiente} disabled={!texto.trim()} style={{...btn('#EBF4E8','#9DC87A','#2E4F26'),opacity:texto.trim()?1:0.5}}>✓ Guardar</button>
            <button type="button" onClick={()=>setPendiente(null)} style={btn('white','#ccc','#555')}>Cancelar</button>
          </div>
        </div>
      )}

      <svg
        ref={svgRef}
        width={width} height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ border:'1px solid #D8C9A8', borderRadius:8, background:'#f0ece4', maxWidth:'100%', height:'auto', touchAction: drag||dibujando ? 'none' : 'auto',
          cursor: modo!=='ver' ? 'crosshair' : drag ? 'grabbing' : 'default' }}
        onClick={handleSvgClick}
        onDoubleClick={handleSvgDblClick}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerLeave={stopDrag}
      >
        <rect width={width} height={height} fill="#f0ece4"/>

        {features.map(f => (
          <path key={`bg-${f.properties.id}`} d={pathLL(f.geometry.coordinates[0])} fill="#d4dfc8" stroke="#8fac7a" strokeWidth={0.5}/>
        ))}
        {features.filter(f => lotesResaltados.includes(f.properties.id)).map(f => (
          <path key={`hl-${f.properties.id}`} d={pathLL(f.geometry.coordinates[0])}
            fill={C.highlight} fillOpacity={zona?0.12:0.35} stroke={C.highlight} strokeWidth={2}/>
        ))}

        {/* Zona a trabajar */}
        {zona && (
          <polygon points={ptsLL(zona)} fill={C.trabajo} fillOpacity={0.35} stroke={C.trabajo} strokeWidth={2.5} strokeDasharray="7,3"/>
        )}

        {/* Zonas de precaución */}
        {anots.map((a, i) => a.tipo === 'zona' && a.coords?.length >= 3 && (
          <polygon key={`pz-${i}`} points={ptsLL(a.coords)} fill={C.precaucion} fillOpacity={0.28}
            stroke={C.precaucion} strokeWidth={2} strokeDasharray="3,2"/>
        ))}

        {/* Etiquetas de lotes */}
        {features.map(f => {
          const [cx, cy] = P(centroLL(f.geometry.coordinates[0]))
          const resaltado = lotesResaltados.includes(f.properties.id)
          return (
            <g key={`label-${f.properties.id}`}>
              <text x={cx} y={cy-6} textAnchor="middle" fontSize={resaltado?13:10} fontWeight={resaltado?700:400}
                fill={resaltado?'#2E4F26':'#5a7040'} style={{pointerEvents:'none'}}>{f.properties.nombre}</text>
              <text x={cx} y={cy+8} textAnchor="middle" fontSize={resaltado?11:9} fill={resaltado?'#2E4F26':'#7a8a6a'}
                style={{pointerEvents:'none'}}>{f.properties.area_ha} ha</text>
            </g>
          )
        })}

        {/* Etiqueta de zona a trabajar */}
        {zona && (() => { const [x, y] = P(centroLL(zona)); return (
          <text x={x} y={y+22} textAnchor="middle" fontSize={11} fontWeight={700} fill={C.trabajo} style={haloTxt}>
            Trabajar ~{zonaHa.toFixed(0)} ha
          </text>
        )})()}

        {/* Anotaciones: número + texto */}
        {anots.map((a, i) => {
          if (!a.coords?.length) return null
          const [x, y] = P(a.tipo === 'zona' ? centroLL(a.coords) : a.coords[0])
          return (
            <g key={`an-${i}`}>
              {a.tipo === 'punto' && <path d={`M${x},${y} l-6,-12 a7,7 0 1,1 12,0 z`} fill={C.precaucion} stroke="white" strokeWidth={1.2}/>}
              <circle cx={a.tipo==='punto'?x:x} cy={a.tipo==='punto'?y-16:y} r={8} fill={C.precaucion} stroke="white" strokeWidth={1.5}/>
              <text x={x} y={(a.tipo==='punto'?y-16:y)+3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="white" style={{pointerEvents:'none'}}>{i+1}</text>
              <text x={x+11} y={(a.tipo==='punto'?y-16:y)+4} fontSize={11} fontWeight={700} fill={C.precaucion} style={haloTxt}>
                {a.texto.length > 34 ? a.texto.slice(0, 32) + '…' : a.texto}
              </text>
            </g>
          )
        })}

        {/* Manijas para mover vértices (no salen en el PDF) */}
        {editable && modo === 'ver' && zona && zona.map((v, i) => { const [x, y] = P(v); return (
          <circle key={`hz-${i}`} data-handle="1" cx={x} cy={y} r={6} fill={C.trabajo} stroke="white" strokeWidth={1.5}
            style={{ cursor:'grab', touchAction:'none' }} onPointerDown={e=>startDrag(e,'zona',i)}/>
        )})}
        {editable && modo === 'ver' && anots.map((a, j) => a.tipo === 'zona' && a.coords.map((v, i) => { const [x, y] = P(v); return (
          <circle key={`ha-${j}-${i}`} data-handle="1" cx={x} cy={y} r={5} fill={C.precaucion} stroke="white" strokeWidth={1.5}
            style={{ cursor:'grab', touchAction:'none' }} onPointerDown={e=>startDrag(e,j,i)}/>
        )}))}

        {/* Vértices en curso */}
        {vertices.length > 0 && (
          <g data-handle="1">
            <polyline points={ptsLL(vertices)} fill="none" stroke={colDib} strokeWidth={1.8} strokeDasharray="4,2"/>
            {vertices.map((v, i) => { const [x, y] = P(v); return <circle key={i} cx={x} cy={y} r={4} fill={colDib} stroke="white" strokeWidth={1}/> })}
          </g>
        )}

        {/* Norte */}
        <g transform={`translate(${width-28},28)`}>
          <circle cx={0} cy={0} r={14} fill="white" fillOpacity={0.8} stroke="#aaa" strokeWidth={0.5}/>
          <polygon points="0,-12 -4,0 0,-3 4,0" fill="#333"/>
          <polygon points="0,12 -4,0 0,3 4,0" fill="#ccc"/>
          <text x={0} y={-14} textAnchor="middle" fontSize={8} fontWeight={700} fill="#333">N</text>
        </g>

        {/* Escala gráfica */}
        <g transform={`translate(10,${height-12})`}>
          <rect x={0} y={-5} width={scaleW} height={5} fill="#555" opacity={0.7}/>
          <rect x={scaleW/2} y={-5} width={scaleW/2} height={5} fill="white" opacity={0.7}/>
          <line x1={0} y1={-5} x2={0} y2={-9} stroke="#555" strokeWidth={0.8}/>
          <line x1={scaleW} y1={-5} x2={scaleW} y2={-9} stroke="#555" strokeWidth={0.8}/>
          <text x={0} y={-11} textAnchor="middle" fontSize={7} fill="#444">0</text>
          <text x={scaleW} y={-11} textAnchor="middle" fontSize={7} fill="#444">{scaleKm} km</text>
        </g>
      </svg>

      {/* Lista de anotaciones */}
      {anots.length > 0 && (
        <div style={{ marginTop:6, display:'flex', flexDirection:'column', gap:3 }}>
          {anots.map((a, i) => (
            <div key={i} style={{ display:'flex', alignItems:'center', gap:6, fontSize:11, padding:'3px 8px', background:'#FFF6F5', border:'1px solid #F3C4BF', borderRadius:6 }}>
              <span style={{ minWidth:18, height:18, borderRadius:9, background:C.precaucion, color:'white', fontWeight:700, fontSize:10, display:'inline-flex', alignItems:'center', justifyContent:'center' }}>{i+1}</span>
              <span style={{ flex:1, color:'#7A1F18' }}>{a.tipo==='zona'?'⚠':'📍'} {a.texto}{a.tipo==='zona'?<span style={{color:'#B0675F'}}> · ~{areaHaLngLat(a.coords).toFixed(0)} ha</span>:null}</span>
              {editable && <>
                <button type="button" onClick={()=>editarAnot(i)} style={{ padding:'1px 6px', border:'1px solid #E8968F', borderRadius:4, background:'white', fontSize:10, cursor:'pointer', color:'#A32820' }}>✏</button>
                <button type="button" onClick={()=>borrarAnot(i)} style={{ padding:'1px 6px', border:'1px solid #E8968F', borderRadius:4, background:'white', fontSize:10, cursor:'pointer', color:'#A32820' }}>✕</button>
              </>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
})

export default MapaLote
