"""
Compiles Belagavi OSM data into an optimized GTA 1 / Retro Open-World city dataset.
Outputs gta_data.js containing roads, buildings, traffic waypoints, and landmarks.
"""
import json
import math

LAT0, LON0 = 15.8640, 74.5150
M_LAT = 110540.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))

START_LAT, START_LON = 15.867222, 74.511389  # Rani Channamma Circle
GOAL_LAT, GOAL_LON = 15.861422, 74.520413    # CBT Central Bus Stand


def to_xy(lon, lat):
    # x: East (+), y: North (+) -> In canvas rendering we invert y or handle coordinate mapping
    return [round((lon - LON0) * M_LON, 2), round((lat - LAT0) * M_LAT, 2)]


roads_raw = json.load(open("osm_roads.json", encoding="utf-8"))
bldgs_raw = json.load(open("osm_buildings.json", encoding="utf-8"))
route_raw = json.load(open("osrm_route.json", encoding="utf-8"))

WIDTH_MAP = {
    "primary": 14.0,
    "secondary": 11.0,
    "tertiary": 8.5,
    "unclassified": 7.0,
    "residential": 6.5,
}

roads = []
traffic_segments = []

for el in roads_raw["elements"]:
    if el.get("type") == "way" and "geometry" in el:
        tags = el.get("tags", {})
        name = tags.get("name", "Belagavi Road")
        hw_type = tags.get("highway", "residential")
        width = WIDTH_MAP.get(hw_type, 6.5)

        raw_pts = [to_xy(p["lon"], p["lat"]) for p in el["geometry"]]
        # deduplicate consecutive identical points
        pts = [raw_pts[0]]
        for p in raw_pts[1:]:
            if math.hypot(p[0] - pts[-1][0], p[1] - pts[-1][1]) > 1.0:
                pts.append(p)

        if len(pts) >= 2:
            roads.append({
                "name": name,
                "type": hw_type,
                "width": width,
                "pts": pts,
            })
            # Add to traffic segments for AI navigation
            for i in range(len(pts) - 1):
                traffic_segments.append({
                    "p0": pts[i],
                    "p1": pts[i + 1],
                    "name": name,
                    "width": width,
                })

buildings = []
for el in bldgs_raw["elements"]:
    if el.get("type") == "way" and "geometry" in el:
        tags = el.get("tags", {})
        name = tags.get("name", "")
        pts = [to_xy(p["lon"], p["lat"]) for p in el["geometry"]]
        if len(pts) >= 3:
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            min_x, max_x = min(xs), max(xs)
            min_y, max_y = min(ys), max(ys)
            
            # Filter noise
            if (max_x - min_x) > 2.0 and (max_y - min_y) > 2.0:
                buildings.append({
                    "pts": pts,
                    "aabb": [round(min_x, 1), round(min_y, 1), round(max_x, 1), round(max_y, 1)],
                    "name": name,
                    "color": tags.get("building:colour", ""),
                })

route_coords = [to_xy(lon, lat) for lon, lat in route_raw["routes"][0]["geometry"]["coordinates"]]

start_pos = to_xy(START_LON, START_LAT)
goal_pos = to_xy(GOAL_LON, GOAL_LAT)

# Calculate world bounds
all_x = [p[0] for r in roads for p in r["pts"]] + [start_pos[0], goal_pos[0]]
all_y = [p[1] for r in roads for p in r["pts"]] + [start_pos[1], goal_pos[1]]

bounds = {
    "minX": round(min(all_x) - 100, 1),
    "maxX": round(max(all_x) + 100, 1),
    "minY": round(min(all_y) - 100, 1),
    "maxY": round(max(all_y) + 100, 1),
}

landmarks = [
    {"x": start_pos[0], "y": start_pos[1], "name": "Rani Channamma Circle", "type": "roundabout"},
    {"x": goal_pos[0], "y": goal_pos[1], "name": "CBT Central Bus Stand", "type": "terminal"},
    {"x": -249.7, "y": 210.1, "name": "Belgaum District Court", "type": "court"},
    {"x": 105.7, "y": -15.0, "name": "Kannada Sahitya Bhavana", "type": "hall"},
    {"x": -50.0, "y": 80.0, "name": "Khade Bazar", "type": "market"},
    {"x": 280.0, "y": 120.0, "name": "Fort Road", "type": "historic"},
]

gta_city = {
    "start": {"x": start_pos[0], "y": start_pos[1]},
    "goal": {"x": goal_pos[0], "y": goal_pos[1], "name": "CBT Bus Stand"},
    "bounds": bounds,
    "landmarks": landmarks,
    "roads": roads,
    "trafficSegments": traffic_segments,
    "buildings": buildings,
    "route": route_coords,
}

with open("gta_data.js", "w", encoding="utf-8") as f:
    f.write("window.GTA_CITY = ")
    json.dump(gta_city, f, separators=(",", ":"))
    f.write(";\n")

print(f"GTA 1 Belagavi City Compiled:")
print(f"  • Roads: {len(roads)} ways ({len(traffic_segments)} traffic segments)")
print(f"  • Buildings: {len(buildings)}")
print(f"  • Route Waypoints: {len(route_coords)}")
print(f"  • Bounds: {bounds}")
print(f"  • Start (Channamma Circle): {start_pos}")
print(f"  • Goal (CBT Bus Stand): {goal_pos}")
