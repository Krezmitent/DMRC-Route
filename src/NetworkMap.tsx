import { useEffect, useRef, useState } from 'react'
import { Crosshair, Map as MapIcon, Maximize, Minimize, Minus, Plus } from 'lucide-react'
import L from 'leaflet'
import { legPoints, metro, stationPoint, type Point } from './metro.ts'
import type { Leg, Station } from './routing.ts'
import geography from './map-context.json'
import 'leaflet/dist/leaflet.css'

export type MapPin = { station: string; label: string; kind: 'from' | 'to' | 'meet'; mark: string }
export type MapJourney = { legs: Leg[]; pins: MapPin[] }
type Action = { label: string; run: () => void }
type Props = { journey: MapJourney; stationActions: (station: Station) => Action[] }
type NetworkView = {
  map: L.Map
  lines: Map<string, L.Polyline[]>
  markers: Map<string, L.Marker>
  overlay: L.LayerGroup
  fit: () => void
  label: () => void
}

const byLine = new Map(Object.entries(metro.lines).map(([name]) => [
  name, metro.segments.filter((segment) => segment.line === name).map((segment) => segment.points),
]))
const colors = { from: '#574ad8', to: '#222339', meet: '#a03791' }
const networkBounds = L.latLngBounds(metro.stations.map((station) => [station.lat, station.lon]))
const prominent = new Set([
  'rithala', 'kashmere-gate', 'new-delhi', 'rajiv-chowk', 'hauz-khas', 'dwarka-sector-21',
  'igi-airport', 'vaishali', 'botanical-garden', 'yamuna-bank', 'noida-electronic-city',
  'raja-nahar-singh', 'millennium-city-centre-gurugram', 'brigadier-hoshiyar-singh',
  'dhansa-bus-stand', 'shaheed-sthal', 'depot-station', 'majlis-park', 'deepali-chowk',
  'shiv-vihar', 'lajpat-nagar', 'kirti-nagar', 'noida-sector-51', 'central-secretariat',
])
const cityLabels: { title: string; position: L.LatLngTuple }[] = [
  { title: 'NEW DELHI', position: [28.583, 77.201] },
  { title: 'GURUGRAM', position: [28.453, 77.017] },
  { title: 'NOIDA', position: [28.549, 77.404] },
  { title: 'GHAZIABAD', position: [28.695, 77.415] },
  { title: 'FARIDABAD', position: [28.393, 77.279] },
  { title: 'GREATER NOIDA', position: [28.474, 77.514] },
]

function node(tag: string, className: string, content?: string) {
  const element = document.createElement(tag)
  element.className = className
  if (content) element.textContent = content
  return element
}

function dotIcon(station: Station) {
  const interchange = station.lines.length > 1
  const dot = node('span', `metro-dot ${interchange ? 'interchange' : ''}`)
  dot.style.setProperty('--stop-color', interchange ? '#35364c' : metro.lines[station.lines[0]])
  return L.divIcon({ html: dot, className: 'metro-marker', iconSize: [18, 18], iconAnchor: [9, 9] })
}

