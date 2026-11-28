import snapshot from './network.json' with { type: 'json' }
import type { Service, Station, Walk } from './routing.ts'

export type Point = [number, number]
export type Segment = { line: string; from: string; to: string; points: Point[] }
type Network = {
  checked: string
  lines: Record<string, string>
  stations: Station[]
  segments: Segment[]
  services: Service[]
  walks: Walk[]
}
export const metro: Network = {
  ...snapshot,
  segments: snapshot.segments.map((segment) => ({
    ...segment, points: segment.points.map(([lat, lon]) => [lat, lon]),
  })),
}
export const stationsById = new Map(metro.stations.map((station) => [station.id, station]))
export const stationName = (id: string) => stationsById.get(id)?.name ?? id
export const stationPoint = (id: string): Point => {
  const { lat, lon } = stationsById.get(id)!
  return [lat, lon]
}

const segmentKey = (line: string, a: string, b: string) => [line, ...[a, b].sort()].join('/')
const segmentIndex = new Map(metro.segments.map((segment) =>
  [segmentKey(segment.line, segment.from, segment.to), segment]))
export function legPoints(line: string, stops: string[]) {
  return stops.slice(1).flatMap((to, i) => {
    const from = stops[i]
    const segment = segmentIndex.get(segmentKey(line, from, to))
    if (!segment) return [stationPoint(from), stationPoint(to)]
    return segment.from === from ? segment.points : [...segment.points].reverse()
  })
}
