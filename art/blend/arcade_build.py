"""Builds the video game arcade's authored geometry and saves ``art/blend/arcade.blend``.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/arcade_build.py

Issue #791. Jim, 2 December 2026: *"A new building - a video game arcade,
which will contain playable sub-games ... Building modeled in blender."*

**This script is the authoring source**; ``arcade.blend`` is a generated
artefact. ``arcade_export.py`` writes the two ``.glb``\\ s, and
``pnpm run blend:arcade`` runs build → export → pack.

## What it builds

* **The exterior** (collection ``exterior``, nodes ``ext-*``): a giant, chunky
  arcade cabinet you walk into. The doorway is where a cabinet's coin door
  would be; the control deck — a giant joystick and three giant buttons —
  juts out over it as its canopy; a big glowing screen with a pixel-art star
  leans back above that; and the marquee spells ARCADE in 3D letters, ringed
  with chaser bulbs, with a star on the roof.
* **The room** (collection ``room``, nodes ``room-*``): the interior's floor
  with arcade-carpet confetti, four walls (each its own node so the camera
  side can fade), neon stripes and spotlight cans.
* **The cabinets** (collections ``cab-<model>``, nodes ``cab-<model>-*``):
  Keeb-Kerb's, and three cheerful generic shapes, each about its own origin.

## The seam with the Engineer

Shape only — no colour, no material, no vertex colour. One named node per
colour role; ``src/art/models/arcadeStyles.ts`` colours them. Every shared
number is read from ``src/world/arcade/dimensions.ts`` through
``arcade_constants.py`` and asserted against the emitted vertices at the end
of the run. The contract is ``art/blend/ARCADE_CONTRACT.md``.

## Conventions (ART_DIRECTION §7)

* 1 Blender unit = 1 metre. **Blender −Y is the game's +Z** (the exporter's
  ``export_yup`` maps Blender (x, y, z) → glTF (x, z, −y)), so every front
  here faces −Y. Game-frame figures are converted with :func:`gz`.
* Every node leaves at an identity transform, placement baked in.
* Node names are hyphenated, never dotted (three.js strips full stops).
* No randomness: the confetti is laid on a fixed lattice with a fixed jitter
  table, so a re-run is byte-for-byte the same shape.
"""

import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils import geometry as mgeom

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import (  # noqa: E402
    REPO,
    TAU,
    Part,
    bm_lists,
    box,
    collection,
    ellipsoid,
    icosphere,
    reset_scene,
    revolve,
    rounded_box,
    summarise,
    sweep_path,
    tube,
)
from arcade_constants import (  # noqa: E402
    ARCADE_BACK_Z,
    ARCADE_BOUNDING_RADIUS,
    ARCADE_DECK_FRONT_Z,
    ARCADE_DECK_HALF_X,
    ARCADE_DECK_UNDERSIDE_Y,
    ARCADE_DOOR_CORNER_RADIUS,
    ARCADE_DOOR_FRAME_HALF,
    ARCADE_DOOR_FRAME_PROUD,
    ARCADE_DOOR_HALF,
    ARCADE_DOOR_HEIGHT,
    ARCADE_FOOTPRINT_RADIUS,
    ARCADE_FRONT_Z,
    ARCADE_HALF_X,
    ARCADE_TOP_Y,
    ARCADE_VESTIBULE_DEPTH,
    ARCADE_CABINET_DEPTH,
    ARCADE_CABINET_HEIGHT,
    ARCADE_CABINET_PANEL_Y,
    ARCADE_CABINET_SCREEN_Y,
    ARCADE_CABINET_SLOTS,
    ARCADE_CABINET_WIDTH,
    ARCADE_ROOM_HALF_X,
    ARCADE_ROOM_HALF_Z,
    ARCADE_ROOM_WALL_HALF,
    ARCADE_ROOM_WALL_HEIGHT,
)

#: Every cabinet shape the slots name, Keeb-Kerb's first.
CABINET_MODELS = ("keeb", "a", "b", "c")
assert {s["model"] for s in ARCADE_CABINET_SLOTS} <= set(CABINET_MODELS), "a slot names a cabinet shape nobody builds"

BLEND = os.path.join(REPO, "art", "blend", "arcade.blend")

#: The macOS copy of the game's second-choice display face (`src/style.css`:
#: 'Baloo 2', then 'Arial Rounded MT Bold'). Baloo 2 is a web font this repo
#: does not ship, so the sign uses the face the game itself falls back to.
SIGN_FONT = "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"

# =============================================================================
# Budgets (the contract's; asserted at the end of the run)
# =============================================================================

EXTERIOR_TRIANGLE_BUDGET = 9000
ROOM_TRIANGLE_BUDGET = 5000
CABINET_TRIANGLE_BUDGET = 1500

# =============================================================================
# This file's own shape figures — the art, not the contract. Every one is a
# look, owned here, and nothing outside this file builds to it.
# =============================================================================

SINK = 0.3
"""How far the body runs below the ground, for a plot that is not dead flat."""

BODY_BEVEL = 0.15
"""The rounding on every edge where a side panel meets the front, roof or back."""

BASE_TOP_Y = ARCADE_DECK_UNDERSIDE_Y + 0.1
"""The base's top, just inside the deck so the two share no face."""

SCREEN_FOOT_Z = 2.0
"""Where the screen face meets the deck's back, game z."""
SCREEN_TOP = (1.25, 7.9)
"""The screen face's top (game z, y): it leans back 12° as it rises."""
MARQUEE_FRONT_Z = 2.6
MARQUEE_BOTTOM_Y = 8.1
MARQUEE_TOP_Y = 10.5
ROOF_BACK_Y = 9.9

DECK_BACK_Z = SCREEN_FOOT_Z
DECK_FRONT_TOP_Y = 5.15
DECK_BACK_TOP_Y = 5.6
DECK_BEVEL = 0.14

DOOR_FRAME_RADIUS = (ARCADE_DOOR_FRAME_HALF - ARCADE_DOOR_HALF) * 0.5
"""The frame is a round tube whose section exactly spans the frame posts."""


def gz(z: float) -> float:
    """A game-frame z (+Z out of the front door) as Blender y."""
    return -z


# =============================================================================
# 2-D helpers (profiles in the game's (z, y) side plane)
# =============================================================================


def fillet(points, radii, segments: int = 4):
    """A closed polygon with corner ``i`` rounded by ``radii[i]`` (0 = sharp)."""
    out = []
    count = len(points)
    for i in range(count):
        p = Vector(points[i])
        r = radii[i]
        if r <= 0:
            out.append((p.x, p.y))
            continue
        a = Vector(points[i - 1])
        b = Vector(points[(i + 1) % count])
        d1 = (a - p).normalized()
        d2 = (b - p).normalized()
        theta = math.acos(max(-1.0, min(1.0, d1.dot(d2))))
        t = r / math.tan(theta * 0.5)
        start = p + d1 * t
        end = p + d2 * t
        bis = (d1 + d2).normalized()
        centre = p + bis * (r / math.sin(theta * 0.5))
        a0 = math.atan2(start.y - centre.y, start.x - centre.x)
        a1 = math.atan2(end.y - centre.y, end.x - centre.x)
        sweep = a1 - a0
        while sweep > math.pi:
            sweep -= TAU
        while sweep < -math.pi:
            sweep += TAU
        for s in range(segments + 1):
            ang = a0 + sweep * s / segments
            out.append((centre.x + r * math.cos(ang), centre.y + r * math.sin(ang)))
    return out


def signed_area(points) -> float:
    return 0.5 * sum(
        points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1]
        for i in range(len(points))
    )


def offset_polygon(points, d: float):
    """Each vertex moved ``d`` along its inward mitre (positive = inward)."""
    ccw = signed_area(points) > 0
    count = len(points)
    out = []
    for i in range(count):
        p = Vector(points[i])
        a = Vector(points[i - 1])
        b = Vector(points[(i + 1) % count])
        e1 = (p - a).normalized()
        e2 = (b - p).normalized()
        # Inward normal of each edge: left of travel for a CCW polygon.
        n1 = Vector((-e1.y, e1.x)) if ccw else Vector((e1.y, -e1.x))
        n2 = Vector((-e2.y, e2.x)) if ccw else Vector((e2.y, -e2.x))
        m = (n1 + n2).normalized()
        scale = 1.0 / max(0.3, m.dot(n1))
        q = p + m * (d * scale)
        out.append((q.x, q.y))
    return out


