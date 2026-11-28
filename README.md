# Delhi Metro Journey Planner

Explore the network, compare station-to-station routes, and find a station where several riders can meet before continuing together.

## Run locally

Use Node.js 22.18 or newer.

```sh
npm ci
npm run dev
```

Run `npm test` for routing checks and `npm run build` for the production site in `dist/`. The built site runs on a static host. The planners and map use bundled data and require no API keys.

## Network and estimates

The 28 November 2026 snapshot includes 274 selectable stations on 11 lines, including Noida’s Aqua Line and Gurugram’s Rapid Metro. Service patterns were checked against the [DMRC network overview](https://kiosk.delhimetrorail.com/pages/en/present-network), [DMRC train frequency table](https://delhimetrorail.com/train-frequency), [March 2026 opening announcement](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2236008&lang=2&reg=3), and [NMRC station list](https://www.nmrcnoida.com/StationList). The Pink Line ring skips Soorghat in this snapshot. The two operating parts of the Magenta Line are separate services.

Ride durations are estimated from track length and a per-stop allowance. Transfers add five minutes, and designated walks have their own estimated durations. The first train’s wait and service disruptions are outside the estimate. The meetup planner staggers departures so riders are due to arrive together. It uses each rider’s estimated time from home to their boarding station, then ranks options by the group’s estimated arrival at the common destination.

## Data attribution

The [network data](./src/network.json) and [map background](./src/map-context.json) are derived from © OpenStreetMap contributors under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Station order and track geometry are based on a [pinned OSM extract](https://github.com/RKartik9/delhi-metro/tree/0a7952636cee81dc56d31c6bbd60046dfb7ce31d/public/data), supplemented by OpenStreetMap station coordinates. The map background uses simplified OpenStreetMap roads, parks, and river geometry.

The data scripts in `scripts/` rebuild the bundled JSON with Python 3 and network access.
