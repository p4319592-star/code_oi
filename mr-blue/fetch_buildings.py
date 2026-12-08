import json
import urllib.request

UA = {"User-Agent": "mr-blue-belagavi-scene/0.1 (personal game prototype)"}
query = """
[out:json][timeout:40];
(
  way["building"](15.859,74.509,15.870,74.523);
);
out geom;
""".encode("utf-8")
req = urllib.request.Request(
    "https://overpass.openstreetmap.fr/api/interpreter",
    data=query,
    headers=UA,
)
with urllib.request.urlopen(req, timeout=60) as response:
    raw = response.read()
print("bytes", len(raw))
obj = json.loads(raw)
print("elements", len(obj.get("elements", [])))
with open("osm_buildings.json", "wb") as handle:
    handle.write(raw)
