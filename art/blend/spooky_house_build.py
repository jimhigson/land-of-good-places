"""Builds the Spooky House's outside and saves ``art/blend/spooky_house.blend``.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/spooky_house_build.py

Jim, 16 Dec 2026: *"the spooky house should look like it looks on the map,
currently it looks again like a stall, nothing like what it is - model in
blender please"*.

## The reference

The park map's own drawing, ``drawSpookyHouse`` in ``src/ui/parkMapArt.ts``:
a purple house with a darker side wall, a **steep roof gabled to the front**,
two warm yellow windows, a boarded brown door, and a little white ghost in
front of it. That is what this builds, at the size of a real attraction — a
two-storey house a child is a quarter the height of — with the few touches a
house needs to look haunted from every side rather than from one: windows all
round, crooked shutters, a scalloped bargeboard, a leaning chimney, finials.

## What this file owns, and what it asks for

**The shared numbers are the game's** (``src/world/spookyHouse/dimensions.ts``,
read with ``ts_const``): the walls' half-width and half-depth, the wall top, the
ridge, how far anything reaches out of the walls at child height, and the
furthest reach of any vertex in plan. The game builds the house's ground claim,
its stand point and its layout plot from those same numbers, and
:func:`check` asserts every one of them against the emitted vertices, so this
file and the game cannot drift apart in silence.

Every other shape number is this file's own.

## Conventions (``blendkit``)

Blender −Y is the game's +Z, so the front door faces **−Y** here. Every node
leaves at an identity transform, its placement baked into its vertices.

Nodes, each one colour (``src/art/models/spookyHouse.ts`` owns the colours):

* ``spooky-plinth`` — the stone base, sunk into the ground.
* ``spooky-walls`` — the walls and the attic gable block.
* ``spooky-trim`` — corner boards, the band between floors, window frames,
  mullions, sills, shutters and the door frame.
* ``spooky-windows`` — the panes, which glow.
* ``spooky-door`` and ``spooky-boards`` — the door, and the planks nailed
  across it with its knob.
* ``spooky-roof`` — the steep roof.
* ``spooky-roof-trim`` — scalloped bargeboards, the ridge cap, two finials.
* ``spooky-hood`` — the little pointed hood over the door, on two brackets.
* ``spooky-chimney`` — the crooked chimney.
* ``spooky-ghost`` and ``spooky-ghost-face`` — the ghost and its eyes and mouth.
"""

import math
import os
import sys
import traceback

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import (  # noqa: E402
    REPO,
    TAU,
    Part,
    box,
    collection,
    cone,
    ellipsoid,
    extrude_outline,
    icosphere,
    reset_scene,
    rounded_box,
    summarise,
    total_triangles,
    ts_const,
    tube,
)

BLEND = os.path.join(REPO, "art", "blend", "spooky_house.blend")
DIMENSIONS = "src/world/spookyHouse/dimensions.ts"

# --- The game's numbers -------------------------------------------------------
HALF_WIDTH = ts_const(DIMENSIONS, "SPOOKY_HOUSE_HALF_WIDTH")
HALF_DEPTH = ts_const(DIMENSIONS, "SPOOKY_HOUSE_HALF_DEPTH")
WALL_TOP = ts_const(DIMENSIONS, "SPOOKY_HOUSE_WALL_TOP")
RIDGE = ts_const(DIMENSIONS, "SPOOKY_HOUSE_RIDGE")
GROUND_REACH = ts_const(DIMENSIONS, "SPOOKY_HOUSE_GROUND_REACH")
PLAN_REACH = ts_const(DIMENSIONS, "SPOOKY_HOUSE_PLAN_REACH")
PORCH_FRONT = ts_const(DIMENSIONS, "SPOOKY_HOUSE_PORCH_FRONT")
#: How far either side of the door's axis its paving reaches: the widest
#: spur's half-width plus its kerb (`SPUR_PAVED_REACH` in `core/constants.ts`,
#: computed there from these two).
DOOR_PATH_HALF_REACH = ts_const("src/core/constants.ts", "WIDEST_SPUR_WIDTH") / 2 + ts_const(
    "src/core/constants.ts", "PATH_KERB_OVERHANG"
)

