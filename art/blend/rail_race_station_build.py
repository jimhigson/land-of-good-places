"""Builds the Rail Race station and saves ``art/blend/railRaceStation.blend``.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/rail_race_station_build.py

Jim, 16 Dec 2026: *"like the sky cruiser, the rail race needs a platform and
stairs leading up to it (over the park wall) modelled in blender, probably with
50% or 100% more stairs this time, and with the entrance stall at the bottom of
the stairs."*

A tower of back-and-forth flights — five of them, ten risers each, fifty steps —
a bridge from its top landing to the park's edge line, and from there a platform
out over the boundary wall right up to the ride's innermost track (Jim, 17 Dec
2026: *"the stairs need to lead to a platform that actually joins onto the track
with no gap, like the sky ride"*).

The bridge and the platform are nodes of their own, because the game fits them
to the track on each park: the platform stretched out to the track and lifted
level with its rails, the bridge ramping from the top landing to meet it
(``src/world/railRace/station.ts``'s ``railRaceStationPier``). Here they are
drawn level, at the nominal reach.

## What this file owns, and what it asks for

Every dimension is read from ``src/world/railRace/stationDimensions.ts`` with
:func:`blendkit.ts_const`, never typed here (CLAUDE.md: "every script reads
shared constants from one owner"). ``TALLEST_CHILD_HEIGHT`` is read from the
kid model, and the headroom over every flight is asserted against it on every
run. The game measures the plan of the shipped mesh for the plot it solves
(``src/art/models/railRaceStation.ts``), so nothing here is restated there.

**Shape only.** No colour, no material, no texture in the ``.glb``:
``railRaceStation.ts`` owns the colour table, as ``gateArch.ts`` does.

## Conventions (ART_DIRECTION §7)

* 1 Blender unit = 1 metre.
* **Blender −Y is the game's +Z**, which here is *into the park*: the stairs'
  open face, where she walks in. The bridge leaves along the game's −Z.
* Origin on the ground at the middle of the tower. Every node is authored in
  that one frame, at an identity transform.
* Where parts meet they interpenetrate rather than share a face.

The geometry below is written in the **game's** frame (x, up, into-the-park)
and turned into Blender's by :func:`G` in one place.
"""

import math
import os
import sys
import traceback

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import (  # noqa: E402
    REPO,
    Part,
    box,
    collection,
    icosphere,
    reset_scene,
    summarise,
    total_triangles,
    ts_const,
)

BLEND = os.path.join(REPO, "art", "blend", "railRaceStation.blend")
DIMS = "src/world/railRace/stationDimensions.ts"

# ---------------------------------------------------------------- the game's
FLIGHTS = int(ts_const(DIMS, "STATION_FLIGHT_COUNT"))
RISERS = int(ts_const(DIMS, "STATION_RISERS_PER_FLIGHT"))
RISER = ts_const(DIMS, "STATION_RISER")
TREAD = ts_const(DIMS, "STATION_TREAD")
LANE = ts_const(DIMS, "STATION_LANE_WIDTH")
LANDING = ts_const(DIMS, "STATION_LANDING_DEPTH")
SLAB = ts_const(DIMS, "STATION_SLAB")
RAIL_H = ts_const(DIMS, "STATION_RAIL_HEIGHT")
BRIDGE_W = ts_const(DIMS, "STATION_BRIDGE_WIDTH")
PLATFORM_W = ts_const(DIMS, "STATION_PLATFORM_WIDTH")
EDGE_REACH = ts_const(DIMS, "STATION_EDGE_REACH")
TRACK_REACH = ts_const(DIMS, "STATION_TRACK_REACH")
TALLEST_CHILD = ts_const("src/art/models/kid.ts", "TALLEST_CHILD_HEIGHT")
#: The lift beside the top landing: where along the tower its top door opens,
#: and that doorway's half width (``src/world/lift/rideLiftDimensions.ts``).
LIFT_ALONG = ts_const(DIMS, "STATION_LIFT_ALONG")
LIFT_DOOR_HALF = ts_const("src/world/lift/rideLiftDimensions.ts", "RIDE_LIFT_DOOR_HALF_WIDTH")
#: How far past the doorway either side the landing's side railing stops.
LIFT_GAP_MARGIN = 0.15

