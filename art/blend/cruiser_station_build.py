"""Builds the Sky Cruiser's station.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/cruiser_station_build.py

Jim, 16 December 2026: *"the sky cruiser should look like an actual roller
coaster start/end, modelled in blender. Currently it looks like a stall at a
faire. Eg, a raised platform with a staircase that goes back-and-forth to get
up to it … and a booth at the bottom."*

Writes ``art/blend/cruiser_station.blend``; ``cruiser_station_export.py``
writes the ``.glb`` from it.

One collection, ``station``, in the station's own frame (``cruiserStationDimensions.ts``):
  origin on the ground under the track's centre line where the cart stops,
  **+Z along the track towards the staircases**, **+X away from the track**,
  +Y up. Two raised platforms stand one each side of the track (Jim, 17 Dec
  2026: *"there should be two platforms - one on each side of the track for
  entry and exit"*), mirror images, so this builds one — the entry's — and
  the game draws it twice. A platform on four posts, open to the sky, and a
  switchback staircase off its end: a lower flight climbing +Z, a landing
  half way up, an upper flight climbing back −Z onto the platform. Railings
  round everything she could fall from. An arch over each staircase's foot
  (``cs-arch``), and the board on it (``cs-arch-board``) with ENTRANCE or
  EXIT (``cs-entrance-letters``, ``cs-exit-letters``) — built about the arch's
  own upright, which the game turns to face the camera.
  Then the SKYRIDE sign (the ride's name to a child — Jim, 18 Dec 2026:
  *"always call it Skyride"*), on the entry's outer railing only, and one leaf of the exit's one-way gate (``cs-gate``), which
  the game places twice across the head of the exit's stairs and swings.

No roof: Jim, 19 December 2026 — *"Take the blue roof off the sky ride
station, it obscures too much."* The posts stop under the deck, and the sign
that stood on the roof's eave hangs on the outer railing.

No ticket booth: Jim, 17 December 2026 — *"I don't think the sky cruiser
needs a separate tickets booth actually - just walking up the steps and onto
the platform should provide a 'ride it' option."* The ride is offered on the
deck itself (``Coaster.interactZones``).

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
    RIDE_LIFT_DOOR_HALF_WIDTH,
    RISER,
    SOFFIT_DROP,
    STATION_ARRIVAL_POST_Z,
    STATION_DECK_THICKNESS,
    STATION_HEIGHT,
    STATION_PLATFORM_HALF_LENGTH,
    STATION_PLATFORM_INNER_X,
    STATION_PLATFORM_OUTER_X,
    STATION_POST_INSET,
    STATION_POST_RADIUS,
    STATION_RAIL_HEIGHT,
    STATION_SIGN_BEAM_HEIGHT,
    STATION_SIGN_BEAM_Y,
    STATION_SIGN_BOARD_HEIGHT,
    STATION_SIGN_BOARD_WIDTH,
    STATION_SIGN_BOARD_Y,
    STATION_SIGN_POST_IN,
    STATION_SIGN_Z_IN,
    STATION_STAIR_TREAD,
    STATION_GATE_HEIGHT,
    STATION_GATE_LEAF,
    STATION_LIFT_X,
    UPPER_FLIGHT_X0,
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
#: How far past the lift's doorway either side the far railing stops: its
#: newels stand in front of the shaft's jambs, never in the doorway.
LIFT_GAP_MARGIN = 0.15
#: The platform's posts' tops: 5 cm under the deck's top, hidden in it.
POST_TOP = STATION_HEIGHT - 0.05
#: The SKYRIDE board's thickness.
SIGN_DEPTH = 0.12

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


def staircase():
    """**The staircase: two flights and the landing between them, one closed
    solid** (Jim, 17 Dec 2026: *"the bottom of stairs being step-shaped is
    wasteful - they can be smooth"*). Each flight is a slab: treads and risers
    on top, and under them one flat, sloped soffit ``SOFFIT_DROP`` under the
    line of the treads' noses — the lower flight's rising from under its foot
    (in the ground) to under the landing, the upper's from under the platform
    down to the landing. The landing is a block on the ground.

    Built face by face so that no face is pressed against another and no edge
    ends part-way along a neighbour's: each flight's outer side is one polygon
    with the landing's side, the landing's front shows only where no flight
    covers it, and every corner the faces share is a vertex of each. The upper
    flight's soffit comes down exactly onto the lower flight's top tread
    height at the landing (``STATION_SOFFIT_RISERS``), so the two flights meet
    along an edge, never across a face. ``cruiserStation.ts``'s
    ``stationSoffitAt`` is the same slope, from the same numbers."""
    R, t, drop = FLIGHT_RISERS, STATION_STAIR_TREAD, SOFFIT_DROP
    z0, z1, lz1 = FLIGHTS_Z0, FLIGHTS_Z1, LANDING_Z1
    ux0, mid, lx1 = UPPER_FLIGHT_X0, STATION_PLATFORM_OUTER_X, LOWER_FLIGHT_X1
    bottom = -BURY
    landing = R * RISER
    assert abs(z1 - (z0 + (R - 1) * t)) < 1e-9, "a flight is FLIGHT_RISERS - 1 treads"
    verts, faces = [], []

    def face(points):
        base = len(verts)
        verts.extend(g(x, y, z) for x, y, z in points)
        faces.append(tuple(range(base, base + len(points))))

    def across(xa, xb, a, b):
        """A face spanning x from ``xa`` to ``xb`` between two (z, y) points."""
        (za, ya), (zb, yb) = a, b
        face([(xa, ya, za), (xa, yb, zb), (xb, yb, zb), (xb, ya, za)])

    def side(x, profile):
        face([(x, y, z) for z, y in profile])

    # The lower flight: up +Z from its foot, treads at 1..R-1 risers.
    lower = [(z0, RISER)]
    for k in range(1, R - 1):
        lower += [(z0 + k * t, k * RISER), (z0 + k * t, (k + 1) * RISER)]
    lower.append((z1, (R - 1) * RISER))
    lower_soffit = ((z0, RISER - drop), (z1, landing - drop))
    across(mid, lx1, lower_soffit[0], lower[0])
    for a, b in zip(lower, lower[1:]):
        across(mid, lx1, a, b)
    across(mid, lx1, lower_soffit[1], lower_soffit[0])

    # The upper flight: down +Z from the platform, treads at R+1..2R-1 risers.
    upper = [(z0, (2 * R - 1) * RISER)]
    for k in range(1, R - 1):
        upper += [(z0 + k * t, (2 * R - k) * RISER), (z0 + k * t, (2 * R - k - 1) * RISER)]
    upper.append((z1, (R + 1) * RISER))
    upper_soffit = ((z0, 2 * R * RISER - drop), (z1, (R + 1) * RISER - drop))
    assert abs(upper_soffit[1][1] - lower[-1][1]) < 1e-9, "the upper flight's soffit meets the lower flight's top tread at the landing"
    across(ux0, mid, upper_soffit[0], upper[0])
    for a, b in zip(upper, upper[1:]):
        across(ux0, mid, a, b)
    across(ux0, mid, upper[-1], (z1, landing))
    across(ux0, mid, upper_soffit[1], upper_soffit[0])

    # Sides: where the two flights face each other (x = mid) each its own; the
    # outer sides one polygon each with the landing's side beyond.
    landing_side = [(z1, landing), (lz1, landing), (lz1, bottom), (z1, bottom)]
    side(mid, [lower_soffit[0], *lower, lower_soffit[1]])
    side(lx1, [lower_soffit[0], *lower, *landing_side, lower_soffit[1]])
    side(mid, [upper_soffit[0], *upper, (z1, landing), upper_soffit[1]])
    side(ux0, [upper_soffit[0], *upper, *landing_side, upper_soffit[1]])

    # The landing: its top (with a corner where the upper flight's last riser
    # ends), bottom and far end; and its front, only where no flight covers it —
    # under both soffits, and the riser up from the lower flight's top tread.
    face([(ux0, landing, z1), (ux0, landing, lz1), (lx1, landing, lz1), (lx1, landing, z1), (mid, landing, z1)])
    face([(ux0, bottom, z1), (lx1, bottom, z1), (lx1, bottom, lz1), (ux0, bottom, lz1)])
    face([(ux0, bottom, lz1), (lx1, bottom, lz1), (lx1, landing, lz1), (ux0, landing, lz1)])
    face([(x, y, z1) for x, y in (
        (ux0, bottom), (lx1, bottom), (lx1, lower_soffit[1][1]), (mid, lower_soffit[1][1]),
        (mid, upper_soffit[1][1]), (ux0, upper_soffit[1][1]),
    )])
    face([(x, y, z1) for x, y in ((mid, lower[-1][1]), (lx1, lower[-1][1]), (lx1, landing), (mid, landing))])
    return verts, faces, lower, upper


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
    """The middle of the flight's tread under ``z`` (``staircase``' risers);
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
    """**One side of the station** — the entry's, on +X — and the sign and the
    gate leaf. The two platforms are mirror images across the track (Jim, 17
    Dec 2026: *"there should be two platforms - one on each side of the track
    for entry and exit"*), so the game draws this side twice, the exit
    mirrored (``src/art/models/cruiserStation.ts``): one authored shape, half
    the bytes, and no way for the sides to drift apart."""
    deck = Part("cs-deck")
    stairs = Part("cs-stairs")
    posts = Part("cs-posts")
    railings = Part("cs-railings")
    balls = Part("cs-finials")
    build_side(deck, stairs, posts, railings, balls)
    deck.emit(coll)
    stairs.emit(coll, smooth=False)
    posts.emit(coll, smooth=False)
    railings.emit(coll, smooth=False)
    balls.emit(coll)
    build_sign(coll)
    build_arch(coll)
    build_gate(coll)


