"""Builds the Sky Cruiser's station and its ticket booth.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/cruiser_station_build.py

Jim, 16 December 2026: *"the sky cruiser should look like an actual roller
coaster start/end, modelled in blender. Currently it looks like a stall at a
faire. Eg, a raised platform with a staircase that goes back-and-forth to get
up to it … and a booth at the bottom."*

Writes ``art/blend/cruiser_station.blend``; ``cruiser_station_export.py``
writes the ``.glb`` from it.

Two collections, each in its own frame:

* ``station`` — the station's own frame (``cruiserStationDimensions.ts``):
  origin on the ground under the track's centre line where the cart stops,
  **+Z along the track towards the staircase**, **+X away from the track**,
  +Y up. A raised deck beside the track, a roof on four posts with a SKY
  CRUISER sign, and a switchback staircase off the deck's end: a lower
  flight climbing +Z, a landing half way up, an upper flight climbing back
  −Z onto the deck. Railings round everything she could fall from.
* ``booth`` — the mini-game booth's frame (``stallProp.ts``): origin at the
  base, counter on **+Z**, inside ``MINI_GAME_BOOTH_BOX``. A ticket kiosk.

Every dimension is read from the game (``cruiser_station_constants.py``);
the staircase is asserted against ``stationFloorAt``'s shape (the same
numbers, derived the same way). Blender −Y is the game's +Z
(``blendkit.py``'s conventions), so every coordinate below is written in the
game's frame and turned by :func:`g` once.

Shape only, no materials: ``src/art/models/cruiserStation.ts`` colours each
node.
"""

import math
import os
import sys
import traceback

import bpy
from mathutils import Matrix

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import REPO, Part, collection, flat_top_box, reset_scene, rounded_box, summarise, total_triangles, tube  # noqa: E402
from cruiser_station_constants import (  # noqa: E402
    FLIGHT_RISERS,
    FLIGHTS_Z0,
    FLIGHTS_Z1,
    LANDING_Y,
    LANDING_Z1,
    LOWER_FLIGHT_X1,
    RISER,
    ROOF_Y,
    STATION_ARRIVAL_POST_Z,
    STATION_BOARDING_GAP_HALF,
    STATION_DECK_THICKNESS,
    STATION_HEIGHT,
    STATION_PLATFORM_HALF_LENGTH,
    STATION_PLATFORM_INNER_X,
    STATION_PLATFORM_OUTER_X,
    STATION_POST_INSET,
    STATION_POST_RADIUS,
    STATION_RAIL_HEIGHT,
    STATION_STAIR_TREAD,
    UPPER_FLIGHT_X0,
    BOOTH_COUNTER_BOARD_Y,
)

BLEND = os.path.join(REPO, "art", "blend", "cruiser_station.blend")
SIGN_FONT = "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"

#: How far below the ground the station's feet reach, so ground a little lower
#: than the origin's never shows daylight under a step or a post.
BURY = 1.0
#: Railing members: posts thicker than the rails they carry, so no two faces
#: of a rail and a post ever share a plane (ART_DIRECTION §7).
RAIL_POST = 0.09
RAIL_BAR = 0.07
RAIL_SPACING = 0.6
#: How far a railing post stands sunk into the deck or tread under it.
POST_SUNK = 0.1
#: Inset of a railing's centre line from the edge it guards: a newel's face
#: (``RAIL_POST * 0.75`` from that line) stands 2 cm in from the edge, clear of
#: the 1 cm band ``check:coplanar`` holds a pair of faces apart by.
RAIL_IN = 0.09

TRIANGLE_BUDGET = 14000


def g(x: float, y: float, z: float):
    """A point in the game's frame, in Blender's."""
    return (x, -z, y)


def gbox(x0, x1, y0, y1, z0, z1):
    """A plain box between game-frame extents, as (verts, faces) in Blender."""
    corners = [
        g(x0, y0, z0), g(x1, y0, z0), g(x1, y0, z1), g(x0, y0, z1),
        g(x0, y1, z0), g(x1, y1, z0), g(x1, y1, z1), g(x0, y1, z1),
    ]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return corners, faces


