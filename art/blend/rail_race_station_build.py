"""Builds the Rail Race station and saves ``art/blend/railRaceStation.blend``.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/rail_race_station_build.py

Jim, 16 Dec 2026: *"like the sky cruiser, the rail race needs a platform and
stairs leading up to it (over the park wall) modelled in blender, probably with
50% or 100% more stairs this time, and with the entrance stall at the bottom of
the stairs."*

A tower of back-and-forth flights — five of them, ten risers each, fifty steps —
and from its top landing a bridge out over the park's boundary wall to a
platform at the park's edge, beside the ride.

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
PLATFORM_D = ts_const(DIMS, "STATION_PLATFORM_DEPTH")
EDGE_REACH = ts_const(DIMS, "STATION_EDGE_REACH")
TALLEST_CHILD = ts_const("src/art/models/kid.ts", "TALLEST_CHILD_HEIGHT")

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
#: How far under its own tread a step's block reaches past the riser below,
#: so the flight's underside is a closed run of chunky blocks.
STEP_UNDER = 0.18
#: Below the grass: footings, so uneven lawn never shows daylight under a step.
FOOTING = -0.5
#: The tower's posts, square, and their place just outside the lanes.
POST = 0.22
POST_X = LANE_OUT + POST / 2 - 0.04
#: Railings: square stock, and the gap from a walking edge to a rail's middle.
RAIL = 0.11
RAIL_IN = 0.07
#: Balls on the tall posts — the boundary wall's own fairground touch.
FINIAL_R = 0.2
#: The platform's legs stand in the boundary wall, down past its footing.
LEG = 0.3
LEG_FOOT = -1.5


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


def floor_at(flight, z):
    """The nosing line a flight's rail follows: its landing at one end, the next at the other."""
    _, _, going = lane_of(flight)
    base = (flight - 1) * FLIGHT_RISE
    t = (Z_FRONT_RUN - z) / RUN if going < 0 else (z - Z_BACK_RUN) / RUN
    return base + max(0.0, min(1.0, t)) * FLIGHT_RISE


# ---------------------------------------------------------------- the build


def build_steps(coll):
    """Every surface she walks on: the treads, the landings, the bridge and the platform."""
    part = Part("rail-race-station-steps")
    for flight in range(1, FLIGHTS + 1):
        x0, x1, _ = lane_of(flight)
        for i in range(1, RISERS):
            z0, z1, top = tread_span(flight, i)
            # The first two flights stand on the ground — the lowest stretch of
            # each lane is a solid stepped block, so there is no low gap under a
            # flight to crawl into. The rest hang, each step a chunky block.
            bottom = FOOTING if flight <= 2 else top - RISER - STEP_UNDER
            cuboid(part, x0, x1, bottom, top, z0, z1)
    for level in range(1, FLIGHTS + 1):
        y = level * FLIGHT_RISE
        back = level % 2 == 1
        z0, z1 = (-HALF_D, Z_BACK_RUN) if back else (Z_FRONT_RUN, HALF_D)
        # The first landing is solid to the ground for the same reason as the
        # first flights: under it there is no room to stand, so there is no room.
        bottom = FOOTING if level == 1 else y - SLAB
        cuboid(part, -LANE_OUT, LANE_OUT, bottom, y, z0, z1)
    # The bridge, from inside the top landing out to the platform…
    platform_in = -EDGE_REACH + PLATFORM_D
    # Abutting rather than overlapping both: a deck laid over a deck is two top
    # faces in one plane, which flicker.
    cuboid(part, -BRIDGE_W / 2, BRIDGE_W / 2, TOP - SLAB, TOP, platform_in, -HALF_D)
    # …and the platform, its outer end on the park's edge line.
    cuboid(part, -PLATFORM_W / 2, PLATFORM_W / 2, TOP - SLAB, TOP, -EDGE_REACH, platform_in)
    return part.emit(coll, smooth=False)


def build_posts(coll):
    """The tower's posts, and the platform's two legs standing in the boundary wall."""
    part = Part("rail-race-station-posts")
    post_top = TOP + RAIL_H
    for z in (HALF_D - POST / 2, Z_FRONT_RUN, Z_BACK_RUN, -HALF_D + POST / 2):
        for x in (-POST_X, POST_X):
            cuboid(part, x - POST / 2, x + POST / 2, FOOTING, post_top, z - POST / 2, z + POST / 2)
    # Down the middle, where the flights meet the landings.
    for z in (Z_FRONT_RUN, Z_BACK_RUN):
        cuboid(part, -POST / 2, POST / 2, FOOTING, post_top, z - POST / 2, z + POST / 2)
    for x in (-(PLATFORM_W / 2 - LEG / 2), PLATFORM_W / 2 - LEG / 2):
        cuboid(part, x - LEG / 2, x + LEG / 2, LEG_FOOT, TOP - SLAB + 0.05, -EDGE_REACH, -EDGE_REACH + LEG)
    return part.emit(coll, smooth=False)


def rail_run(part, x, za, ya, zb, yb, posts):
    """A railing along x = const from (za, ya) to (zb, yb) — floor heights — with ``posts`` uprights."""
    bar(part, (x, ya + RAIL_H, za), (x, yb + RAIL_H, zb))
    bar(part, (x, ya + RAIL_H / 2, za), (x, yb + RAIL_H / 2, zb))
    for k in range(posts):
        t = k / (posts - 1)
        z = za + (zb - za) * t
        y = ya + (yb - ya) * t
        bar(part, (x, y - 0.05, z), (x, y + RAIL_H, z))