def build_side(deck, stairs, posts, railings, balls) -> None:
    """One platform, its staircase, posts and railings, on +X."""
    inner, outer, half = STATION_PLATFORM_INNER_X, STATION_PLATFORM_OUTER_X, STATION_PLATFORM_HALF_LENGTH
    top = STATION_HEIGHT

    # --- the platform: its top exactly the boarding height; it runs a few
    # centimetres over the top step, which is that step's riser up to it, and
    # stops a hair short of the flights' dividing line so no face of the deck
    # and the staircase share a plane.
    deck.at(*flat_top_box(outer - 0.02 - inner, 2 * half + 0.08, STATION_DECK_THICKNESS, 0.04),
            x=(inner + outer - 0.02) / 2, y=-(0.04), z=top - STATION_DECK_THICKNESS / 2)

    # --- the staircase, one solid
    stairs.add(*staircase()[:2])

    # --- posts: the platform's four, from the ground up into the deck, their
    # tops hidden in it. Nothing stands over the deck (no roof since Jim, 19
    # Dec 2026: "it obscures too much").
    for px, pz in station_posts():
        posts.add(*tube(STATION_POST_RADIUS, POST_TOP + BURY, sides=8, z0=-BURY), Matrix.Translation(g(px, 0.0, pz)))

    # --- railings, and a ball on every newel
    rails = Railings(railings)
    y = top
    i_x, o_x = inner + RAIL_IN, outer - RAIL_IN - 0.02
    near, far = half - RAIL_IN, -half + RAIL_IN
    u_x = UPPER_FLIGHT_X0 + RAIL_IN
    # Platform: the far end, the outer edge, the whole track side, and the
    # near end beside the stairs' head. The track side is closed: riders hop
    # over it into a car (a cartoon hop), and an opening there was a 3 m drop
    # onto the track whenever the car was out. On the exit, the gate stands
    # across the head of the stairs (`build_gate`). The far end opens in the
    # middle onto the lift's top door (`STATION_LIFT` in cruiserStation.ts).
    gap0 = STATION_LIFT_X - RIDE_LIFT_DOOR_HALF_WIDTH - LIFT_GAP_MARGIN
    gap1 = STATION_LIFT_X + RIDE_LIFT_DOOR_HALF_WIDTH + LIFT_GAP_MARGIN
    assert i_x < gap0 and gap1 < o_x, "the lift's doorway runs past the platform's far end"
    rails.run((i_x, far), (gap0, far), y, y)
    rails.run((gap1, far), (o_x, far), y, y)
    rails.run((o_x, far), (o_x, near), y, y)
    rails.run((i_x, far), (i_x, near), y, y)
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

    seen = set()
    for x, fy, z in finials:
        key = (round(x, 2), round(fy, 2), round(z, 2))
        if key in seen:
            continue
        seen.add(key)
        balls.add(*rounded_box(0.17, 0.17, 0.17, 0.06, 1), Matrix.Translation(g(x, fy + 0.06, z)))