def gslab(a, b, half_width, y_a0, y_a1, y_b0, y_b1):
    """A bar from plan point ``a`` to ``b`` (x, z), ``half_width`` across,
    its bottom and top heights given at each end — a level rail, a sloped
    handrail, a sloped post run's skirt. Eight corners; welded by ``emit``."""
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    length = math.hypot(dx, dz) or 1.0
    nx, nz = -dz / length * half_width, dx / length * half_width
    corners = [
        g(ax - nx, y_a0, az - nz), g(bx - nx, y_b0, bz - nz), g(bx + nx, y_b0, bz + nz), g(ax + nx, y_a0, az + nz),
        g(ax - nx, y_a1, az - nz), g(bx - nx, y_b1, bz - nz), g(bx + nx, y_b1, bz + nz), g(ax + nx, y_a1, az + nz),
    ]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return corners, faces


# =============================================================================
# The staircase: one solid, no hidden faces between its steps
# =============================================================================


def floor_at(x: float, z: float) -> float:
    """``cruiserStation.ts``'s ``stationFloorAt``, for the staircase only —
    the same derivation from the same numbers; asserted below against the
    blocks this builds."""
    if FLIGHTS_Z1 <= z <= LANDING_Z1 and UPPER_FLIGHT_X0 <= x <= LOWER_FLIGHT_X1:
        return LANDING_Y
    if FLIGHTS_Z0 <= z < FLIGHTS_Z1:
        if STATION_PLATFORM_OUTER_X <= x <= LOWER_FLIGHT_X1:
            k = min(FLIGHT_RISERS - 1, math.ceil((z - FLIGHTS_Z0) / STATION_STAIR_TREAD - 1e-9))
            return max(1, k) * RISER
        if UPPER_FLIGHT_X0 <= x < STATION_PLATFORM_OUTER_X:
            k = min(FLIGHT_RISERS - 1, math.ceil((FLIGHTS_Z1 - z) / STATION_STAIR_TREAD - 1e-9))
            return LANDING_Y + max(1, k) * RISER
    return 0.0


def stair_cells():
    """The staircase as columns on a grid, each (x0, x1, z0, z1, top)."""
    cells = []
    columns = ((STATION_PLATFORM_OUTER_X, LOWER_FLIGHT_X1), (UPPER_FLIGHT_X0, STATION_PLATFORM_OUTER_X))
    zs = [FLIGHTS_Z0 + i * STATION_STAIR_TREAD for i in range(FLIGHT_RISERS)]
    for x0, x1 in columns:
        for z0, z1 in zip(zs, zs[1:]):
            top = floor_at((x0 + x1) / 2, (z0 + z1) / 2)
            cells.append((x0, x1, z0, z1, top))
        cells.append((x0, x1, FLIGHTS_Z1, LANDING_Z1, LANDING_Y))
    return cells


def skyline(cells, bottom: float):
    """A closed solid from grid columns: each column's top, and walls only
    where a column stands above its neighbour (or above nothing) — so two
    steps never leave a hidden face pressed against each other."""
    verts = []
    faces = []

    def quad(a, b, c, d):
        base = len(verts)
        verts.extend([a, b, c, d])
        faces.append((base, base + 1, base + 2, base + 3))

    def neighbour_top(x, z):
        for x0, x1, z0, z1, top in cells:
            if x0 < x < x1 and z0 < z < z1:
                return top
        return bottom

    eps = 1e-3
    for x0, x1, z0, z1, top in cells:
        quad(g(x0, top, z0), g(x0, top, z1), g(x1, top, z1), g(x1, top, z0))
        quad(g(x0, bottom, z0), g(x1, bottom, z0), g(x1, bottom, z1), g(x0, bottom, z1))
        # Four sides: (outward normal, edge endpoints along it, where to sample the neighbour).
        sides = (
            ((x0, z0), (x1, z0), (0.0, -1.0)),
            ((x1, z0), (x1, z1), (1.0, 0.0)),
            ((x1, z1), (x0, z1), (0.0, 1.0)),
            ((x0, z1), (x0, z0), (-1.0, 0.0)),
        )
        for (ax, az), (bx, bz), (nx, nz) in sides:
            mx, mz = (ax + bx) / 2 + nx * eps, (az + bz) / 2 + nz * eps
            below = neighbour_top(mx, mz)
            if below >= top:
                continue
            quad(g(ax, below, az), g(bx, below, bz), g(bx, top, bz), g(ax, top, az))
    return verts, faces