# --- This file's own shape numbers --------------------------------------------
#: How far the walls sink into the plinth, and the plinth into the ground — a
#: house standing on a slope must not show daylight under its base.
PLINTH_TOP = 0.5
PLINTH_SINK = 0.3
PLINTH_PROUD = 0.12
WALL_FOOT = PLINTH_TOP - 0.1
#: The roof: a vertical thickness, how far its eaves overhang the walls at the
#: sides and at the gable ends, and its slope (rise over run).
ROOF_THICK = 0.4
EAVE_SIDE = 0.4
EAVE_END = 0.35
ROOF_SLOPE = (RIDGE - ROOF_THICK / 2 - (WALL_TOP - 0.1)) / HALF_WIDTH
#: Height of the band between the two floors, and its thickness.
BAND_Z = 3.0
#: The door.
DOOR_WIDTH = 2 * ts_const(DIMENSIONS, "SPOOKY_HOUSE_DOOR_HALF_WIDTH")
DOOR_HEIGHT = 2.9
#: Where the ghost floats: right of the door, in front of the windows, high
#: enough that she walks under it (it is solid, so a jump bumps it), and clear
#: to the side of the door's paving — a solid over the path outside the porch
#: is paving under a building (`noDrawnPavingUnderASolid`).
GHOST_MIDDLE = (2.75, -3.45, 3.32)
#: The ghost is drawn about 1.3 m across.
GHOST_SCALE = 1.2
#: How much further than the paving the ghost keeps to the side: the up-ray a
#: measure casts tilts with the planet a few centimetres over a few metres,
#: and the paving is rasterised in 0.1 m cells.
GHOST_PATH_CLEARANCE = 0.15
#: How far inside the porch's front the door hood stops.
HOOD_INSET = 0.2
#: Below this, anything drawn must stand inside the walls plus the ground
#: reach — the hood's brackets start at 2.8 m and the ghost at 3 m, over the
#: head of a child (`KID_HEIGHT`, 2.12 m).
WALK_UNDER = 2.5

#: **How far each layer of a window or the door stands out of its wall**, in
#: metres along the wall's outward normal (negative is into the wall). Every
#: face parallel to the wall in one stack — and every ink outline round it,
#: which the game offsets by the outline's thickness — keeps at least 1.5 cm
#: from every other, so `check:coplanar` (1 cm) finds no two sharing a plane.
FRAME_OUT, FRAME_IN = 0.05, -0.06
PANE_OUT, PANE_IN = 0.12, -0.03
MULLION_OUT, MULLION_IN = 0.16, 0.095
SILL_OUT, SILL_IN = 0.2, -0.09
SHUTTER_OUT, SHUTTER_IN = 0.06, -0.03
DOOR_FRAME_OUT, DOOR_FRAME_IN = 0.17, -0.06
DOOR_OUT, DOOR_IN = 0.21, -0.02
BOARDS_OUT, BOARDS_IN = 0.28, 0.13

#: The total triangle budget — the arcade's exterior is 6 026.
TRIANGLE_BUDGET = 7000


def translate(x=0.0, y=0.0, z=0.0) -> Matrix:
    return Matrix.Translation((x, y, z))


def rot_z(angle: float) -> Matrix:
    return Matrix.Rotation(angle, 4, "Z")


def rot_y(angle: float) -> Matrix:
    return Matrix.Rotation(angle, 4, "Y")


def rot_x(angle: float) -> Matrix:
    return Matrix.Rotation(angle, 4, "X")


# =============================================================================
# Shapes this house needs that blendkit has no copy of
# =============================================================================


