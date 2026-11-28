export type Station = {
  id: string
  name: string
  lat: number
  lon: number
  lines: string[]
  aliases?: string[]
}

export type Service = {
  id: string
  line: string
  stops: string[]
  minutes: number[]
  circular?: boolean
  oneWay?: boolean
  forwardDirections?: string[]
}

export type Walk = { from: string; to: string; minutes: number }
export type Leg = {
  kind: 'ride' | 'walk'
  line: string
  direction: string
  stations: string[]
  minutes: number
}
export type Route = { minutes: number; transfers: number; stops: number; legs: Leg[] }
export type Meetup = {
  station: string
  meetAt: number
  arrival: number
  onward: Route
  riders: { route: Route; homeMinutes: number; leaveAfter: number; detour: number }[]
}
type Mode = 'fastest' | 'fewest'
type Edge = {
  from: number
  to: number
  minutes: number
  kind: 'ride' | 'walk' | 'board' | 'transfer' | 'leave'
  line?: string
  direction?: string
}
type Score = { node: number; minutes: number; transfers: number }
type Search = { scores: (Score | undefined)[]; links: (Edge | undefined)[] }

const transferMinutes = 5
const compare = (mode: Mode) => (a: Score, b: Score) => mode === 'fewest'
  ? a.transfers - b.transfers || a.minutes - b.minutes
  : a.minutes - b.minutes || a.transfers - b.transfers

class Queue {
  private items: Score[] = []
  private readonly order: (a: Score, b: Score) => number
  constructor(order: (a: Score, b: Score) => number) {
    this.order = order
  }
  push(score: Score) {
    const items = this.items
    let index = items.length
    items.push(score)
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (this.order(items[parent], score) <= 0) break
      items[index] = items[parent]
      index = parent
    }
    items[index] = score
  }
  pop() {
    const items = this.items
    const first = items[0]
    const last = items.pop()
    if (!last || !items.length) return first
    let index = 0
    while (index * 2 + 1 < items.length) {
      let child = index * 2 + 1
      if (child + 1 < items.length && this.order(items[child + 1], items[child]) < 0) child++
      if (this.order(last, items[child]) <= 0) break
      items[index] = items[child]
      index = child
    }
    items[index] = last
    return first
  }
}

