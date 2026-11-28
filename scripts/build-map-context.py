"""Simplify OpenStreetMap geography for the bundled transit basemap."""
import json
import math
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BOX = "(28.30,76.88,28.80,77.59)"
QUERIES = {
    "roads": f'way[highway~"^(motorway|trunk|primary)$"]{BOX}',
    "yamuna": f'way[waterway=river][name~"Yamuna|Jamuna"]{BOX}',
    "parks": f'way[leisure=park][name]{BOX}',
}


def read(name):
    if len(sys.argv) > 1:
        return json.loads((Path(sys.argv[1]) / f"{name}-osm.json").read_text())
    query = urlencode({"data": f"[out:json][timeout:30];{QUERIES[name]};out geom;"})
    with urlopen(f"https://maps.mail.ru/osm/tools/overpass/api/interpreter?{query}", timeout=45) as response:
        return json.load(response)


def simplify(points, tolerance=0.00032):
    first, last = points[0], points[-1]
    dy, dx = last[0] - first[0], last[1] - first[1]
    magnitude = dy * dy + dx * dx

    def deviation(point):
        if not magnitude:
            return math.dist(point, first)
        fraction = ((point[0] - first[0]) * dy + (point[1] - first[1]) * dx) / magnitude
        fraction = max(0, min(1, fraction))
        return math.dist(point, (first[0] + fraction * dy, first[1] + fraction * dx))

    if len(points) <= 2:
        return points
    index = max(range(1, len(points) - 1), key=lambda i: deviation(points[i]))
    if deviation(points[index]) <= tolerance:
        return [first, last]
    return simplify(points[:index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def paths(name, min_length):
    for item in read(name)["elements"]:
        points = [(point["lat"], point["lon"]) for point in item["geometry"]]
        length = sum(math.dist(a, b) for a, b in zip(points, points[1:]))
        if length < min_length:
            continue
        yield [[round(lat, 5), round(lon, 5)] for lat, lon in simplify(points)], item["tags"]


context = {
    "roads": [path for path, tags in paths("roads", 0.0015) if tags["highway"] == "primary"],
    "highways": [path for path, tags in paths("roads", 0.001) if tags["highway"] != "primary"],
    "parks": [path for path, _ in paths("parks", 0.009) if len(path) > 3 and path[0] == path[-1]],
    "river": [path for path, _ in paths("yamuna", 0.0005)],
}
(ROOT / "src/map-context.json").write_text(json.dumps(context, separators=(",", ":")) + "\n")
print({name: len(path) for name, path in context.items()})