assert FLIGHTS % 2 == 1, "an odd number of flights ends on the back landing, where the bridge leaves"

# ------------------------------------------------------------- derived here
#: One flight's rise, and the height of the top landing.
FLIGHT_RISE = RISERS * RISER
TOP = FLIGHTS * FLIGHT_RISE
#: The run of one flight: every riser but the last lands on a tread.
RUN = (RISERS - 1) * TREAD
#: The tower, front to back: a landing, the run, a landing.
DEPTH = 2 * LANDING + RUN
HALF_D = DEPTH / 2
#: Where the run meets the front landing, and the back one.
Z_FRONT_RUN = HALF_D - LANDING
Z_BACK_RUN = -HALF_D + LANDING
#: The two lanes either side of a thin gap down the middle.
GAP = 0.05
LANE_IN = GAP
LANE_OUT = GAP + LANE

# -------------------------------------------------------------- look numbers
#: How thick a hanging flight is at its thinnest: from each throat (where a
#: tread meets the riser above it) straight down to the soffit, the one flat
#: sloped underside the flight has (Jim, 17 Dec 2026: "the bottom of stairs
#: being step-shaped is wasteful - they can be smooth").
STEP_UNDER = 0.18
#: Below the grass: footings, so uneven lawn never shows daylight under a step.
FOOTING = -0.5
#: The tower's posts, square. Each laps the deck it stands at by this much:
#: 4 cm over the lanes' outer edges, and 4 cm proud of the landings' ends —
#: never flush with either, because a post face in the plane of a deck face is
#: two faces in one plane, which flicker (``check:coplanar``).
POST = 0.22
POST_LAP = 0.04
POST_X = LANE_OUT + POST / 2 - POST_LAP
CORNER_Z = HALF_D - POST / 2 + POST_LAP
#: Railings: square stock, and the gap from a walking edge to a rail's middle.
RAIL = 0.11
RAIL_IN = 0.07
#: The posts' tops: a bar's thickness above the top rail's middle, so a rail
#: upright ending in that rail never ends in the plane of a post's top.
POST_TOP = TOP + RAIL_H + RAIL
#: Balls on the tall posts — the boundary wall's own fairground touch.
FINIAL_R = 0.2
#: The platform's legs stand in the boundary wall, down past its footing:
#: wholly under the platform, up to its underside and no further, and set back
#: from the edge line (``LEG_SET``) — so a leg's faces, and the ink outlines
#: drawn a couple of centimetres outside them, share no plane with the decks'
#: ends there, however the park ramps the bridge and stretches the platform
#: out from that line to meet the ride.
LEG = 0.3
LEG_FOOT = -1.5
LEG_SET = 0.1
LEG_Z = -EDGE_REACH - LEG_SET - LEG / 2
#: The braces from the legs out under the platform: square stock, leaving the
#: leg this far under the deck, and meeting the deck this far short of its end.
BRACE = 0.18
BRACE_DROP = 2.6
BRACE_END = 0.35
#: The platform's far end, where it meets the track.
PLATFORM_END = -(EDGE_REACH + TRACK_REACH)


def G(x, y, z):
    """The game's (x, up, into-the-park) as Blender's (x, −into-the-park, up)."""
    return Vector((x, -z, y))