export function createPlanner(stations: Station[], services: Service[], walks: Walk[] = []) {
  const byId = new Map(stations.map((station) => [station.id, station]))
  const nodes: string[] = []
  const forward: Edge[][] = []
  const reverse: Edge[][] = []
  function addNode(station: string) {
    forward.push([])
    reverse.push([])
    return nodes.push(station) - 1
  }
  function addEdge(edge: Edge) {
    forward[edge.from].push(edge)
    reverse[edge.to].push(edge)
  }
  const hubs = new Map(stations.map(({ id }) => [id, addNode(id)]))
  const starts = new Map(stations.map(({ id }) => [id, addNode(id)]))
  for (const [id, node] of starts) {
    addEdge({ from: node, to: hubs.get(id)!, minutes: 0, kind: 'leave' })
  }

  for (const service of services) {
    for (const backwards of service.oneWay ? [false] : [false, true]) {
      const stops = backwards ? [...service.stops].reverse() : service.stops
      const states = stops.map((id) => {
        const node = addNode(id)
        const hub = hubs.get(id)!
        addEdge({ from: starts.get(id)!, to: node, minutes: 0, kind: 'board' })
        addEdge({ from: hub, to: node, minutes: transferMinutes, kind: 'transfer' })
        addEdge({ from: node, to: hub, minutes: 0, kind: 'leave' })
        return node
      })
      const count = service.circular ? stops.length : stops.length - 1
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % stops.length
        const minuteIndex = backwards ? (stops.length - 2 - i + stops.length) % stops.length : i
        const terminal = service.circular
          ? `${service.oneWay ? 'Loop' : 'Circular'} via ${byId.get(stops[next])!.name}`
          : byId.get(stops.at(-1)!)!.name
        const direction = (!backwards && service.forwardDirections?.[i]) || terminal
        addEdge({
          from: states[i], to: states[next], minutes: service.minutes[minuteIndex],
          kind: 'ride', line: service.line, direction,
        })
      }
    }
  }
  for (const walk of walks) {
    for (const phase of [starts, hubs]) {
      const from = phase.get(walk.from)!
      const to = phase.get(walk.to)!
      addEdge({ from, to, minutes: walk.minutes, kind: 'walk' })
      addEdge({ from: to, to: from, minutes: walk.minutes, kind: 'walk' })
    }
  }

  function search(seed: number, mode: Mode, backwards = false): Search {
    const scores: Search['scores'] = Array(nodes.length)
    const links: Search['links'] = Array(nodes.length)
    const order = compare(mode)
    const queue = new Queue(order)
    const first = { node: seed, minutes: 0, transfers: 0 }
    scores[seed] = first
    queue.push(first)
    for (let current = queue.pop(); current; current = queue.pop()) {
      if (scores[current.node] !== current) continue
      const edges = backwards ? reverse[current.node] : forward[current.node]
      for (const edge of edges) {
        const node = backwards ? edge.from : edge.to
        const score = {
          node,
          minutes: current.minutes + edge.minutes,
          transfers: current.transfers + Number(edge.kind === 'transfer'),
        }
        if (scores[node] && order(score, scores[node]) >= 0) continue
        scores[node] = score
        links[node] = edge
        queue.push(score)
      }
    }
    return { scores, links }
  }

  function buildRoute(result: Search, node: number, backwards = false): Route | undefined {
    const score = result.scores[node]
    if (!score) return
    const path: Edge[] = []
    for (let edge = result.links[node]; edge; edge = result.links[node]) {
      path.push(edge)
      node = backwards ? edge.to : edge.from
    }
    if (!backwards) path.reverse()
    const legs: Leg[] = []
    let current: Leg | undefined
    let stops = 0
    for (const edge of path) {
      if (edge.kind === 'board' || edge.kind === 'transfer' || edge.kind === 'leave') {
        current = undefined
      } else if (edge.kind === 'walk') {
        legs.push({
          kind: 'walk', line: 'Walk', direction: '', minutes: edge.minutes,
          stations: [nodes[edge.from], nodes[edge.to]],
        })
        current = undefined
      } else {
        if (!current) {
          current = {
            kind: 'ride', line: edge.line!, direction: edge.direction!, minutes: 0,
            stations: [nodes[edge.from]],
          }
          legs.push(current)
        }
        current.stations.push(nodes[edge.to])
        current.minutes += edge.minutes
        stops++
      }
    }
    return { minutes: score.minutes, transfers: score.transfers, stops, legs }
  }

  function route(origin: string, destination: string, mode: Mode = 'fastest') {
    const seed = starts.get(origin)
    const end = hubs.get(destination)
    if (seed === undefined || end === undefined) return
    return buildRoute(search(seed, mode), end)
  }

  function meetups(origins: string[], destination: string, homeMinutes: number[] = []): Meetup[] {
    const end = hubs.get(destination)
    if (end === undefined || origins.length < 2 || origins.some((id) => !starts.has(id))) return []
    const uniqueStarts = new Map([...new Set(origins)].map((id) => [id, search(starts.get(id)!, 'fastest')]))
    const journeys = origins.map((id) => uniqueStarts.get(id)!)
    const directs = journeys.map((journey) => buildRoute(journey, end))
    if (directs.some((trip) => !trip)) return []
    const back = search(end, 'fastest', true)

    function evaluate(id: string): Meetup | undefined {
      const hub = hubs.get(id)!
      const routes = journeys.map((journey) => buildRoute(journey, hub))
      if (routes.some((trip) => !trip)) return
      const onward = buildRoute(back, starts.get(id)!, true)
      if (!onward) return
      const durations = routes.map((trip, index) => trip!.minutes + (homeMinutes[index] ?? 0))
      const latest = Math.max(...durations)
      const riders = routes.map((trip, index) => ({
        route: trip!,
        homeMinutes: homeMinutes[index] ?? 0,
        leaveAfter: latest - durations[index],
        detour: Math.max(0, trip!.minutes + onward.minutes - directs[index]!.minutes),
      }))
      if (riders.some((rider) => rider.detour > 10)) return
      return { station: id, meetAt: latest, arrival: latest + onward.minutes, onward, riders }
    }

    const options = stations.flatMap(({ id }) => {
      if (id === destination) return []
      const result = evaluate(id)
      return result ? [result] : []
    })
    const totalDetour = (result: Meetup) =>
      result.riders.reduce((total, rider) => total + rider.detour, 0)
    options.sort((a, b) =>
      a.arrival - b.arrival || totalDetour(a) - totalDetour(b) ||
      byId.get(a.station)!.name.localeCompare(byId.get(b.station)!.name))
    return options.length ? options.slice(0, 3) : [evaluate(destination)!]
  }

  return { route, meetups }
}