# =============================================================================
# Railings
# =============================================================================


class Railings:
    """Railing runs sharing their posts: where two runs meet, one newel stands
    there (the taller), never two pressed into each other."""

    def __init__(self, part: Part) -> None:
        self.part = part
        self.posts: dict = {}

    def run(self, a, b, base_a: float, base_b: float, floor=None) -> None:
        """Posts every ~``RAIL_SPACING`` from plan point ``a`` to ``b``, a
        handrail ``STATION_RAIL_HEIGHT`` over the line from ``base_a`` to
        ``base_b`` and a middle rail. A post stands on ``floor(x, z)`` where
        given (a tread) — in the middle of its tread, never astride a riser,
        whose face its own would otherwise all but share — else on the line;
        the two ends are newels."""
        ax, az = a
        bx, bz = b
        length = math.hypot(bx - ax, bz - az)
        count = max(1, round(length / RAIL_SPACING))
        for i in range(count + 1):
            t = i / count
            x, z = ax + (bx - ax) * t, az + (bz - az) * t
            newel = i in (0, count)
            if floor and not newel and ax == bx:
                z = tread_middle(z)
                t = (z - az) / (bz - az)
            line = base_a + (base_b - base_a) * t
            foot = floor(x, z) if floor else line
            top = line + STATION_RAIL_HEIGHT + (0.12 if newel else 0.0)
            key = (round(x, 3), round(z, 3))
            was = self.posts.get(key)
            if was:
                newel = newel or was[2]
                foot, top = min(foot, was[0]), max(top, was[1])
            self.posts[key] = (foot, top, newel)
        for height, half in ((STATION_RAIL_HEIGHT, RAIL_BAR * 0.5), (STATION_RAIL_HEIGHT * 0.5, RAIL_BAR * 0.35)):
            self.part.add(*gslab(a, b, half, base_a + height - half, base_a + height + half, base_b + height - half, base_b + height + half))

    def finish(self):
        """Adds every post; returns where each newel's finial sits."""
        finials = []
        for (x, z), (foot, top, newel) in sorted(self.posts.items()):
            half = RAIL_POST * (0.75 if newel else 0.5)
            self.part.add(*gbox(x - half, x + half, foot - POST_SUNK, top, z - half, z + half))
            if newel:
                finials.append((x, top, z))
        return finials