def build_sign(coll) -> None:
    """SKYRIDE on a board hung on the entry's outer railing, facing out — below
    the handrail, so it hides nothing on the deck a railing does not. Its
    inner half is through the railing (its face on the railing's centre line,
    clear of every rail's and post's face by more than ``check:coplanar``'s
    1 cm band), and its foot is sunk into the deck's edge: it hangs on both."""
    half = STATION_PLATFORM_HALF_LENGTH
    railing = STATION_PLATFORM_OUTER_X - RAIL_IN - 0.02
    sign_x = railing + SIGN_DEPTH / 2
    sign_y0, sign_y1 = STATION_HEIGHT - 0.25, STATION_HEIGHT + 0.85
    assert sign_y1 < STATION_HEIGHT + STATION_RAIL_HEIGHT - RAIL_BAR, "the sign stands under the handrail"
    sign_half_z = half - 0.3
    sign = Part("cs-sign")
    sign.add(*gbox(sign_x - SIGN_DEPTH / 2, sign_x + SIGN_DEPTH / 2, sign_y0, sign_y1, -sign_half_z, sign_half_z))
    sign.emit(coll, smooth=False)
    letters = Part("cs-letters")
    verts, faces, (width, height) = text_mesh("SKYRIDE", 0.85, 0.06)
    scale = min(1.0, (2 * sign_half_z - 0.4) / width, (sign_y1 - sign_y0 - 0.2) / height)
    # Facing −Y (the game's +Z) out of text_mesh; a quarter turn about Blender's
    # Z faces it along +X — out from the track — reading towards the game's −Z,
    # which is left to right for someone looking at it from outside.
    turn = Matrix.Translation((sign_x + SIGN_DEPTH / 2 + 0.025, 0.0, (sign_y0 + sign_y1) / 2)) @ Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Scale(scale, 4)
    letters.add(verts, faces, turn)
    letters.emit(coll, smooth=False)


