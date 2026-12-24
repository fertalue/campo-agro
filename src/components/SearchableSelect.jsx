import { useState, useEffect, useRef } from 'react'

const CSS = `
.ss-wrap{position:relative;}
.ss-trigger{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;padding:9px 12px;border:1px solid #DAD5C3;border-radius:8px;font-size:14px;background:#FFFFFF;color:#26251C;cursor:pointer;text-align:left;font-family:inherit;transition:border-color .15s;}
.ss-trigger:focus,.ss-trigger.open{outline:none;border-color:#2F6B2A;box-shadow:0 0 0 3px rgba(74,124,63,0.12);}
.ss-trigger.empty{color:#5E5A48;}
.ss-arrow{font-size:12px;color:#5E5A48;flex-shrink:0;transition:transform .15s;}
.ss-trigger.open .ss-arrow{transform:rotate(180deg);}
.ss-dropdown{position:absolute;top:calc(100% + 3px);left:0;right:0;z-index:300;background:#FFFFFF;border:1px solid #DAD5C3;border-radius:10px;box-shadow:0 4px 20px rgba(59,46,30,0.14);overflow:hidden;}
.ss-search{padding:8px 10px;border-bottom:1px solid #E9E4D4;}
.ss-search input{width:100%;padding:6px 10px;border:1px solid #DAD5C3;border-radius:6px;font-size:13px;background:#F6F4EC;color:#26251C;font-family:inherit;outline:none;}
.ss-search input:focus{border-color:#2F6B2A;}
.ss-list{max-height:200px;overflow-y:auto;}
.ss-item{padding:8px 14px;font-size:14px;color:#26251C;cursor:pointer;transition:background .1s;}
.ss-item:hover{background:#E9E4D4;}
.ss-item.selected{background:#EBF4E8;color:#1F3A1B;font-weight:500;}
.ss-empty{padding:10px 14px;font-size:13px;color:#5E5A48;text-align:center;}
.ss-add{padding:8px 14px;font-size:13px;color:#2F6B2A;cursor:pointer;border-top:1px solid #E9E4D4;font-weight:500;display:flex;align-items:center;gap:6px;}
.ss-add:hover{background:#EBF4E8;}
.ss-add-icon{width:18px;height:18px;border-radius:50%;background:#2F6B2A;color:white;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;line-height:1;}
.ss-clear{padding:7px 14px;font-size:13px;color:#5E5A48;cursor:pointer;border-top:1px solid #E9E4D4;text-align:center;}
.ss-clear:hover{background:#FBEFC6;}
`

export default function SearchableSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Seleccioná...',
  allowClear = false,
  onAddNew = null,   // fn(valor) → llamado cuando el usuario quiere agregar un valor nuevo
}) {
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const ref    = useRef()
  const inpRef = useRef()

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (open && inpRef.current) {
      setTimeout(() => inpRef.current?.focus(), 50)
    } else {
      setSearch('')
    }
  }, [open])

  const filtered = options.filter(o =>
    o.toLowerCase().includes(search.toLowerCase())
  )

  const trimmed = search.trim()
  const exactMatch = options.some(o => o.toLowerCase() === trimmed.toLowerCase())
  const showAddNew = onAddNew && trimmed && !exactMatch

  const select = (opt) => {
    onChange(opt)
    setOpen(false)
  }

  const handleAddNew = async () => {
    if (!trimmed || adding) return
    setAdding(true)
    await onAddNew(trimmed)
    onChange(trimmed)
    setAdding(false)
    setOpen(false)
  }

  return (
    <div className="ss-wrap" ref={ref}>
      <style>{CSS}</style>
      <button type="button" className={`ss-trigger${open ? ' open' : ''}${!value ? ' empty' : ''}`}
        onClick={() => setOpen(o => !o)}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {value || placeholder}
        </span>
        <span className="ss-arrow">▾</span>
      </button>
      {open && (
        <div className="ss-dropdown">
          <div className="ss-search">
            <input ref={inpRef} value={search} onChange={e => setSearch(e.target.value)}
              placeholder={onAddNew ? 'Buscar o escribir nuevo...' : 'Buscar...'}
              onClick={e => e.stopPropagation()}
              onKeyDown={e => { if (e.key === 'Enter' && showAddNew) handleAddNew() }} />
          </div>
          <div className="ss-list">
            {filtered.length === 0 && !showAddNew
              ? <div className="ss-empty">Sin resultados</div>
              : filtered.map(opt => (
                <div key={opt} className={`ss-item${value === opt ? ' selected' : ''}`}
                  onClick={() => select(opt)}>
                  {opt}
                </div>
              ))
            }
          </div>
          {showAddNew && (
            <div className="ss-add" onClick={handleAddNew}>
              <span className="ss-add-icon">{adding ? '…' : '+'}</span>
              {adding ? 'Guardando...' : `Agregar "${trimmed}"`}
            </div>
          )}
          {allowClear && value && (
            <div className="ss-clear" onClick={() => { onChange(''); setOpen(false) }}>Limpiar</div>
          )}
        </div>
      )}
    </div>
  )
}