def ribbon_prism(xs, top, bottom, y0, y1):
    """A prism between two lines over ``xs`` in the XZ plane, extruded y0..y1.

    For the roof, the bargeboards and the door hood: chevrons, which a fan from
    one centre (``extrude_outline``) triangulates badly once an edge is
    scalloped. Built as one quad column per sample instead, top line to bottom
    line, so any wobble in either line is honest geometry.
    """
    verts = []
    for x in xs:
        verts += [(x, y0, top(x)), (x, y0, bottom(x)), (x, y1, top(x)), (x, y1, bottom(x))]
    faces = []
    for i in range(len(xs) - 1):
        a, b = i * 4, (i + 1) * 4
        faces.append((a + 0, b + 0, b + 1, a + 1))  # front (y0)
        faces.append((a + 2, a + 3, b + 3, b + 2))  # back (y1)
        faces.append((a + 0, a + 2, b + 2, b + 0))  # top
        faces.append((a + 1, b + 1, b + 3, a + 3))  # bottom
    last = (len(xs) - 1) * 4
    faces.append((0, 1, 3, 2))
    faces.append((last + 0, last + 2, last + 3, last + 1))
    return verts, faces


def arched_outline(width: float, height: float, segments: int = 10):
    """A door or window outline, flat-bottomed with a round top, in XZ from z=0."""
    half = width / 2
    spring = height - half
    points = [(-half, 0.0), (half, 0.0)]
    for i in range(segments + 1):
        angle = math.pi * i / segments
        points.append((half * math.cos(angle), spring + half * math.sin(angle)))
    return points, (0.0, spring * 0.6)


def circle_outline(radius: float, segments: int = 16):
    return [(radius * math.cos(TAU * i / segments), radius * math.sin(TAU * i / segments)) for i in range(segments)], (0.0, 0.0)


def slab(outline_and_centre, out: float, into: float, matrix: Matrix):
    """An outline standing ``out`` metres proud of its wall, from ``into`` (negative: inside it)."""
    outline, centre = outline_and_centre
    verts, faces = extrude_outline(outline, out - into, centre)
    return verts, faces, matrix @ translate(0.0, -(out + into) / 2, 0.0)


def layer_box(sx: float, sz: float, out: float, into: float, matrix: Matrix):
    """A box ``sx`` along the wall and ``sz`` tall, standing ``out`` proud of it from ``into``."""
    return (*box(sx, out - into, sz), matrix @ translate(0.0, -(out + into) / 2, 0.0))


def cross_outline(half_x: float, bottom: float, top: float, bar_z: float, half_bar: float = 0.04):
    """A window's mullions as one plus-shaped outline (star-shaped about its middle), so
    the two bars are one prism and never two faces in one plane where they cross."""
    b = half_bar
    points = [
        (-b, bottom), (b, bottom), (b, bar_z - b), (half_x, bar_z - b), (half_x, bar_z + b), (b, bar_z + b),
        (b, top), (-b, top), (-b, bar_z + b), (-half_x, bar_z + b), (-half_x, bar_z - b), (-b, bar_z - b),
    ]
    return points, (0.0, bar_z)


# A face of the house: (rotation about Z, distance of its wall plane from the
# middle). Local −Y is the face's outward normal, local +X runs along it.
FRONT = (0.0, HALF_DEPTH)
RIGHT = (math.pi / 2, HALF_WIDTH)
LEFT = (-math.pi / 2, HALF_WIDTH)
BACK = (math.pi, HALF_DEPTH)


def on_face(face, u: float, z: float) -> Matrix:
    angle, extent = face
    return rot_z(angle) @ translate(u, -extent, z)


# =============================================================================
# The parts
# =============================================================================


