import json
import ssl
import urllib.request

UA = {"User-Agent": "mr-blue-belagavi-scene/0.1 (personal game prototype)"}


def get(url, data=None, timeout=45, insecure=False):
    context = ssl._create_unverified_context() if insecure else None
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout, context=context) as response:
        return response.read()


# Driving route: Channamma Circle -> KSRTC Central Bus Stand
route_url = (
    "https://router.project-osrm.org/route/v1/driving/"
    "74.511389,15.867222;74.520413,15.861422"
    "?overview=full&geometries=geojson&steps=true"
)
route = json.loads(get(route_url))
print("osrm", route.get("code"), "routes", len(route.get("routes", [])))
if route.get("routes"):
    print("distance_m", route["routes"][0]["distance"], "duration_s", route["routes"][0]["duration"])
    print("points", len(route["routes"][0]["geometry"]["coordinates"]))
with open("osrm_route.json", "w", encoding="utf-8") as handle:
    json.dump(route, handle)

query = """
[out:json][timeout:25];
(
  way["highway"~"^(primary|secondary|tertiary|residential|unclassified)$"](15.859,74.509,15.870,74.523);
);
out geom;
""".encode("utf-8")

endpoints = [
    ("https://overpass.openstreetmap.fr/api/interpreter", False),
    ("https://overpass.osm.ch/api/interpreter", False),
    ("https://overpass.kumi.systems/api/interpreter", False),
]
for url, insecure in endpoints:
    try:
        raw = get(url, data=query, timeout=40, insecure=insecure)
        print("roads", url, "bytes", len(raw))
        with open("osm_roads.json", "wb") as handle:
            handle.write(raw)
        break
    except Exception as error:
        print("roads failed", url, type(error).__name__, error)
