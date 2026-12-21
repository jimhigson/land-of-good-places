"""Builds the hot air balloon's basket.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/balloon_basket_build.py

Jim, 21 December 2026: *"the basket seems to be made from geometric
primitives"*. The same day, of its shape: *"make the sides more open, and
only the woven latice on the floor"* (#1017). So this basket is open on all
four sides. It has:

- a woven wicker floor (``bb-weave``). Wide cane strips go over one and
  under the next, five each way, with real holes between them, so she sees
  the park through the floor when she looks down;
- a rope-twisted cane rim round the floor that the strips are tucked into,
  as a real basket's border is laid, and four corner posts. Each post is
  three canes twisted together (``bb-frame``);
- a padded leather rail round the top to lean on, stitched into pillows
  (``bb-rail``);
- rope ties at the four corners, where the envelope's lines come down. Each
  tie is three turns of rope round the rail and a loop standing on top for
  the line (``bb-ties``). The empty ``bb-rope-anchor`` marks the top of the
  loop at the +X +Z corner, and the game starts its lines there.

Writes ``art/blend/balloon_basket.blend``. ``balloon_basket_export.py`` writes
the ``.glb`` from it.

**Frame.** This is the basket's own frame, from
``hotAirBalloonDimensions.ts``. The origin is the bottom of the basket,
centred. Forward is +Z and up is +Y. Blender −Y is the game's +Z
(``blendkit.py``'s conventions), so every coordinate below is written in the
game's frame and turned once by :func:`g`.

**Same size as the basket it replaces.** The game reads the basket's numbers
from that file, through ``balloon_basket_constants.py``. The collider is the
hull of everything in the basket (``BalloonRide``). This build asserts that
the hull stays the same box: ±``BALLOON_BASKET_HALF_WIDTH`` across, and from
0 up to ``BALLOON_RIM_TOP``. The ties belong to the rigging, not the basket,
so the game hangs them outside the basket's hull.

Shape only, no materials: ``src/art/models/hotAirBalloon.ts`` colours each node.
"""

import math
import os
import sys
import traceback

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import REPO, TAU, Part, collection, reset_scene, summarise  # noqa: E402
from balloon_basket_constants import (  # noqa: E402
    BALLOON_BASKET_HALF_WIDTH as HALF,
    BALLOON_FLOOR_TOP as FLOOR_TOP,
    BALLOON_RIM_TOP as RIM_TOP,
    BALLOON_WEAVE_HALF_WIDTH as WEAVE_HALF,
)

BLEND = os.path.join(REPO, "art", "blend", "balloon_basket.blend")

#: The nodes this writes, meshes and empties. ``balloon_basket_export.py``
#: asks for these rather than keeping its own list.
BASKET_NODES = ("bb-weave", "bb-frame", "bb-rail")
RIGGING_NODES = ("bb-ties",)
MESH_NODES = BASKET_NODES + RIGGING_NODES
EMPTIES = ("bb-rope-anchor",)

#: #1017's basket, drawn in code from rounded boxes, came to 7184 triangles.
#: This one must cost no more.
BASKET_TRIANGLE_BUDGET = 7184
#: The ties hang with the lines, which are 96 triangles.
TIES_TRIANGLE_BUDGET = 1300

# --- the weave -----------------------------------------------------------------
#: Strips each way. Five wide strips, rather than more and thinner ones:
#: chunky, as a toy's are.
STRANDS = 5
#: A strip's width seen from above, metres. A woven strip dips under its
#: neighbours, so it blocks more of a slanting view than a flat slat of the
#: same width does. At this width the view straight down from her eye
#: (``test/balloonEye.test.ts``) goes through the floor as often as it did
#: through #1017's flat slats, or more: see ASSET_MANIFEST.md #58.
STRAND_PLAN_WIDTH = 0.088
#: A strip's thickness, metres. Chunky, never thin.
STRAND_THICKNESS = 0.045
#: How far a strip rises and dips as it goes over one strip and under the
#: next, metres. Just over half a strip's thickness, so the two strips at a
#: crossing just clear each other.
STRAND_WAVE = STRAND_THICKNESS / 2 + 0.002
#: Samples along a strip per crossing.
STRAND_STEPS_PER_CROSSING = 3