def build_body(walls: Part, plinth: Part) -> None:
    plinth_height = PLINTH_TOP + PLINTH_SINK
    plinth.at(
        *rounded_box(2 * (HALF_WIDTH + PLINTH_PROUD), 2 * (HALF_DEPTH + PLINTH_PROUD), plinth_height, 0.06),
        z=PLINTH_TOP - plinth_height / 2,
    )
    wall_height = WALL_TOP - WALL_FOOT
    walls.at(*rounded_box(2 * HALF_WIDTH, 2 * HALF_DEPTH, wall_height, 0.1), z=WALL_FOOT + wall_height / 2)
    _, top = walls.bounds()
    assert abs(top.z - WALL_TOP) < 1e-4, f"the walls stop at {top.z:.4f} m, not SPOOKY_HOUSE_WALL_TOP {WALL_TOP}"
    # The attic: a triangular block, its slopes buried in the roof slab's
    # thickness (half way through it), its gable faces 5 cm behind the walls'
    # so neither they nor their outlines share a plane.
    attic_foot = WALL_TOP - 0.1
    apex = attic_foot + ROOF_SLOPE * HALF_WIDTH
    verts, faces = extrude_outline(
        [(-HALF_WIDTH, attic_foot), (HALF_WIDTH, attic_foot), (0.0, apex)],
        2 * HALF_DEPTH - 0.1,
        (0.0, attic_foot + (apex - attic_foot) / 3),
    )
    walls.add(verts, faces)


def roof_top(x: float) -> float:
    return RIDGE - ROOF_SLOPE * abs(x)


def build_roof(roof: Part, roof_trim: Part) -> None:
    reach = HALF_WIDTH + EAVE_SIDE
    end = HALF_DEPTH + EAVE_END
    roof.add(*ribbon_prism([-reach, 0.0, reach], roof_top, lambda x: roof_top(x) - ROOF_THICK, -end, end))

    # Scalloped bargeboards on both gable ends, proud of the roof's end faces
    # and a touch above its top so the board reads as a lip, not a stripe.
    samples = 24
    # Stopping 4 cm short of the eaves, so their ends are not in the plane of the roof's.
    board_reach = reach - 0.04
    xs = [board_reach * (2 * i / (2 * samples) - 1) for i in range(2 * samples + 1)]
    scallop = reach / 8

    def board_bottom(x: float) -> float:
        return roof_top(x) - 0.46 - 0.12 * abs(math.sin(math.pi * abs(x) / scallop))

    for sign in (-1, 1):
        y_in = sign * (end - 0.02)
        y_out = sign * (end + 0.06)
        roof_trim.add(*ribbon_prism(xs, lambda x: roof_top(x) + 0.1, board_bottom, min(y_in, y_out), max(y_in, y_out)))
        # A finial at each end of the ridge: a ball and a spike.
        roof_trim.at(*icosphere(0.15, 2), x=0.0, y=sign * (end + 0.03), z=RIDGE + 0.12)
        roof_trim.at(*cone(0.08, 0.55, 10), x=0.0, y=sign * (end + 0.03), z=RIDGE + 0.2)

    # The ridge cap: a round rod along the top, past the bargeboards so its
    # ends are not in the plane of the roof's.
    verts, faces = tube(0.13, 2 * (end + 0.12), 12, z0=-(end + 0.12))
    roof_trim.add(verts, faces, translate(0.0, 0.0, RIDGE - 0.02) @ rot_x(math.pi / 2))


def build_door(door: Part, boards: Part, trim: Part) -> None:
    face = on_face(FRONT, 0.0, 0.0)
    v, f, m = slab(arched_outline(DOOR_WIDTH + 0.4, DOOR_HEIGHT + 0.25), DOOR_FRAME_OUT, DOOR_FRAME_IN, face @ translate(0, 0, -0.05))
    trim.add(v, f, m)
    v, f, m = slab(arched_outline(DOOR_WIDTH, DOOR_HEIGHT), DOOR_OUT, DOOR_IN, face)
    door.add(v, f, m)
    # Two planks nailed across it, crossed, short enough to stay on the door,
    # and a knob.
    for angle in (0.5, -0.5):
        boards.add(*layer_box(DOOR_WIDTH - 0.1, 0.22, BOARDS_OUT, BOARDS_IN, face @ translate(0.0, 0.0, 1.3) @ rot_y(angle)))
    boards.add(*icosphere(0.06, 1), face @ translate(0.58, -0.23, 1.3))


