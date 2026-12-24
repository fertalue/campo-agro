import { useState, useEffect } from 'react'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { getDolares } from './lib/supabase'
import { campanhaDeFecha } from './lib/campanha'
import Sidebar from './components/Sidebar'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import Viajes from './pages/Viajes'
import Costos from './pages/Costos'
import Lluvias from './pages/Lluvias'
import Admin from './pages/Admin'
import DatosMaestros from './pages/DatosMaestros'
import Ventas from './pages/Ventas'
import Trabajos from './pages/Trabajos'
import Almacen from './pages/Almacen'
import Aplicaciones from './pages/Aplicaciones'
import Documentos from './pages/Documentos'
import Maquinaria from './pages/Maquinaria'
import './styles/theme.css'

const PAGES = {
  inicio:       Inicio,
  costos:       Costos,
  ventas:       Ventas,
  trabajos:     Trabajos,
  almacen:      Almacen,
  aplicaciones: Aplicaciones,
  documentos:    Documentos,
  maquinaria:    Maquinaria,
  viajes:       Viajes,
  lluvias:      Lluvias,
  admin:        Admin,
  maestros:     DatosMaestros,
}

const PAGE_TITLES = {
  inicio: 'Inicio', costos: 'Costos y margen', ventas: 'Ventas',
  viajes: 'Viajes', trabajos: 'Trabajos', lluvias: 'Lluvias',
  almacen: 'Almacén', aplicaciones: 'Aplicaciones', documentos: 'Documentos', maquinaria: 'Maquinaria', admin: 'Administración', maestros: 'Datos maestros'
}

const ALL_NAV = [
  { id: 'inicio',       label: 'Inicio' },
  { id: 'costos',       label: 'Costos' },
  { id: 'ventas',       label: 'Ventas' },
  { id: 'viajes',       label: 'Viajes' },
  { id: 'trabajos',     label: 'Trabajos' },
  { id: 'almacen',      label: 'Almacén' },
  { id: 'aplicaciones', label: 'Aplicaciones' },
  { id: 'lluvias',      label: 'Lluvias' },
  { id: 'documentos',   label: 'Documentos' },
  { id: 'maquinaria',   label: 'Maquinaria' },
  { id: 'admin',        label: 'Administración' },
  { id: 'maestros',     label: 'Datos maestros' },
]

const MOBILE_ICONS = {
  inicio:       <path d="M2 7L9 2L16 7V16H12V11H6V16H2V7Z"/>,
  costos:       <><rect x="2" y="3" width="14" height="13" rx="2"/><path d="M6 3V2M12 3V2M2 8H16M6 12H9M6 14.5H12"/></>,
  ventas:       <><path d="M2 13L6 9L9 12L14 6"/><path d="M11 6H14V9"/></>,
  trabajos:     <><rect x="2" y="3" width="10" height="12" rx="1.5"/><path d="M8 3V1.5M5 7h6M5 10h4M12 9l2 2 3-3"/></>,
  viajes:       <><circle cx="9" cy="8" r="2.5"/><path d="M9 2C5.7 2 3 4.7 3 8C3 12 9 16 9 16C9 16 15 12 15 8C15 4.7 12.3 2 9 2Z"/></>,
  lluvias:      <><path d="M5 10C5 10 4 9 4 7.5C4 5.6 5.6 4 7.5 4C8.2 4 8.8 4.2 9.3 4.6C9.9 3.6 11 3 12.2 3C14.3 3 16 4.7 16 6.8C16 8 15.4 9 14.5 9.6"/><path d="M7 12L6 14M10 12L9 14M13 12L12 14"/></>,
  almacen:      <><path d="M2 8L9 3L16 8V17H2V8Z"/><path d="M6 17V11H12V17"/></>,
  aplicaciones: <><path d="M9 3C9 3 6 6 6 8.5C6 10.4 7.3 12 9 12C10.7 12 12 10.4 12 8.5C12 6 9 3 9 3Z"/><path d="M5 14H13"/></>,
  admin:        <><circle cx="9" cy="9" r="2"/><path d="M9 2v2M9 15v2M2 9h2M15 9h2M4.1 4.1l1.4 1.4M13.5 13.5l1.4 1.4M4.1 13.9l1.4-1.4M13.5 4.5l1.4-1.4"/></>,
  documentos:   <><path d="M4 2h7l3 3v11H4z"/><path d="M11 2v4h3M7 10h4M7 13h4"/></>,
  maquinaria:   <><circle cx="5" cy="13" r="2.2"/><circle cx="13" cy="13" r="2.2"/><path d="M2.8 13H2V9l3-4h8l2 4v4M7.2 13h3.6M5 5v4M13 5v4"/></>,
  mas:          <path d="M3 5h12M3 9h12M3 13h12"/>,
  maestros:     <><rect x="2" y="2" width="6" height="6" rx="1"/><rect x="10" y="2" width="6" height="6" rx="1"/><rect x="2" y="10" width="6" height="6" rx="1"/><rect x="10" y="10" width="6" height="6" rx="1"/></>,
}

// En el teléfono: cuatro accesos fijos y el resto en "Más"
const FIJOS = ['inicio', 'costos', 'ventas', 'almacen']

