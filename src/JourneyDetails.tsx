import { ArrowRight, Clock3, Footprints, MapPin, TrainFront, UsersRound } from 'lucide-react'
import { metro, stationName } from './metro.ts'
import { LineDots } from './StationSearch.tsx'
import type { Meetup, Route } from './routing.ts'

export function RouteSteps({ route }: { route: Route }) {
  if (!route.legs.length) return <p className="muted small">Already at this station.</p>
  return <ol className="route-steps">
    {route.legs.map((leg, index) => {
      const start = leg.stations[0]
      const end = leg.stations.at(-1)!
      return <li key={`${index}-${start}`}>
        <span className="leg-icon" style={{ color: metro.lines[leg.line] || '#777689' }}>
          {leg.kind === 'walk' ? <Footprints size={16} /> : <TrainFront size={16} />}
        </span>
        <div>
          {index > 0 && leg.kind === 'ride' && route.legs[index - 1].kind === 'ride' &&
            <p className="transfer-label">Change trains at {stationName(start)}</p>}
          <strong>{stationName(start)} <ArrowRight size={12} /> {stationName(end)}</strong>
          <p>{leg.kind === 'walk' ? 'Walk between stations' :
            `${leg.line} · ${leg.direction.startsWith('Circular via') ? '' : 'Toward '}${leg.direction}`}</p>
          <span className="leg-meta">{leg.kind === 'ride' && `${leg.stations.length - 1} stops · `}{leg.minutes} min</span>
        </div>
      </li>
    })}
  </ol>
}

export function RouteResults({ routes, selected, onSelect }: {
  routes: Route[]; selected: number; onSelect: (index: number) => void
}) {
  const route = routes[selected]
  return <section className="results" aria-label="Route results" aria-live="polite">
    <div className="results-heading"><h3>Suggested route{routes.length > 1 ? 's' : ''}</h3><span>Estimated</span></div>
    <div className="option-list">
      {routes.map((option, index) => <button key={index} type="button"
        className={`result-option${index === selected ? ' selected' : ''}`}
        aria-pressed={index === selected} onClick={() => onSelect(index)}>
        <span><strong>{index === 0 ? 'Fastest route' : 'Fewest transfers'}</strong><small>
          {option.stops} {option.stops === 1 ? 'stop' : 'stops'} · {option.transfers} {option.transfers === 1 ? 'transfer' : 'transfers'}
        </small></span>
        <span className="option-time">{option.minutes} <small>min</small></span>
      </button>)}
    </div>
    <RouteSteps route={route} />
  </section>
}

const delhiTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
})

export function MeetupResults({ options, selected, destination, departureBase, onSelect }: {
  options: Meetup[]; selected: number; destination: string; departureBase: number; onSelect: (index: number) => void
}) {
  const meetup = options[selected]
  const fallback = meetup.station === destination
  const time = (minutes: number) => delhiTime.format(departureBase + minutes * 60000)
  return <section className="results" aria-label="Meetup results" aria-live="polite">
    <div className="results-heading"><h3>Where to meet</h3><span>Arrive at destination</span></div>
    {fallback && <p className="status-note">No earlier station keeps every rider’s detour within 10 minutes. Meet at the destination.</p>}
    <div className="option-list">
      {options.map((option, index) => <button key={option.station} type="button"
        className={`result-option${index === selected ? ' selected' : ''}`}
        aria-pressed={index === selected} onClick={() => onSelect(index)}>
        <span><strong><MapPin size={14} /> {stationName(option.station)}</strong>
          <small>{fallback ? 'Meet at the destination' : index === 0 ? 'Best meetup' : 'Alternative meetup'}</small>
        </span>
        <span className="meetup-time">{time(option.arrival)}</span>
      </button>)}
    </div>
    <p className="status-note meetup-schedule"><strong>Meet at {time(meetup.meetAt)} IST</strong>
      <br />Everyone is scheduled to arrive together. Times are estimates.</p>
    <div className="rider-itineraries">
      {meetup.riders.map((rider, index) => <details key={index}>
        <summary><strong>Rider {index + 1}</strong>
          <LineDots lines={[...new Set(rider.route.legs.filter((leg) => leg.kind === 'ride').map((leg) => leg.line))]} />
          <span className="rider-departure">{rider.homeMinutes > 0 ? 'Leave home' : 'Start at station'} at {time(rider.leaveAfter)}</span>
        </summary>
        <p className="muted small">
          {rider.homeMinutes > 0 && `Reach the boarding station at ${time(rider.leaveAfter + rider.homeMinutes)} (${rider.homeMinutes} min from home). `}
          {rider.route.minutes} min from the boarding station to the meetup.
        </p>
        <RouteSteps route={rider.route} />
        {rider.detour > 0 && <p className="muted small">{rider.detour} min more travel than going directly.</p>}
      </details>)}
    </div>
    {!fallback && <div className="onward">
      <h4><UsersRound size={16} /> Ride together <span><Clock3 size={13} /> {meetup.onward.minutes} min</span></h4>
      <RouteSteps route={meetup.onward} />
    </div>}
  </section>
}