def build_window(trim: Part, panes: Part, face, u: float, z: float, width: float, height: float, *, round_window=False, shutters=False) -> None:
    """One window: a frame, a glowing pane, a cross of mullions and a sill."""
    base = on_face(face, u, z)
    if round_window:
        radius = width / 2
        v, f, m = slab(circle_outline(radius + 0.12), FRAME_OUT, FRAME_IN, base)
        trim.add(v, f, m)
        v, f, m = slab(circle_outline(radius), PANE_OUT, PANE_IN, base)
        panes.add(v, f, m)
        v, f, m = slab(cross_outline(radius - 0.05, -(radius - 0.05), radius - 0.05, 0.0), MULLION_OUT, MULLION_IN, base)
        trim.add(v, f, m)
        return
    bottom = base @ translate(0.0, 0.0, -height / 2)
    v, f, m = slab(arched_outline(width + 0.24, height + 0.24), FRAME_OUT, FRAME_IN, bottom @ translate(0, 0, -0.12))
    trim.add(v, f, m)
    v, f, m = slab(arched_outline(width, height), PANE_OUT, PANE_IN, bottom)
    panes.add(v, f, m)
    # The mullions stop short of the pane's edges, so no end of a bar shares
    # a plane with a side of the pane.
    v, f, m = slab(cross_outline(width / 2 - 0.05, 0.02, height - 0.08, height * 0.45), MULLION_OUT, MULLION_IN, bottom)
    trim.add(v, f, m)
    trim.add(*layer_box(width + 0.42, 0.1, SILL_OUT, SILL_IN, base @ translate(0.0, 0.0, -height / 2 - 0.15)))
    if shutters:
        # Clear of the frame and its outline, so their faces never overlap.
        for side, lean in ((-1, 0.05), (1, -0.04)):
            trim.add(*layer_box(0.3, height + 0.1, SHUTTER_OUT, SHUTTER_IN, base @ translate(side * (width / 2 + 0.38), 0.0, 0.0) @ rot_y(lean)))


def build_walls_trim(trim: Part, panes: Part) -> None:
    # Corner boards and the band between the floors.
    for sx in (-1, 1):
        for sy in (-1, 1):
            # Stopped short of the walls' own top and foot, so no end shares their plane.
            trim.at(*box(0.32, 0.32, WALL_TOP - 0.1 - WALL_FOOT), x=sx * HALF_WIDTH, y=sy * HALF_DEPTH, z=(WALL_TOP + WALL_FOOT) / 2)
    trim.at(*box(2 * HALF_WIDTH + 0.12, 2 * HALF_DEPTH + 0.12, 0.18), z=BAND_Z)

    # The front: a window each side of the door (crooked shutters), two
    # upstairs, and a round one in the gable — the map's warm windows.
    for side in (-1, 1):
        build_window(trim, panes, FRONT, side * 2.15, 1.85, 1.0, 1.4, shutters=True)
        build_window(trim, panes, FRONT, side * 2.0, 4.15, 0.9, 1.2)
    build_window(trim, panes, (0.0, HALF_DEPTH - 0.05), 0.0, 6.9, 1.1, 1.1, round_window=True)
    build_window(trim, panes, (math.pi, HALF_DEPTH - 0.05), 0.0, 6.9, 1.1, 1.1, round_window=True)
    # Two down, two up, on every other side.
    for face, spread in ((RIGHT, 1.4), (LEFT, 1.4), (BACK, 1.9)):
        for side in (-1, 1):
            build_window(trim, panes, face, side * spread, 1.85, 0.95, 1.3)
            build_window(trim, panes, face, side * spread, 4.15, 0.85, 1.1)