def cuboid(part, x0, x1, y0, y1, z0, z1):
    """An axis-aligned block, given in the game's frame."""
    verts, faces = box(x1 - x0, z1 - z0, y1 - y0)
    centre = G((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    part.at(verts, faces, centre.x, centre.y, centre.z)


def bar(part, a, b, half=RAIL / 2):
    """A square bar from game point ``a`` to ``b``."""
    pa, pb = G(*a), G(*b)
    axis = (pb - pa).normalized()
    side = axis.cross(Vector((0.0, 0.0, 1.0)))
    if side.length < 1e-6:
        side = Vector((1.0, 0.0, 0.0))
    side.normalize()
    up = side.cross(axis).normalized()
    corners = []
    for end in (pa, pb):
        for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            corners.append(tuple(end + side * su * half + up * sv * half))
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    part.add(corners, faces)


def lane_of(flight):
    """Flight 1 (and every odd one) climbs lane +X towards the back; the even ones lane −X towards the front."""
    return (LANE_IN, LANE_OUT, -1.0) if flight % 2 == 1 else (-LANE_OUT, -LANE_IN, 1.0)


def tread_span(flight, i):
    """The z-range of the ``i``-th tread (1-based) of a flight, and its top."""
    _, _, going = lane_of(flight)
    base = (flight - 1) * FLIGHT_RISE
    top = base + i * RISER
    if going < 0:
        z1 = Z_FRONT_RUN - (i - 1) * TREAD
        return z1 - TREAD, z1, top
    z0 = Z_BACK_RUN + (i - 1) * TREAD
    return z0, z0 + TREAD, top


def soffit_at(flight, along):
    """The underside of a hanging flight, ``along`` metres up its run from its first riser: STEP_UNDER under every throat."""
    return (flight - 1) * FLIGHT_RISE + along * RISER / TREAD - STEP_UNDER


def flight_profile(flight):
    """A flight's side, as (along its run from the first riser, height): the treads stepped on top; under them the
    ground for the two flights that stand on it, and for the rest one flat sloped soffit."""
    base = (flight - 1) * FLIGHT_RISE
    run = (RISERS - 1) * TREAD
    top = []
    for i in range(1, RISERS):
        y = base + i * RISER
        top += [((i - 1) * TREAD, y), (i * TREAD, y)]
    if flight <= 2:
        return top + [(run, FOOTING), (0.0, FOOTING)]
    return top + [(run, soffit_at(flight, run)), (0.0, soffit_at(flight, 0.0))]


def floor_at(flight, z):
    """The nosing line a flight's rail follows: its landing at one end, the next at the other."""
    _, _, going = lane_of(flight)
    base = (flight - 1) * FLIGHT_RISE
    t = (Z_FRONT_RUN - z) / RUN if going < 0 else (z - Z_BACK_RUN) / RUN
    return base + max(0.0, min(1.0, t)) * FLIGHT_RISE


# ---------------------------------------------------------------- the build


def build_steps(coll):
    """Every surface she walks on in the tower: each flight's treads, and each landing, a node apiece.

    A node apiece because the game treats them apart: a flight is solid to her
    as one smooth ramp over its noses, a landing as drawn
    (``src/physics/stairRamp.ts``); and the level she stands on never fades
    out of the camera's way while the ones above her do
    (``src/world/railRace/station.ts``'s ``railRaceStationCarries``).
    """
    for flight in range(1, FLIGHTS + 1):
        # One solid a flight: its side profile (``flight_profile``) carried
        # across the lane. The first two stand on the ground — the lowest
        # stretch of each lane is solid, so there is no low gap under a flight
        # to crawl into; the rest hang, with a smooth soffit under them.
        part = Part(f"rail-race-station-flight-{flight}")
        x0, x1, going = lane_of(flight)
        start = Z_FRONT_RUN if going < 0 else Z_BACK_RUN
        profile = flight_profile(flight)
        n = len(profile)
        verts = [tuple(G(x, y, start + going * along)) for x in (x0, x1) for along, y in profile]
        faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
        faces += [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
        part.add(verts, faces)
        part.emit(coll, smooth=False)
    for level in range(1, FLIGHTS + 1):
        part = Part(f"rail-race-station-landing-{level}")
        y = level * FLIGHT_RISE
        back = level % 2 == 1
        z0, z1 = (-HALF_D, Z_BACK_RUN) if back else (Z_FRONT_RUN, HALF_D)
        # The first landing is solid to the ground for the same reason as the
        # first flights: under it there is no room to stand, so there is no room.
        bottom = FOOTING if level == 1 else y - SLAB
        cuboid(part, -LANE_OUT, LANE_OUT, bottom, y, z0, z1)
        part.emit(coll, smooth=False)


def build_bridge(coll):
    """The bridge's deck, from the top landing's back edge to the edge line."""
    part = Part("rail-race-station-bridge")
    # Abutting the landing and the platform rather than overlapping either: a
    # deck laid over a deck is two top faces in one plane, which flicker.
    cuboid(part, -BRIDGE_W / 2, BRIDGE_W / 2, TOP - SLAB, TOP, -EDGE_REACH, -HALF_D)
    return part.emit(coll, smooth=False)


def build_platform(coll):
    """The platform's deck, from the edge line out over the wall to the track."""
    part = Part("rail-race-station-platform")
    cuboid(part, -PLATFORM_W / 2, PLATFORM_W / 2, TOP - SLAB, TOP, PLATFORM_END, -EDGE_REACH)
    return part.emit(coll, smooth=False)


def build_platform_legs(coll):
    """The platform's two legs, standing in the boundary wall, and a brace from each out under it."""
    part = Part("rail-race-station-platform-legs")
    x = BRIDGE_W / 2 - LEG / 2
    for side in (-1, 1):
        cuboid(part, side * x - LEG / 2, side * x + LEG / 2, LEG_FOOT, TOP - SLAB, LEG_Z - LEG / 2, LEG_Z + LEG / 2)
        bar(
            part,
            (side * x, TOP - SLAB - BRACE_DROP, LEG_Z - LEG / 2 + 0.02),
            (side * x, TOP - SLAB + 0.02, PLATFORM_END + BRACE_END),
            BRACE / 2,
        )
    return part.emit(coll, smooth=False)


def build_posts(coll):
    """The tower's posts."""
    part = Part("rail-race-station-posts")
    for z in (CORNER_Z, Z_FRONT_RUN, Z_BACK_RUN, -CORNER_Z):
        for x in (-POST_X, POST_X):
            cuboid(part, x - POST / 2, x + POST / 2, FOOTING, POST_TOP, z - POST / 2, z + POST / 2)
    # Down the middle, where the flights meet the landings.
    for z in (Z_FRONT_RUN, Z_BACK_RUN):
        cuboid(part, -POST / 2, POST / 2, FOOTING, POST_TOP, z - POST / 2, z + POST / 2)
    return part.emit(coll, smooth=False)


#: How far an upright reaches down into the floor it stands on, so its foot
#: never shows a seam. Zero where it stands at a deck's end against another
#: deck: dipped, its face would lie in (or an outline's width from) the plane
#: of that deck's end, which flickers (``check:coplanar``).
DIP = 0.05


def rail_run(part, x, za, ya, zb, yb, posts, ends=(True, True), dip=DIP):
    """A railing along x = const from (za, ya) to (zb, yb) — floor heights — with ``posts`` uprights.

    ``ends`` says whether the uprights at each end are drawn: not where another
    railing's upright already stands, because two uprights in one place are
    faces in one plane in two nodes, which flicker (``check:coplanar``).
    """
    bar(part, (x, ya + RAIL_H, za), (x, yb + RAIL_H, zb))
    bar(part, (x, ya + RAIL_H / 2, za), (x, yb + RAIL_H / 2, zb))
    for k in range(posts):
        if (k == 0 and not ends[0]) or (k == posts - 1 and not ends[1]):
            continue
        t = k / (posts - 1)
        z = za + (zb - za) * t
        y = ya + (yb - ya) * t
        bar(part, (x, y - dip, z), (x, y + RAIL_H, z))


def rail_across(part, z, xa, xb, y, posts, ends=(True, True), dip=DIP):
    """A level railing along z = const from x = ``xa`` to ``xb``, at floor height ``y``; ``ends`` as for :func:`rail_run`."""
    bar(part, (xa, y + RAIL_H, z), (xb, y + RAIL_H, z))
    bar(part, (xa, y + RAIL_H / 2, z), (xb, y + RAIL_H / 2, z))
    for k in range(posts):
        if (k == 0 and not ends[0]) or (k == posts - 1 and not ends[1]):
            continue
        x = xa + (xb - xa) * k / (posts - 1)
        bar(part, (x, y - dip, z), (x, y + RAIL_H, z))


def build_railings(coll):
    """Rails both sides of every flight, and round every landing's open edges: a node a level (its flight and the landing it climbs to)."""
    parts = {level: Part(f"rail-race-station-railings-{level}") for level in range(1, FLIGHTS + 1)}
    for flight in range(1, FLIGHTS + 1):
        part = parts[flight]
        x0, x1, going = lane_of(flight)
        za, zb = (Z_FRONT_RUN, Z_BACK_RUN) if going < 0 else (Z_BACK_RUN, Z_FRONT_RUN)
        for x in (x0 + RAIL_IN, x1 - RAIL_IN):
            rail_run(part, x, za, floor_at(flight, za), zb, floor_at(flight, zb), 4)
    edge = LANE_OUT - RAIL_IN
    for level in range(1, FLIGHTS + 1):
        part = parts[level]
        y = level * FLIGHT_RISE
        back = level % 2 == 1
        if back:
            outer, inner = -HALF_D + RAIL_IN, Z_BACK_RUN
        else:
            outer, inner = HALF_D - RAIL_IN, Z_FRONT_RUN
        # The side rails stop against the upright the flights put where the
        # run meets the landing (one arriving, the next leaving), rather than
        # standing a second upright in the same place in another node.
        stop = inner + (RAIL / 2 if outer > inner else -RAIL / 2)
        for x in (-edge, edge):
            if level == FLIGHTS and x > 0:
                # The first flight's side of the top landing opens onto the
                # lift's top door (``STATION_LIFT_ALONG``): two runs either
                # side of the doorway, each ending in an upright of its own.
                gap0, gap1 = LIFT_ALONG - LIFT_DOOR_HALF - LIFT_GAP_MARGIN, LIFT_ALONG + LIFT_DOOR_HALF + LIFT_GAP_MARGIN
                assert outer < gap0 and gap1 < stop, "the lift's doorway runs past the top landing"
                rail_run(part, x, outer, y, gap0, y, 2)
                rail_run(part, x, gap1, y, stop, y, 2, ends=(True, False))
                continue
            rail_run(part, x, outer, y, stop, y, 3, ends=(True, False))
        if level == FLIGHTS:
            # The top landing: open only where the bridge leaves, and over the
            # last flight down in the other lane, a drop she must not walk off —
            # that rail runs into the middle post, which is its upright there.
            # It stands centred on the posts' back faces, not RAIL_IN back from
            # the edge: there its corner upright stood 15 mm proud of the corner
            # post's back face, and the two outlines 7 mm apart (``check:coplanar``).
            # Centred, every face of it is half a rail clear of every post face.
            rail_across(part, outer, -edge, -BRIDGE_W / 2 + RAIL_IN, y, 2, dip=0.0)
            rail_across(part, outer, BRIDGE_W / 2 - RAIL_IN, edge, y, 2, dip=0.0)
            rail_across(part, inner - POST / 2, -edge, -POST / 2, y, 3, ends=(True, False))
        else:
            rail_across(part, outer, -edge, edge, y, 5)
    for part in parts.values():
        part.emit(coll, smooth=False)


def build_bridge_railings(coll):
    """The bridge's two sides."""
    part = Part("rail-race-station-bridge-railings")
    bx = BRIDGE_W / 2 - RAIL_IN
    # From the face of the top landing's end upright to the face of the
    # platform's: both stand in this rail's line already, so it runs between
    # them rather than doubling them with uprights of its own.
    start = -HALF_D + RAIL_IN - RAIL / 2
    end = -EDGE_REACH
    for x in (-bx, bx):
        rail_run(part, x, start, TOP, end, TOP, 4, ends=(False, False))
    return part.emit(coll, smooth=False)


def build_platform_railings(coll):
    """The platform's two long sides, and the short returns to the bridge's; open at the track."""
    part = Part("rail-race-station-platform-railings")
    bx = BRIDGE_W / 2 - RAIL_IN
    px = PLATFORM_W / 2 - RAIL_IN
    # The returns stand with their face on the edge line, where the bridge's
    # rails stop against them: the one line the park's fit never moves, as it
    # stretches the platform out from it and ramps the bridge up to it. They
    # stand on the deck rather than dipping into it, beside its end face.
    back = -EDGE_REACH - RAIL / 2
    for side in (-1, 1):
        rail_across(part, back, side * bx, side * px, TOP, 2, dip=0.0)
        rail_run(part, side * px, back, TOP, PLATFORM_END + RAIL_IN, TOP, 4, ends=(False, True))
    return part.emit(coll, smooth=False)


def build_finials(coll):
    """A ball on each of the tower's four corner posts."""
    part = Part("rail-race-station-finials")
    verts, faces = icosphere(FINIAL_R, 2)
    for z in (CORNER_Z, -CORNER_Z):
        for x in (-POST_X, POST_X):
            c = G(x, POST_TOP + FINIAL_R * 0.7, z)
            part.at(verts, faces, c.x, c.y, c.z)
    return part.emit(coll, smooth=True)


# ------------------------------------------------------------- the asserts


def measured():
    out = {}
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        lo = Vector((1e9, 1e9, 1e9))
        hi = Vector((-1e9, -1e9, -1e9))
        for v in obj.data.vertices:
            p = obj.matrix_world @ v.co
            lo = Vector((min(lo[i], p[i]) for i in range(3)))
            hi = Vector((max(hi[i], p[i]) for i in range(3)))
        out[obj.name] = (lo, hi)
    return out


def check_headroom():
    """Over every tread, the next thing above in the same lane clears the tallest child in the tallest hat."""
    worst = 1e9
    for flight in range(1, FLIGHTS - 1):
        for i in range(1, RISERS):
            _, _, top = tread_span(flight, i)
            # The flight two up runs over this one the same way; its soffit is
            # lowest over a tread at the tread's foot.
            worst = min(worst, soffit_at(flight + 2, (i - 1) * TREAD) - top)
    # Under a landing, from the one two levels down (or the ground).
    worst = min(worst, 2 * FLIGHT_RISE - SLAB)
    assert worst >= TALLEST_CHILD + 0.05, (
        f"headroom over the stairs is {worst:.3f} m, under the tallest child's {TALLEST_CHILD} m (+0.05)"
    )
    return f"  headroom over every tread and landing: {worst:.3f} m (tallest child {TALLEST_CHILD} m)"


def check_plan(bounds):
    """The bridge ends on the edge line, the platform runs from there to the track; the tower's plan is what the game will measure."""
    # Blender +Y is the game's −Z.
    blo, bhi = bounds["rail-race-station-bridge"]
    assert abs(bhi.y - EDGE_REACH) < 1e-4, f"the bridge ends {bhi.y:.4f} m out, not on the edge line at {EDGE_REACH}"
    assert abs(bhi.z - TOP) < 1e-4, f"the bridge's deck is at {bhi.z:.4f} m, not {TOP}"
    plo, phi = bounds["rail-race-station-platform"]
    assert abs(plo.y - EDGE_REACH) < 1e-4, f"the platform starts {plo.y:.4f} m out, not on the edge line at {EDGE_REACH}"
    assert abs(phi.y + PLATFORM_END) < 1e-4, f"the platform ends {phi.y:.4f} m out, not at {-PLATFORM_END}"
    assert abs(phi.z - TOP) < 1e-4, f"the platform's deck is at {phi.z:.4f} m, not {TOP}"
    for name in ("rail-race-station-platform-legs", "rail-race-station-platform-railings"):
        lo, hi = bounds[name]
        assert lo.y >= EDGE_REACH - 1e-4 - LEG / 2, f"{name} reaches back to {lo.y:.3f} m, inside the edge line"
        assert hi.y <= -PLATFORM_END + 1e-4, f"{name} reaches {hi.y:.3f} m out, past the platform's end"
    return (
        f"  tower {2 * POST_X + POST:.2f} m wide × {2 * CORNER_Z + POST:.2f} m deep, top deck {TOP:.2f} m;"
        f" bridge to the edge line {bhi.y:.2f} m out; platform {plo.y:.2f}..{phi.y:.2f} m out"
    )


def main() -> None:
    reset_scene()
    build_steps(collection("steps"))
    build_posts(collection("posts"))
    build_railings(collection("railings"))
    build_finials(collection("finials"))
    bridge = collection("bridge")
    build_bridge(bridge)
    build_bridge_railings(bridge)
    platform = collection("platform")
    build_platform(platform)
    build_platform_railings(platform)
    build_platform_legs(platform)
    bpy.context.view_layer.update()

    bounds = measured()
    print("\nrail_race_station_build")
    print(summarise())
    print(check_headroom())
    print(check_plan(bounds))
    print(
        f"  {FLIGHTS} flights × {RISERS} risers of {RISER} m = {FLIGHTS * RISERS} steps,"
        f" {FLIGHT_RISE:.2f} m a flight"
    )
    print(f"\n  {len(bpy.data.objects)} nodes, {total_triangles()} triangles total")
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("  saved", BLEND, f"({os.path.getsize(BLEND)} bytes)\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