const Icono = ({ id, size = 21 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{MOBILE_ICONS[id]}</svg>
)

function AppShell() {
  const { user, loading, puedeVer, displayName, logout } = useAuth()
  // accion: qué abrir al entrar (por ejemplo, el formulario de carga); n obliga a abrir la página de nuevo
  const [{ page, accion, n }, setNav] = useState({ page: 'inicio', accion: null, n: 0 })
  const setPage = (id, a = null) => { setMas(false); setNav(v => ({ page: id, accion: a, n: v.page === id && !a ? v.n : v.n + 1 })) }
  const [mas, setMas] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768)
  useEffect(() => {
    const medir = () => setIsMobile(window.innerWidth <= 768)
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])
  const camp = campanhaDeFecha(new Date().toLocaleDateString('sv-SE'))
  const [dolares, setDolares] = useState(null)

  useEffect(() => {
    if (user?.id) getDolares().then(setDolares)   // la tabla de cotizaciones pide sesión iniciada
  }, [user?.id])

  // Si la página actual ya no está permitida, ir a inicio
  useEffect(() => {
    if (!loading && user && !puedeVer(page)) setPage('inicio')
  }, [loading, page])

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--papel)' }}>
      <div style={{ fontSize: 14, color: 'var(--arcilla)' }}>Cargando...</div>
    </div>
  )

  if (!user) return <Login />

  const PageComponent = puedeVer(page) ? (PAGES[page] || PAGES.inicio) : PAGES.inicio

  const modulos = ALL_NAV.filter(item => puedeVer(item.id))
  const fijos = modulos.filter(i => FIJOS.includes(i.id)), resto = modulos.filter(i => !FIJOS.includes(i.id))

  return (
    <div style={{ display: 'flex', height: '100dvh', overflow: 'hidden' }}>
      {!isMobile && (
        <Sidebar current={page} onChange={setPage} collapsed={sidebarCollapsed} />
      )}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: isMobile ? '0 16px' : '0 24px', minHeight: 56, background: 'var(--blanco)', borderBottom: '1px solid var(--border)', flexShrink: 0, gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {!isMobile && (
              <button onClick={() => setSidebarCollapsed(c => !c)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--arcilla)', padding: 4 }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <line x1="2" y1="5" x2="16" y2="5"/><line x1="2" y1="9" x2="16" y2="9"/><line x1="2" y1="13" x2="16" y2="13"/>
                </svg>
              </button>
            )}
            {isMobile && <img src="/favicon.svg" alt="" width="32" height="32" style={{ borderRadius: 8 }} />}
            <span style={{ fontFamily: 'var(--titulo)', fontSize: 24, fontWeight: 600, lineHeight: 1 }}>{PAGE_TITLES[page] || page}</span>
          </div>
          <div style={{ display: 'flex', gap: '2px 20px', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', fontSize: 14, color: 'var(--text-muted)' }}>
            {!isMobile && dolares && [['Oficial', dolares.oficial], ['MEP', dolares.mep], ['Blue', dolares.blue]].map(([tipo, d]) => d?.venta ? (
              <span key={tipo} title={`Compra $${Math.round(d.compra || 0).toLocaleString('es-AR')}`}>{tipo} <strong style={{ fontWeight: 600, color: 'var(--tierra)' }}>${Math.round(d.venta).toLocaleString('es-AR')}</strong></span>
            ) : null)}
            <span style={{ fontWeight: 600, color: 'var(--tierra)' }}>Campaña {camp}</span>
          </div>
        </header>
        <main style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '16px' : '20px 24px' }}>
          <PageComponent key={`${page}-${n}`} dolares={dolares} accion={accion} ir={setPage} isMobile={isMobile} />
        </main>
        {isMobile && mas && (
          <div onClick={() => setMas(false)} style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(31,58,27,0.45)', display: 'flex', alignItems: 'flex-end' }}>
            <div role="dialog" aria-label="Más módulos" onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--blanco)', borderRadius: '14px 14px 0 0', padding: '18px 16px calc(18px + env(safe-area-inset-bottom))' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {resto.map(item => (
                  <button key={item.id} onClick={() => setPage(item.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: '0 12px', borderRadius: 8, border: '1px solid var(--border)', background: page === item.id ? 'var(--espiga)' : 'var(--blanco)', color: 'var(--tierra)', fontFamily: 'inherit', fontSize: 15, fontWeight: 500, textAlign: 'left' }}><Icono id={item.id} />{item.label}</button>
                ))}
              </div>
              <div className="flex-between" style={{ marginTop: 14, fontSize: 15 }}><span style={{ color: 'var(--text-muted)' }}>{displayName}</span><button className="btn btn-secondary" onClick={logout}>Salir</button></div>
            </div>
          </div>
        )}
        {isMobile && (
          <nav aria-label="Menú" style={{ borderTop: '1px solid var(--border)', background: 'var(--blanco)', display: 'flex', padding: '6px 6px calc(8px + env(safe-area-inset-bottom))' }}>
            {[...fijos, { id: 'mas', label: 'Más' }].map(item => {
              const on = item.id === 'mas' ? resto.some(i => i.id === page) : page === item.id
              return (
                <button key={item.id} aria-current={on ? 'page' : undefined} onClick={() => item.id === 'mas' ? setMas(v => !v) : setPage(item.id)} style={{ flex: 1, minWidth: 0, minHeight: 50, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: on ? 600 : 500, color: on ? 'var(--musgo)' : 'var(--text-muted)' }}><Icono id={item.id} />{item.label}</button>
              )
            })}
          </nav>
        )}
      </div>
    </div>
  )
}

export default function App() {
  return <AuthProvider><AppShell /></AuthProvider>
}