def build_hood(hood: Part) -> None:
    """A little pointed hood over the door, held up by two brackets on the wall."""
    half = 1.2
    eave = 3.2
    peak = 3.9
    slope = (peak - eave) / half
    front = -(PORCH_FRONT - HOOD_INSET)
    hood.add(
        *ribbon_prism(
            [-half, 0.0, half],
            lambda x: peak - slope * abs(x),
            lambda x: peak - slope * abs(x) - 0.16,
            front,
            -(HALF_DEPTH - 0.1),
        )
    )
    for side in (-1, 1):
        verts, faces = extrude_outline([(0.0, 2.8), (0.0, eave + 0.02), (0.65, eave + 0.02)], 0.1, (0.2, 3.1))
        hood.add(verts, faces, translate(side * 0.95, -HALF_DEPTH + 0.02, 0.0) @ rot_z(-math.pi / 2))


def build_chimney(chimney: Part) -> None:
    """A crooked chimney on the right-hand slope, towards the back."""
    x, y = 2.2, 1.2
    chimney.at(*box(0.8, 0.8, 1.9), x=x, y=y, z=7.35)
    chimney.add(*box(0.72, 0.72, 1.1), translate(x - 0.06, y, 8.75) @ rot_y(0.09))
    chimney.add(*box(0.6, 0.6, 0.9), translate(x + 0.02, y, 9.7) @ rot_y(-0.07))
    chimney.add(*box(0.98, 0.98, 0.16), translate(x + 0.06, y, 10.18) @ rot_y(-0.07))


def revolve_hem(profile, segments: int, hem_index: int, wobble: float, lobes: int):
    """A surface of revolution whose ``hem_index`` ring waves up and down — a ghost's skirt."""
    verts = []
    faces = []
    count = len(profile)
    for s in range(segments):
        angle = s * TAU / segments
        lift = wobble * math.cos(lobes * angle)
        for index, (r, z) in enumerate(profile):
            verts.append((r * math.cos(angle), r * math.sin(angle), z + (lift if index == hem_index else 0.0)))
    for s in range(segments):
        nxt = (s + 1) % segments
        for p in range(count - 1):
            faces.append((s * count + p, s * count + p + 1, nxt * count + p + 1, nxt * count + p))
    return verts, faces


def build_ghost(ghost: Part, face: Part) -> None:
    """The map's little ghost: a round head, a flared skirt with a wavy hem, stubby arms."""
    profile = [
        (0.0, 0.55),
        (0.2, 0.51),
        (0.33, 0.38),
        (0.4, 0.17),
        (0.42, -0.08),
        (0.47, -0.33),
        (0.53, -0.5),
        (0.32, -0.42),
        (0.0, -0.34),
    ]
    at = translate(*GHOST_MIDDLE) @ Matrix.Scale(GHOST_SCALE, 4)
    ghost.add(*revolve_hem(profile, 24, 6, 0.07, 6), at)
    for side in (-1, 1):
        ghost.add(*ellipsoid(0.09, 0.09, 0.17, 1), at @ translate(side * 0.44, -0.04, -0.02) @ rot_y(side * 0.7))
    for side in (-1, 1):
        face.add(*ellipsoid(0.055, 0.03, 0.085, 1), at @ translate(side * 0.12, -0.375, 0.2))
    face.add(*ellipsoid(0.06, 0.03, 0.07, 1), at @ translate(0.0, -0.4, 0.0))


# =============================================================================
# Assertions against the emitted vertices
# =============================================================================


def world_verts(obj):
    matrix = obj.matrix_world
    return [matrix @ v.co for v in obj.data.vertices]