# --- the rim round the floor -----------------------------------------------------
#: The rim's radius, metres. It reaches the basket's bottom, and it tucks in
#: every strip's end.
FLOOR_RIM_RADIUS = 0.08
#: Two canes twisted round each other, as a rope is: each this thick, and
#: this far from the rim's middle. Together they reach the rim's radius.
RIM_CANE_RADIUS = 0.044
RIM_CANE_OFFSET = FLOOR_RIM_RADIUS - RIM_CANE_RADIUS
#: Roughly how far along the rim one full twist runs, metres. It is rounded
#: so that the twist closes on itself all the way round.
RIM_TWIST_LENGTH = 0.6
#: Samples per twist. Six, a sixth of a turn each, starting 30° round, so a
#: cane is at the very bottom (and the very top) at a sample.
RIM_STEPS_PER_TWIST = 6

# --- the padded rail -------------------------------------------------------------
#: The rail's radius, metres. It is a round, padded leather roll.
RAIL_RADIUS = 0.085
#: How tight its corners turn, measured on the rail's centre line, metres.
RAIL_CORNER = 0.12
#: Pillows per side. A pillow is centred on each corner, where the tie is,
#: and the rest lie between them.
PILLOWS_PER_SIDE = 3
#: How much a stitched seam pinches the padding, as a share of its radius.
PINCH = 0.35
RAIL_ARC_STEPS = 4

# --- the posts --------------------------------------------------------------------
#: One cane of a post.
CANE_RADIUS = 0.04
#: How far each of a post's three canes stands from the post's middle,
#: metres. Less at the foot, where the canes are tucked into the floor's rim.
CANE_SPREAD = 0.036
CANE_SPREAD_FOOT = 0.024
#: How far the three canes twist round each other, bottom to top, in turns.
CANE_TWIST = 0.75
#: A post's foot: down in the floor's rim, between its twisted canes, as a stake stands in a basket's border.
POST_FOOT_Y = 0.03
CANE_STEPS = 6

# --- the rope ties ------------------------------------------------------------------
ROPE_RADIUS = 0.026
#: The turns of rope round the rail at each corner, in radians along the
#: corner's arc from its middle.
TIE_TURNS = (-0.4, 0.0, 0.4)
#: The loop on top that the line comes down to: its radius, to the rope's middle.
TIE_LOOP_RADIUS = 0.045

#: Sides round the rail and the rim. A multiple of four, so a section has a
#: vertex at its top, its bottom and both sides, and the hull reaches
#: exactly as far as the radius says.
TUBE_SIDES = 8
#: Sides round a cane, and round a rope, which is thinner.
CANE_SIDES = 6
ROPE_SIDES = 5
#: Samples round a turn or a loop of rope.
ROPE_STEPS = 8


def g(x: float, y: float, z: float) -> Vector:
    """A point in the game's frame, in Blender's."""
    return Vector((x, -z, y))


UP = (0.0, 0.0, 1.0)


def sweep(part: Part, points, sections, up_hint, closed: bool) -> None:
    """A tube swept along ``points`` (Blender coordinates).

    ``sections[i]`` lists the ring of offsets at point ``i``, as
    (side, normal) pairs. ``side`` is the tangent crossed with ``up_hint``,
    and ``normal`` is ``side`` crossed with the tangent. An open tube gets an
    n-gon cap at each end.
    """
    count = len(points)
    sides = len(sections[0])
    verts = []
    for i in range(count):
        here = points[i]
        if closed:
            ahead, behind = points[(i + 1) % count], points[(i - 1) % count]
        else:
            ahead, behind = points[min(i + 1, count - 1)], points[max(i - 1, 0)]
        tangent = (ahead - behind).normalized()
        side = tangent.cross(Vector(up_hint)).normalized()
        normal = side.cross(tangent).normalized()
        for a, b in sections[i]:
            verts.append(tuple(here + side * a + normal * b))
    faces = []
    span = count if closed else count - 1
    for i in range(span):
        j = (i + 1) % count
        for k in range(sides):
            m = (k + 1) % sides
            faces.append((i * sides + k, i * sides + m, j * sides + m, j * sides + k))
    if not closed:
        faces.append(tuple(range(sides - 1, -1, -1)))
        faces.append(tuple(range((count - 1) * sides, count * sides)))
    part.add(verts, faces)


