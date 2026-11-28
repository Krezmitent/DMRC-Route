import test from 'node:test'
import assert from 'node:assert/strict'
import { legPoints, metro, stationPoint } from '../src/metro.ts'
import { createPlanner, type Service, type Station } from '../src/routing.ts'

const station = (name: string) => {
  const match = metro.stations.find((entry) => entry.name === name)
  assert.ok(match, name)
  return match.id
}
const planner = createPlanner(metro.stations, metro.services, metro.walks)
const getRoute = (from: string, to: string) => {
  const route = planner.route(station(from), station(to))
  assert.ok(route)
  return route
}

test('a direct Yellow Line journey has the right direction', () => {
  const route = getRoute('Rajiv Chowk', 'Central Secretariat')
  assert.equal(route.transfers, 0)
  assert.equal(route.stops, 2)
  assert.equal(route.legs[0].direction, 'Millennium City Centre Gurugram')
})

test('Yellow Line connects to Airport Express at New Delhi', () => {
  const route = getRoute('Chandni Chowk', 'IGI Airport')
  assert.deepEqual(route.legs.map((leg) => leg.line), ['Yellow Line', 'Airport Express'])
  assert.equal(route.legs[1].stations[0], station('New Delhi'))
})

test('Blue services run through their junction and require a change between branches', () => {
  const direct = getRoute('Indraprastha', 'Vaishali')
  assert.equal(direct.transfers, 0)
  assert.equal(direct.legs[0].direction, 'Vaishali')
  const crossing = getRoute('Akshardham', 'Laxmi Nagar')
  assert.equal(crossing.transfers, 1)
  assert.equal(crossing.legs[1].stations[0], station('Yamuna Bank'))
})

test('Pink ring closes and the Shiv Vihar spur requires a change', () => {
  const ring = getRoute('Yamuna Vihar', 'Jaffrabad')
  assert.equal(ring.stops, 2)
  assert.match(ring.legs[0].direction, /Maujpur/)
  const spur = getRoute('Yamuna Vihar', 'Shiv Vihar')
  assert.equal(spur.transfers, 1)
  assert.equal(spur.legs[1].stations[0], station('Maujpur-Babarpur'))
})

test('the north Magenta extension serves the correct stops without a transfer', () => {
  const route = getRoute('Deepali Chowk', 'Majlis Park')
  assert.equal(route.transfers, 0)
  assert.equal(route.stops, 6)
  assert.equal(route.legs[0].direction, 'Majlis Park')
  assert.equal(route.legs[0].stations[3], station('Haiderpur Village'))
})

test('Rapid Metro passengers can stay aboard through Sikanderpur', () => {
  const route = getRoute('Sector 55 - 56', 'Cyber City')
  assert.equal(route.transfers, 0)
  assert.equal(route.legs[0].direction, 'DLF Phase 3')
  assert.ok(route.legs[0].stations.includes(station('Sikanderpur')))
})

test('walking before the first train adds walking time without charging a transfer', () => {
  const outbound = getRoute('Noida Sector 52', 'Noida Sector 76')
  const inbound = getRoute('Noida Sector 76', 'Noida Sector 52')
  assert.deepEqual(outbound.legs.map((leg) => leg.kind), ['walk', 'ride'])
  assert.equal(outbound.transfers, 0)
  assert.equal(outbound.minutes, inbound.minutes)
  const betweenTrains = getRoute('Noida Sector 34', 'Noida Sector 76')
  assert.deepEqual(betweenTrains.legs.map((leg) => leg.kind), ['ride', 'walk', 'ride'])
  assert.equal(betweenTrains.transfers, 1)
})

test('route highlights follow the same map segments in both directions', () => {
  const route = getRoute('Vaishali', 'Indraprastha')
  const leg = route.legs[0]
  const [first, ...rest] = leg.stations.map(stationPoint)
  const points = legPoints(leg.line, leg.stations)
  const near = (a: number[], b: number[]) => a.every((value, i) => Math.abs(value - b[i]) < 0.00001)
  assert.ok(near(points[0], first))
  let last = 0
  for (const station of rest) {
    const next = points.findIndex((point, i) => i > last && near(point, station))
    assert.ok(next > last)
    last = next
  }
})

const ids = ['A', 'B', 'J', 'K', 'D', 'X']
const stations: Station[] = ids.map((id) => ({ id, name: id, lat: 0, lon: 0, lines: ['Test'] }))
const service = (id: string, stops: string[], minutes: number[]): Service =>
  ({ id, line: 'Test', stops, minutes })
const fork = (extra: number) => createPlanner(stations, [
  service('a', ['A', 'J', 'D'], [2, 5]),
  service('b', ['B', 'K', 'J'], [2, extra]),
  service('c', ['B', 'D'], [6]),
])

test('meeting options rank by arrival time and stagger departures so riders arrive together', () => {
  const results = fork(2).meetups(['A', 'B'], 'D')
  assert.equal(results[0].station, 'J')
  assert.equal(results[0].arrival, 9)
  assert.equal(results[0].meetAt, 4)
  assert.deepEqual(results[0].riders.map((rider) => rider.leaveAfter), [2, 0])
  assert.equal(results[0].riders[1].detour, 3)
})

test('time from home to the station changes who leaves first', () => {
  const [meetup] = fork(2).meetups(['A', 'B'], 'D', [6, 1])
  assert.equal(meetup.station, 'J')
  assert.equal(meetup.meetAt, 8)
  assert.equal(meetup.arrival, 13)
  assert.deepEqual(meetup.riders.map(({ leaveAfter }) => leaveAfter), [0, 3])
})

test('group options support duplicate starts and a rider already at the destination', () => {
  const duplicates = fork(20).meetups(['A', 'A'], 'D')
  assert.equal(duplicates[0].station, 'A')
  assert.deepEqual(duplicates[0].riders.map((rider) => rider.leaveAfter), [0, 0])
  const atDestination = fork(20).meetups(['A', 'D'], 'D')
  assert.equal(atDestination[0].station, 'J')
  assert.equal(atDestination[0].riders[1].detour, 10)
})

test('all qualifying meetup stations require too much detour, so fall back to the destination', () => {
  const results = fork(20).meetups(['A', 'B'], 'D')
  assert.deepEqual(results.map((result) => result.station), ['D'])
  assert.equal(results[0].onward.stops, 0)
  assert.equal(results[0].arrival, 7)
  assert.deepEqual(fork(20).meetups(['A', 'X'], 'D'), [])
})

test('show alternatives when a longer direct route saves a transfer', () => {
  const mock = createPlanner(stations, [
    service('direct', ['A', 'D'], [20]),
    service('first', ['A', 'J'], [2]),
    service('second', ['J', 'D'], [2]),
  ])
  assert.equal(mock.route('A', 'D')?.transfers, 1)
  assert.equal(mock.route('A', 'D', 'fewest')?.minutes, 20)
})