def rounded_rect(x0, y0, x1, y1, r_top, r_bottom=0.0, segments=5):
    """A rectangle outline (x, y), CCW, its top corners rounded by ``r_top``."""
    pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return fillet(pts, [r_bottom, r_bottom, r_top, r_top], segments)


def star_outline(outer: float, inner: float, points: int = 5, spin: float = math.pi / 2):
    out = []
    for i in range(points * 2):
        r = outer if i % 2 == 0 else inner
        a = spin + i * math.pi / points
        out.append((r * math.cos(a), r * math.sin(a)))
    return out


def prism_x(profile_zy, x0: float, x1: float, bevel: float = 0.0, bevel_segments: int = 2,
            bevel_all: bool = False):
    """A solid from a closed (game z, y) side profile, extruded across x.

    The caps are single n-gons (the exporter's tessellation handles a concave
    one correctly; it is the fan-from-a-centre shortcut that cannot), and
    ``bevel`` rounds every edge round each cap — the corners a child sees —
    leaving the long edges along x sharp unless ``bevel_all``.
    """
    bm = bmesh.new()
    left = [bm.verts.new((x0, gz(z), y)) for z, y in profile_zy]
    right = [bm.verts.new((x1, gz(z), y)) for z, y in profile_zy]
    count = len(profile_zy)
    cap_l = bm.faces.new(left)
    cap_r = bm.faces.new(list(reversed(right)))
    for i in range(count):
        j = (i + 1) % count
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        if bevel_all:
            edges = list(bm.edges)
        else:
            edges = list(set(cap_l.edges) | set(cap_r.edges))
        bmesh.ops.bevel(
            bm, geom=edges, offset=bevel, segments=bevel_segments, profile=0.5,
            affect="EDGES", clamp_overlap=True,
        )
    return bm_lists(bm)


def slab_xy(outline_xy, y_front: float, y_back: float):
    """A solid from a closed outline in the Blender XZ plane (x, up), between
    two Blender y planes. For anything standing in a facade: a door, a frame,
    a window pane, a star.
    """
    bm = bmesh.new()
    front = [bm.verts.new((x, y_front, z)) for x, z in outline_xy]
    back = [bm.verts.new((x, y_back, z)) for x, z in outline_xy]
    count = len(outline_xy)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(count):
        j = (i + 1) % count
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm_lists(bm)


# =============================================================================
# Mesh plumbing
# =============================================================================


