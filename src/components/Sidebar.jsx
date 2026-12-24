import { useAuth } from '../hooks/useAuth'

const NAV_ITEMS = [
  { section: 'Principal', items: [
    { id: 'inicio',   label: 'Inicio' },
    { id: 'costos',   label: 'Costos y margen' },
    { id: 'ventas',   label: 'Ventas' },
    { id: 'viajes',   label: 'Viajes' },
  ]},
  { section: 'Producción', items: [
    { id: 'trabajos',     label: 'Trabajos' },
    { id: 'almacen',      label: 'Almacén' },
    { id: 'aplicaciones', label: 'Aplicaciones' },
    { id: 'lluvias',      label: 'Lluvias' },
    { id: 'maquinaria',   label: 'Maquinaria' },
  ]},
  { section: 'Sistema', items: [
    { id: 'documentos',  label: 'Documentos' },
    { id: 'admin', label: 'Administración' },
    { id: 'maestros', label: 'Datos maestros' },
  ]},
]

const ICONS = {
  inicio: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2 6L8 2L14 6V14H10V10H6V14H2V6Z"/></svg>,
  costos: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M5 3V2M11 3V2M2 7H14M5 10H8M5 12.5H10"/></svg>,
  ventas: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12L6 8L9 11L14 5"/><path d="M11 5H14V8"/></svg>,
  viajes: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="7" r="2.5"/><path d="M8 2C5.2 2 3 4.2 3 7C3 10.5 8 14 8 14C8 14 13 10.5 13 7C13 4.2 10.8 2 8 2Z"/></svg>,
  almacen: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2 11V6l6-4 6 4v5"/><rect x="5" y="8" width="6" height="8"/><path d="M5 11h6"/></svg>,
  aplicaciones: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 13h10M3 5l5-3 5 3M4 5v8M12 5v8M7 8h2"/></svg>,
  trabajos: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="9" height="12" rx="1.5"/><path d="M7 2V1M4.5 6h5M4.5 8.5h3.5M11 9l2 2 2.5-2.5"/></svg>,
  lluvias: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9C4 9 3 8 3 6.5C3 4.6 4.6 3 6.5 3C7.2 3 7.8 3.2 8.3 3.6C8.9 2.6 10 2 11.2 2C13.3 2 15 3.7 15 5.8C15 7 14.4 8 13.5 8.6"/><path d="M6 11L5 13M9 11L8 13M12 11L11 13"/></svg>,
  documentos: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 2h7l3 3v9H3z"/><path d="M10 2v4h4M6 9h4M6 12h4"/></svg>,
  maquinaria: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="4" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><path d="M2 12H1V8l3-4h8l2 4v4h-1M6 12h4M4 4v4M12 4v4"/></svg>,
  maestros: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>,
  admin: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="8" r="2"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.1 3.1l1.4 1.4M11.5 11.5l1.4 1.4M3.1 12.9l1.4-1.4M11.5 4.5l1.4-1.4"/></svg>,
}

export default function Sidebar({ current, onChange, collapsed }) {
  const { displayName, role, logout, puedeVer } = useAuth()
  const initials = displayName.slice(0, 3)

  return (
    <aside style={{ width: collapsed ? 62 : 212, background: 'var(--musgo)', display: 'flex', flexDirection: 'column', flexShrink: 0, transition: 'width 0.2s', height: '100%' }}>
      {/* Logo */}
      <div style={{ padding: collapsed ? '18px 0' : '18px 16px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start', gap: 10 }}>
        <img src="/favicon.svg" alt="" width="38" height="38" style={{ flexShrink: 0, borderRadius: 9 }} />
        {!collapsed && <div style={{ fontFamily: 'var(--titulo)', fontSize: 28, fontWeight: 600, lineHeight: 1, color: '#FFFFFF' }}>Campo</div>}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: '10px 8px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {NAV_ITEMS.map(group => {
          const visible = group.items.filter(i => puedeVer(i.id))
          if (!visible.length) return null
          return (
            <div key={group.section} style={{ borderTop: group.section === 'Principal' ? 'none' : '1px solid #3B5735', padding: group.section === 'Principal' ? '0 0 8px' : '10px 0 8px' }}>
              {visible.map(item => (
                <button key={item.id} onClick={() => onChange(item.id)} title={collapsed ? item.label : ''}
                  aria-current={current === item.id ? 'page' : undefined}
                  style={{ display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 11, justifyContent: collapsed ? 'center' : 'flex-start', padding: collapsed ? '10px 0' : '0 12px', minHeight: 40, width: '100%', borderRadius: 6, background: current === item.id ? 'var(--espiga)' : 'transparent', color: current === item.id ? '#1F3A1B' : '#DDE3CF', fontWeight: current === item.id ? 600 : 400, border: 'none', cursor: 'pointer', fontSize: 15, fontFamily: 'inherit' }}>
                  <span style={{ flexShrink: 0 }}>{ICONS[item.id]}</span>
                  {!collapsed && item.label}
                </button>
              ))}
            </div>
          )
        })}
      </nav>

      {/* User */}
      <div style={{ padding: '10px 8px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 8, justifyContent: collapsed ? 'center' : 'flex-start', padding: '7px 8px', borderRadius: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--pasto)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, color: '#F6F4EC', flexShrink: 0 }}>{initials}</div>
          {!collapsed && <>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: 'rgba(232,213,163,0.7)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName}</div>
              {role === 'admin' && <div style={{ fontSize: 12, color: 'rgba(122,158,173,0.8)', fontWeight: 600, letterSpacing: 0, textTransform: 'none' }}>admin</div>}
            </div>
            <button onClick={logout} title="Salir" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(232,213,163,0.4)', padding: 2 }}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="M10 8H3M6 5L3 8L6 11"/><path d="M7 3H13V13H7"/></svg>
            </button>
          </>}
        </div>
      </div>
    </aside>
  )
}