export default function NetworkMap({ journey, stationActions }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<NetworkView | null>(null)
  const latestActions = useRef(stationActions)
  const [line, setLine] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [zoom, setZoom] = useState(11)
  const [visibleJourneys, setVisibleJourneys] = useState(journey)
  const highlight = journey.legs.length > 0
  const activeLine = visibleJourneys === journey ? line : ''
  const labelState = useRef({ line: activeLine, journey })

  useEffect(() => {
    latestActions.current = stationActions
    view.current?.map.closePopup()
  }, [stationActions])
  useEffect(() => {
    if (!container.current) return
    const map = L.map(container.current, {
      zoomControl: false, scrollWheelZoom: false, minZoom: 8, maxZoom: 17,
      zoomSnap: 0.25, zoomDelta: 0.75, attributionControl: false,
    })
    map.attributionControl = L.control.attribution({ prefix: false }).addTo(map)
    map.attributionControl.addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>')
    const base = L.canvas({ padding: 0.4 })
    const paths = (key: keyof typeof geography) =>
      geography[key].map((path) => path.map(([lat, lon]): Point => [lat, lon]))
    const background = { renderer: base, interactive: false }
    L.polygon(paths('parks'), { ...background, stroke: false, fillColor: '#e2eadc', fillOpacity: 0.85 }).addTo(map)
    L.polyline(paths('roads'), { ...background, color: '#e2e3e8', weight: 1.1, opacity: 0.95 }).addTo(map)
    L.polyline(paths('highways'), { ...background, color: '#e4ddce', weight: 1.25, opacity: 0.9 }).addTo(map)
    L.polyline(paths('river'), { ...background, color: '#bddce8', weight: 5.5, opacity: 0.9 }).addTo(map)
    const network = map.createPane('network')
    network.style.zIndex = '410'
    const routes = map.createPane('routes')
    routes.style.zIndex = '425'
    const guides = map.createPane('guides')
    guides.style.zIndex = '560'
    guides.style.pointerEvents = 'none'
    const labels = L.layerGroup().addTo(map)
    const overlay = L.layerGroup().addTo(map)
    const connectors = metro.walks.map((walk) => L.polyline([stationPoint(walk.from), stationPoint(walk.to)], {
      pane: 'network', color: '#77798e', opacity: 0.7, weight: 2, dashArray: '3 5', interactive: false,
    }).addTo(map))
    const lines = new Map([...byLine].map(([name, paths]) => [
      name, [
        L.polyline(paths, { pane: 'network', color: '#fffdfb', weight: 7, opacity: 0.95, interactive: false }).addTo(map),
        L.polyline(paths, { pane: 'network', color: metro.lines[name], weight: 4, opacity: 0.96, interactive: false }).addTo(map),
      ],
    ]))
    const markers = new Map(metro.stations.map((station) => {
      const marker = L.marker([station.lat, station.lon], {
        icon: dotIcon(station), title: station.name, alt: station.name,
        zIndexOffset: station.lines.length > 1 ? 10 : 0,
      }).addTo(map)
      marker.bindPopup(() => {
        const popup = node('div', 'station-popup')
        popup.append(node('strong', 'popup-title', station.name))
        const lineNames = node('div', 'popup-lines')
        for (const lineName of station.lines) {
          const pill = node('span', 'popup-line', lineName)
          pill.style.setProperty('--line-color', metro.lines[lineName])
          lineNames.append(pill)
        }
        popup.append(lineNames)
        const actions = node('div', 'popup-actions')
        for (const action of latestActions.current(station)) {
          const button = node('button', 'popup-button', action.label) as HTMLButtonElement
          button.type = 'button'
          button.addEventListener('click', () => { action.run(); marker.closePopup() })
          actions.append(button)
        }
        popup.append(actions)
        return popup
      }, { maxWidth: 290, minWidth: 175, className: 'metro-popup' })
      return [station.id, marker] as const
    }))

    function label() {
      const { line, journey } = labelState.current
      labels.clearLayers()
      const currentZoom = map.getZoom()
      setZoom(currentZoom)
      const area = map.getBounds().pad(-0.035)
      const focus = new Set(journey.pins.map((pin) => pin.station))
      const onRoute = new Set(journey.legs.flatMap((leg) => leg.stations))
      const boxes: Array<{ x: number; y: number; right: number; bottom: number }> = []

      const candidates = metro.stations.filter((station) => {
        if (line && !station.lines.includes(line)) return false
        if (!area.contains([station.lat, station.lon])) return false
        if (focus.has(station.id)) return true
        if (journey.legs.length && currentZoom < 13 && !onRoute.has(station.id)) return false
        if (currentZoom >= 13.25) return true
        if (currentZoom >= 11.75 && station.lines.length > 1) return true
        return prominent.has(station.id)
      }).sort((a, b) => Number(focus.has(b.id)) - Number(focus.has(a.id))
        || Number(prominent.has(b.id)) - Number(prominent.has(a.id))
        || b.lines.length - a.lines.length)
      for (const station of candidates) {
        const p = map.latLngToContainerPoint([station.lat, station.lon])
        const width = station.name.length * 5.5 + 10
        const x = focus.has(station.id) ? p.x + 14 : p.x + 8
        const y = p.y - 8
        const box = { x, y, right: x + width, bottom: y + 17 }
        if (box.right > map.getSize().x - 12 ||
          boxes.some((a) => box.x < a.right && box.right > a.x && box.y < a.bottom && box.bottom > a.y)) continue
        boxes.push(box)
        const element = node('span', `map-stop-label${focus.has(station.id) ? ' emphasis' : ''}`, station.name)
        L.marker([station.lat, station.lon], {
          icon: L.divIcon({ html: element, className: 'label-icon', iconSize: [0, 0], iconAnchor: [p.x - x, 8] }),
          pane: 'guides', interactive: false, keyboard: false,
        }).addTo(labels)
      }
      if (currentZoom < 13) {
        for (const city of cityLabels) {
          if (!area.contains(city.position)) continue
          const p = map.latLngToContainerPoint(city.position)
          if (boxes.some((a) => p.x < a.right && p.x + 90 > a.x && p.y - 8 < a.bottom && p.y + 8 > a.y)) continue
          L.marker(city.position, {
            icon: L.divIcon({ html: node('span', 'map-city-label', city.title), className: 'label-icon', iconSize: [0, 0], iconAnchor: [0, 8] }),
            pane: 'guides', interactive: false, keyboard: false,
          }).addTo(labels)
        }
      }
      for (const connector of connectors) connector.setStyle({ opacity: line || journey.legs.length ? 0.2 : 0.7 })
    }

    const fit = () => {
      map.stop()
      map.invalidateSize({ pan: false })
      map.fitBounds(networkBounds, { padding: [28, 22], animate: false })
    }
    view.current = { map, lines, markers, overlay, fit, label }
    map.on('moveend', label)
    fit()
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(container.current)
    return () => { observer.disconnect(); map.remove(); view.current = null }
  }, [])

  useEffect(() => {
    labelState.current = { line: activeLine, journey }
    const current = view.current
    if (!current) return
    const { map, lines, markers, overlay, label } = current
    for (const [name, [halo, track]] of lines) {
      const dim = highlight || Boolean(activeLine && name !== activeLine)
      halo.setStyle({ opacity: dim ? 0.38 : 0.95 })
      track.setStyle({ opacity: dim ? 0.17 : 0.96 })
    }
    const focus = new Set(journey.pins.map((pin) => pin.station))
    const routeStops = new Set(journey.legs.flatMap((leg) => leg.stations))
    for (const station of metro.stations) {
      const marker = markers.get(station.id)!
      const faint = (highlight && !routeStops.has(station.id)) || (activeLine && !station.lines.includes(activeLine))
      marker.setOpacity(faint && !focus.has(station.id) ? 0.22 : 1)
    }

    overlay.clearLayers()
    for (const leg of journey.legs) {
      const points = legPoints(leg.line, leg.stations)
      L.polyline(points, { pane: 'routes', color: '#ffffff', weight: 9, opacity: 0.97, interactive: false }).addTo(overlay)
      L.polyline(points, {
        pane: 'routes', color: metro.lines[leg.line] ?? '#686278', weight: 5.5,
        dashArray: leg.kind === 'walk' ? '5 6' : undefined, interactive: false,
      }).addTo(overlay)
    }
    const pins = new Map(journey.pins.map((pin) => [pin.station, pin]))
    for (const pin of pins.values()) {
      const item = node('span', 'map-pin', pin.mark)
      item.style.background = colors[pin.kind]
      const marker = L.marker(stationPoint(pin.station), {
        icon: L.divIcon({ html: item, className: 'route-pin', iconSize: [26, 26], iconAnchor: [13, 13] }),
        zIndexOffset: 100, alt: pin.label, title: pin.label,
      }).addTo(overlay)
      marker.on('click', () => markers.get(pin.station)?.openPopup())
    }

    if (highlight) {
      const bounds = L.latLngBounds([
        ...journey.legs.flatMap((leg) => legPoints(leg.line, leg.stations)),
        ...Array.from(pins.keys(), stationPoint),
      ])
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [55, 55], maxZoom: 13.25, animate: false })
    }
    label()
  }, [activeLine, highlight, journey])

  useEffect(() => {
    if (!expanded) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [expanded])

  function toggleLine(name: string) {
    const next = activeLine === name ? '' : name
    setVisibleJourneys(journey)
    setLine(next)
    const map = view.current?.map
    if (next && !highlight) {
      map?.fitBounds(L.latLngBounds(byLine.get(next)!.flat()), {
        padding: [36, 36], maxZoom: 13, animate: false,
      })
    } else if (!highlight) view.current?.fit()
  }

  return <section id="network-map" className={`map-card${expanded ? ' expanded' : ''}`} aria-labelledby="map-title">
    <header className="map-header">
      <div className="map-title"><span className="map-heading-icon"><MapIcon size={18} /></span><h2 id="map-title">Network map</h2></div>
      <div className="map-key" aria-label="Map symbols">
        <span><i className="legend-station" /> Station</span>
        <span><i className="legend-station interchange" /> Interchange</span>
      </div>
    </header>
    <div className="map-stage">
      <div ref={container} className="map-canvas" aria-label="Interactive Delhi Metro network map" />
      <div className="map-controls" aria-label="Map controls">
        <button type="button" title={expanded ? 'Exit full screen' : 'Expand map'} aria-label={expanded ? 'Exit full screen' : 'Expand map'}
          onClick={() => setExpanded((previous) => !previous)}>{expanded ? <Minimize size={18} /> : <Maximize size={18} />}</button>
        <div>
          <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom >= 17} onClick={() => view.current?.map.zoomIn()}><Plus size={20} /></button>
          <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom <= 8} onClick={() => view.current?.map.zoomOut()}><Minus size={20} /></button>
        </div>
        <button type="button" title="Reset map view" aria-label="Reset map view"
          onClick={() => { setVisibleJourneys(journey); setLine(''); view.current?.fit() }}><Crosshair size={19} /></button>
      </div>
    </div>
    <div className="map-legend" aria-label="Filter by metro line">
      {Object.entries(metro.lines).map(([name, color]) =>
        <button type="button" key={name} title={`Show ${name}`} aria-pressed={activeLine === name}
          disabled={highlight} onClick={() => toggleLine(name)}>
          <i style={{ backgroundColor: color }} />{name.replace(' Line', '')}
        </button>
      )}
    </div>
  </section>
}