def rail_across(part, z, xa, xb, y, posts):
    """A level railing along z = const from x = ``xa`` to ``xb``, at floor height ``y``."""
    bar(part, (xa, y + RAIL_H, z), (xb, y + RAIL_H, z))
    bar(part, (xa, y + RAIL_H / 2, z), (xb, y + RAIL_H / 2, z))
    for k in range(posts):
        x = xa + (xb - xa) * k / (posts - 1)
        bar(part, (x, y - 0.05, z), (x, y + RAIL_H, z))


def build_railings(coll):
    """Rails both sides of every flight, round every landing's open edges, the bridge and the platform."""
    part = Part("rail-race-station-railings")
    for flight in range(1, FLIGHTS + 1):
        x0, x1, going = lane_of(flight)
        za, zb = (Z_FRONT_RUN, Z_BACK_RUN) if going < 0 else (Z_BACK_RUN, Z_FRONT_RUN)
        for x in (x0 + RAIL_IN, x1 - RAIL_IN):
            rail_run(part, x, za, floor_at(flight, za), zb, floor_at(flight, zb), 4)
    edge = LANE_OUT - RAIL_IN
    for level in range(1, FLIGHTS + 1):
        y = level * FLIGHT_RISE
        back = level % 2 == 1
        if back:
            outer, inner = -HALF_D + RAIL_IN, Z_BACK_RUN
        else:
            outer, inner = HALF_D - RAIL_IN, Z_FRONT_RUN
        for x in (-edge, edge):
            rail_run(part, x, outer, y, inner, y, 3)
        if level == FLIGHTS:
            # The top landing: open only where the bridge leaves, and over the
            # last flight down in the other lane, a drop she must not walk off.
            rail_across(part, outer, -edge, -BRIDGE_W / 2 + RAIL_IN, y, 2)
            rail_across(part, outer, BRIDGE_W / 2 - RAIL_IN, edge, y, 2)
            rail_across(part, inner - RAIL_IN, -edge, -LANE_IN, y, 3)
        else:
            rail_across(part, outer, -edge, edge, y, 5)
    # The bridge's sides, and round the platform.
    platform_in = -EDGE_REACH + PLATFORM_D
    bx = BRIDGE_W / 2 - RAIL_IN
    rail_run(part, -bx, -HALF_D, TOP, platform_in, TOP, 4)
    rail_run(part, bx, -HALF_D, TOP, platform_in, TOP, 4)
    px = PLATFORM_W / 2 - RAIL_IN
    rail_across(part, -EDGE_REACH + RAIL_IN, -px, px, TOP, 5)
    rail_run(part, -px, -EDGE_REACH + RAIL_IN, TOP, platform_in - RAIL_IN, TOP, 3)
    rail_run(part, px, -EDGE_REACH + RAIL_IN, TOP, platform_in - RAIL_IN, TOP, 3)
    rail_across(part, platform_in - RAIL_IN, -px, -bx, TOP, 2)
    rail_across(part, platform_in - RAIL_IN, bx, px, TOP, 2)
    return part.emit(coll, smooth=False)


def build_finials(coll):
    """A ball on each of the tower's four corner posts."""
    part = Part("rail-race-station-finials")
    verts, faces = icosphere(FINIAL_R, 2)
    for z in (HALF_D - POST / 2, -HALF_D + POST / 2):
        for x in (-POST_X, POST_X):
            c = G(x, TOP + RAIL_H + FINIAL_R * 0.7, z)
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
            _, _, above = tread_span(flight + 2, i)
            underside = above - RISER - STEP_UNDER
            worst = min(worst, underside - top)
    # Under a landing, from the one two levels down (or the ground).
    worst = min(worst, 2 * FLIGHT_RISE - SLAB)
    assert worst >= TALLEST_CHILD + 0.05, (
        f"headroom over the stairs is {worst:.3f} m, under the tallest child's {TALLEST_CHILD} m (+0.05)"
    )
    return f"  headroom over every tread and landing: {worst:.3f} m (tallest child {TALLEST_CHILD} m)"


def check_plan(bounds):
    """The bridge ends on the edge line; the tower's plan is what the game will measure."""
    lo, hi = bounds["rail-race-station-steps"]
    # Blender +Y is the game's −Z: the bridge's far end.
    assert abs(hi.y - EDGE_REACH) < 1e-4, f"the platform ends {hi.y:.4f} m out, not on the edge line at {EDGE_REACH}"
    assert abs(hi.z - TOP) < 1e-4, f"the top deck is at {hi.z:.4f} m, not {TOP}"
    plo, phi = bounds["rail-race-station-posts"]
    return (
        f"  tower {2 * POST_X + POST:.2f} m wide × {DEPTH:.2f} m deep, top deck {TOP:.2f} m;"
        f" platform end {hi.y:.2f} m out (edge reach {EDGE_REACH}); posts x {plo.x:+.2f}..{phi.x:+.2f}"
    )


def main() -> None:
    reset_scene()
    build_steps(collection("steps"))
    build_posts(collection("posts"))
    build_railings(collection("railings"))
    build_finials(collection("finials"))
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
