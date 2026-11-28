import { lazy, Suspense, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownUp, ArrowRight, Circle, CircleHelp, Compass, GitBranch, MapPin,
  Navigation, Plus, Route as RouteIcon, TrainFront, UserRound, UsersRound, X,
} from 'lucide-react'
import { createPlanner, type Meetup, type Route, type Station } from './routing.ts'
import { metro, stationName } from './metro.ts'
import { StationSearch } from './StationSearch.tsx'
import { MeetupResults, RouteResults } from './JourneyDetails.tsx'
import type { MapJourney, MapPin as JourneyPin } from './NetworkMap.tsx'
import networkDataUrl from './network.json?url'
import mapDataUrl from './map-context.json?url'

const NetworkMap = lazy(() => import('./NetworkMap.tsx'))
const planner = createPlanner(metro.stations, metro.services, metro.walks)
const checkedDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(metro.checked))
const examples = [
  { from: 'rajiv-chowk', to: 'hauz-khas' },
  { from: 'new-delhi', to: 'igi-airport' },
]

type Rider = { key: number; station: string; homeMinutes?: string }
type Mode = 'route' | 'group'

export default function App() {
  const [mode, setMode] = useState<Mode>('route')
  const [origin, setOrigin] = useState('')
  const [destination, setDestination] = useState('')
  const [groupDestination, setGroupDestination] = useState('')
  const [firstDeparture, setFirstDeparture] = useState('')
  const [departureBase, setDepartureBase] = useState(0)
  const [riders, setRiders] = useState<Rider[]>([{ key: 1, station: '' }, { key: 2, station: '' }])
  const [mapRider, setMapRider] = useState<number | null>(null)
  const nextRider = useRef(3)
  const [routes, setRoutes] = useState<Route[]>([])
  const [meetups, setMeetups] = useState<Meetup[]>([])
  const [selectedRoute, setSelectedRoute] = useState(0)
  const [selectedMeetup, setSelectedMeetup] = useState(0)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const help = useRef<HTMLDialogElement>(null)

  function resetMessage() {
    setSubmitted(false)
    setError('')
  }

  function changeRoute(field: 'origin' | 'destination', value: string) {
    if (field === 'origin') setOrigin(value)
    else setDestination(value)
    setRoutes([])
    resetMessage()
  }

  function changeRider(key: number, update: Partial<Pick<Rider, 'station' | 'homeMinutes'>>) {
    setRiders((previous) => previous.map((rider) => rider.key === key ? { ...rider, ...update } : rider))
    setMeetups([])
    resetMessage()
  }

  function changeGroupDestination(value: string) {
    setGroupDestination(value)
    setMeetups([])
    resetMessage()
  }

  function findRoute(from: string, to: string) {
    setSubmitted(true)
    setError('')
    setRoutes([])
    if (!from || !to) {
      setError('Select a starting station and a destination.')
      return
    }
    const trip = planner.route(from, to)
    if (!trip) {
      setError('No metro route connects those stations.')
      return
    }
    const alternative = planner.route(from, to, 'fewest')
    setRoutes(alternative && alternative.transfers < trip.transfers ? [trip, alternative] : [trip])
    setSelectedRoute(0)
  }

  function findMeetups(group: Rider[], to: string) {
    setSubmitted(true)
    setError('')
    setMeetups([])
    if (!to || group.some((rider) => !rider.station)) {
      setError('Select every rider’s boarding station and a common destination.')
      return
    }
    const homeMinutes = group.map((rider) => Number(rider.homeMinutes || 0))
    if (homeMinutes.some((minutes) => !Number.isSafeInteger(minutes) || minutes < 0 || minutes > 1440)) {
      setError('Enter a whole number from 0 to 1440 for each trip to the station.')
      return
    }
    const base = firstDeparture ? Date.parse(`${firstDeparture}+05:30`) : Math.ceil(Date.now() / 60000) * 60000
    if (!Number.isFinite(base)) {
      setError('Enter a valid date and time for the first departure.')
      return
    }
    const results = planner.meetups(group.map((rider) => rider.station), to, homeMinutes)
    if (!results.length) setError('One or more riders cannot reach this destination by metro.')
    setMeetups(results)
    setDepartureBase(base)
    setSelectedMeetup(0)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (mode === 'route') findRoute(origin, destination)
    else findMeetups(riders, groupDestination)
  }

  function switchMode(next: Mode) {
    if (next === mode) return
    setMode(next)
    resetMessage()
  }

  function mapActions(station: Station) {
    if (mode === 'route') {
      return [
        { label: 'Set as start', run: () => changeRoute('origin', station.id) },
        { label: 'Set as destination', run: () => changeRoute('destination', station.id) },
      ]
    }
    const target = riders.find((rider) => rider.key === mapRider) ??
      riders.find((rider) => !rider.station) ?? riders[0]
    return [
      { label: `Use for Rider ${riders.indexOf(target) + 1}`, run: () => { changeRider(target.key, { station: station.id }); setMapRider(null) } },
      { label: 'Set as destination', run: () => changeGroupDestination(station.id) },
    ]
  }

  const mapJourney = useMemo<MapJourney>(() => {
    if (mode === 'route') {
      const pins: JourneyPin[] = []
      if (origin) pins.push({ station: origin, label: `${stationName(origin)} · Start`, kind: 'from', mark: 'A' })
      if (destination) pins.push({ station: destination, label: `${stationName(destination)} · Destination`, kind: 'to', mark: 'B' })
      return { legs: routes[selectedRoute]?.legs ?? [], pins }
    }
    const meetup = meetups[selectedMeetup]
    const pins: JourneyPin[] = riders.flatMap(({ station }, index) => station ?
      [{ station, label: `${stationName(station)} · Rider ${index + 1}`, kind: 'from', mark: String(index + 1) }] : [])
    if (groupDestination) pins.push({
      station: groupDestination, label: `${stationName(groupDestination)} · Destination`, kind: 'to', mark: 'B',
    })
    if (meetup) pins.push({ station: meetup.station, label: `${stationName(meetup.station)} · Meetup`, kind: 'meet', mark: 'M' })
    return { legs: meetup ? [...meetup.riders.flatMap(({ route }) => route.legs), ...meetup.onward.legs] : [], pins }
  }, [mode, origin, destination, routes, selectedRoute, riders, groupDestination, meetups, selectedMeetup])

  return <>
    <header className="site-header">
      <div className="header-inner">
        <a href="#planner" className="brand" aria-label="Delhi Metro Journey Planner">
          <span className="brand-mark"><TrainFront size={23} strokeWidth={2.15} /></span>
          <span><strong>Delhi Metro</strong><small>JOURNEY PLANNER</small></span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#planner" className="nav-current"><RouteIcon size={16} /> Journey planner</a>
          <a href="#network-map"><Compass size={16} /> Network map</a>
        </nav>
        <div className="header-actions">
          <a href="#network-map" className="mobile-map-link"><Compass size={16} /> Map</a>
          <button type="button" className="help-button" aria-label="How it works" onClick={() => help.current?.showModal()}>
            <CircleHelp size={17} /><span>How it works</span>
          </button>
        </div>
      </div>
    </header>

    <main id="planner" className="page-shell">
      <section className="intro" aria-labelledby="page-title">
        <div>
          <h1 id="page-title">Plan your metro journey<span>.</span></h1>
          <p>Explore Delhi’s metro network, find a route, or meet friends along the way.</p>
        </div>
        <div className="network-stats" aria-label={`${metro.stations.length} stations, ${Object.keys(metro.lines).length} lines`}>
          <span><i className="stat-icon"><MapPin size={18} /></i><span><strong>{metro.stations.length}</strong> stations</span></span>
          <span><i className="stat-icon"><GitBranch size={18} /></i><span><strong>{Object.keys(metro.lines).length}</strong> lines</span></span>
        </div>
      </section>

      <div className="workspace">
        <div className="planner-column">
          <section className="planner-card" aria-label="Metro journey planner">
            <div className="mode-switch" aria-label="Planner type">
              <button type="button" aria-pressed={mode === 'route'} onClick={() => switchMode('route')}>
                <RouteIcon size={17} /> Plan a route
              </button>
              <button type="button" aria-pressed={mode === 'group'} onClick={() => switchMode('group')}>
                <UsersRound size={17} /> Group meetup
              </button>
            </div>

            <form onSubmit={submit} className="planner-form" noValidate>
              <div className="form-heading">
                <h2>{mode === 'route' ? 'Find a route' : 'Find a meetup'}</h2>
                <p>{mode === 'route' ? 'Choose your start and destination stations.' : 'Add each rider’s boarding station and travel time from home, then choose a common destination.'}</p>
              </div>
              {mode === 'route' ? <div className="route-fields">
                <StationSearch key="from" label="Starting station" placeholder="Search starting station"
                  icon={<Circle size={15} className="origin-icon" />} value={origin} invalid={submitted && !origin}
                  onChange={(id) => changeRoute('origin', id)} />
                <div className="route-interchange">
                  <button type="button" className="swap-button" aria-label="Swap stations" title="Swap stations"
                    onClick={() => { setOrigin(destination); setDestination(origin); setRoutes([]); resetMessage() }}><ArrowDownUp size={16} /></button>
                </div>
                <StationSearch key="to" label="Destination" placeholder="Search destination"
                  icon={<MapPin size={18} className="destination-icon" />} value={destination} invalid={submitted && !destination}
                  onChange={(id) => changeRoute('destination', id)} />
              </div> : <>
                <div className="rider-fields">
                  {riders.map((rider, index) => <div className="rider-field" key={rider.key}>
                    <StationSearch label={`Rider ${index + 1}`} placeholder="Search boarding station"
                      icon={<UserRound size={17} className="origin-icon" />} value={rider.station} invalid={submitted && !rider.station}
                      onFocus={() => setMapRider(rider.key)} onChange={(id) => changeRider(rider.key, { station: id })} />
                    <label className="home-time-field">To station (min)
                      <input type="number" min="0" max="1440" step="1" inputMode="numeric" placeholder="0"
                        aria-label={`Rider ${index + 1} minutes from home to station`} value={rider.homeMinutes ?? ''}
                        onChange={(event) => changeRider(rider.key, { homeMinutes: event.target.value })} />
                    </label>
                    {riders.length > 2 && <button type="button" className="remove-rider" aria-label={`Remove rider ${index + 1}`}
                      onClick={() => {
                        setRiders((previous) => previous.filter((entry) => entry.key !== rider.key))
                        setMeetups([])
                        resetMessage()
                      }}><X size={15} /></button>}
                  </div>)}
                  <button type="button" className="add-rider" onClick={() => {
                    const key = nextRider.current++
                    setRiders((previous) => [...previous, { key, station: '' }])
                    setMeetups([])
                    resetMessage()
                  }}><Plus size={17} /> Add rider</button>
                </div>
                <StationSearch key="group-destination" label="Common destination" placeholder="Search destination"
                  icon={<MapPin size={18} className="destination-icon" />} value={groupDestination} invalid={submitted && !groupDestination}
                  onFocus={() => setMapRider(null)} onChange={changeGroupDestination} />
                <label className="departure-field">First departure (IST)
                  <input type="datetime-local" value={firstDeparture} onChange={(event) => {
                    setFirstDeparture(event.target.value)
                    setMeetups([])
                    resetMessage()
                  }} />
                  <small>Leave blank to start now. Blank travel times assume the rider is at the station.</small>
                </label>
              </>}
              {error && <p className="form-error" role="alert">{error}</p>}
              <button type="submit" className="primary-button">
                {mode === 'route' ? <Navigation size={17} /> : <UsersRound size={18} />}
                {mode === 'route' ? 'Find route' : 'Find meetup stations'}
                <ArrowRight size={18} className="submit-arrow" />
              </button>
            </form>
            {mode === 'route' && routes.length > 0 &&
              <RouteResults routes={routes} selected={selectedRoute} onSelect={setSelectedRoute} />}
            {mode === 'group' && meetups.length > 0 &&
              <MeetupResults options={meetups} selected={selectedMeetup} destination={groupDestination}
                departureBase={departureBase} onSelect={setSelectedMeetup} />}
          </section>

          <div className="examples">
            <h3>{mode === 'route' ? 'Try a route' : 'Try a group trip'}</h3>
            {mode === 'route' ? <div className="example-list">
              {examples.map(({ from, to }) => <button key={from} type="button" onClick={() => {
                setOrigin(from); setDestination(to); findRoute(from, to)
              }}><span>{stationName(from)}</span><ArrowRight size={13} /><span>{stationName(to)}</span></button>)}
            </div> : <div className="example-list">
              <button type="button" onClick={() => {
                const group = [{ key: 1, station: 'rajouri-garden', homeMinutes: '8' },
                  { key: 2, station: 'karol-bagh', homeMinutes: '5' }]
                const to = 'botanical-garden'
                setRiders(group)
                setGroupDestination(to)
                findMeetups(group, to)
              }}><UsersRound size={15} /> Two riders to Botanical Garden <ArrowRight size={13} /></button>
            </div>}
          </div>
        </div>
        <Suspense fallback={<section id="network-map" className="map-card map-stage" aria-busy="true" aria-label="Loading the network map" />}>
          <NetworkMap journey={mapJourney} stationActions={mapActions} />
        </Suspense>
      </div>
      <footer className="site-footer">
        <span>Network checked {checkedDate} · Travel times are estimates</span>
        <a href="https://new.delhimetrorail.com/en/network_map" target="_blank" rel="noreferrer">Official DMRC map <ArrowRight size={13} /></a>
      </footer>
    </main>

    <dialog ref={help} className="help-dialog" aria-labelledby="help-heading">
      <div className="dialog-heading">
        <h2 id="help-heading">How it works</h2>
        <form method="dialog"><button type="submit" aria-label="Close help"><X size={20} /></button></form>
      </div>
      <div className="help-item"><RouteIcon size={20} /><div><h3>Plan a route</h3><p>Search for two stations or click them on the map. Compare travel time and transfers.</p></div></div>
      <div className="help-item"><UsersRound size={20} /><div><h3>Meet along the way</h3><p>Enter each rider’s boarding station and how long it takes to get there from home. The longest trip starts first, and the other riders leave later so everyone is due at the meetup together. The planner limits each rider’s extra travel to 10 minutes.</p></div></div>
      <div className="help-item"><Compass size={20} /><div><h3>Explore the network</h3><p>Select a line in the map legend to highlight it. Zoom in to see more station names.</p></div></div>
      <p className="help-note">Durations include an allowance for transfers and exclude the wait for the first train. The map uses a static network snapshot.</p>
      <p className="data-links">
        <a href={networkDataUrl} download="delhi-metro-network.json">Network data</a>
        <a href={mapDataUrl} download="delhi-map-context.json">Map data</a>
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">ODbL license</a>
      </p>
    </dialog>
  </>
}