def to_object(name: str, verts, faces, coll=None) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.validate(verbose=False)
    obj = bpy.data.objects.new(name, mesh)
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def boolean_difference(verts, faces, cutters):
    """``verts``/``faces`` minus every cutter, by the exact solver; as lists."""
    target = to_object("__bool-target", verts, faces)
    made = [target]
    for index, (cv, cf) in enumerate(cutters):
        cutter = to_object(f"__bool-cutter-{index}", cv, cf)
        cutter.hide_render = True
        made.append(cutter)
        mod = target.modifiers.new(name=f"cut{index}", type="BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.object = cutter
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = target.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    out_v = [tuple(v.co) for v in mesh.vertices]
    out_f = [tuple(p.vertices) for p in mesh.polygons]
    evaluated.to_mesh_clear()
    for obj in made:
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(data)
    return out_v, out_f


def drop_faces(verts, faces, predicate):
    """Faces for which ``predicate(list_of_vertex_positions)`` is false."""
    kept = [f for f in faces if not predicate([Vector(verts[i]) for i in f])]
    return verts, kept


def on_plane(axis: int, value: float, tol: float = 1e-3):
    return lambda pts: all(abs(p[axis] - value) < tol for p in pts)


def text_mesh(body: str, size: float, depth: float):
    """The string as a mesh in the XZ plane facing −Y, centred on its own
    bounds, ``depth`` thick from y = −depth/2 to +depth/2."""
    assert os.path.exists(SIGN_FONT), f"{SIGN_FONT} is missing — the sign's face"
    font = bpy.data.fonts.load(SIGN_FONT, check_existing=True)
    curve = bpy.data.curves.new("__sign", type="FONT")
    curve.body = body
    curve.font = font
    curve.size = size
    curve.extrude = depth * 0.5
    curve.resolution_u = 2
    curve.align_x = "CENTER"
    curve.fill_mode = "BOTH"
    obj = bpy.data.objects.new("__sign", curve)
    bpy.context.scene.collection.objects.link(obj)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(depsgraph)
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


def face_uvs(verts, faces, frame_inv: Matrix, lo, hi, front_axis=(0.0, -1.0, 0.0)):
    """UVs for a painted panel: every polygon on the ``front_axis`` side of the
    panel (in its own frame, judged by where the face sits relative to the
    panel's centre — never by its winding) is projected straight on, u across x, ``v`` written
    ``(top − z) / height`` to cancel the exporter's ``1 − v`` — the library's
    and the Reptile House's convention, painted through
    ``planarUvCanvasTexture`` (flipY = true). Every other polygon is parked
    at (0.02, 0.02), which the canvas must keep as plain fill.
    """
    front = Vector(front_axis)
    local = [frame_inv @ Vector(v) for v in verts]
    centre = sum(local, Vector()) / len(local)
    uvs = []
    for face in faces:
        pts = [local[i] for i in face]
        # Which way the face looks, by where it sits — never by its winding.
        out = sum(pts, Vector()) / len(pts) - centre
        if out.length > 1e-9 and out.normalized().dot(front) > 0.7:
            uvs.append([
                ((p.x - lo[0]) / (hi[0] - lo[0]), (hi[1] - p.z) / (hi[1] - lo[1])) for p in pts
            ])
        else:
            uvs.append([(0.02, 0.02)] * len(face))
    return uvs


def outward(verts, faces):
    """``faces`` rewound so each one's normal points away from the primitive's
    centre. For a convex primitive only — every painted panel here is a box.

    ``blendkit.box`` winds its faces inward. ``Part.emit`` recalculates normals
    after the UVs are set and reverses the loops of every face it flips, while
    the UVs stay written in the order they were given — so a painted face that
    reaches ``emit`` wound inward comes out with its corners' UVs rotated. A
    face that already points out is left alone by the recalculation.
    """
    centre = sum((Vector(v) for v in verts), Vector()) / len(verts)
    out = []
    for face in faces:
        pts = [Vector(verts[i]) for i in face]
        mid = sum(pts, Vector()) / len(pts)
        out.append(tuple(reversed(face)) if mgeom.normal(pts).dot(mid - centre) < 0 else tuple(face))
    return out


def painted_box(part, width: float, depth: float, height: float, frame: Matrix) -> None:
    """A painted panel: a thin box placed by ``frame`` whose local −Y face —
    the one she looks at — carries the whole 0..1 canvas, upright. Registered
    for :func:`assert_painted`, which checks the emitted mesh against ``frame``."""
    verts, faces = box(width, depth, height)
    faces = outward(verts, faces)
    verts = [tuple(frame @ Vector(v)) for v in verts]
    uvs = face_uvs(verts, faces, frame.inverted(), (-width / 2, -height / 2), (width / 2, height / 2))
    part.add(verts, faces, uvs=uvs)
    painted_panel(part.name, frame, width, height)


# The panel each painted node was authored against: ``{node: (frame, width,
# height)}``. ``frame`` is the panel's own frame — origin at its centre, local
# −Y out of the face she looks at, +X to her right, +Z up — so
# :func:`assert_painted` can check the finished mesh against what was meant
# rather than against the code that produced it.
PAINTED_PANELS: dict = {}


def painted_panel(name: str, frame: Matrix, width: float, height: float) -> None:
    assert name not in PAINTED_PANELS, f"{name} registered as a painted panel twice"
    PAINTED_PANELS[name] = (frame.copy(), width, height)


def assert_painted(objects) -> None:
    """Every painted node's canvas lands on the face she looks at, upright.

    Measured on the **emitted** mesh — after ``Part.emit`` has welded and
    recalculated its normals, which reverses the loops of any face wound the
    wrong way — so it sees what the exporter will write. For each node with a
    UV layer:

    * the polygons carrying the canvas (anything not parked at (0.02, 0.02))
      all face the panel's outward axis, and the face that points along that
      axis is not parked;
    * every one of their corners holds exactly the UV its position asks for —
      ``u`` growing to her right, ``v = (top − z) / height`` — so the canvas is
      neither mirrored nor rotated (``planarUvCanvasTexture``, flipY = true);
    * between them they span 0..1 both ways.

    #791: the cabinets shipped with the canvas on the back of every screen
    and marquee, because the front was chosen by a winding the primitive had
    the wrong way round. Nothing else in the build could see it.
    """
    for name, obj in objects.items():
        mesh = obj.data
        if not mesh.uv_layers:
            continue
        assert name in PAINTED_PANELS, f"{name} carries UVs but was never registered as a painted panel"
        frame, width, height = PAINTED_PANELS[name]
        rot = frame.to_3x3()
        outward = (rot @ Vector((0.0, -1.0, 0.0))).normalized()
        inverse = frame.inverted()
        world = obj.matrix_world
        layer = mesh.uv_layers[0].data
        painted = 0
        lo_u = lo_v = 1e9
        hi_u = hi_v = -1e9
        for poly in mesh.polygons:
            corners = [tuple(layer[i].uv) for i in poly.loop_indices]
            parked = all(abs(u - 0.02) < 1e-6 and abs(v - 0.02) < 1e-6 for u, v in corners)
            facing = poly.normal.dot(outward)
            off = math.degrees(math.acos(max(-1.0, min(1.0, facing))))
            if parked:
                assert facing < 0.999, (
                    f"{name}: the face she looks at (polygon {poly.index}, normal "
                    f"{tuple(round(c, 3) for c in poly.normal)}) is parked at (0.02, 0.02) — "
                    f"the canvas is on some other face"
                )
                continue
            assert facing > 0.999, (
                f"{name}: polygon {poly.index} carries the canvas but faces "
                f"{tuple(round(c, 3) for c in poly.normal)}, {off:.1f}° off its outward axis "
                f"{tuple(round(c, 3) for c in outward)}"
            )
            painted += 1
            for loop_index, (u, v) in zip(poly.loop_indices, corners):
                local = inverse @ (world @ mesh.vertices[mesh.loops[loop_index].vertex_index].co)
                want_u = (local.x + width * 0.5) / width
                want_v = (height * 0.5 - local.z) / height
                assert abs(u - want_u) < 1e-3 and abs(v - want_v) < 1e-3, (
                    f"{name}: polygon {poly.index}'s corner at panel ({local.x:.3f}, {local.z:.3f}) holds "
                    f"UV ({u:.3f}, {v:.3f}) where it wants ({want_u:.3f}, {want_v:.3f}) — "
                    f"the canvas is mirrored or rotated"
                )
                lo_u, hi_u, lo_v, hi_v = min(lo_u, u), max(hi_u, u), min(lo_v, v), max(hi_v, v)
        assert painted, f"{name} carries UVs but no polygon holds the canvas"
        assert max(abs(lo_u), abs(lo_v), abs(hi_u - 1.0), abs(hi_v - 1.0)) < 1e-3, (
            f"{name}: the canvas spans u {lo_u:.3f}..{hi_u:.3f}, v {lo_v:.3f}..{hi_v:.3f}, not 0..1"
        )
        print(f"  {name}: canvas on {painted} face(s) facing {tuple(round(c, 3) for c in outward)}, upright")


# =============================================================================
# The exterior
# =============================================================================


def body_profile():
    """The cabinet's side silhouette, game (z, y), CCW seen from +X."""
    pts = [
        (ARCADE_BACK_Z, -SINK),
        (ARCADE_FRONT_Z, -SINK),
        (ARCADE_FRONT_Z, BASE_TOP_Y),
        (SCREEN_FOOT_Z, BASE_TOP_Y),
        SCREEN_TOP,
        (MARQUEE_FRONT_Z, MARQUEE_BOTTOM_Y),
        (MARQUEE_FRONT_Z, MARQUEE_TOP_Y),
        (ARCADE_BACK_Z, ROOF_BACK_Y),
    ]
    radii = [0.0, 0.0, 0.0, 0.0, 0.12, 0.2, 0.5, 0.5]
    return fillet(pts, radii, 4)


def screen_frame():
    """The screen face's own frame: origin on the face at mid-height of the
    visible screen, local −Y out of the face, local +Z up along it."""
    foot = Vector((SCREEN_FOOT_Z, BASE_TOP_Y))
    top = Vector(SCREEN_TOP)
    along = (top - foot).normalized()
    tilt = math.atan2(-along.x, along.y)  # how far it leans back from vertical
    y_mid = (DECK_BACK_TOP_Y + SCREEN_TOP[1]) * 0.5 + 0.05
    t = (y_mid - foot.y) / (top.y - foot.y)
    z_mid = foot.x + (top.x - foot.x) * t
    matrix = Matrix.Translation((0.0, gz(z_mid), y_mid)) @ Matrix.Rotation(-tilt, 4, "X")
    usable = (SCREEN_TOP[1] - 0.1 - (DECK_BACK_TOP_Y + 0.12)) / math.cos(tilt)
    return matrix, usable


def build_exterior(coll):
    parts = {}

    def part(name):
        parts.setdefault(name, Part(name))
        return parts[name]

    hx = ARCADE_HALF_X
    vest_back = ARCADE_FRONT_Z - ARCADE_VESTIBULE_DEPTH

    # --- the body, with the vestibule and two porthole windows cut in ---------
    verts, faces = prism_x(body_profile(), -hx, hx, bevel=BODY_BEVEL)
    door_outline = rounded_rect(
        -ARCADE_DOOR_HALF, -SINK - 0.5, ARCADE_DOOR_HALF, ARCADE_DOOR_HEIGHT,
        ARCADE_DOOR_CORNER_RADIUS, segments=5,
    )
    cutters = [slab_xy(door_outline, gz(ARCADE_FRONT_Z + 0.5), gz(vest_back))]
    window_pts = [(WINDOW_RADIUS * math.cos(a), WINDOW_RADIUS * math.sin(a))
                  for a in (i * TAU / WINDOW_SIDES for i in range(WINDOW_SIDES))]
    for side in (-1, 1):
        outline = [(side * WINDOW_X + x, WINDOW_Y + z) for x, z in window_pts]
        cutters.append(slab_xy(outline, gz(ARCADE_FRONT_Z + 0.5), gz(ARCADE_FRONT_Z - WINDOW_RECESS)))
    verts, faces = boolean_difference(verts, faces, cutters)
    # The faces the cutters left at the bottom of each recess are where the
    # door and the panes stand: delete them, so each is one surface, not two
    # in one plane (ART_DIRECTION §7). And nothing below the ground is drawn.
    verts, faces = drop_faces(verts, faces, on_plane(1, gz(vest_back)))
    verts, faces = drop_faces(verts, faces, on_plane(1, gz(ARCADE_FRONT_Z - WINDOW_RECESS)))
    verts, faces = drop_faces(verts, faces, on_plane(2, -SINK))
    part("ext-body").add(verts, faces)

    # --- the inner doors: the vestibule's back wall ---------------------------
    door_v, door_f = slab_xy(door_outline, gz(vest_back), gz(vest_back - 0.2))
    part("ext-door").add(door_v, door_f)
    # A raised centre stile between the two leaves, and the porthole windows.
    part("ext-door-frame").add(*rounded_box(0.16, 0.08, ARCADE_DOOR_HEIGHT + SINK - 0.2, 0.03, 1),
                               Matrix.Translation((0.0, gz(vest_back), (ARCADE_DOOR_HEIGHT - SINK - 0.2) * 0.5)))
    for side in (-1, 1):
        v, f = tube(0.34, 0.08, 14)
        part("ext-door-windows").add(
            v, f, Matrix.Translation((side * 0.72, gz(vest_back - 0.04), 2.35)) @ Matrix.Rotation(math.radians(90), 4, "X"))

    # --- the porthole windows' panes, at the bottom of their recesses ---------
    for side in (-1, 1):
        outline = [(side * WINDOW_X + x, WINDOW_Y + z) for x, z in window_pts]
        part("ext-windows").add(*slab_xy(outline, gz(ARCADE_FRONT_Z - WINDOW_RECESS), gz(ARCADE_FRONT_Z - WINDOW_RECESS - 0.1)))

    # --- the door frame: one fat round tube round the opening -----------------
    part("ext-door-frame").add(*door_frame_tube(gz(ARCADE_FRONT_Z + ARCADE_DOOR_FRAME_PROUD - DOOR_FRAME_RADIUS), -SINK))

    # --- the control deck: the canopy over the door ---------------------------
    deck_profile = [
        (DECK_BACK_Z, ARCADE_DECK_UNDERSIDE_Y),
        (ARCADE_DECK_FRONT_Z, ARCADE_DECK_UNDERSIDE_Y),
        (ARCADE_DECK_FRONT_Z, DECK_FRONT_TOP_Y),
        (DECK_BACK_Z, DECK_BACK_TOP_Y),
    ]
    part("ext-deck").add(*prism_x(deck_profile, -ARCADE_DECK_HALF_X, ARCADE_DECK_HALF_X,
                                  bevel=DECK_BEVEL, bevel_all=True))

    def deck_top(z):
        t = (z - DECK_BACK_Z) / (ARCADE_DECK_FRONT_Z - DECK_BACK_Z)
        return DECK_BACK_TOP_Y + (DECK_FRONT_TOP_Y - DECK_BACK_TOP_Y) * t

    slope = math.atan2(DECK_BACK_TOP_Y - DECK_FRONT_TOP_Y, ARCADE_DECK_FRONT_Z - DECK_BACK_Z)
    on_deck = Matrix.Rotation(slope, 4, "X")  # tilt an upright part to the deck's face

    # The joystick: a dust washer, a shaft and a big round ball.
    jx, jz = STICK_AT
    base = Matrix.Translation((jx, gz(jz), deck_top(jz) - 0.02)) @ on_deck
    part("ext-stick").add(*tube(0.62, 0.12, 20), base)
    part("ext-stick").add(*tube(0.15, STICK_LENGTH, 12), base)
    part("ext-stick-ball").add(*ellipsoid(0.55, 0.55, 0.5, 2), base @ Matrix.Translation((0, 0, STICK_LENGTH + 0.38)))

    # Three giant domed buttons.
    button = [(0.0, 0.0), (0.5, 0.0), (0.5, 0.2), (0.44, 0.3), (0.28, 0.36), (0.0, 0.38)]
    for name, (bx, bz) in zip(("ext-button-a", "ext-button-b", "ext-button-c"), BUTTONS_AT):
        m = Matrix.Translation((bx, gz(bz), deck_top(bz) - 0.03)) @ on_deck
        part(name).add(*revolve(button, 18), m)

    # Two glowing coin slots on the deck's front edge — the "insert coin" lamps.
    fascia_y = (ARCADE_DECK_UNDERSIDE_Y + DECK_FRONT_TOP_Y) * 0.5
    for side in (-1, 1):
        part("ext-coin-lamps").add(*rounded_box(0.9, 0.12, 0.26, 0.06, 1),
                                   Matrix.Translation((side * 1.4, gz(ARCADE_DECK_FRONT_Z + 0.01), fascia_y)))

    # --- the screen -----------------------------------------------------------
    frame, usable = screen_frame()
    bezel_h = usable
    part("ext-bezel").add(*rounded_box(2 * (hx - 0.55), 0.22, bezel_h, 0.12, 2),
                          frame @ Matrix.Translation((0, -0.02, 0)))
    screen_w = 2 * (hx - 1.05)
    screen_h = bezel_h - 0.42
    painted_box(part("ext-screen"), screen_w, 0.06, screen_h, frame @ Matrix.Translation((0, -0.14, 0)))
    pixel = 0.2
    pixel_art(part("ext-pixels-star"), STAR_PIXELS, pixel, frame, 0.0, 0.0)
    for side in (-1, 1):
        pixel_art(part("ext-pixels-heart"), HEART_PIXELS, pixel * 0.75, frame, side * 3.1, -0.05)

    # A neon tube round the bezel.
    nh = bezel_h * 0.5 + 0.08
    nw = hx - 0.55 + 0.08
    loop = fillet([(-nw, -nh), (nw, -nh), (nw, nh), (-nw, nh)], [0.2] * 4, 3)
    neon = [tuple(frame @ Vector((x, -0.13, z))) for x, z in loop]
    normal = (frame.to_3x3() @ Vector((0, -1, 0))).normalized()
    part("ext-neon").add(*sweep_path(neon, 0.07, sides=6, up=tuple(normal), closed=True))

    # --- the marquee: a light box, the ARCADE letters, the chaser bulbs ------
    mq_lo = MARQUEE_BOTTOM_Y + 0.25
    mq_hi = MARQUEE_TOP_Y - 0.52
    box_w = 2 * (hx - 0.75)
    box_h = mq_hi - mq_lo
    mq_mid = (mq_lo + mq_hi) * 0.5
    part("ext-marquee").add(*rounded_box(box_w, 0.2, box_h, 0.08, 2),
                            Matrix.Translation((0, gz(MARQUEE_FRONT_Z + 0.06), mq_mid)))
    face_y = gz(MARQUEE_FRONT_Z + 0.16)
    lv, lf, (lw, lh) = text_mesh("ARCADE", 1.0, LETTER_DEPTH)
    scale = min(LETTER_CAP / lh, (box_w - 1.4) / lw)
    part("ext-letters").add(lv, lf, Matrix.Translation((0, face_y - LETTER_DEPTH * 0.5 + 0.03, mq_mid)) @ Matrix.Diagonal((scale, 1.0, scale, 1.0)))
    # Bulbs round the light box, inset from its edge; alternate nodes so the
    # two can be lit out of phase for a chase.
    inset = 0.17
    rx, rz = box_w * 0.5 - inset, box_h * 0.5 - inset
    perimeter = 4 * (rx + rz)
    count = int(round(perimeter / BULB_SPACING / 2)) * 2
    for i in range(count):
        s = perimeter * i / count
        if s < 2 * rx:
            x, z = -rx + s, -rz
        elif s < 2 * rx + 2 * rz:
            x, z = rx, -rz + (s - 2 * rx)
        elif s < 4 * rx + 2 * rz:
            x, z = rx - (s - 2 * rx - 2 * rz), rz
        else:
            x, z = -rx, rz - (s - 4 * rx - 2 * rz)
        part("ext-bulbs-a" if i % 2 == 0 else "ext-bulbs-b").add(
            *icosphere(BULB_RADIUS, 1), Matrix.Translation((x, face_y - 0.02, mq_mid + z)))

    # --- trim: a fat rail round each upper side panel (the T-moulding) -------
    profile = body_profile()
    # Every profile point from the screen's foot round over the top to the back.
    foot = next(i for i, p in enumerate(profile) if abs(p[0] - SCREEN_FOOT_Z) < 1e-4 and abs(p[1] - BASE_TOP_Y) < 1e-4)
    upper = [p for p in profile[foot + 1:] if p[1] >= TRIM_BELT_Y]
    loop2d = [(SCREEN_FOOT_Z, TRIM_BELT_Y)] + upper + [(ARCADE_BACK_Z, TRIM_BELT_Y)]
    loop2d = offset_polygon(loop2d, TRIM_INSET)
    for side in (-1, 1):
        pts3 = [(side * (hx - TRIM_INSET), gz(z), y) for z, y in loop2d]
        part("ext-trim").add(*sweep_path(pts3, TRIM_RADIUS, sides=8, up=(1.0, 0.0, 0.0), closed=True))

    # --- side art: a big star on each side panel ------------------------------
    for side in (-1, 1):
        outline = star_outline(1.35, 0.62)
        v, f = slab_xy(outline, -0.07, 0.07)
        m = (Matrix.Translation((side * hx, gz(SIDE_STAR_AT[0]), SIDE_STAR_AT[1]))
             @ Matrix.Rotation(math.radians(90 * side), 4, "Z"))
        part("ext-side-art").add(v, f, m)

    # --- rainbow racing stripes over the roof, front to back -----------------
    # The roof is the biggest thing the game's camera sees, looking down at
    # 38°; plain, it is a lot of purple. Each stripe is a thin shell lying on
    # the roof's own filleted profile, so it bends over the marquee's top.
    roof = roof_polyline()
    shell = offset_polyline(roof, ROOF_STRIPE_THICKNESS) + list(reversed(roof))
    for index, name in enumerate(ROOF_STRIPES):
        x0 = (index - len(ROOF_STRIPES) * 0.5) * ROOF_STRIPE_WIDTH
        part(name).add(*prism_x(shell, x0, x0 + ROOF_STRIPE_WIDTH))

    # --- the star on the roof -------------------------------------------------
    sz = TOPPER_Z
    roof_y = roof_height_at(sz)
    outline = star_outline(TOPPER_RADIUS, TOPPER_RADIUS * 0.48)
    leg_drop = TOPPER_RADIUS * math.sin(math.radians(54))
    centre_y = roof_y + leg_drop - 0.12
    part("ext-topper").add(*prism_star(outline, TOPPER_DEPTH), Matrix.Translation((0, gz(sz), centre_y)))

    objects = {name: p.emit(coll) for name, p in sorted(parts.items())}
    return objects


def door_frame_tube(plane_y: float, foot: float):
    """The fat round tube that frames the doorway, standing in the Blender
    plane ``y = plane_y`` from ``foot`` up: its section exactly spans the
    frame posts (x ±ARCADE_DOOR_HALF to ±ARCADE_DOOR_FRAME_HALF), its inner
    edge follows the opening's rounded head. The same frame outside and in."""
    r = DOOR_FRAME_RADIUS
    cx = ARCADE_DOOR_HALF + r
    path = [(-cx, foot)]
    corner_r = ARCADE_DOOR_CORNER_RADIUS + r
    for side, start, stop in ((-1, math.pi, math.pi / 2), (1, math.pi / 2, 0.0)):
        ccx = side * (ARCADE_DOOR_HALF - ARCADE_DOOR_CORNER_RADIUS)
        ccz = ARCADE_DOOR_HEIGHT - ARCADE_DOOR_CORNER_RADIUS
        for step in range(7):
            a = start + (stop - start) * step / 6
            path.append((ccx + corner_r * math.cos(a), ccz + corner_r * math.sin(a)))
    path.append((cx, foot))
    return sweep_path([(x, plane_y, z) for x, z in path], r, sides=10, up=(0.0, 1.0, 0.0), closed=False)


def prism_star(outline, depth):
    """A star extruded ``depth`` along Y with softly bevelled edges."""
    bm = bmesh.new()
    front = [bm.verts.new((x, -depth / 2, z)) for x, z in outline]
    back = [bm.verts.new((x, depth / 2, z)) for x, z in outline]
    n = len(outline)
    f1 = bm.faces.new(front)
    f2 = bm.faces.new(list(reversed(back)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    edges = list(set(f1.edges) | set(f2.edges))
    bmesh.ops.bevel(bm, geom=edges, offset=0.07, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    return bm_lists(bm)


def roof_polyline():
    """The roof's line, game (z, y), from the marquee's front top round to
    just short of the back fillet: the profile points over y 9.5 that are not
    on the back face."""
    profile = body_profile()
    start = next(i for i, p in enumerate(profile) if p[0] >= MARQUEE_FRONT_Z - 1e-4 and p[1] > MARQUEE_TOP_Y - 0.6)
    line = [p for p in profile[start:] if p[0] > ARCADE_BACK_Z + 0.4]
    return line


def offset_polyline(points, d: float):
    """An open polyline moved ``d`` along its outward (left-of-travel, the
    profile running front to back over the top) normal."""
    out = []
    count = len(points)
    for i in range(count):
        p = Vector(points[i])
        a = Vector(points[max(i - 1, 0)])
        b = Vector(points[min(i + 1, count - 1)])
        t = (b - a).normalized()
        n = Vector((-t.y, t.x))
        if n.y < 0:
            n = -n
        q = p + n * d
        out.append((q.x, q.y))
    return out


def roof_height_at(z: float) -> float:
    """The roof's height at game ``z``, measured off the filleted profile."""
    best = None
    profile = body_profile()
    for i in range(len(profile)):
        a, b = profile[i], profile[(i + 1) % len(profile)]
        if min(a[0], b[0]) - 1e-9 <= z <= max(a[0], b[0]) + 1e-9 and a[1] > 8 and b[1] > 8 and a[0] != b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            y = a[1] + (b[1] - a[1]) * t
            best = y if best is None else max(best, y)
    assert best is not None, f"no roof over z {z}"
    return best


def pixel_art(target: Part, rows, pixel: float, frame: Matrix, cx: float, cz: float):
    """A picture of chunky pixels standing proud of the screen, one box per
    horizontal run (a row of six lit pixels is one box, not six)."""
    height = len(rows)
    width = max(len(r) for r in rows)
    for row_index, row in enumerate(rows):
        col = 0
        while col < len(row):
            if row[col] != "#":
                col += 1
                continue
            start = col
            while col < len(row) and row[col] == "#":
                col += 1
            run = col - start
            x = cx + (start + run * 0.5 - width * 0.5) * pixel
            z = cz + (height * 0.5 - row_index - 0.5) * pixel
            target.add(*box(run * pixel, 0.08, pixel), frame @ Matrix.Translation((x, -0.19, z)))


# The look's own figures, kept together.
WINDOW_RADIUS = 0.85
WINDOW_SIDES = 18
WINDOW_X = 4.0
WINDOW_Y = 2.3
WINDOW_RECESS = 0.16
STICK_AT = (-3.7, 3.3)
STICK_LENGTH = 0.75
BUTTONS_AT = ((0.9, 3.45), (2.6, 3.25), (4.3, 3.45))
LETTER_DEPTH = 0.24
LETTER_CAP = 1.05
BULB_RADIUS = 0.1
BULB_SPACING = 0.46
TRIM_BELT_Y = 4.95
TRIM_INSET = 0.06
TRIM_RADIUS = 0.13
SIDE_STAR_AT = (-1.6, 6.9)
ROOF_STRIPES = ("ext-stripe-a", "ext-stripe-b", "ext-stripe-c", "ext-stripe-d")
ROOF_STRIPE_WIDTH = 0.75
ROOF_STRIPE_THICKNESS = 0.06
TOPPER_Z = 0.4
TOPPER_RADIUS = 1.05
TOPPER_DEPTH = 0.5

STAR_PIXELS = [
    "....#....",
    "...###...",
    "...###...",
    "#########",
    ".#######.",
    "..#####..",
    "..##.##..",
    ".##...##.",
    ".#.....#.",
]
HEART_PIXELS = [
    ".##.##.",
    "#######",
    "#######",
    ".#####.",
    "..###..",
    "...#...",
]


# =============================================================================
# Assertions — the contract, measured off what was emitted
# =============================================================================


def world_verts(obj):
    return [obj.matrix_world @ v.co for v in obj.data.vertices]


def assert_exterior(objects) -> None:
    vest_back = ARCADE_FRONT_Z - ARCADE_VESTIBULE_DEPTH
    reach = 0.0
    top = -1e9
    for name, obj in objects.items():
        for v in world_verts(obj):
            gx, gy, gzv = v.x, v.z, -v.y  # back to the game frame
            reach = max(reach, math.hypot(gx, gzv))
            top = max(top, gy)
            if gy < ARCADE_DECK_UNDERSIDE_Y - 1e-3:
                in_body = abs(gx) <= ARCADE_HALF_X + 1e-3 and ARCADE_BACK_Z - 1e-3 <= gzv <= ARCADE_FRONT_Z + 1e-3
                in_post = (ARCADE_DOOR_HALF - 1e-3 <= abs(gx) <= ARCADE_DOOR_FRAME_HALF + 1e-3
                           and ARCADE_FRONT_Z - 1e-3 <= gzv <= ARCADE_FRONT_Z + ARCADE_DOOR_FRAME_PROUD + 1e-3)
                # The frame's lintel arches over the doorway, no lower than the
                # doorway's own head: the same height a child walks under.
                in_lintel = (abs(gx) <= ARCADE_DOOR_FRAME_HALF + 1e-3
                             and ARCADE_FRONT_Z - 1e-3 <= gzv <= ARCADE_FRONT_Z + ARCADE_DOOR_FRAME_PROUD + 1e-3
                             and gy >= ARCADE_DOOR_HEIGHT - ARCADE_DOOR_CORNER_RADIUS - 1e-3)
                assert in_body or in_post or in_lintel, (
                    f"{name} has a vertex at child height outside the solid the contract states: "
                    f"({gx:.3f}, {gy:.3f}, {gzv:.3f})"
                )
                # The vestibule is clear: nothing but the door at its back.
                if (abs(gx) < ARCADE_DOOR_HALF - 1e-3 and vest_back + 0.05 < gzv < ARCADE_FRONT_Z - 1e-3
                        and 0.0 < gy < ARCADE_DOOR_HEIGHT - ARCADE_DOOR_CORNER_RADIUS):
                    raise AssertionError(f"{name} stands in the vestibule at ({gx:.3f}, {gy:.3f}, {gzv:.3f})")
    assert reach <= ARCADE_FOOTPRINT_RADIUS, f"the exterior reaches {reach:.3f} m in plan, past the {ARCADE_FOOTPRINT_RADIUS} m plot"
    assert top <= ARCADE_TOP_Y, f"the exterior's top is {top:.3f} m, over ARCADE_TOP_Y {ARCADE_TOP_Y}"
    print(f"  exterior: reach {reach:.3f} m (plot {ARCADE_FOOTPRINT_RADIUS}, bounding {ARCADE_BOUNDING_RADIUS}), top {top:.3f} m")
    print(f"  doorway clear {2 * ARCADE_DOOR_HALF:.2f} × {ARCADE_DOOR_HEIGHT:.2f} m, vestibule back at z {vest_back:.2f}")


def triangles(objs) -> int:
    total = 0
    for obj in objs:
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


# =============================================================================
# The room
# =============================================================================


def box_between(x0, x1, z0, z1, y0, y1, drop_bottom=True):
    """An axis-aligned box from game-frame extents, as Blender lists. Its
    bottom face is dropped by default: everything here stands on a floor."""
    verts = [
        (x0, gz(z0), y0), (x1, gz(z0), y0), (x1, gz(z1), y0), (x0, gz(z1), y0),
        (x0, gz(z0), y1), (x1, gz(z0), y1), (x1, gz(z1), y1), (x0, gz(z1), y1),
    ]
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
    if not drop_bottom:
        faces.append((3, 2, 1, 0))
    return verts, faces


def build_room(coll):
    parts = {}

    def part(name):
        parts.setdefault(name, Part(name))
        return parts[name]

    hx, hz, w = ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_Z, ARCADE_ROOM_WALL_HALF
    height = ARCADE_ROOM_WALL_HEIGHT

    # The floor slab, to the walls' outer faces, so the doorway's threshold
    # has floor under it. Its top is the floor; nothing draws its underside.
    part("room-floor").add(*box_between(-hx - w, hx + w, -hz - w, hz + w, -FLOOR_THICKNESS, 0.0))

    # The walls. North and south run the full width; east and west stand
    # between them, so no two walls overlap at a corner (two tops in one
    # plane) — the corner's end faces are dropped, being inside the wall
    # they butt against.
    def wall(name, x0, x1, z0, z1, cut=None):
        v, f = box_between(x0, x1, z0, z1, 0.0, height)
        if cut is not None:
            v, f = boolean_difference(v, f, [cut])
            v, f = drop_faces(v, f, on_plane(2, 0.0))
        part(name).add(v, f)

    wall("room-wall-n", -hx - w, hx + w, -hz - w, -hz + w)
    door_outline = rounded_rect(
        -ARCADE_DOOR_HALF, -1.0, ARCADE_DOOR_HALF, ARCADE_DOOR_HEIGHT,
        ARCADE_DOOR_CORNER_RADIUS, segments=5,
    )
    wall("room-wall-s", -hx - w, hx + w, hz - w, hz + w,
         cut=slab_xy(door_outline, gz(hz + w + 0.5), gz(hz - w - 0.5)))
    wall("room-wall-w", -hx - w, -hx + w, -hz + w, hz - w)
    wall("room-wall-e", hx - w, hx + w, -hz + w, hz - w)
    for name in ("room-wall-w", "room-wall-e"):
        p = parts[name]
        # The east and west walls' end faces stand against the north and
        # south walls' inner faces: hidden, so not drawn.
        keep = []
        for face in p.faces:
            zs = {round(-p.verts[i][1], 6) for i in face}
            if len(zs) == 1 and abs(abs(next(iter(zs))) - (hz - w)) < 1e-6:
                continue
            keep.append(face)
        p.faces = keep

    # The way out, marked: the exterior's own door frame, standing the same
    # 0.2 m proud of the south wall's inner face into the room (its posts are
    # solid at child height: x ±1.5..±2.1, z 6.5..6.7 room-local).
    inner_s = hz - w
    part("room-door-frame").add(*door_frame_tube(gz(inner_s - ARCADE_DOOR_FRAME_PROUD + DOOR_FRAME_RADIUS), 0.0))

    # Neon: a pink zigzag along the north wall and a blue one along the west,
    # above the cabinets, standing off the wall on little clips (the clips
    # are the tube itself touching the wall at each turn).
    inner_n = -hz + w
    inner_w = -hx + w
    zig = []
    count = 24
    for i in range(count + 1):
        x = -hx + w + 0.6 + (2 * (hx - w) - 1.2) * i / count
        y = NEON_Y + (NEON_AMPLITUDE if i % 2 else -NEON_AMPLITUDE)
        zig.append((x, gz(inner_n + NEON_STANDOFF), y))
    part("room-neon-pink").add(*sweep_path(zig, NEON_RADIUS, sides=6, up=(0.0, 1.0, 0.0), closed=False))
    zig = []
    count = 16
    for i in range(count + 1):
        z = -hz + w + 0.6 + (2 * (hz - w) - 1.2) * i / count
        y = NEON_Y + (NEON_AMPLITUDE if i % 2 else -NEON_AMPLITUDE)
        zig.append((inner_w + NEON_STANDOFF, gz(z), y))
    part("room-neon-blue").add(*sweep_path(zig, NEON_RADIUS, sides=6, up=(1.0, 0.0, 0.0), closed=False))

    # Spotlight cans on the north and west wall tops, leaning in over the floor.
    cans = [(x, -hz, 0.0) for x in (-7.0, -3.5, 0.0, 3.5, 7.0)] + [(-hx, z, 90.0) for z in (-3.2, 0.4, 4.0)]
    for x, z, yaw in cans:
        # Built facing +Z (into the room from the north wall), then turned.
        turn = Matrix.Rotation(math.radians(yaw), 4, "Z")
        at = Matrix.Translation((x, gz(z), height))
        bracket = at @ turn
        part("room-lamps").add(*box(0.18, 0.5, 0.12), bracket @ Matrix.Translation((0.0, -0.25 + 0.05, 0.06)))
        lean = Matrix.Translation((0.0, -0.45, 0.32)) @ Matrix.Rotation(math.radians(-55), 4, "X")
        can = bracket @ lean
        part("room-lamps").add(*tube(0.2, 0.42, 14, z0=-0.21), can)
        part("room-lamps").add(*tube(0.06, 0.3, 6, z0=-0.3), bracket @ Matrix.Translation((0.0, -0.32, 0.0)))
        part("room-lamp-glow").add(*tube(0.165, 0.03, 10, z0=-0.225), can)

    # The carpet: confetti on a fixed lattice with a fixed jitter, three
    # colours, three shapes. 2 cm proud — a distinct plane, never the
    # floor's own — and drawn without bottoms.
    shapes = (
        star_outline(0.26, 0.12),
        [(0.2 * math.cos(a), 0.2 * math.sin(a)) for a in (i * TAU / 8 for i in range(8))],
        [(-0.3, -0.06), (-0.1, 0.1), (0.1, -0.06), (0.3, 0.1), (0.3, -0.02), (0.1, -0.18), (-0.1, -0.02), (-0.3, -0.18)],
    )
    names = ("room-confetti-a", "room-confetti-b", "room-confetti-c")
    cols = int((2 * (hx - w)) / CONFETTI_STEP)
    rows = int((2 * (hz - w)) / CONFETTI_STEP)
    for r in range(rows):
        for c in range(cols):
            k = r * cols + c
            jx, jz, spin = JITTER[k % len(JITTER)]
            x = -hx + w + (c + 0.5 + jx) * CONFETTI_STEP
            z = -hz + w + (r + 0.5 + jz) * CONFETTI_STEP
            if under_a_cabinet(x, z):
                continue  # nobody sees carpet under a cabinet
            outline = shapes[(k * 7 + r) % 3]
            m = Matrix.Translation((x, gz(z), 0.0)) @ Matrix.Rotation(spin, 4, "Z")
            part(names[(k + r) % 3]).add(*confetti(outline, CONFETTI_PROUD), m)

    return {name: p.emit(coll) for name, p in sorted(parts.items())}


def under_a_cabinet(x: float, z: float) -> bool:
    """Is room-local (x, z) within any slot's cabinet footprint (plus a hand)?"""
    for slot in ARCADE_CABINET_SLOTS:
        turned = slot["facing"] % 180 != 0
        hw = (ARCADE_CABINET_DEPTH if turned else ARCADE_CABINET_WIDTH) * 0.5 + 0.2
        hd = (ARCADE_CABINET_WIDTH if turned else ARCADE_CABINET_DEPTH) * 0.5 + 0.2
        if abs(x - slot["x"]) < hw and abs(z - slot["z"]) < hd:
            return True
    return False


def confetti(outline_xy, proud):
    """A flat shape lying ``proud`` over the floor: its top only.

    No sides and no bottom. Two centimetres of edge is invisible from a
    camera pitched at 38°, and drawing it cost more than half of the room's
    triangles and bytes (the sides are hard 90° creases, so every edge vertex
    is split). The top is its own plane, 2 cm over the floor's, so the two
    never fight (ART_DIRECTION §7).
    """
    n = len(outline_xy)
    verts = [(x, y, proud) for x, y in outline_xy]
    cx = sum(p[0] for p in outline_xy) / n
    cy = sum(p[1] for p in outline_xy) / n
    verts.append((cx, cy, proud))
    faces = [(i, (i + 1) % n, n) for i in range(n)]
    return verts, faces


FLOOR_THICKNESS = 0.3
NEON_Y = 3.55
NEON_AMPLITUDE = 0.16
NEON_STANDOFF = 0.09
NEON_RADIUS = 0.07
CONFETTI_STEP = 1.6
CONFETTI_PROUD = 0.02
#: A fixed jitter table (fractions of a lattice step, and a spin), so the
#: carpet is irregular without a random number generator.
JITTER = [
    (0.12, -0.18, 0.3), (-0.2, 0.1, 1.9), (0.25, 0.22, 4.1), (-0.08, -0.25, 2.6),
    (0.18, 0.05, 5.2), (-0.24, -0.1, 0.9), (0.05, 0.27, 3.4), (-0.15, 0.2, 1.2),
    (0.27, -0.06, 2.2), (-0.03, -0.14, 4.8), (0.14, 0.12, 0.5), (-0.27, 0.03, 3.9),
    (0.08, -0.26, 5.9), (-0.12, 0.24, 2.9), (0.22, -0.2, 1.6),
]


# =============================================================================
# The cabinets
# =============================================================================


def build_cabinet(model: str, coll):
    """One cabinet, about its own origin: floor centre, screen facing +Z."""
    parts = {}

    def part(suffix):
        name = f"cab-{model}-{suffix}"
        parts.setdefault(name, Part(name))
        return parts[name]

    half_w = ARCADE_CABINET_WIDTH * 0.5
    half_d = ARCADE_CABINET_DEPTH * 0.5
    trim_r = CAB_TRIM_RADIUS
    side = half_w - trim_r  # the body's side faces; the trim rides on them
    back = -half_d + trim_r
    top = ARCADE_CABINET_HEIGHT
    panel_y = ARCADE_CABINET_PANEL_Y

    profile_pts = [
        (back, 0.0),
        (CAB_BASE_FRONT_Z, 0.0),
        (CAB_BASE_FRONT_Z, panel_y - 0.12),
        (CAB_SCREEN_FOOT_Z, panel_y - 0.12),
        (CAB_SCREEN_TOP_Z, CAB_SCREEN_TOP_Y),
        (CAB_MARQUEE_Z, CAB_SCREEN_TOP_Y + 0.08),
        (CAB_MARQUEE_Z, top),
        (back, top - 0.08),
    ]
    radii = [0.0, 0.0, 0.0, 0.0, 0.03, 0.04, 0.12, 0.12]
    profile = fillet(profile_pts, radii, 3)
    v, f = prism_x(profile, -side, side, bevel=0.04, bevel_segments=1)
    v, f = drop_faces(v, f, on_plane(2, 0.0))
    part("body").add(v, f)

    # The T-moulding round each side.
    for sx in (-1, 1):
        loop = [(sx * side, gz(z), y) for z, y in offset_polygon(profile, 0.0)]
        part("trim").add(*sweep_path(loop, trim_r, sides=6, up=(1.0, 0.0, 0.0), closed=True))

    # The control panel: a sloped slab whose front edge is the footprint's.
    panel = [
        (CAB_SCREEN_FOOT_Z - 0.05, panel_y - 0.14),
        (half_d, panel_y - 0.14),
        (half_d, panel_y),
        (CAB_SCREEN_FOOT_Z - 0.05, panel_y + 0.1),
    ]
    part("panel").add(*prism_x(panel, -side, side, bevel=0.025, bevel_segments=1, bevel_all=True))
    slope = math.atan2(0.1, half_d - (CAB_SCREEN_FOOT_Z - 0.05))

    def panel_top(z):
        z0 = CAB_SCREEN_FOOT_Z - 0.05
        return panel_y + 0.1 - 0.1 * (z - z0) / (half_d - z0)

    on_panel = Matrix.Rotation(slope, 4, "X")
    sx_, sz_ = -0.38, 0.3
    base = Matrix.Translation((sx_, gz(sz_), panel_top(sz_) - 0.01)) @ on_panel
    part("stick").add(*tube(0.075, 0.02, 10), base)
    part("stick").add(*tube(0.022, 0.15, 6), base)
    part("ball").add(*ellipsoid(0.065, 0.065, 0.06, 1), base @ Matrix.Translation((0, 0, 0.19)))
    for bx, bz in ((-0.02, 0.33), (0.17, 0.28), (0.36, 0.33)):
        m = Matrix.Translation((bx, gz(bz), panel_top(bz) - 0.01)) @ on_panel
        part("buttons").add(*tube(0.055, 0.04, 10), m)

    # The screen: a bezel lying on the leaning face, the painted screen on it.
    foot = Vector((CAB_SCREEN_FOOT_Z, panel_y - 0.12))
    head = Vector((CAB_SCREEN_TOP_Z, CAB_SCREEN_TOP_Y))
    along = (head - foot).normalized()
    tilt = math.atan2(-along.x, along.y)
    y_mid = ARCADE_CABINET_SCREEN_Y
    t = (y_mid - foot.y) / (head.y - foot.y)
    z_mid = foot.x + (head.x - foot.x) * t
    frame = Matrix.Translation((0.0, gz(z_mid), y_mid)) @ Matrix.Rotation(-tilt, 4, "X")
    part("bezel").add(*rounded_box(2 * side - 0.12, 0.06, CAB_BEZEL_H, 0.04, 1), frame @ Matrix.Translation((0, -0.01, 0)))
    sw, sh = CAB_SCREEN_W, CAB_SCREEN_H
    painted_box(part("screen"), sw, 0.02, sh, frame @ Matrix.Translation((0, -0.045, 0)))

    # The marquee: a painted light box on the marquee's face.
    mq_lo = CAB_SCREEN_TOP_Y + 0.14
    mq_hi = top - 0.1
    mw, mh = 2 * side - 0.14, mq_hi - mq_lo
    painted_box(part("marquee"), mw, 0.04, mh, Matrix.Translation((0.0, gz(CAB_MARQUEE_Z + 0.01), (mq_lo + mq_hi) * 0.5)))

    # The crest over the marquee — each shape's silhouette — and its side art.
    crest_depth = CAB_MARQUEE_Z - back
    crest_y = gz((CAB_MARQUEE_Z + back) * 0.5 - 0.02)
    crest = CRESTS[model](side)
    if crest is not None:
        part("body").add(*slab_xy([(x, top - 0.05 + z) for x, z in crest], crest_y - crest_depth * 0.45, crest_y + crest_depth * 0.45))

    art_x = side + 0.012
    for sx in (-1, 1):
        turn = Matrix.Rotation(math.radians(90 * sx), 4, "Z")
        for (az, ay, kind, size) in SIDE_ART[model]:
            if kind == "star":
                outline = star_outline(size, size * 0.46)
            elif kind == "dot":
                outline = [(size * math.cos(a), size * math.sin(a)) for a in (i * TAU / 10 for i in range(10))]
            else:  # "bolt"
                outline = [(x * size, z * size) for x, z in BOLT]
            v, f = slab_xy(outline, -0.012, 0.012)
            part("art").add(v, f, Matrix.Translation((sx * art_x, gz(az), ay)) @ turn)

    if model == "keeb":
        # Bubbles drifting up each side — Keeb-Kerb's motif, before the
        # Engineer has drawn the hero: round, floaty, nobody's logo.
        for sx in (-1, 1):
            for bz, by, br in KEEB_BUBBLES:
                part("bubbles").add(*icosphere_scaled(br, (0.35, 1.0, 1.0)),
                                    Matrix.Translation((sx * (side + 0.0), gz(bz), by)))
        # The star topper, glowing, standing on the crest.
        outline = star_outline(0.3, 0.14)
        part("topper").add(*prism_star(outline, 0.12), Matrix.Translation((0.0, gz(-0.15), top + 0.42)))

    return {name: p.emit(coll) for name, p in sorted(parts.items())}


def icosphere_scaled(radius, scale):
    v, f = icosphere(radius, 1)
    return [(p[0] * scale[0], p[1] * scale[1], p[2] * scale[2]) for p in v], f


def crest_rounded(side):
    """A soft dome across the top."""
    pts = []
    for i in range(13):
        a = math.pi * i / 12
        pts.append((side * math.cos(a), 0.22 * math.sin(a)))
    return pts


def crest_scallops(side):
    """Three scallops, like a shell or a cloud."""
    pts = [(side, 0.0)]
    for k in range(3):
        cx = side - (2 * k + 1) * side / 3
        r = side / 3
        for i in range(1, 8):
            a = math.pi * i / 8
            pts.append((cx + r * math.cos(a), 0.06 + 0.2 * math.sin(a)))
    pts.append((-side, 0.0))
    return pts


def crest_crown(side):
    """Three rounded points, like a crown."""
    return [(side, 0.0), (side, 0.18), (side * 0.62, 0.34), (side * 0.36, 0.14), (0.0, 0.4),
            (-side * 0.36, 0.14), (-side * 0.62, 0.34), (-side, 0.18), (-side, 0.0)]


def crest_cloud(side):
    """Keeb-Kerb's: a big soft cloud, its star topper on top — the upper
    envelope of three overlapping bumps, sampled across, so the outline never
    crosses itself."""
    bumps = ((side * 0.6, side * 0.42, 0.1), (0.0, side * 0.52, 0.16), (-side * 0.6, side * 0.42, 0.1))
    pts = [(side, 0.0)]
    steps = 18
    for i in range(steps + 1):
        x = side - 2 * side * i / steps
        height = 0.0
        for cx, r, lift in bumps:
            dx = x - cx
            if abs(dx) < r:
                height = max(height, lift + 0.7 * math.sqrt(r * r - dx * dx))
        pts.append((x, max(height, 0.04)))
    pts.append((-side, 0.0))
    return pts


CRESTS = {"keeb": crest_cloud, "a": crest_rounded, "b": crest_scallops, "c": crest_crown}

#: Side art per shape: (game z, y, kind, size), cabinet-local, on each side panel.
SIDE_ART = {
    "keeb": [(-0.2, 1.95, "star", 0.22), (0.0, 0.55, "star", 0.14)],
    "a": [(-0.2, 1.85, "star", 0.24), (-0.15, 0.6, "star", 0.16)],
    "b": [(-0.22, 1.9, "dot", 0.16), (-0.05, 1.35, "dot", 0.1), (-0.25, 0.55, "dot", 0.2)],
    "c": [(-0.18, 1.75, "bolt", 0.5), (-0.1, 0.55, "star", 0.15)],
}
BOLT = [(0.12, 0.5), (-0.22, -0.02), (0.0, -0.02), (-0.14, -0.5), (0.24, 0.08), (0.02, 0.08)]
KEEB_BUBBLES = [(-0.35, 1.3, 0.1), (-0.05, 1.05, 0.07), (-0.38, 0.85, 0.06), (-0.18, 2.35, 0.08)]

CAB_TRIM_RADIUS = 0.035
CAB_BASE_FRONT_Z = 0.22
CAB_SCREEN_FOOT_Z = 0.12
CAB_SCREEN_TOP_Z = -0.04
CAB_SCREEN_TOP_Y = 2.24
CAB_MARQUEE_Z = 0.2
CAB_BEZEL_H = 0.9
CAB_SCREEN_W = 1.0
CAB_SCREEN_H = 0.74


# =============================================================================
# Assertions for the room and the cabinets
# =============================================================================


def assert_room(objects) -> None:
    hx, hz, w = ARCADE_ROOM_HALF_X, ARCADE_ROOM_HALF_Z, ARCADE_ROOM_WALL_HALF
    for name, obj in objects.items():
        for v in world_verts(obj):
            gx, gy, gzv = v.x, v.z, -v.y
            assert abs(gx) <= hx + w + 1e-3 and abs(gzv) <= hz + w + 1e-3, (
                f"{name} reaches past the room's outer walls at ({gx:.3f}, {gzv:.3f})"
            )
            # The doorway is clear: nothing stands in the hole in the south wall.
            if (abs(gx) < ARCADE_DOOR_HALF - 1e-3 and hz - w + 1e-3 < gzv < hz + w - 1e-3
                    and 1e-3 < gy < ARCADE_DOOR_HEIGHT - ARCADE_DOOR_CORNER_RADIUS):
                raise AssertionError(f"{name} stands in the doorway at ({gx:.3f}, {gy:.3f}, {gzv:.3f})")
    # The walls' faces are where dimensions.ts says, measured.
    north = objects["room-wall-n"]
    zs = sorted({round(-v.y, 4) for v in world_verts(north)})
    assert abs(zs[0] - (-hz - w)) < 1e-3 and abs(zs[-1] - (-hz + w)) < 1e-3, f"north wall faces at {zs[0]}, {zs[-1]}"
    tops = max(v.z for o in objects.values() if o.name.startswith("room-wall") for v in world_verts(o))
    assert abs(tops - ARCADE_ROOM_WALL_HEIGHT) < 1e-3, f"walls are {tops:.3f} m, not {ARCADE_ROOM_WALL_HEIGHT}"
    print(f"  room: {2 * hx:.1f} × {2 * hz:.1f} m to the wall centres, walls {ARCADE_ROOM_WALL_HEIGHT} m, doorway clear")


def assert_cabinet(model, objects) -> None:
    hw, hd = ARCADE_CABINET_WIDTH * 0.5, ARCADE_CABINET_DEPTH * 0.5
    lo_z, hi_z, top = 1e9, -1e9, -1e9
    for name, obj in objects.items():
        for v in world_verts(obj):
            gx, gy, gzv = v.x, v.z, -v.y
            assert abs(gx) <= hw + 1e-3 and abs(gzv) <= hd + 1e-3, (
                f"{name} reaches outside the {ARCADE_CABINET_WIDTH} × {ARCADE_CABINET_DEPTH} m footprint "
                f"at ({gx:.3f}, {gy:.3f}, {gzv:.3f})"
            )
            lo_z, hi_z, top = min(lo_z, gzv), max(hi_z, gzv), max(top, gy)
    assert hi_z > hd - 0.01 and lo_z < -hd + 0.01, f"cab-{model} does not fill its footprint's depth ({lo_z:.3f}..{hi_z:.3f})"
    screen = objects[f"cab-{model}-screen"]
    ys = [v.z for v in world_verts(screen)]
    centre = (min(ys) + max(ys)) * 0.5
    assert abs(centre - ARCADE_CABINET_SCREEN_Y) < 0.03, f"cab-{model}'s screen centre is {centre:.3f}, not {ARCADE_CABINET_SCREEN_Y}"
    assert len(screen.data.uv_layers) == 1, f"cab-{model}-screen has no UVs"
    print(f"  cab-{model}: footprint ok, top {top:.3f} m, screen centre {centre:.3f} m")


# =============================================================================
# Main
# =============================================================================


def main() -> None:
    reset_scene()
    print("\narcade_build")
    exterior = build_exterior(collection("exterior"))
    assert_exterior(exterior)
    assert_painted(exterior)
    ext_tris = triangles(exterior.values())
    print(summarise(exterior.values()))
    print(f"  exterior: {len(exterior)} nodes, {ext_tris} triangles (budget {EXTERIOR_TRIANGLE_BUDGET})")
    assert ext_tris <= EXTERIOR_TRIANGLE_BUDGET, f"exterior is {ext_tris} triangles, over {EXTERIOR_TRIANGLE_BUDGET}"

    room = build_room(collection("room"))
    assert_room(room)
    assert_painted(room)
    room_tris = triangles(room.values())
    print(summarise(room.values()))
    print(f"  room: {len(room)} nodes, {room_tris} triangles (budget {ROOM_TRIANGLE_BUDGET})")
    assert room_tris <= ROOM_TRIANGLE_BUDGET, f"room is {room_tris} triangles, over {ROOM_TRIANGLE_BUDGET}"

    for model in CABINET_MODELS:
        cab = build_cabinet(model, collection(f"cab-{model}"))
        assert_cabinet(model, cab)
        assert_painted(cab)
        tris = triangles(cab.values())
        print(summarise(cab.values()))
        print(f"  cab-{model}: {len(cab)} nodes, {tris} triangles (budget {CABINET_TRIANGLE_BUDGET})")
        assert tris <= CABINET_TRIANGLE_BUDGET, f"cab-{model} is {tris} triangles, over {CABINET_TRIANGLE_BUDGET}"

    for font in list(bpy.data.fonts):
        if font.users == 0:
            bpy.data.fonts.remove(font)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    print("  saved", BLEND, "\n")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