#: The ENTRANCE/EXIT arch: square posts thicker than the beam they carry, so
#: no face of one shares a plane with the other's (2 cm, past
#: ``check:coplanar``'s 1 cm band), and how far the beam runs past them.
ARCH_POST = 0.16
ARCH_BEAM_DEPTH = 0.12
ARCH_BEAM_OVERHANG = 0.12
#: The board's thickness, and the round stub it stands on (eight-sided, so no
#: face of it is ever parallel to the beam's or the board's, however turned).
ARCH_BOARD_DEPTH = 0.1
ARCH_STUB_RADIUS = 0.05
#: How far a member stands sunk into the one it meets.
ARCH_SUNK = 0.02
#: The words: their depth, and how far they stand proud of the board's face
#: (the rest is sunk into it). Drawn only, as the SKYRIDE sign's are; 2.5 cm is
#: all she could press into.
ARCH_LETTER_DEPTH = 0.04
ARCH_LETTER_PROUD = 0.025
#: The words' margin inside the board, all round.
ARCH_LETTER_MARGIN = 0.08
#: Each side's arch's words — the entry's ENTRANCE, the exit's EXIT.
ARCH_WORDS = (("cs-entrance-letters", "ENTRANCE"), ("cs-exit-letters", "EXIT"))


def arch_extent():
    """``cruiserStation.ts``'s ``STATION_SIGN_ARCH``, unsigned: the posts'
    middles across the lower flight, its middle, and where along the track
    the arch stands — the same rule, from the same numbers."""
    x0 = STATION_PLATFORM_OUTER_X + STATION_SIGN_POST_IN
    x1 = LOWER_FLIGHT_X1 - STATION_SIGN_POST_IN
    return x0, x1, (STATION_PLATFORM_OUTER_X + LOWER_FLIGHT_X1) / 2, FLIGHTS_Z0 + STATION_SIGN_Z_IN