def ring_section(radius: float, sides: int = TUBE_SIDES, spin: float = 0.0):
    """A round section. Unspun, it starts on the side, so with sides a multiple of four a vertex lies at each extreme."""
    return [(radius * math.cos(spin + k * TAU / sides), radius * math.sin(spin + k * TAU / sides)) for k in range(sides)]


def strip_section():
    """A cane strip's section: six points round a flat oval, with one on top and one underneath.

    The flanks are at ``cos 30°`` of the half width, so the width is set to
    make the strip :data:`STRAND_PLAN_WIDTH` wide seen from above.
    """
    half_width = STRAND_PLAN_WIDTH / 2 / math.cos(math.radians(30))
    half_thick = STRAND_THICKNESS / 2
    return [(half_width * math.cos(math.radians(a)), half_thick * math.sin(math.radians(a))) for a in (30, 90, 150, 210, 270, 330)]


CORNERS = ((1, 1), (-1, 1), (-1, -1), (1, -1))


def rounded_square(inset: float, corner: float, arc_steps: int, straight_cuts=()):
    """A loop of (x, z) points round the basket, ``inset`` in from its outside, its corners turned on ``corner``.

    It runs anticlockwise seen from above, from the start of the +X +Z
    corner's arc. Each straight run is cut at ``straight_cuts``, fractions of
    the way along it. Returns the points and, for each corner, the index of
    its arc's middle.
    """
    centre = (HALF - inset) - corner
    points = []
    mids = []
    for k, (sx, sz) in enumerate(CORNERS):
        start = k * math.pi / 2
        for step in range(arc_steps + 1):
            angle = start + (math.pi / 2) * step / arc_steps
            if step == arc_steps // 2:
                mids.append(len(points))
            points.append((sx * centre + corner * math.cos(angle), sz * centre + corner * math.sin(angle)))
        # The straight run to the next corner's arc.
        end = points[-1]
        nsx, nsz = CORNERS[(k + 1) % 4]
        next_angle = (k + 1) * math.pi / 2
        target = (nsx * centre + corner * math.cos(next_angle), nsz * centre + corner * math.sin(next_angle))
        for t in straight_cuts:
            assert 0 < t < 1, f"a cut at {t} is not inside the straight run"
            points.append((end[0] + (target[0] - end[0]) * t, end[1] + (target[1] - end[1]) * t))
    return points, mids


def corner_middle(inset: float, corner: float) -> float:
    """How far out along X (and Z) the middle of a corner's arc is, for a loop built by :func:`rounded_square`."""
    return (HALF - inset) - corner * (1 - math.sqrt(0.5))


def resample(loop, count: int):
    """``count`` points evenly spaced round a closed loop of (x, z) points, the first at the loop's first."""
    lengths = [0.0]
    for a, b in zip(loop, loop[1:] + loop[:1]):
        lengths.append(lengths[-1] + math.dist(a, b))
    total = lengths[-1]
    out = []
    seg = 0
    for i in range(count):
        s = total * i / count
        while lengths[seg + 1] < s:
            seg += 1
        a, b = loop[seg], loop[(seg + 1) % len(loop)]
        t = (s - lengths[seg]) / (lengths[seg + 1] - lengths[seg])
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out, total


# The rail's centre line: one radius in from the outside, and one radius down from the top.
RAIL_Y = RIM_TOP - RAIL_RADIUS
RAIL_CORNER_MIDDLE = corner_middle(RAIL_RADIUS, RAIL_CORNER)
# The posts stand in the middle of the rail's corners.
POST_AT = RAIL_CORNER_MIDDLE
# The floor's rim: its centre line one radius in and one radius up. Its
# corners turn so that their middles fall under the rail's, round the posts' feet.
FLOOR_RIM_Y = FLOOR_RIM_RADIUS
FLOOR_RIM_CORNER = ((HALF - FLOOR_RIM_RADIUS) - POST_AT) / (1 - math.sqrt(0.5))


