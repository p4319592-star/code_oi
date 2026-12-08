import json
import urllib.request

query = """
[out:json][timeout:60];
(
  way["highway"~"^(primary|secondary|tertiary|residential|unclassified|trunk|primary_link|secondary_link|tertiary_link)$"](15.856,74.506,15.874,74.526);
  way["building"](15.856,74.506,15.874,74.526);
  node["name"~"Channamma|Chennamma|Central Bus|Bus Stand|CBT",i](15.856,74.506,15.874,74.526);
);
out geom;
"""
endpoints = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
last_error = None
data = None
for endpoint in endpoints:
    req = urllib.request.Request(
        endpoint,
        data=query.encode("utf-8"),
        headers={
            "User-Agent": "mr-blue-belagavi-scene/0.1 (personal game prototype)"
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as response:
            data = response.read()
        print("source", endpoint)
        break
    except Exception as error:
        last_error = error
        print("failed", endpoint, error)
if data is None:
    raise SystemExit(last_error)
with open("osm_raw.json", "wb") as handle:
    handle.write(data)
obj = json.loads(data)
print("bytes", len(data))
print("elements", len(obj.get("elements", [])))
kinds = {}
for element in obj["elements"]:
    kinds[element["type"]] = kinds.get(element["type"], 0) + 1
print(kinds)
for element in obj["elements"]:
    if element["type"] == "node" and element.get("tags", {}).get("name"):
        print(element["lat"], element["lon"], element["tags"]["name"])