def build_arch(coll) -> None:
    """**ENTRANCE and EXIT, over the foot of each staircase** (Jim, 18 Dec
    2026: *"needs to be more obvious one is an exit/entrance. Add signs there
    too"*).

    ``cs-arch``, in the station's frame over the entry's flight (the game
    draws it on both sides, mirrored, which a plain arch survives): two posts
    on the lower flight's first tread and a beam across them.

    ``cs-arch-board`` and the two words, about the arch's own upright — x and
    z about its middle, heights the station's: a board on a stub standing on
    the beam, facing +Z with its word reading along +X. The game stands one on
    each side's beam and turns it, as every sign in the park is turned, to face
    the one camera: the station stands at any yaw, and a board fixed across the
    flight would be read edge-on, or from behind, on half the parks."""
    x0, x1, mid, z = arch_extent()
    h, d = ARCH_POST / 2, ARCH_BEAM_DEPTH / 2
    beam0, beam1 = STATION_SIGN_BEAM_Y, STATION_SIGN_BEAM_Y + STATION_SIGN_BEAM_HEIGHT
    arch = Part("cs-arch")
    for x in (x0, x1):
        foot = floor_at(x, z)
        assert abs(foot - RISER) < 1e-6, f"the arch's post at x {x} stands on {foot}, not the first tread"
        arch.add(*gbox(x - h, x + h, foot - 0.03, beam1 + 0.04, z - h, z + h))
    arch.add(*gbox(x0 - h - ARCH_BEAM_OVERHANG, x1 + h + ARCH_BEAM_OVERHANG, beam0, beam1, z - d, z + d))
    arch.emit(coll, smooth=False)

    w, b = STATION_SIGN_BOARD_WIDTH / 2, ARCH_BOARD_DEPTH / 2
    y0, y1 = STATION_SIGN_BOARD_Y, STATION_SIGN_BOARD_Y + STATION_SIGN_BOARD_HEIGHT
    assert y0 > beam1, "the board stands on its stub, over the beam"
    board = Part("cs-arch-board")
    board.add(*gbox(-w, w, y0, y1, -b, b))
    stub_from = beam1 - ARCH_SUNK
    board.add(*tube(ARCH_STUB_RADIUS, y0 + ARCH_SUNK - stub_from, sides=8, z0=stub_from), Matrix.Translation(g(0.0, 0.0, 0.0)))
    board.emit(coll, smooth=False)

    # One size for both words, the larger that fits both on the board.
    room_w = 2 * w - 2 * ARCH_LETTER_MARGIN
    room_h = (y1 - y0) - 2 * ARCH_LETTER_MARGIN
    meshes = [(name, *text_mesh(body, 1.0, ARCH_LETTER_DEPTH)) for name, body in ARCH_WORDS]
    scale = min(min(room_w / tw, room_h / th) for _, _, _, (tw, th) in meshes)
    # Facing −Y (the game's +Z) out of text_mesh, reading along +X: the board's
    # own way round. Scaled across and up only, so the words keep their depth.
    front = b + ARCH_LETTER_PROUD - ARCH_LETTER_DEPTH / 2
    place = Matrix.Translation(g(0.0, (y0 + y1) / 2, front)) @ Matrix.Diagonal((scale, 1.0, scale, 1.0))
    for name, verts, faces, _ in meshes:
        letters = Part(name)
        letters.add(verts, faces, place)
        letters.emit(coll, smooth=False)


#: The gate leaf's frame: stiles and rails, and bars between them.
GATE_STILE = 0.08
GATE_RAIL = 0.07
GATE_DEPTH = 0.06
GATE_FOOT = 0.06
GATE_BARS = 4