#: Samples per pillow along the rail's straight runs. A multiple of two, so
#: one lands on every seam and one on every pillow's fullest point. Eight,
#: because at four a pillow's outline showed as straight lines meeting at kinks
#: from her eye, a metre above the rail.
RAIL_STEPS_PER_PILLOW = 8


def rail_cuts():
    """Where to cut the rail's straight runs: every :data:`RAIL_STEPS_PER_PILLOW`-th of a pillow, from the corner's middle.

    So a sample lands on every seam and on every pillow's fullest point, and
    the rail reaches exactly :data:`RAIL_RADIUS` out and up there.
    """
    straight = 2 * ((HALF - RAIL_RADIUS) - RAIL_CORNER)
    chord = 2 * RAIL_CORNER * math.sin(math.pi / 4 / RAIL_ARC_STEPS)
    half_arc = chord * RAIL_ARC_STEPS / 2
    pillow = (straight + 2 * half_arc) / PILLOWS_PER_SIDE
    cuts = []
    k = 1
    while k * pillow / RAIL_STEPS_PER_PILLOW - half_arc < straight - 1e-9:
        along = k * pillow / RAIL_STEPS_PER_PILLOW - half_arc
        if along > 1e-9:
            cuts.append(along / straight)
        k += 1
    return cuts


def pillow_radius(s: float, length: float) -> float:
    """The rail's radius at ``s`` metres round it from a corner's middle: full there and mid-pillow, pinched at each seam."""
    seams = 4 * PILLOWS_PER_SIDE
    return RAIL_RADIUS * (1 - PINCH * (1 - math.cos(TAU * seams * s / length)) / 2)


def rail_loop():
    """The rail's centre line (Blender coordinates), each point's radius, and its length."""
    loop, mids = rounded_square(RAIL_RADIUS, RAIL_CORNER, RAIL_ARC_STEPS, rail_cuts())
    points = [g(x, RAIL_Y, z) for x, z in loop]
    lengths = [0.0]
    for a, b in zip(points, points[1:] + points[:1]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1]
    origin = lengths[mids[0]]
    radii = [pillow_radius(lengths[i] - origin, total) for i in range(len(points))]
    return points, radii, total


def build_weave() -> Part:
    """Strips each way, over one and under the next, their ends tucked into the floor's rim."""
    part = Part("bb-weave")
    pitch = 2 * WEAVE_HALF / STRANDS
    first = -WEAVE_HALF + pitch / 2
    # The middle of a strip's wave, so the top of a strip going over a crossing is the floor's top.
    centre_y = FLOOR_TOP - STRAND_WAVE - STRAND_THICKNESS / 2
    # Each strip runs out to the middle of the floor's rim, where the rim hides its end.
    reach = HALF - FLOOR_RIM_RADIUS
    step = pitch / STRAND_STEPS_PER_CROSSING
    k_lo = math.ceil((-reach - first) / step)
    k_hi = math.floor((reach - first) / step)
    along = [-reach] + [first + k * step for k in range(k_lo, k_hi + 1) if abs(first + k * step) < reach - 1e-6] + [reach]
    section = strip_section()
    for i in range(STRANDS):
        across = first + i * pitch
        for runs_along_x in (True, False):
            # Over at a crossing when the two strips' indices add up even, so
            # strip i along X has sign (-1)^i, and strip j along Z the opposite.
            sign = (-1) ** i if runs_along_x else -((-1) ** i)
            points = []
            for s in along:
                y = centre_y + sign * STRAND_WAVE * math.cos(math.pi * (s - first) / pitch)
                points.append(g(s, y, across) if runs_along_x else g(across, y, s))
            sweep(part, points, [section] * len(points), UP, closed=False)
    return part


