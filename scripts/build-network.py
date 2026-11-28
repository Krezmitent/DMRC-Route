"""Build the bundled ODbL snapshot from a pinned OpenStreetMap extract."""
import json
import math
import re
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = (
    "https://raw.githubusercontent.com/RKartik9/delhi-metro/"
    "0a7952636cee81dc56d31c6bbd60046dfb7ce31d/public/data/"
)


def read(url):
    with urlopen(url, timeout=30) as response:
        return json.load(response)


routes = read(SOURCE + "routes.json")
station_features = read(SOURCE + "stations.geojson")["features"]
track_features = read(SOURCE + "metro-lines.geojson")["features"]
new_nodes = read(
    "https://api.openstreetmap.org/api/0.6/nodes.json?"
    "nodes=5215706475,5215706476,5215706525,5215706542"
)["elements"]


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


renames = {
    "A.I.I.M.S.": "AIIMS",
    "Dwarka - Kakrola": "Dwarka",
    "New Delhi Airport Express Terminal": "New Delhi",
    "Maujpur - Babarpur": "Maujpur-Babarpur",
    "Rainbow Metro Station": "Noida Sector 50",
    "Sarai Kale Khan - Nizamuddin": "Sarai Kale Khan–Nizamuddin",
    "Mayur Vihar - I": "Mayur Vihar Phase I",
    "M G Road": "MG Road",
    "N.H.P.C. Chowk": "NHPC Chowk",
    "Terminal 1 IGI Airport": "Terminal 1–IGI Airport",
    "Phase 3 Station": "DLF Phase 3",
    "Moulsari Avenue Station": "Moulsari Avenue",
    "North Pitampura - Prashant Vihar": "Uttari Pitampura–Prashant Vihar",
}
aliases = {
    "Millennium City Centre Gurugram": ["HUDA City Centre", "Gurgaon"],
    "Madhuban Chowk": ["Pitampura"],
    "Seva Teerth": ["Udyog Bhawan"],
    "Anand Vihar": ["Anand Vihar ISBT"],
    "Supreme Court": ["Pragati Maidan"],
    "Shaheed Sthal": ["New Bus Adda"],
    "IGI Airport": ["Terminal 3", "T3"],
    "Terminal 1–IGI Airport": ["T1", "Indira Gandhi International Airport"],
    "New Delhi": ["NDLS", "New Delhi Railway Station"],
    "Noida City Centre": ["Wave City Center"],
    "Shree Ram Mandir Mayur Vihar": ["Mayur Vihar Pocket I"],
    "Vishwa Vidyalaya": ["Vishwavidyalaya"],
    "Barakhambha Road": ["Barakhamba Road"],
}
coords = {item["properties"]["name"]: item["geometry"]["coordinates"] for item in station_features}
coords.update({item["tags"]["name"]: [item["lon"], item["lat"]] for item in new_nodes})
geometry = {item["properties"]["name"]: item["geometry"]["coordinates"] for item in track_features}
routes["Magenta extension"] = [
    "Deepali Chowk", "Madhuban Chowk", "North Pitampura - Prashant Vihar",
    "Haiderpur Village", "Haiderpur Badli Mor", "Bhalaswa", "Majlis Park",
]

lines = {
    "Red Line": "#e14346",
    "Yellow Line": "#e3b721",
    "Blue Line": "#2876dd",
    "Green Line": "#18975c",
    "Violet Line": "#8655c5",
    "Pink Line": "#ed78a3",
    "Magenta Line": "#cc3994",
    "Grey Line": "#7c8495",
    "Airport Express": "#e38927",
    "Aqua Line": "#22a4aa",
    "Rapid Metro": "#688faa",
}
line_for = {
    "Blue Line Branch": "Blue Line", "Green Line Branch": "Green Line",
    "Rapid Metro Gurgaon": "Rapid Metro", "Magenta extension": "Magenta Line",
}
stations = {}
segments = {}


def station(name, line):
    display = renames.get(name, name)
    key = slug(display)
    if key not in stations:
        lon, lat = coords[display if display in coords else name]
        stations[key] = {"id": key, "name": display, "lat": lat, "lon": lon, "lines": []}
        if display in aliases:
            stations[key]["aliases"] = list(aliases[display])
    entry = stations[key]
    if name != display:
        entry.setdefault("aliases", []).append(name)
    if line not in entry["lines"]:
        entry["lines"].append(line)
    return key


