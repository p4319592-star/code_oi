"""Turn OpenStreetMap roads and buildings into a compact city.js for the game."""
import json
import math

LAT0 = 15.8640
LON0 = 74.5150
M_LAT = 110540.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))

START_LAT, START_LON = 15.867222, 74.511389
GOAL_LAT, GOAL_LON = 15.861422, 74.520413

WIDTHS = {
    "primary": 12.0,
    "secondary": 9.0,
    "tertiary": 7.5,
    "unclassified": 6.0,
    "residential": 5.5,
}


def to_xz(lon, lat):
    x = (lon - LON0) * M_LON
    z = -(lat - LAT0) * M_LAT
    return (x, z)


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def simplify(points, min_gap=2.0):
    if not points:
        return []
    kept = [points[0]]
    for point in points[1:]:
        if dist(kept[-1], point) >= min_gap:
            kept.append(point)
    if len(kept) == 1 and len(points) > 1:
        kept.append(points[-1])
    return kept


def ribbon(points, width):
    positions = []
    for i in range(len(points) - 1):
        x0, z0 = points[i]
        x1, z1 = points[i + 1]
        dx, dz = x1 - x0, z1 - z0
        length = math.hypot(dx, dz)
        if length < 0.35:
            continue
        px, pz = -dz / length * width * 0.5, dx / length * width * 0.5
        quad = [
            (x0 + px, 0, z0 + pz),
            (x0 - px, 0, z0 - pz),
            (x1 - px, 0, z1 - pz),
            (x0 + px, 0, z0 + pz),
            (x1 - px, 0, z1 - pz),
            (x1 + px, 0, z1 + pz),
        ]
        positions.extend(quad)
    return positions


def paint(verts, color):
    colors = []
    for _ in verts:
        colors.extend(color)
    return colors


def polygon_xz(element):
    ring = [(p["lon"], p["lat"]) for p in element.get("geometry", [])]
    if len(ring) >= 2 and ring[0] == ring[-1]:
        ring = ring[:-1]
    pts = [to_xz(lon, lat) for lon, lat in ring]
    return simplify(pts, 0.8)


def fan(pts):
    tris = []
    for i in range(1, len(pts) - 1):
        tris.append((pts[0], pts[i], pts[i + 1]))
    return tris


def building_mesh(pts, height, wall, roof):
    positions = []
    colors = []
    for i in range(len(pts)):
        x0, z0 = pts[i]
        x1, z1 = pts[(i + 1) % len(pts)]
        if dist((x0, z0), (x1, z1)) < 0.4:
            continue
        positions.extend(
            [
                (x0, 0, z0),
                (x1, 0, z1),
                (x1, height, z1),
                (x0, 0, z0),
                (x1, height, z1),
                (x0, height, z0),
            ]
        )
        colors.extend(wall * 6)
    for a, b, c in fan(pts):
        positions.extend([(a[0], height, a[1]), (b[0], height, b[1]), (c[0], height, c[1])])
        colors.extend(roof * 3)
    return positions, colors


def aabb(pts, pad=0.4):
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    return {
        "minx": min(xs) - pad,
        "maxx": max(xs) + pad,
        "minz": min(zs) - pad,
        "maxz": max(zs) + pad,
    }


def height_for(tags, osm_id):
    levels = tags.get("building:levels")
    if levels:
        try:
            return max(4.0, min(28.0, float(levels) * 3.2))
        except ValueError:
            pass
    return 6.0 + (osm_id % 5) * 2.2


def colors_for(tags):
    name = (tags.get("name") or "").lower()
    kind = tags.get("building") or "yes"
    if "bus" in name:
        return (0.62, 0.64, 0.66), (0.45, 0.48, 0.52)
    if "court" in name:
        return (0.78, 0.70, 0.58), (0.55, 0.42, 0.32)
    if kind in ("temple", "public") or tags.get("amenity") == "place_of_worship":
        return (0.86, 0.78, 0.62), (0.62, 0.38, 0.28)
    palette = [
        ((0.90, 0.84, 0.72), (0.62, 0.40, 0.30)),
        ((0.86, 0.78, 0.64), (0.58, 0.36, 0.28)),
        ((0.93, 0.88, 0.78), (0.66, 0.44, 0.32)),
        ((0.80, 0.74, 0.64), (0.50, 0.34, 0.28)),
    ]
    return palette[hash(name + kind) % len(palette)]