def build_frame() -> Part:
    """The rope-twisted rim round the floor, and the four twisted corner posts."""
    part = Part("bb-frame")
    loop, _ = rounded_square(FLOOR_RIM_RADIUS, FLOOR_RIM_CORNER, 8)
    _, length = resample(loop, 4)
    twists = max(1, round(length / RIM_TWIST_LENGTH))
    path, _ = resample(loop, twists * RIM_STEPS_PER_TWIST)
    count = len(path)
    for cane in range(2):
        points = []
        for i in range(count):
            here = Vector(path[i])
            ahead, behind = Vector(path[(i + 1) % count]), Vector(path[(i - 1) % count])
            tangent = (ahead - behind).normalized()
            # Outward, square to the rim, in the floor's plane.
            out = Vector((tangent.y, -tangent.x))
            phase = math.radians(30) + TAU * i / RIM_STEPS_PER_TWIST + cane * math.pi
            x = here.x + out.x * RIM_CANE_OFFSET * math.cos(phase)
            z = here.y + out.y * RIM_CANE_OFFSET * math.cos(phase)
            points.append(g(x, FLOOR_RIM_Y + RIM_CANE_OFFSET * math.sin(phase), z))
        # Spun a twelfth of a turn, so a vertex is at the bottom of the cane:
        # the rim then reaches the basket's very bottom, as the hull does.
        sweep(part, points, [ring_section(RIM_CANE_RADIUS, CANE_SIDES, math.pi / 6)] * count, UP, closed=True)

    bottom, top = POST_FOOT_Y, RAIL_Y
    cane_section = ring_section(CANE_RADIUS, CANE_SIDES)
    for sx, sz in CORNERS:
        for c in range(3):
            points = []
            for step in range(CANE_STEPS + 1):
                u = step / CANE_STEPS
                y = bottom + (top - bottom) * u
                spread = CANE_SPREAD - (CANE_SPREAD - CANE_SPREAD_FOOT) * (1 - u) ** 4
                angle = c * TAU / 3 + CANE_TWIST * TAU * u
                points.append(g(sx * POST_AT + spread * math.cos(angle), y, sz * POST_AT + spread * math.sin(angle)))
            sweep(part, points, [cane_section] * len(points), (1.0, 0.0, 0.0), closed=False)
    return part


def build_rail() -> Part:
    """The padded leather rail: a round roll stitched into pillows, a pillow at every corner."""
    part = Part("bb-rail")
    points, radii, _ = rail_loop()
    sweep(part, points, [ring_section(r) for r in radii], UP, closed=True)
    return part


def rail_radius_at(s: float) -> float:
    """The rail's radius ``s`` metres along it from a corner's middle (every corner's: the loop is square)."""
    _, _, length = rail_loop()
    return pillow_radius(s, length)


def build_ties():
    """At each corner, turns of rope round the rail and a loop standing on top, where the envelope's line comes down.

    Returns the part and the top of the +X +Z loop (the game's frame), where the line starts.
    """
    part = Part("bb-ties")
    corner_centre = (HALF - RAIL_RADIUS) - RAIL_CORNER
    rope = ring_section(ROPE_RADIUS, ROPE_SIDES)
    anchor = None
    for k, (sx, sz) in enumerate(CORNERS):
        middle = k * math.pi / 2 + math.pi / 4
        for offset in TIE_TURNS:
            angle = middle + offset
            at = g(sx * corner_centre + RAIL_CORNER * math.cos(angle), RAIL_Y, sz * corner_centre + RAIL_CORNER * math.sin(angle))
            along = g(-math.sin(angle), 0.0, math.cos(angle)).normalized()
            out = g(math.cos(angle), 0.0, math.sin(angle)).normalized()
            up = along.cross(out).normalized()
            # A turn hugs the padding, sunk into it a little, as rope pulled tight is.
            radius = rail_radius_at(abs(offset) * RAIL_CORNER) + ROPE_RADIUS * 0.4
            turn = [at + (out * math.cos(t) + up * math.sin(t)) * radius for t in (TAU * n / ROPE_STEPS for n in range(ROPE_STEPS))]
            sweep(part, turn, [rope] * len(turn), tuple(along), closed=True)
        # The loop: upright on the rail's top at the corner's middle, across the corner.
        diagonal = g(sx, 0.0, sz).normalized()
        foot = g(sx * RAIL_CORNER_MIDDLE, RAIL_Y + RAIL_RADIUS, sz * RAIL_CORNER_MIDDLE)
        centre = foot + Vector(UP) * (TIE_LOOP_RADIUS - ROPE_RADIUS)
        loop = [centre + (diagonal * math.cos(t) + Vector(UP) * math.sin(t)) * TIE_LOOP_RADIUS for t in (TAU * n / ROPE_STEPS for n in range(ROPE_STEPS))]
        axis = diagonal.cross(Vector(UP)).normalized()
        sweep(part, loop, [rope] * len(loop), tuple(axis), closed=True)
        if (sx, sz) == (1, 1):
            top = centre + Vector(UP) * TIE_LOOP_RADIUS
            anchor = Vector((top.x, top.z, -top.y))
    return part, anchor