def build_gate(coll) -> None:
    """**One leaf of the exit's one-way gate**, about its hinge: the leaf runs
    along +X from the hinge (x 0) to its tip (``STATION_GATE_LEAF``), stands
    from just over the deck to ``STATION_GATE_HEIGHT``, and is
    ``GATE_DEPTH`` thick. The game places one at each hinge
    (``cruiserStation.ts``'s ``STATION_GATE_HINGES``) and swings it — so this
    node alone leaves Blender about its own origin, the hinge, and the
    export allows it nothing but that."""
    length, height, d = STATION_GATE_LEAF, STATION_GATE_HEIGHT, GATE_DEPTH / 2
    leaf = Part("cs-gate")
    # Stiles at the hinge and the tip, rails top and bottom, bars between —
    # a stile's faces stand clear of a rail's by being thicker (ART_DIRECTION §7).
    leaf.add(*gbox(0.0, GATE_STILE, GATE_FOOT, height, -d, d))
    leaf.add(*gbox(length - GATE_STILE, length, GATE_FOOT, height, -d, d))
    for y0, y1 in ((GATE_FOOT + 0.08, GATE_FOOT + 0.08 + GATE_RAIL), (height - 0.1 - GATE_RAIL, height - 0.1)):
        leaf.add(*gbox(GATE_STILE - 0.01, length - GATE_STILE + 0.01, y0, y1, -d * 0.7, d * 0.7))
    inner = length - 2 * GATE_STILE
    for i in range(1, GATE_BARS + 1):
        x = GATE_STILE + inner * i / (GATE_BARS + 1)
        leaf.add(*gbox(x - 0.02, x + 0.02, GATE_FOOT + 0.08 + GATE_RAIL - 0.01, height - 0.1 - GATE_RAIL + 0.01, -d * 0.5, d * 0.5))
    leaf.emit(coll, smooth=False)


def station_posts():
    """``cruiserStation.ts``'s ``STATION_POSTS``, one side's, unsigned: the
    platform's corners, inset, and at the stairs' end any that would stand
    where the upper flight meets it pulled back along the edge — the same
    rule, from the same numbers."""
    inner = STATION_PLATFORM_INNER_X + STATION_POST_INSET
    outer = STATION_PLATFORM_OUTER_X - STATION_POST_INSET
    corner = STATION_PLATFORM_HALF_LENGTH - STATION_POST_INSET

    def in_the_way(a: float) -> bool:
        return a > UPPER_FLIGHT_X0 - STATION_POST_RADIUS

    return [
        (inner, -corner),
        (outer, -corner),
        (inner, STATION_ARRIVAL_POST_Z if in_the_way(inner) else corner),
        (outer, STATION_ARRIVAL_POST_Z if in_the_way(outer) else corner),
    ]


# =============================================================================
# Assertions
# =============================================================================


def check_staircase() -> None:
    """Every tread drawn is ``floor_at`` there, and every riser the child
    climbs is one ``RISER`` — the staircase the game walks is the one drawn."""
    _, _, lower, upper = staircase()
    for x, profile in (((STATION_PLATFORM_OUTER_X + LOWER_FLIGHT_X1) / 2, lower), ((UPPER_FLIGHT_X0 + STATION_PLATFORM_OUTER_X) / 2, upper)):
        for (za, ya), (zb, yb) in zip(profile, profile[1:]):
            if abs(ya - yb) < 1e-12:
                here = floor_at(x, (za + zb) / 2)
                assert abs(here - ya) < 1e-9, f"tread at x {x}, z {za:.2f}..{zb:.2f} drawn at {ya}, floor_at says {here}"
            else:
                assert abs(za - zb) < 1e-12 and abs(abs(yb - ya) - RISER) < 1e-9, f"a riser of {yb - ya:.3f} m at x {x}, z {za:.2f}"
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


def check_closed(name: str) -> None:
    """The node is one closed surface: every edge between exactly two faces —
    no hole, no face pressed on another, no edge ending part-way along one."""
    import bmesh

    obj = bpy.data.objects[name]
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    open_edges = [edge for edge in bm.edges if len(edge.link_faces) != 2]
    bm.free()
    assert not open_edges, f"{name}: {len(open_edges)} edge(s) not between exactly two faces"


def main() -> None:
    reset_scene()
    check_staircase()
    station = collection("station")
    build_station(station)
    check_closed("cs-stairs")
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