roads = json.load(open("osm_roads.json", encoding="utf-8"))
buildings = json.load(open("osm_buildings.json", encoding="utf-8"))
route = json.load(open("osrm_route.json", encoding="utf-8"))

road_pos, road_col = [], []
walk_pos, walk_col = [], []
mark_pos, mark_col = [], []

for element in roads["elements"]:
    tags = element.get("tags", {})
    kind = tags.get("highway", "residential")
    pts = simplify([to_xz(p["lon"], p["lat"]) for p in element.get("geometry", [])], 2.2)
    if len(pts) < 2:
        continue
    width = WIDTHS.get(kind, 5.5)
    walk_pos.extend(ribbon(pts, width + 2.4))
    road_pos.extend(ribbon(pts, width))
    if width >= 9:
        mark_pos.extend(ribbon(pts, 0.18))

walk_col = paint(walk_pos, (0.62, 0.58, 0.50))
road_col = paint(road_pos, (0.22, 0.23, 0.25))
mark_col = paint(mark_pos, (0.78, 0.64, 0.28))

b_pos, b_col, blockers, landmarks = [], [], [], []
for element in buildings["elements"]:
    tags = element.get("tags", {})
    pts = polygon_xz(element)
    if len(pts) < 3:
        continue
    span = max(dist(pts[0], p) for p in pts)
    if span < 1.5 or span > 180:
        continue
    height = height_for(tags, element["id"])
    wall, roof = colors_for(tags)
    pos, col = building_mesh(pts, height, wall, roof)
    b_pos.extend(pos)
    b_col.extend(col)
    blockers.append(aabb(pts))
    name = tags.get("name")
    if name:
        cx = sum(p[0] for p in pts) / len(pts)
        cz = sum(p[1] for p in pts) / len(pts)
        landmarks.append({"x": round(cx, 1), "z": round(cz, 1), "y": round(height + 3, 1), "text": name})

route_pts = simplify(
    [to_xz(lon, lat) for lon, lat in route["routes"][0]["geometry"]["coordinates"]],
    4.0,
)
guide_pos = ribbon(route_pts, 0.55)
guide_col = paint(guide_pos, (0.95, 0.78, 0.22))

start = to_xz(START_LON, START_LAT)
goal = to_xz(GOAL_LON, GOAL_LAT)
# Face along the first real step of the driving route.
heading = 0.0
for point in route_pts:
    if dist(start, point) > 8:
        heading = math.atan2(point[0] - start[0], -(point[1] - start[1]))
        break

all_x = [p[0] for p in route_pts] + [start[0], goal[0]]
all_z = [p[1] for p in route_pts] + [start[1], goal[1]]

city = {
    "attribution": "Map data © OpenStreetMap contributors, ODbL. Route via OSRM.",
    "start": {"x": round(start[0], 2), "z": round(start[1], 2), "heading": round(heading, 4)},
    "goal": {"x": round(goal[0], 2), "z": round(goal[1], 2), "text": "CBT Bus Stand"},
    "landmarks": landmarks,
    "ground": {
        "minx": round(min(all_x) - 80, 1),
        "maxx": round(max(all_x) + 80, 1),
        "minz": round(min(all_z) - 80, 1),
        "maxz": round(max(all_z) + 80, 1),
    },
    "blockers": [
        {k: round(v, 2) for k, v in box.items()} for box in blockers
    ],
    "meshes": {
        "sidewalk": {"y": 0.02, "pos": [round(n, 2) for v in walk_pos for n in v], "col": walk_col},
        "road": {"y": 0.05, "pos": [round(n, 2) for v in road_pos for n in v], "col": road_col},
        "marks": {"y": 0.08, "pos": [round(n, 2) for v in mark_pos for n in v], "col": mark_col},
        "guide": {"y": 0.12, "pos": [round(n, 2) for v in guide_pos for n in v], "col": guide_col},
        "buildings": {"y": 0, "pos": [round(n, 2) for v in b_pos for n in v], "col": b_col},
    },
}

with open("city.js", "w", encoding="utf-8") as handle:
    handle.write("window.CITY = ")
    json.dump(city, handle, separators=(",", ":"))
    handle.write(";\n")

print("roads", len(road_pos), "buildings", len(b_pos) // 3, "blockers", len(blockers))
print("start", city["start"])
print("goal", city["goal"])
print("landmarks", [item["text"] for item in landmarks])
print("bytes", handle.tell() if False else __import__("os").path.getsize("city.js"))