def path_points(a, b, shape, first=0):
    if not shape:
        return [coords[a], coords[b]]
    ia = min(range(first, len(shape)), key=lambda i: math.dist(coords[a], shape[i]))
    ib = min(range(first, len(shape)), key=lambda i: math.dist(coords[b], shape[i]))
    path = shape[min(ia, ib):max(ia, ib) + 1]
    if ia > ib:
        path.reverse()
    return [coords[a], *path, coords[b]]


for track, names in routes.items():
    line = line_for.get(track, track)
    active = [name for name in names if name != "Soorghat"]
    arcs = list(zip(active, active[1:]))
    if track == "Pink Line":
        arcs.append((active[-1], "Maujpur - Babarpur"))
    if track == "Rapid Metro Gurgaon":
        arcs.append((active[-1], "Sikanderpur"))
    for a, b in arcs:
        first = (
            875 if track == "Pink Line" and a == "Yamuna Vihar"
            else 115 if track == "Rapid Metro Gurgaon" and a == "Phase 3 Station"
            else 0
        )
        shape = path_points(a, b, geometry.get(track), first)
        start, end = station(a, line), station(b, line)
        shape[0] = [stations[start]["lon"], stations[start]["lat"]]
        shape[-1] = [stations[end]["lon"], stations[end]["lat"]]
        segments[line, start, end] = {
            "line": line, "from": start, "to": end,
            "points": [[round(lat, 5), round(lon, 5)] for lon, lat in shape],
        }


def distance(a, b):
    lat1, lon1 = a
    lat2, lon2 = b
    return 111.195 * math.hypot(lat2 - lat1, (lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2)))


def minutes(line, a, b):
    segment = segments.get((line, a, b)) or segments[line, b, a]
    path = segment["points"]
    km = sum(distance(p, q) for p, q in zip(path, path[1:]))
    speed = 72 if line == "Airport Express" else 42
    return max(1, round(0.65 + 60 * km / speed))


def service(id, line, names, circular=False, one_way=False):
    stops = [slug(renames.get(name, name)) for name in names]
    adjacent = zip(stops, stops[1:] + ([stops[0]] if circular else []))
    entry = {"id": id, "line": line, "stops": stops, "minutes": [minutes(line, a, b) for a, b in adjacent]}
    if circular:
        entry["circular"] = True
    if one_way:
        entry["oneWay"] = True
    return entry


blue = routes["Blue Line"]
green = routes["Green Line"]
green_branch = routes["Green Line Branch"]
pink = [name for name in routes["Pink Line"] if name != "Soorghat"]
rapid = routes["Rapid Metro Gurgaon"]
services = [
    service(slug(line), line, routes[line])
    for line in ["Red Line", "Yellow Line", "Blue Line", "Violet Line", "Magenta Line", "Grey Line", "Airport Express", "Aqua Line"]
] + [
    service("blue-vaishali", "Blue Line", blue[:blue.index("Yamuna Bank")] + routes["Blue Line Branch"]),
    service("green-kirti", "Green Line", green_branch[:-1] + green[1:]),
    service("green-inderlok", "Green Line", green[:green.index("Mundka") + 1]),
    service("pink-ring", "Pink Line", pink[3:], circular=True),
    service("pink-shiv-vihar", "Pink Line", pink[:4]),
    service("magenta-north", "Magenta Line", routes["Magenta extension"]),
    service("rapid-loop", "Rapid Metro", rapid + rapid[5::-1], one_way=True),
]
services[-1]["forwardDirections"] = ["DLF Phase 3"] * (len(rapid) - 1) + [rapid[0]] * 6

walks = [
    {"from": "dhaula-kuan", "to": "durgabai-deshmukh-south-campus", "minutes": 12},
    {"from": "noida-sector-52", "to": "noida-sector-51", "minutes": 7},
]
snapshot = {
    "checked": "2026-11-28", "lines": lines,
    "stations": sorted(stations.values(), key=lambda entry: entry["name"].lower()),
    "segments": list(segments.values()), "services": services, "walks": walks,
}
(ROOT / "src/network.json").write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n")
print(f"{len(stations)} stations, {len(lines)} lines, {len(segments)} track segments")
