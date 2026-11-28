import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown, X } from 'lucide-react'
import { metro, stationName } from './metro.ts'
import type { Station } from './routing.ts'

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
const searchable = metro.stations.map((station) => ({
  station,
  terms: [station.name, ...station.aliases ?? []].map(normalize),
}))
const mobilePicker = '(max-width: 820px), (hover: none) and (pointer: coarse)'

function findStations(query: string): Station[] {
  const search = normalize(query)
  if (!search) return metro.stations.slice(0, 8)
  const words = search.split(' ')
  return searchable.flatMap(({ station, terms }) => {
    const starts = terms.some((term) => term.startsWith(search))
    const matches = terms.some((term) => words.every((word) => term.includes(word)))
    return matches ? [{ station, rank: starts ? 0 : 1 }] : []
  }).sort((a, b) => a.rank - b.rank).slice(0, 8).map(({ station }) => station)
}

export function LineDots({ lines }: { lines: string[] }) {
  return <span className="line-dots" aria-label={lines.join(', ')}>
    {lines.map((line) => <i key={line} title={line} style={{ background: metro.lines[line] }} />)}
  </span>
}

type Props = {
  label: string
  placeholder: string
  icon: ReactNode
  value: string
  invalid?: boolean
  onFocus?: () => void
  onChange: (id: string) => void
}

export function StationSearch({ label, placeholder, icon, value, invalid, onFocus, onChange }: Props) {
  const id = useId()
  const field = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState('')
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(() => window.matchMedia(mobilePicker).matches)
  const [editing, setEditing] = useState(false)
  const [active, setActive] = useState(-1)
  const options = open ? (mobile && !editing ? metro.stations : findStations(draft)) : []

  useEffect(() => {
    const query = window.matchMedia(mobilePicker)
    const update = () => setMobile(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!mobile || !open) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !field.current?.contains(event.target)) {
        setOpen(false)
        setEditing(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [mobile, open])

  useEffect(() => {
    if (!mobile || !editing) return
    const viewport = window.visualViewport
    let frame = 0
    const keepInputVisible = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const bounds = input.current?.getBoundingClientRect()
        if (!bounds) return
        const top = viewport?.offsetTop ?? 0
        const height = viewport?.height ?? window.innerHeight
        const roomForOptions = Math.min(145, height * 0.38)
        if (bounds.top < top + 12 || bounds.bottom > top + height - roomForOptions) {
          window.scrollBy({ top: bounds.top - top - Math.min(64, height * 0.2), behavior: 'instant' })
        }
      })
    }
    keepInputVisible()
    viewport?.addEventListener('resize', keepInputVisible)
    return () => {
      cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', keepInputVisible)
    }
  }, [mobile, editing])

  function openList() {
    onFocus?.()
    setDraft(value ? stationName(value) : '')
    setActive(-1)
    setOpen(true)
  }

  function activate() {
    if (!mobile) {
      if (!open) openList()
      input.current?.focus()
    } else if (!open) {
      openList()
    } else if (!editing && input.current) {
      // Enable the input and focus it within the same tap, including on iOS.
      input.current.blur()
      flushSync(() => { setEditing(true); setOpen(true) })
      input.current.focus({ preventScroll: true })
      input.current.select()
    } else {
      input.current?.focus({ preventScroll: true })
    }
  }

  function select(station: Station) {
    onChange(station.id)
    setOpen(false)
    setEditing(false)
    setActive(-1)
    if (mobile) input.current?.blur()
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      if (open) {
        event.stopPropagation()
        setOpen(false)
        setEditing(false)
        if (mobile) input.current?.blur()
      }
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        openList()
        setActive(0)
      } else {
        const next = event.key === 'ArrowDown' ? active + 1 : active < 0 ? options.length - 1 : active - 1
        const bounded = Math.max(0, Math.min(options.length - 1, next))
        setActive(bounded)
        document.getElementById(`${id}-option-${bounded}`)?.scrollIntoView({ block: 'nearest' })
      }
    }
    if (event.key === 'Enter' && open && options.length) {
      event.preventDefault()
      select(options[Math.max(0, active)])
    }
    if (mobile && !editing && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!open) openList()
      flushSync(() => setEditing(true))
      event.currentTarget.select()
    }
  }

  return <div ref={field} className={`station-field${open ? ' is-open' : ''}${mobile ? ' mobile-picker' : ''}`}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setOpen(false)
        setEditing(false)
      }
    }}>
    <label htmlFor={id}>{label}</label>
    <div className={`station-input${invalid ? ' invalid' : ''}`}>
      <span className="field-icon">{icon}</span>
      <input
        id={id} ref={input} role="combobox" aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined} aria-invalid={invalid || undefined}
        aria-activedescendant={open && options[active] ? `${id}-option-${active}` : undefined}
        placeholder={placeholder} autoComplete="off" spellCheck={false}
        readOnly={mobile && !editing}
        value={open ? draft : value ? stationName(value) : ''}
        onKeyDown={keyDown}
        onPointerDown={(event) => { if (mobile && !editing) event.preventDefault() }}
        onClick={activate}
        onFocus={(event) => {
          if (!mobile) {
            openList()
            event.currentTarget.select()
          }
        }}
        onChange={(event) => {
          if (value) onChange('')
          setDraft(event.target.value)
          setActive(-1)
          setOpen(true)
        }}
      />
      {value ? <button type="button" className="field-action" aria-label={`Clear ${label.toLowerCase()}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          onChange('')
          onFocus?.()
          if (!mobile) input.current?.focus()
          setDraft('')
          setActive(-1)
          setOpen(true)
        }}><X size={15} /></button>
        : <button type="button" className="field-action" tabIndex={-1} aria-label={`Browse stations for ${label.toLowerCase()}`}
          onMouseDown={(event) => event.preventDefault()} onClick={activate}><ChevronDown size={17} /></button>}
    </div>
    {open && <div className="station-options">
      <ul id={`${id}-list`} role="listbox" aria-label={`${label} stations`}>
        {options.map((station, index) => <li
          key={station.id} id={`${id}-option-${index}`} role="option" aria-selected={index === active}
          onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActive(index)}
          onClick={() => select(station)}
        ><span>{station.name}</span><LineDots lines={station.lines} /></li>)}
      </ul>
      {!options.length && <p role="status">No stations found.</p>}
    </div>}
  </div>
}