def tread_middle(z: float) -> float:
    """The middle of the flight's tread under ``z`` (``stair_cells``' risers);
    ``z`` itself off the flights."""
    if not FLIGHTS_Z0 < z < FLIGHTS_Z1:
        return z
    i = min(FLIGHT_RISERS - 2, max(0, int((z - FLIGHTS_Z0) // STATION_STAIR_TREAD)))
    return FLIGHTS_Z0 + (i + 0.5) * STATION_STAIR_TREAD


def sloped(z_from: float, z_to: float, y_from: float, y_to: float):
    """The pitch line of a flight between two of its nosings."""
    return lambda z: y_from + (y_to - y_from) * (z - z_from) / (z_to - z_from)


# =============================================================================
# Text
# =============================================================================


def text_mesh(body: str, size: float, depth: float):
    """The string in the XZ plane facing −Y (the game's +Z), centred —
    ``arcade_build.py``'s, with the game's fallback display face."""
    assert os.path.exists(SIGN_FONT), f"{SIGN_FONT} is missing — the sign's face"
    font = bpy.data.fonts.load(SIGN_FONT, check_existing=True)
    curve = bpy.data.curves.new("__sign", type="FONT")
    curve.body = body
    curve.font = font
    curve.size = size
    curve.extrude = depth * 0.5
    curve.resolution_u = 1
    curve.align_x = "CENTER"
    curve.fill_mode = "BOTH"
    obj = bpy.data.objects.new("__sign", curve)
    bpy.context.scene.collection.objects.link(obj)
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    rot = Matrix.Rotation(math.radians(90), 4, "X")
    verts = [tuple(rot @ v.co) for v in mesh.vertices]
    faces = [tuple(p.vertices) for p in mesh.polygons]
    evaluated.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(curve)
    xs = [v[0] for v in verts]
    zs = [v[2] for v in verts]
    cx = (min(xs) + max(xs)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5
    return [(v[0] - cx, v[1], v[2] - cz) for v in verts], faces, (max(xs) - min(xs), max(zs) - min(zs))


# =============================================================================
# The station
# =============================================================================


def build_station(coll) -> None:
    inner, outer, half = STATION_PLATFORM_INNER_X, STATION_PLATFORM_OUTER_X, STATION_PLATFORM_HALF_LENGTH
    top = STATION_HEIGHT

    # --- the deck: its top exactly the boarding height; it runs a few
    # centimetres over the top step, which is that step's riser up to it, and
    # stops a hair short of the flights' dividing line so no face of the deck
    # and the staircase share a plane.
    deck = Part("cs-deck")
    deck.at(*flat_top_box(outer - 0.02 - inner, 2 * half + 0.08, STATION_DECK_THICKNESS, 0.04),
            x=(inner + outer - 0.02) / 2, y=-(0.04), z=top - STATION_DECK_THICKNESS / 2)
    deck.emit(coll)

    # --- the staircase, one solid
    stairs = Part("cs-stairs")
    stairs.add(*skyline(stair_cells(), -BURY))
    stairs.emit(coll, smooth=False)

    # --- posts: the deck's four, up through it to the roof
    posts = Part("cs-posts")
    for px, pz in station_posts():
        posts.add(*tube(STATION_POST_RADIUS, ROOF_Y + 0.1 + BURY, sides=8, z0=-BURY), Matrix.Translation(g(px, 0.0, pz)))
    posts.emit(coll, smooth=False)

    # --- roof: a gentle gable along the track, overhanging the deck
    roof = Part("cs-roof")
    rx0, rx1, rz = inner - 0.35, outer + 0.35, half + 0.35
    ridge_x, ridge_y = (rx0 + rx1) / 2, ROOF_Y + 0.75
    outline = [(rx0, ROOF_Y), (rx1, ROOF_Y), (rx1, ROOF_Y + 0.16), (ridge_x, ridge_y), (rx0, ROOF_Y + 0.16)]
    roof_verts = [g(x, y, -rz) for x, y in outline] + [g(x, y, rz) for x, y in outline]
    n = len(outline)
    roof_faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    roof_faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    roof.add(roof_verts, roof_faces)
    roof.emit(coll, smooth=False)

    # --- the sign: a board standing on the roof's outer eave, facing out
    sign_x = rx1 - 0.25
    sign_y0, sign_y1 = ROOF_Y + 0.2, ROOF_Y + 1.25
    sign_half_z = half - 0.3
    sign = Part("cs-sign")
    sign.add(*gbox(sign_x - 0.06, sign_x + 0.06, sign_y0, sign_y1, -sign_half_z, sign_half_z))
    sign.emit(coll, smooth=False)
    letters = Part("cs-letters")
    verts, faces, (width, height) = text_mesh("SKY CRUISER", 0.85, 0.06)
    scale = min(1.0, (2 * sign_half_z - 0.4) / width)
    # Facing −Y (the game's +Z) out of text_mesh; a quarter turn about Blender's
    # Z faces it along +X — out from the track — reading towards the game's −Z,
    # which is left to right for someone looking at it from outside.
    turn = Matrix.Translation((sign_x + 0.085, 0.0, (sign_y0 + sign_y1) / 2)) @ Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Scale(scale, 4)
    letters.add(verts, faces, turn)
    letters.emit(coll, smooth=False)

    # --- railings, and a ball on every newel
    part = Part("cs-railings")
    rails = Railings(part)
    y = top
    gap = STATION_BOARDING_GAP_HALF
    i_x, o_x = inner + RAIL_IN, outer - RAIL_IN - 0.02
    near, far = half - RAIL_IN, -half + RAIL_IN
    u_x = UPPER_FLIGHT_X0 + RAIL_IN
    # Deck: the far end, the outer edge, the track side either side of the
    # cart's door, and the near end beside the stairs' arrival.
    rails.run((i_x, far), (o_x, far), y, y)
    rails.run((o_x, far), (o_x, near), y, y)
    rails.run((i_x, far), (i_x, -gap), y, y)
    rails.run((i_x, gap), (i_x, near), y, y)
    rails.run((i_x, near), (u_x, near), y, y)
    # The upper flight: both its sides follow its pitch, from the deck down
    # to the landing; its outer side is also the drop to the lower flight.
    upper_pitch = sloped(FLIGHTS_Z0, FLIGHTS_Z1, top, LANDING_Y + RISER)
    for x in (u_x, o_x):
        rails.run((x, near), (x, FLIGHTS_Z1), top, upper_pitch(FLIGHTS_Z1), floor=lambda px, pz: STATION_HEIGHT if pz < FLIGHTS_Z0 else floor_at(px, pz))
    # The landing's three open sides.
    l_x1, l_z1 = LOWER_FLIGHT_X1 - RAIL_IN, LANDING_Z1 - RAIL_IN
    rails.run((u_x, FLIGHTS_Z1), (u_x, l_z1), LANDING_Y, LANDING_Y)
    rails.run((u_x, l_z1), (l_x1, l_z1), LANDING_Y, LANDING_Y)
    rails.run((l_x1, l_z1), (l_x1, FLIGHTS_Z1), LANDING_Y, LANDING_Y)
    # The lower flight's outer side, from its foot to the landing.
    lower_pitch = sloped(FLIGHTS_Z0, FLIGHTS_Z1, RISER, LANDING_Y)
    rails.run((l_x1, FLIGHTS_Z0), (l_x1, FLIGHTS_Z1), lower_pitch(FLIGHTS_Z0), lower_pitch(FLIGHTS_Z1), floor=floor_at)
    finials = rails.finish()
    part.emit(coll, smooth=False)

    balls = Part("cs-finials")
    seen = set()
    for x, y, z in finials:
        key = (round(x, 2), round(y, 2), round(z, 2))
        if key in seen:
            continue
        seen.add(key)
        balls.add(*rounded_box(0.17, 0.17, 0.17, 0.06, 1), Matrix.Translation(g(x, y + 0.06, z)))
    balls.emit(coll)


def station_posts():
    """``cruiserStation.ts``'s ``STATION_POSTS``: the deck's corners, inset,
    the outer one at the staircase's end pulled back clear of where she
    steps off the upper flight."""
    inner, outer, half = STATION_PLATFORM_INNER_X, STATION_PLATFORM_OUTER_X, STATION_PLATFORM_HALF_LENGTH
    return [
        (inner + STATION_POST_INSET, -(half - STATION_POST_INSET)),
        (outer - STATION_POST_INSET, -(half - STATION_POST_INSET)),
        (inner + STATION_POST_INSET, half - STATION_POST_INSET),
        (outer - STATION_POST_INSET, STATION_ARRIVAL_POST_Z),
    ]


# =============================================================================
# The ticket booth
# =============================================================================


def build_booth(coll) -> None:
    """A ticket kiosk in the mini-game booth's box: a cream body, a counter
    board at the booth's counter height, a window, a sky-blue roof and a
    TICKETS sign on its ridge. Frame: origin at the base, counter on +Z."""
    x_half, back, front = 1.9, -1.1, 1.0
    board_y = BOOTH_COUNTER_BOARD_Y

    body = Part("cb-body")
    wall_y0, wall_y1 = board_y + 0.02, 2.2
    body.add(*gbox(-x_half, x_half, 0.0, wall_y0, back, front))
    # The walls round the window, one plan outline so no two walls meet face to
    # face; no caps — they stand on the base's top and carry the lid's
    # underside, so a cap would only lie hidden against one of those.
    plan = [
        (-x_half, back), (x_half, back), (x_half, front), (1.4, front), (1.4, front - 0.2), (1.7, front - 0.2),
        (1.7, back + 0.2), (-1.7, back + 0.2), (-1.7, front - 0.2), (-1.4, front - 0.2), (-1.4, front), (-x_half, front),
    ]
    n = len(plan)
    verts = [g(x, wall_y0, z) for x, z in plan] + [g(x, wall_y1, z) for x, z in plan]
    faces = [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    body.add(verts, faces)
    body.add(*gbox(-x_half, x_half, wall_y1, 2.5, back, front))
    body.emit(coll, smooth=False)

    counter = Part("cb-counter")
    counter.at(*flat_top_box(2 * x_half + 0.2, 2.45, 0.14, 0.03), x=0.0, y=-0.075, z=board_y)
    counter.emit(coll)

    roof = Part("cb-roof")
    outline = [(-1.3, 2.45), (1.35, 2.45), (1.35, 2.6), (0.0, 3.25), (-1.3, 2.6)]
    m = len(outline)
    verts = [g(-2.1, y, z) for z, y in outline] + [g(2.1, y, z) for z, y in outline]
    faces = [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))]
    faces += [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
    roof.add(verts, faces)
    roof.emit(coll, smooth=False)

    sign = Part("cb-sign")
    sign.add(*gbox(-1.25, 1.25, 3.0, 3.75, -0.05, 0.05))
    sign.emit(coll, smooth=False)
    letters = Part("cb-letters")
    verts, faces, (width, _height) = text_mesh("TICKETS", 0.5, 0.05)
    scale = min(1.0, 2.2 / width)
    letters.add(verts, faces, Matrix.Translation((0.0, -0.07, 3.375)) @ Matrix.Scale(scale, 4))
    letters.emit(coll, smooth=False)


# =============================================================================
# Assertions
# =============================================================================


def check_staircase() -> None:
    """Every column's top is ``floor_at`` there, and every riser the child
    climbs is one ``RISER`` — the staircase the game walks is the one drawn."""
    for x0, x1, z0, z1, top in stair_cells():
        mid = floor_at((x0 + x1) / 2, (z0 + z1) / 2)
        assert abs(mid - top) < 1e-9, f"column {(x0, z0)} drawn at {top}, floor_at says {mid}"
    # Walk each flight's middle line: every change of height is one riser.
    for x in ((STATION_PLATFORM_OUTER_X + LOWER_FLIGHT_X1) / 2, (UPPER_FLIGHT_X0 + STATION_PLATFORM_OUTER_X) / 2):
        previous = 0.0 if x > STATION_PLATFORM_OUTER_X else STATION_HEIGHT
        zs = [FLIGHTS_Z0 - 0.01 + i * 0.01 for i in range(int((LANDING_Z1 - FLIGHTS_Z0) / 0.01) + 2)]
        for z in zs:
            here = floor_at(x, z) if z >= FLIGHTS_Z0 else previous
            assert abs(here - previous) < 1e-9 or abs(abs(here - previous) - RISER) < 1e-9, (
                f"a step of {here - previous:.3f} m at x {x}, z {z:.2f}"
            )
            previous = here


def main() -> None:
    reset_scene()
    check_staircase()
    station = collection("station")
    booth = collection("booth")
    build_station(station)
    build_booth(booth)
    print("\ncruiser_station_build:")
    print(summarise())
    tris = total_triangles()
    print(f"  total {tris} triangles (budget {TRIANGLE_BUDGET})\n")
    assert tris <= TRIANGLE_BUDGET, f"{tris} triangles is over the {TRIANGLE_BUDGET} budget"
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