def check(objects) -> None:
    every = [v for obj in objects for v in world_verts(obj)]
    reach = max(math.hypot(v.x, v.y) for v in every)
    assert reach <= PLAN_REACH, f"the house reaches {reach:.3f} m in plan, past SPOOKY_HOUSE_PLAN_REACH {PLAN_REACH}"

    # Everything a child could walk into stays inside the walls plus the
    # ground reach; what reaches further starts over her head.
    low = [v for obj in objects for v in world_verts(obj) if v.z < WALK_UNDER]
    wide = max(abs(v.x) for v in low)
    deep = max(abs(v.y) for v in low)
    assert wide <= HALF_WIDTH + GROUND_REACH + 1e-6, f"at child height the house is {wide:.3f} m wide of its middle, past {HALF_WIDTH + GROUND_REACH}"
    assert deep <= HALF_DEPTH + GROUND_REACH + 1e-6, f"at child height the house is {deep:.3f} m deep of its middle, past {HALF_DEPTH + GROUND_REACH}"

    ridge = max(v.z for obj in objects if obj.name == "spooky-roof" for v in world_verts(obj))
    assert abs(ridge - RIDGE) < 1e-4, f"the roof's ridge is at {ridge:.4f} m, not SPOOKY_HOUSE_RIDGE {RIDGE}"

    ghost_low = min(v.z for obj in objects if obj.name == "spooky-ghost" for v in world_verts(obj))
    assert ghost_low > WALK_UNDER, f"the ghost dips to {ghost_low:.3f} m — she must be able to walk under it"

    # The door's paving runs out from under the porch; nothing drawn may hang
    # over it past the porch. All but the ghost stays inside the porch's front,
    # and the ghost (one hull, so judged whole) stays clear to the side.
    porch = PORCH_FRONT - GHOST_PATH_CLEARANCE
    out = max(-v.y for obj in objects if not obj.name.startswith("spooky-ghost") for v in world_verts(obj))
    assert out <= porch, f"the house reaches {out:.3f} m out of its middle, past the porch ({porch:.3f})"
    beside = min(abs(v.x) for obj in objects if obj.name.startswith("spooky-ghost") for v in world_verts(obj))
    clear = DOOR_PATH_HALF_REACH + GHOST_PATH_CLEARANCE
    assert beside >= clear, f"the ghost reaches {beside:.3f} m from the door's axis, over its paving (clear of it from {clear:.3f})"

    triangles = total_triangles()
    assert triangles <= TRIANGLE_BUDGET, f"{triangles} triangles, over the {TRIANGLE_BUDGET} budget"
    print(f"  checks: plan reach {reach:.3f} of {PLAN_REACH}; at child height ±{wide:.3f} × ±{deep:.3f}; "
          f"ridge {ridge:.3f}; ghost floats from {ghost_low:.3f} m, {beside:.3f} m beside the door's axis; "
          f"porch {out:.3f} of {porch:.3f}; {triangles} triangles")


def main() -> None:
    reset_scene()
    coll = collection("spooky_house")
    parts = {name: Part(name) for name in (
        "spooky-plinth", "spooky-walls", "spooky-trim", "spooky-windows", "spooky-door", "spooky-boards",
        "spooky-roof", "spooky-roof-trim", "spooky-hood", "spooky-chimney",
    )}
    build_body(parts["spooky-walls"], parts["spooky-plinth"])
    build_roof(parts["spooky-roof"], parts["spooky-roof-trim"])
    build_door(parts["spooky-door"], parts["spooky-boards"], parts["spooky-trim"])
    build_walls_trim(parts["spooky-trim"], parts["spooky-windows"])
    build_hood(parts["spooky-hood"])
    build_chimney(parts["spooky-chimney"])
    objects = [part.emit(coll) for part in parts.values()]

    ghost = Part("spooky-ghost")
    face = Part("spooky-ghost-face")
    build_ghost(ghost, face)
    objects.append(ghost.emit(coll))
    objects.append(face.emit(coll))
    bpy.context.view_layer.update()

    print("\nspooky_house_build")
    print(summarise(objects))
    check(objects)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("  wrote", BLEND, "\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