def bounds(objects):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for obj in objects:
        for v in obj.data.vertices:
            for i in range(3):
                lo[i] = min(lo[i], v.co[i])
                hi[i] = max(hi[i], v.co[i])
    return lo, hi


def triangles(objects) -> int:
    total = 0
    for obj in objects:
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def assert_fits() -> None:
    """Everything that ends inside something else ends well inside it, under the flats of its faceted surface."""
    flat = math.cos(math.pi / TUBE_SIDES)
    # A post's canes end inside the rail at the corner, where a pillow is full.
    reach = CANE_SPREAD + CANE_RADIUS
    assert reach < RAIL_RADIUS * flat, f"a post's top ({reach:.4f} m across) pokes out of the rail's corner ({RAIL_RADIUS * flat:.4f} m)"
    # A strip runs into the rim no further than its middle, so no end can show on the outside.
    assert HALF - FLOOR_RIM_RADIUS > WEAVE_HALF, "the weave stops short of the floor's rim"
    # Open sides: nothing between the posts. #1017's test fires level rays out within 0.9 m of each side's middle.
    assert POST_AT - CANE_SPREAD - CANE_RADIUS > 0.9, "a post stands in the open side"


def main() -> None:
    reset_scene()
    assert_fits()
    coll = collection("basket")
    parts = [build_weave(), build_frame(), build_rail()]
    ties, anchor = build_ties()
    objects = {part.name: part.emit(coll, smooth=True, sharp_deg=100.0) for part in parts + [ties]}

    empty = bpy.data.objects.new("bb-rope-anchor", None)
    empty.empty_display_type = "SPHERE"
    empty.empty_display_size = 0.05
    empty.location = g(anchor.x, anchor.y, anchor.z)
    coll.objects.link(empty)

    assert set(objects) == set(MESH_NODES), sorted(objects)
    basket = [objects[name] for name in BASKET_NODES]
    # The basket's hull is the same box it was: ±HALF across, 0 to RIM_TOP.
    lo, hi = bounds(basket)
    for axis, want_lo, want_hi in ((0, -HALF, HALF), (1, -HALF, HALF), (2, 0.0, RIM_TOP)):
        assert abs(lo[axis] - want_lo) < 1e-4 and abs(hi[axis] - want_hi) < 1e-4, (
            f"the basket spans {lo[axis]:.4f}..{hi[axis]:.4f} on Blender axis {axis}, "
            f"where the collider is {want_lo:.4f}..{want_hi:.4f}"
        )
    _, weave_hi = bounds([objects["bb-weave"]])
    assert abs(weave_hi.z - FLOOR_TOP) < 1e-4, f"the weave's top is {weave_hi.z:.4f}, not the floor's top {FLOOR_TOP}"

    in_basket = triangles(basket)
    in_ties = triangles([objects["bb-ties"]])
    print(f"\nballoon_basket_build: basket {in_basket} triangles (budget {BASKET_TRIANGLE_BUDGET}), ties {in_ties} (budget {TIES_TRIANGLE_BUDGET})")
    print(summarise())
    print(f"  rope anchor (game frame) {anchor.x:.4f}, {anchor.y:.4f}, {anchor.z:.4f}")
    assert in_basket <= BASKET_TRIANGLE_BUDGET, f"the basket's {in_basket} triangles are over its {BASKET_TRIANGLE_BUDGET} budget"
    assert in_ties <= TIES_TRIANGLE_BUDGET, f"the ties' {in_ties} triangles are over their {TIES_TRIANGLE_BUDGET} budget"

    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print(f"  wrote {os.path.relpath(BLEND, REPO)}\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
