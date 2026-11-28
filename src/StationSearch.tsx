import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { metro, stationName } from './metro.ts'
import type { Station } from './routing.ts'

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
const searchable = metro.stations.map((station) => ({
  station,
  terms: [station.name, ...station.aliases ?? []].map(normalize),
}))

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
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const options = open ? findStations(draft) : []

  function select(station: Station) {
    onChange(station.id)
    setOpen(false)
    setActive(-1)
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      if (open) {
        event.stopPropagation()
        setOpen(false)
      }
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setDraft(value ? stationName(value) : '')
        setOpen(true)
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
  }

  return <div className="station-field">
    <label htmlFor={id}>{label}</label>
    <div className={`station-input${invalid ? ' invalid' : ''}`}>
      <span className="field-icon">{icon}</span>
      <input
        id={id} ref={input} role="combobox" aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined} aria-invalid={invalid || undefined}
        aria-activedescendant={open && options[active] ? `${id}-option-${active}` : undefined}
        placeholder={placeholder} autoComplete="off" spellCheck={false}
        value={open ? draft : value ? stationName(value) : ''}
        onKeyDown={keyDown}
        onFocus={(event) => {
          onFocus?.()
          setDraft(value ? stationName(value) : '')
          setActive(-1)
          setOpen(true)
          event.currentTarget.select()
        }}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          if (value) onChange('')
          setDraft(event.target.value)
          setActive(-1)
          setOpen(true)
        }}
      />
      {value ? <button type="button" className="field-action" aria-label={`Clear ${label.toLowerCase()}`}
        onClick={() => { onChange(''); input.current?.focus(); setDraft(''); setOpen(true) }}><X size={15} /></button>
        : <button type="button" className="field-action" tabIndex={-1} aria-label={`Browse stations for ${label.toLowerCase()}`}
          onMouseDown={(event) => event.preventDefault()} onClick={() => input.current?.focus()}><ChevronDown size={17} /></button>}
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
