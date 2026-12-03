"""Builds the arcade's claw machine (#825) into ``art/blend/claw_machine.blend``.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/claw_machine_build.py

``claw_machine_export.py`` then writes ``src/art/assets/clawMachine.glb``.

A freestanding, four-sided machine for the middle of the arcade room: a
pink cabinet with a glass case, a claw on a gantry, a round prize chute with
a door, a joystick and a drop button on the front ledge, a pit of toy
capsules, and a starry marquee on top. The camera zooms in on it to play, so
the claw, the glass and the capsules are modelled to read close up.

**Everything the game needs is asserted here**, against the numbers in
``src/world/arcade/clawMachineDimensions.ts`` (read through
``claw_machine_constants.py``). That covers:

* the footprint, every glass face and the pit floor;
* the gantry, the claw's rest, lowest and closing angles, and its clearance
  of the glass and the pile anywhere in the play area;
* the chute and the prize door;
* the capsule's radius;
* that no two capsules, and no capsule and the glass or the chute, overlap.

Space: machine-local game axes (x right, y up, z front), built in Blender as
``blendkit`` describes (Blender −Y is the game's +Z). Static parts leave
Blender at an identity transform. A moving part's node sits at its pivot
(``Part.emit(location=...)``). The prongs also carry a rest yaw, so that
closing is one turn about their own local X. The pile is static, and the one
grabbable capsule is a template, its two halves' nodes at its centre.
"""

import math
import os
import random
import sys
import traceback

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import claw_machine_constants as C  # noqa: E402
from blendkit import (  # noqa: E402
    REPO,
    TAU,
    Part,
    collection,
    extrude_outline,
    flat_top_box,
    reset_scene,
    revolve,
    rounded_box,
    summarise,
    sweep_path,
    tube,
)

BLEND = os.path.join(REPO, "art", "blend", "claw_machine.blend")

#: Game (x, y up, z front) → Blender (x, −z, y): a proper rotation, so winding survives.
G = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
G3 = G.to_3x3()


def P(x, y, z) -> Vector:
    """A game-space point in Blender."""
    return Vector((x, -z, y))


def game(part: Part, verts, faces, matrix: Matrix | None = None, uvs=None) -> Part:
    """Add a primitive authored in game axes, optionally moved by a game-space matrix."""
    return part.add(verts, faces, G @ (matrix or Matrix()), uvs=uvs)


def blender_at(part: Part, verts, faces, x, y, z, rot: Matrix | None = None) -> Part:
    """Add a ``blendkit`` primitive (authored in Blender axes, z up) centred on a game point."""
    m = Matrix.Translation(P(x, y, z))
    if rot is not None:
        m = m @ rot
    return part.add(verts, faces, m)


def gbox(part: Part, x0, x1, y0, y1, z0, z1, radius=0.0, segments=2, flat_top=False, flat_bottom=False) -> Part:
    """A box between game-space bounds; rounded if ``radius``."""
    sx, sy, sz = x1 - x0, z1 - z0, y1 - y0
    centre = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    if radius <= 0:
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        verts = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
                 (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        return blender_at(part, verts, faces, *centre)
    if flat_top or flat_bottom:
        verts, faces = flat_top_box(sx, sy, sz, radius, segments)
        rot = Matrix.Rotation(math.pi, 4, "X") if flat_bottom else None
        return blender_at(part, verts, faces, *centre, rot=rot)
    verts, faces = rounded_box(sx, sy, sz, radius, segments)
    return blender_at(part, verts, faces, *centre)


def star_outline(outer, inner, points=5, round_points=True):
    """A soft five-point star in its own plane, one point up."""
    out = []
    n = points * 2
    for i in range(n):
        a = math.pi / 2 + i * TAU / n
        r = outer if i % 2 == 0 else inner
        out.append((r * math.cos(a), r * math.sin(a)))
    if not round_points:
        return out
    # Round every corner a little: replace each vertex by two pulled towards its neighbours.
    soft = []
    for i in range(n):
        p = Vector(out[i])
        a = Vector(out[i - 1])
        b = Vector(out[(i + 1) % n])
        t = 0.16 if i % 2 == 0 else 0.10
        soft.append(tuple(p.lerp(a, t)))
        soft.append(tuple(p.lerp(b, t)))
    return soft


def star_prism(part: Part, centre, outer, inner, depth, facing="front") -> Part:
    """A star prism standing proud of a face. ``facing``: front, back, left, right or up."""
    verts, faces = extrude_outline(star_outline(outer, inner), depth)
    # extrude_outline: outline in Blender XZ (game x, y), depth along Blender Y (game −z).
    turn = {
        "front": Matrix(),
        "back": Matrix.Rotation(math.pi, 4, "Z"),
        "right": Matrix.Rotation(math.pi / 2, 4, "Z"),
        "left": Matrix.Rotation(-math.pi / 2, 4, "Z"),
    }[facing]
    return blender_at(part, verts, faces, *centre, rot=turn)


def low_sphere(radius, segments=8, rings=4, squash=(1.0, 1.0, 1.0)):
    """A latitude-longitude sphere in game axes, poles on Y: cheaper than an icosphere for small bits."""
    profile = [(0.0, -radius)] + [
        (radius * math.sin(math.pi * k / rings), -radius * math.cos(math.pi * k / rings)) for k in range(1, rings)
    ] + [(0.0, radius)]
    verts, faces = revolve(profile, segments)   # about Blender Z
    sx, sy, sz = squash
    # revolve is in Blender axes (z up); hand back game axes (y up).
    return [(v[0] * sx, v[2] * sy, -v[1] * sz) for v in verts], faces


def catmull(points, per=4):
    """A smooth open curve through ``points`` (Catmull–Rom), for prongs a camera looks at closely."""
    pts = [Vector(p) for p in points]
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(i - 1, 0)]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[min(i + 2, len(pts) - 1)]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1])
    return [tuple(p) for p in out]


def emit(part: Part, coll, pivot=None, yaw_deg=None, smooth=True, sharp_deg=46.0):
    """Emit a part; a moving part's vertices are re-authored about its pivot (and yaw)."""
    if pivot is not None:
        origin = P(*pivot)
        inv = Matrix.Rotation(-math.radians(yaw_deg), 3, "Z") if yaw_deg else Matrix.Identity(3)
        part.verts = [tuple(inv @ (Vector(v) - origin)) for v in part.verts]
        obj = part.emit(coll, location=origin, smooth=smooth, sharp_deg=sharp_deg)
        if yaw_deg:
            obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        return obj
    return part.emit(coll, smooth=smooth, sharp_deg=sharp_deg)


def prune(obj, *planes):
    """Delete the hidden faces of an emitted node (ART_DIRECTION §7: delete, never nudge).

    Each plane is ``(axis, sign, value)`` in game space: a face goes if its normal
    is ``sign`` along ``axis`` and every one of its vertices lies at ``value`` on
    that axis. Done after :func:`emit`, so the faces that stay keep the normals a
    closed solid gave them. Each plane has to find at least one face.
    """
    import bmesh

    to_world = obj.matrix_basis   # no parents; matrix_world is stale until the view layer updates
    turn = to_world.to_3x3()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    gone = []
    for axis, sign, value in planes:
        hit = []
        for face in bm.faces:
            n = G3.inverted() @ (turn @ face.normal)
            if n[axis] * sign < 0.999:
                continue
            if all(abs((G3.inverted() @ (to_world @ v.co))[axis] - value) < 1e-5 for v in face.verts):
                hit.append(face)
        assert hit, f"{obj.name}: no face facing {'+' if sign > 0 else '-'}{'xyz'[axis]} at {value}"
        gone.extend(f for f in hit if f not in gone)
    bmesh.ops.delete(bm, geom=gone, context="FACES_ONLY")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(gone)


# =============================================================================
# The cabinet
# =============================================================================


def build_cabinet(coll):
    body = Part("body")
    # The base: flat on the floor (sunk 2 cm so it never shares the floor's plane), rounded above.
    gbox(body, -C.BASE_X, C.BASE_X, -0.02, C.BASE_TOP_Y, C.BASE_Z[0], C.BASE_Z[1], C.BASE_RADIUS, 3, flat_bottom=True)
    # The roof housing: its underside is the case's ceiling.
    gbox(body, -C.BASE_X, C.BASE_X, C.GLASS_TOP_Y, C.ROOF_TOP_Y, C.BASE_Z[0], C.BASE_Z[1], 0.05, 3)
    # Hidden: the base's top lies inside the pit floor, and the case's ceiling faces
    # down where the camera never looks (its ink hung 2 cm into the rails).
    prune(emit(body, coll), (1, 1, C.BASE_TOP_Y), (1, -1, C.GLASS_TOP_Y))

    trim = Part("trim")
    # Corner posts, the glass planes through their middles.
    px = (C.GLASS_MAX_X + C.GLASS_THICK / 2)
    for x in (-px, px):
        for z in (C.GLASS_MIN_Z - C.GLASS_THICK / 2, C.GLASS_MAX_Z + C.GLASS_THICK / 2):
            gbox(trim, x - C.POST / 2, x + C.POST / 2, C.POST_Y[0], C.POST_Y[1], z - C.POST / 2, z + C.POST / 2, C.POST_RADIUS, 2)
    # Lips round the glass's foot and head, between the posts, kept just outside the glass.
    inner_x = px - C.POST / 2 + 0.005
    inner_z = (C.GLASS_MIN_Z - C.GLASS_THICK / 2 + C.POST / 2 - 0.005, C.GLASS_MAX_Z + C.GLASS_THICK / 2 - C.POST / 2 + 0.005)
    for y0, y1 in (C.LIP_FOOT_Y, C.LIP_HEAD_Y):
        gbox(trim, -inner_x, inner_x, y0, y1, C.GLASS_MAX_Z + 0.002, C.GLASS_MAX_Z + C.LIP_DEPTH - 0.01, 0.02, 1)
        gbox(trim, -inner_x, inner_x, y0, y1, C.GLASS_MIN_Z - C.LIP_DEPTH + 0.01, C.GLASS_MIN_Z - 0.002, 0.02, 1)
        for sign in (-1, 1):
            x_in, x_out = sign * (C.GLASS_MAX_X + 0.002), sign * (C.GLASS_MAX_X + C.LIP_DEPTH - 0.01)
            gbox(trim, min(x_in, x_out), max(x_in, x_out), y0, y1, inner_z[0], inner_z[1], 0.02, 1)
    # The prize door's frame, proud of the base's front.
    front = C.BASE_Z[1]
    dx0, dx1 = C.DOOR_X - C.DOOR_HALF_WIDTH, C.DOOR_X + C.DOOR_HALF_WIDTH
    f, proud = C.DOOR_FRAME, C.DOOR_FRAME_PROUD
    zf = (front - 0.02, front + proud)
    gbox(trim, dx0 - f, dx0, C.DOOR_BOTTOM_Y - f, C.DOOR_TOP_Y + f, *zf, 0.01)
    gbox(trim, dx1, dx1 + f, C.DOOR_BOTTOM_Y - f, C.DOOR_TOP_Y + f, *zf, 0.01)
    gbox(trim, dx0 - f + 0.004, dx1 + f - 0.004, C.DOOR_TOP_Y, C.DOOR_TOP_Y + f, zf[0], zf[1] - 0.003, 0.01)
    gbox(trim, dx0 - f + 0.004, dx1 + f - 0.004, C.DOOR_BOTTOM_Y - f, C.DOOR_BOTTOM_Y, zf[0], zf[1] - 0.003, 0.01)
    # The coin box: stands well up off the ledge, so its top is nowhere near the ledge's.
    cx, cz = C.COIN_AT
    pad, box_top, sink = C.COIN_BOX["pad"], C.PANEL_Y + C.COIN_BOX["top"], C.PANEL_Y - C.COIN_BOX["sink"]
    gbox(trim, cx - C.COIN[0] / 2 - pad, cx + C.COIN[0] / 2 + pad, sink, box_top,
         cz - C.COIN[1] / 2 - pad, cz + C.COIN[1] / 2 + pad, 0.008, flat_bottom=True)
    prune(emit(trim, coll), (1, -1, sink))

    hollow = Part("hollow")
    # Behind the door: a dark face standing proud of the base, its edges tucked into the frame,
    # so the flap swings out from darkness. Only its front can be seen.
    tuck = 0.01
    gbox(hollow, dx0 - tuck, dx1 + tuck, C.DOOR_BOTTOM_Y - tuck, C.DOOR_TOP_Y + tuck,
         front - 0.01, front + C.HOLLOW_PROUD)
    # Down the chute: a dark disc over the pit floor, its rim in the chute's wall. Only its top shows.
    r_in = C.CHUTE_RADIUS - C.CHUTE_WALL
    dark_y = C.PIT_FLOOR_Y + C.CHUTE_DARK_Y
    verts, faces = tube(r_in + 0.004, 0.004, sides=C.CHUTE_SIDES, z0=-0.004)
    blender_at(hollow, verts, faces, C.CHUTE_X, dark_y, C.CHUTE_Z)
    obj = emit(hollow, coll, smooth=False)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # (Blender axes here: the game's +Z is −Y, its up is +Z.)
    door = [f for f in bm.faces if f.normal.y < -0.999 and abs(f.calc_center_median().y + (front + C.HOLLOW_PROUD)) < 1e-5]
    disc = [f for f in bm.faces if f.normal.z > 0.999 and abs(f.calc_center_median().z - dark_y) < 1e-5]
    assert door and disc, f"hollow: found {len(door)} door faces and {len(disc)} chute faces to keep"
    keep = set(door + disc)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep], context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()

    floor = Part("pit-floor")
    gbox(floor, C.GLASS_MIN_X + 0.001, C.GLASS_MAX_X - 0.001, C.PIT_FLOOR_Y - C.PIT_THICK, C.PIT_FLOOR_Y,
         C.GLASS_MIN_Z + 0.001, C.GLASS_MAX_Z - 0.001)
    emit(floor, coll, smooth=False)

    ledge = Part("panel")
    gbox(ledge, -C.LEDGE_X, C.LEDGE_X, C.LEDGE_BOTTOM_Y, C.PANEL_Y, C.LEDGE_BACK_Z, C.HALF_Z, C.LEDGE_RADIUS, 3, flat_top=True)
    emit(ledge, coll)

    coin = Part("coin-slot")
    slot_top = C.PANEL_Y + C.COIN_BOX["top"] + C.COIN_PROUD
    slot_bottom = C.PANEL_Y + C.COIN_BOX["top"] - 0.012
    gbox(coin, cx - C.COIN[0] / 2, cx + C.COIN[0] / 2, slot_bottom, slot_top, cz - C.COIN[1] / 2, cz + C.COIN[1] / 2,
         0.006, flat_bottom=True)
    prune(emit(coin, coll), (1, -1, slot_bottom))   # inside the box

    art = Part("art")
    mid_z = (C.BASE_Z[0] + C.BASE_Z[1]) / 2
    star_prism(art, (0.30, 0.50, front + 0.006), 0.15, 0.072, 0.03, "front")
    star_prism(art, (0.0, 0.52, C.BASE_Z[0] - 0.006), 0.22, 0.105, 0.03, "back")
    star_prism(art, (C.BASE_X + 0.006, 0.52, mid_z), 0.22, 0.105, 0.03, "right")
    star_prism(art, (-C.BASE_X - 0.006, 0.52, mid_z), 0.22, 0.105, 0.03, "left")
    emit(art, coll)


def build_controls(coll):
    sx, sz = C.STICK_AT
    washer_r, washer_h = C.STICK["washer"]
    shaft_r, shaft_h = C.STICK["shaft"]
    # The base stays put (static, its bottom hidden in the ledge); the shaft and the ball tilt.
    base = Part("joystick-base")
    verts, faces = tube(washer_r, washer_h, sides=20, z0=-0.002)
    blender_at(base, verts, faces, sx, C.PANEL_Y, sz)
    prune(emit(base, coll), (1, -1, C.PANEL_Y - 0.002))

    stick = Part("joystick")
    # The shaft's foot is buried in the base at any tilt, so its end cap is never seen.
    top = C.PANEL_Y + 0.008 + shaft_h
    verts, faces = tube(shaft_r, top - (C.PANEL_Y - 0.002), sides=12, z0=-0.002)
    blender_at(stick, verts, faces, sx, C.PANEL_Y, sz)
    prune(emit(stick, coll, pivot=(sx, C.PANEL_Y, sz)), (1, -1, C.PANEL_Y - 0.002))

    ball = Part("joystick-ball")
    verts, faces = low_sphere(C.STICK["ball"], 16, 8, squash=(1.0, 0.92, 1.0))
    game(ball, verts, faces, Matrix.Translation((sx, top + C.STICK["ball"] * 0.8, sz)))
    emit(ball, coll, pivot=(sx, C.PANEL_Y, sz))

    bx, bz = C.BUTTON_AT
    button = Part("drop-button")
    rim_r, rim_h = C.BUTTON["rim"]
    dome_r, dome_h = C.BUTTON["dome"]
    verts, faces = tube(rim_r, rim_h, sides=24, z0=-0.002)
    blender_at(button, verts, faces, bx, C.PANEL_Y, bz)
    profile = [(0.0, 0.0)] + [(dome_r * math.cos(a), dome_h * math.sin(a)) for a in [k * math.pi / 2 / 6 for k in range(7)]]
    profile[-1] = (0.0, dome_h)
    verts, faces = revolve(profile, 24)
    blender_at(button, verts, faces, bx, C.PANEL_Y + rim_h - 0.006, bz)
    # Hidden: the rim's foot (in the ledge) and the dome's underside (inside the rim).
    prune(emit(button, coll, pivot=(bx, C.PANEL_Y, bz)), (1, -1, C.PANEL_Y - 0.002), (1, -1, C.PANEL_Y + rim_h - 0.006))

    flap = Part("chute-flap")
    front = C.BASE_Z[1]
    zc = front + C.DOOR_OUT
    half = C.DOOR_HALF_WIDTH - C.DOOR_GAP
    back, flap_top = zc - C.DOOR_THICK / 2, C.DOOR_TOP_Y + C.DOOR_TUCK
    # The flap hangs from inside the frame's top bar (its hinge), clear of the frame's sides.
    gbox(flap, C.DOOR_X - half, C.DOOR_X + half, C.DOOR_BOTTOM_Y + 0.006, flap_top, back, zc + C.DOOR_THICK / 2, 0.006)
    # A little grab ridge at the bottom, rooted in the flap.
    gbox(flap, C.DOOR_X - 0.06, C.DOOR_X + 0.06, C.DOOR_BOTTOM_Y + 0.03, C.DOOR_BOTTOM_Y + 0.05,
         zc, zc + C.DOOR_THICK / 2 + 0.012, 0.006)
    # Hidden: its back (behind the dark face, and facing away when open), its top (in the bar)
    # and the ridge's back (inside the flap).
    prune(emit(flap, coll, pivot=(C.DOOR_X, C.DOOR_TOP_Y, zc)), (2, -1, back), (1, 1, flap_top), (2, -1, zc))


# =============================================================================
# The glass, the chute, the lamp
# =============================================================================


def build_glass(coll):
    t = C.GLASS_THICK
    y0, y1 = C.BASE_TOP_Y - 0.005, C.GLASS_TOP_Y + 0.02
    span_x = C.GLASS_MAX_X - C.POST / 2 + t / 2 + 0.01        # into the posts, never flush with them
    z_back_post_in = C.GLASS_MIN_Z - t / 2 + C.POST / 2
    z_front_post_in = C.GLASS_MAX_Z + t / 2 - C.POST / 2
    panes = {
        "glass-front": (-span_x, span_x, C.GLASS_MAX_Z, C.GLASS_MAX_Z + t),
        "glass-back": (-span_x, span_x, C.GLASS_MIN_Z - t, C.GLASS_MIN_Z),
        "glass-left": (C.GLASS_MIN_X - t, C.GLASS_MIN_X, z_back_post_in - 0.01, z_front_post_in + 0.01),
        "glass-right": (C.GLASS_MAX_X, C.GLASS_MAX_X + t, z_back_post_in - 0.01, z_front_post_in + 0.01),
    }
    for name, (x0, x1, z0, z1) in panes.items():
        pane = Part(name)
        gbox(pane, x0, x1, y0, y1, z0, z1)
        emit(pane, coll, smooth=False)

    # Shine: two slanted streaks on each pane's outside, opaque, so the glass reads as glass.
    shine = Part("shine")

    def streaks(origin, across, up, out):
        for (u0, w, h) in ((0.18, 0.06, 0.55), (0.30, 0.025, 0.42)):
            base = origin + across * u0 + up * 0.32
            lean = across * 0.16
            corners = [base, base + across * w, base + across * w + up * h + lean, base + up * h + lean]
            verts = [tuple(c + out * 0.001) for c in corners] + [tuple(c + out * 0.003) for c in corners]
            faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
            game(shine, verts, faces)

    ys = Vector((0, 1, 0))
    streaks(Vector((-span_x + 0.06, y0, C.GLASS_MAX_Z + t)), Vector((1, 0, 0)), ys, Vector((0, 0, 1)))
    streaks(Vector((span_x - 0.06, y0, C.GLASS_MIN_Z - t)), Vector((-1, 0, 0)), ys, Vector((0, 0, -1)))
    streaks(Vector((C.GLASS_MAX_X + t, y0, z_front_post_in - 0.04)), Vector((0, 0, -1)), ys, Vector((1, 0, 0)))
    streaks(Vector((C.GLASS_MIN_X - t, y0, z_back_post_in + 0.04)), Vector((0, 0, 1)), ys, Vector((-1, 0, 0)))
    emit(shine, coll, smooth=False)

    chute = Part("chute")
    r_out, r_in = C.CHUTE_RADIUS, C.CHUTE_RADIUS - C.CHUTE_WALL
    lip = C.CHUTE_LIP
    wall_top = C.CHUTE_TOP_Y - lip
    # The wall: a closed ring section revolved, sunk into the pit floor, under a rolled lip.
    section = [(r_in, C.PIT_FLOOR_Y - 0.02), (r_out - 0.004, C.PIT_FLOOR_Y - 0.02), (r_out - 0.004, wall_top), (r_in, wall_top)]
    verts, faces = revolve(section, C.CHUTE_SIDES)
    blender_at(chute, verts, faces, C.CHUTE_X, 0.0, C.CHUTE_Z)
    torus = [((r_out - lip) + lip * math.cos(a), (C.CHUTE_TOP_Y - lip) + lip * math.sin(a)) for a in [k * TAU / 8 for k in range(8)]]
    verts, faces = revolve(torus, C.CHUTE_SIDES)
    blender_at(chute, verts, faces, C.CHUTE_X, 0.0, C.CHUTE_Z)
    prune(emit(chute, coll), (1, -1, C.PIT_FLOOR_Y - 0.02))   # the foot, inside the pit floor

    lamp = Part("lamp")
    gbox(lamp, -0.5, 0.5, C.GLASS_TOP_Y - 0.016, C.GLASS_TOP_Y + 0.002, C.GLASS_MAX_Z - 0.10, C.GLASS_MAX_Z - 0.03, 0.006)
    emit(lamp, coll)


# =============================================================================
# The gantry and the claw
# =============================================================================


def build_gantry(coll):
    rails = Part("rails-z")
    for sign in (-1, 1):
        x = sign * C.RAIL_X
        gbox(rails, x - C.RAIL_THICK / 2, x + C.RAIL_THICK / 2, *C.RAIL_Y, *C.RAIL_Z, 0.006)
        for z in (C.RAIL_Z[0] + 0.03, C.CASE_Z, C.RAIL_Z[1] - 0.03):
            gbox(rails, x - 0.012, x + 0.012, C.RAIL_Y[1] - 0.004, C.GLASS_TOP_Y + 0.004, z - 0.02, z + 0.02)
    emit(rails, coll)

    rail = Part("rail-x")
    y0, y1 = C.RAIL_X_BAR_Y
    bar = C.RAIL_X - C.BAR_TUCK
    gbox(rail, -bar, bar, y0, y1, C.REST_Z - 0.022, C.REST_Z + 0.022, 0.008)
    for sign in (-1, 1):
        x = sign * C.RAIL_X
        gbox(rail, x - 0.03, x + 0.03, y0 - 0.005, y0 - 0.005 + C.TRUCK[1], C.REST_Z - C.TRUCK[0] / 2, C.REST_Z + C.TRUCK[0] / 2, 0.01)
    prune(emit(rail, coll, pivot=(0.0, (y0 + y1) / 2, C.REST_Z)), (0, 1, bar), (0, -1, -bar))   # the bar's ends, inside the trucks

    carriage = Part("carriage")
    cx, cy, cz = C.CARRIAGE
    gbox(carriage, C.REST_X - cx / 2, C.REST_X + cx / 2, C.GANTRY_Y, C.GANTRY_Y + cy, C.REST_Z - cz / 2, C.REST_Z + cz / 2, 0.025, 3)
    # The cable's spool on its front face.
    spool = Matrix.Rotation(math.pi / 2, 4, "Y")
    verts, faces = tube(0.03, 0.09, sides=16, z0=-0.045)
    blender_at(carriage, verts, faces, C.REST_X, C.GANTRY_Y + cy / 2, C.REST_Z + cz / 2 + 0.012, rot=spool)
    emit(carriage, coll, pivot=(C.REST_X, C.GANTRY_Y, C.REST_Z))

    cable = Part("claw-cable")
    verts, faces = tube(C.CABLE_RADIUS, C.CABLE_REST + 0.008, sides=8, z0=-(C.CABLE_REST + 0.004))
    blender_at(cable, verts, faces, C.REST_X, C.GANTRY_Y, C.REST_Z)
    emit(cable, coll, pivot=(C.REST_X, C.GANTRY_Y, C.REST_Z))


def prong_local() -> Part:
    """One prong in its own frame: origin at the hinge, +Z out from the claw's axis, hanging −Y."""
    part = Part("prong")
    spine = catmull([(0.0, down, out) for out, down in C.PRONG_PATH], per=2)
    verts, faces = sweep_path(spine, C.PRONG_TUBE, sides=8, up=(1.0, 0.0, 0.0), closed=False)
    game(part, verts, faces)
    # The knuckle at the hinge, and the pin through it.
    verts, faces = low_sphere(0.021, 10, 5)
    game(part, verts, faces)
    verts, faces = tube(0.008, 0.05, sides=8, z0=-0.025)
    part.add(verts, faces, Matrix.Rotation(math.pi / 2, 4, "Y"))   # along x, which both axes sets share
    # The spoon at the tip, lying along the spine's last stretch, cupped in.
    tip, before = Vector(spine[-1]), Vector(spine[-2])
    along = (tip - before).normalized()
    across = Vector((1.0, 0.0, 0.0))
    normal = across.cross(along).normalized()
    w, length, half = C.PRONG_PAD
    verts, faces = low_sphere(1.0, 10, 5)
    frame = Matrix((
        (across.x * w, along.x * length, normal.x * half, 0),
        (across.y * w, along.y * length, normal.y * half, 0),
        (across.z * w, along.z * length, normal.z * half, 0),
        (0, 0, 0, 1),
    ))
    # low_sphere's game axes are (x, y, z); map x→across, y→along, z→normal.
    game(part, verts, faces, Matrix.Translation(tip + along * 0.004) @ frame)
    return part


def build_claw(coll):
    pivot = Vector((C.REST_X, C.REST_Y, C.REST_Z))
    head = Part("claw")
    collar_r, collar_h = C.COLLAR
    verts, faces = tube(collar_r, collar_h + 0.004, sides=16, z0=-collar_h)
    blender_at(head, verts, faces, *pivot)
    # The head: a soft drum with a domed crown and a rounded foot.
    r, h = C.HUB_RADIUS, C.HUB_HEIGHT
    top = -collar_h + 0.002
    profile = [(0.0, top + 0.012)]
    for k in range(1, 6):
        a = k * (math.pi / 2) / 5
        profile.append((r * math.sin(a) * 0.98, top + 0.012 - 0.022 * (1 - math.cos(a))))
    for k in range(0, 6):
        a = k * (math.pi / 2) / 5
        profile.append((r - 0.016 * (1 - math.cos(a)), top - h + 0.016 * (1 - math.sin(a))))
    profile.append((0.0, top - h - 0.004))
    profile = list(reversed(profile))
    verts, faces = revolve(profile, 24)
    blender_at(head, verts, faces, *pivot)
    # A ring of rivets round the drum.
    for k in range(6):
        a = k * TAU / 6 + math.pi / 6
        verts, faces = low_sphere(0.008, 6, 3)
        game(head, verts, faces, Matrix.Translation(pivot + Vector((math.sin(a) * r, top - h * 0.45, math.cos(a) * r))))
    emit(head, coll, pivot=tuple(pivot))

    for k, az in enumerate(C.PRONG_AZIMUTHS):
        a = math.radians(az)
        hinge = pivot + Vector((math.sin(a) * C.HINGE_RADIUS, -C.HINGE_DROP, math.cos(a) * C.HINGE_RADIUS))
        local = prong_local()
        prong = Part(f"claw-prong-{k}")
        # Author in world (game) space: yaw the local prong about Y, then move it to its hinge.
        yaw = Matrix.Rotation(a, 4, "Y")
        game_verts = [tuple(Matrix.Translation(hinge) @ yaw @ (G3.inverted() @ Vector(v))) for v in local.verts]
        game(prong, game_verts, local.faces)
        emit(prong, coll, pivot=tuple(hinge), yaw_deg=az)


# =============================================================================
# The marquee
# =============================================================================


def build_marquee(coll):
    x, (z0, z1), (y0, y1) = C.MARQUEE_X, C.MARQUEE_Z, C.MARQUEE_Y
    zc = (z0 + z1) / 2
    marquee = Part("marquee")
    gbox(marquee, -x, x, y0, y1, z0, z1, C.MARQUEE_RADIUS, 3)
    emit(marquee, coll)

    # The paintable panels, one on each side, each its own canvas face (arcade convention:
    # u left → right as she faces that side, Blender v = (top − y) / height, other faces parked).
    panel = Part("marquee-panel")
    stars = Part("marquee-stars")
    py0, py1 = y0 + 0.045, y1 - 0.045
    half_front = x - 0.24
    half_side = (z1 - z0) / 2 - 0.24
    sides = {
        # name: (centre of the face, out, right as she faces it, half-width)
        "front": (Vector((0, 0, z1)), Vector((0, 0, 1)), Vector((1, 0, 0)), half_front),
        "back": (Vector((0, 0, z0)), Vector((0, 0, -1)), Vector((-1, 0, 0)), half_front),
        "right": (Vector((x, 0, zc)), Vector((1, 0, 0)), Vector((0, 0, -1)), half_side),
        "left": (Vector((-x, 0, zc)), Vector((-1, 0, 0)), Vector((0, 0, 1)), half_side),
    }
    for name, (centre, out, right, half) in sides.items():
        up = Vector((0, 1, 0))
        c = Vector((centre.x, 0, centre.z))
        corners = []
        for depth in (-0.006, C.PANEL_PROUD):
            for (u, v) in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
                p = c + right * (u * half) + out * depth
                corners.append(Vector((p.x, py0 + v * (py1 - py0), p.z)))
        # 0-3 inner (u-, u+ at bottom; u+, u- at top), 4-7 outer.
        faces = [(4, 5, 6, 7), (3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        uv = []
        for face in faces:
            if face == (4, 5, 6, 7):
                uv.append([((k % 4 in (1, 2)) * 1.0, (py1 - corners[k].y) / (py1 - py0)) for k in face])
            else:
                uv.append(None)
        before = len(panel.faces)
        game(panel, [tuple(p) for p in corners], faces)
        panel.uvs[before] = uv[0]
        # Two glowing stars flanking the panel.
        for sgn in (-1, 1):
            at = c + right * (sgn * (half + 0.11)) + out * 0.004
            facing = name
            star_prism(stars, (at.x, (y0 + y1) / 2, at.z), 0.08, 0.038, 0.024, facing)
    emit(panel, coll, smooth=False)
    emit(stars, coll)

    # Chaser bulbs round the marquee's top edge, alternating a/b.
    ring = []
    inset = 0.035
    xs, zs = (-x + inset, x - inset), (z0 + inset, z1 - inset)
    perimeter = [Vector((xs[0], 0, zs[1])), Vector((xs[1], 0, zs[1])), Vector((xs[1], 0, zs[0])), Vector((xs[0], 0, zs[0]))]
    for i in range(4):
        a, b = perimeter[i], perimeter[(i + 1) % 4]
        n = max(1, round((b - a).length / C.BULB_SPACING))
        for k in range(n):
            ring.append(a.lerp(b, k / n))
    bulbs = [Part("bulbs-a"), Part("bulbs-b")]
    for i, p in enumerate(ring):
        verts, faces = low_sphere(C.BULB_RADIUS, 6, 3)
        game(bulbs[i % 2], verts, faces, Matrix.Translation((p.x, y1 + C.BULB_RADIUS * 0.35, p.z)))
    for part in bulbs:
        emit(part, coll)

    topper = Part("topper")
    t = C.TOPPER
    lowest = t["outer"] * math.sin(math.radians(54))   # the two lower points sit this far under the middle
    star_prism(topper, (0.0, y1 + lowest - t["sink"], zc), t["outer"], t["inner"], t["depth"], "front")
    emit(topper, coll)


# =============================================================================
# The capsules
# =============================================================================


def capsule_half(radius, segments, rings, top: bool, wall=None, inner_rings=None):
    """One half of a capsule in game axes about the capsule's centre.

    Solid (``wall=None``, the pile's, which never open): a hemisphere closed at
    the seam. Hollow (``wall`` metres thick, the grabbable template's): a cup,
    so the lid can swing back on whatever prize the game puts inside. Neither
    has a lip band: the grabbable capsule is drawn eleven times over, so it
    has to be light, and it should look like the pile it came from.
    """
    s = C.CAPSULE_SEAM

    def arc(r, rings=rings):
        start = math.asin(min(s / r, 0.5))
        pts = [(r * math.cos(start + (math.pi / 2 - start) * k / rings), r * math.sin(start + (math.pi / 2 - start) * k / rings))
               for k in range(rings + 1)]
        pts[-1] = (0.0, r)
        return pts

    outer = arc(radius)
    if wall is None:
        profile = [(0.0, s)] + outer[:-1] + [(0.0, radius)]
    else:
        # Up the outside, down the inside, and the rim closes it: the same winding as the solid half.
        profile = outer + list(reversed(arc(radius - wall, inner_rings or rings)))
    verts, faces = revolve(profile, segments)
    sign = 1.0 if top else -1.0
    out_v = [(v[0], v[2] * sign, -v[1]) for v in verts]
    if not top:
        faces = [tuple(reversed(f)) for f in faces]
    return [(out_v, faces)]


def drop_pile(rng: random.Random):
    """Capsule centres, dropped one by one onto the pit floor and onto each other.

    Each capsule tries many places and takes the lowest it can rest at: the
    way a real pit settles, and the procgen rule of trying another decision
    rather than accepting an overlap. Spheres make the contact exact.
    """
    r = C.PRIZE_RADIUS
    gap = C.PRIZE_GAP
    lo_x, hi_x = C.GLASS_MIN_X + r + gap, C.GLASS_MAX_X - r - gap
    lo_z, hi_z = C.GLASS_MIN_Z + r + gap, C.GLASS_MAX_Z - r - gap
    keep = C.CHUTE_RADIUS + r + gap
    placed: list[Vector] = []
    tries = 0
    while len(placed) < C.PILE_COUNT + 1:
        best = None
        for _ in range(48):
            x, z = rng.uniform(lo_x, hi_x), rng.uniform(lo_z, hi_z)
            if math.hypot(x - C.CHUTE_X, z - C.CHUTE_Z) < keep:
                continue
            y = C.PIT_FLOOR_Y + r + gap
            for q in placed:
                d = math.hypot(x - q.x, z - q.z)
                if d < 2 * r + gap:
                    y = max(y, q.y + math.sqrt((2 * r + gap) ** 2 - d * d))
            if y + r > C.PILE_TOP_Y:
                continue
            if best is None or y < best.y:
                best = Vector((x, y, z))
        tries += 1
        assert tries < 4000, f"the pit takes only {len(placed)} capsules under {C.PILE_TOP_Y} m"
        if best is not None:
            placed.append(best)
    return placed


def capsule_hinge() -> Vector:
    """The lid's hinge, from the capsule's centre: on the seam, at the back (−Z, away from her)."""
    return Vector((0.0, 0.0, -C.PRIZE_RADIUS))


def build_prizes(coll):
    rng = random.Random(C.PRIZE_SEED)
    centres = drop_pile(rng)
    # The template: the highest capsule near where the claw rests, so the render shows a target.
    rest = Vector((C.REST_X, 0, C.REST_Z))
    template = max(centres, key=lambda c: c.y - 0.6 * (Vector((c.x, 0, c.z)) - rest).length)
    pile = [c for c in centres if c is not template]

    # Two cups. The bottom's origin is the capsule's centre, where a prize sits; the
    # lid's is its hinge, on the seam at the back, so it swings up and away from her.
    for name, top in (("prize-capsule-top", True), ("prize-capsule-bottom", False)):
        part = Part(name)
        segments, rings, inner = C.TEMPLATE_SEGMENTS
        for verts, faces in capsule_half(C.PRIZE_RADIUS, segments, rings, top, wall=C.CAPSULE_WALL, inner_rings=inner):
            game(part, verts, faces, Matrix.Translation(template))
        emit(part, coll, pivot=tuple(template + capsule_hinge() if top else template))

    tops = [Part(f"prize-pile-top-{k}") for k in range(4)]
    bottom = Part("prize-pile-bottom")
    for i, c in enumerate(pile):
        tilt = Matrix.Rotation(rng.uniform(0, TAU), 4, "Y") @ Matrix.Rotation(rng.uniform(0.0, 2.2), 4, "X")
        place = Matrix.Translation(c) @ tilt
        for verts, faces in capsule_half(C.PRIZE_RADIUS, *C.PILE_SEGMENTS, True):
            game(tops[i % 4], verts, faces, place)
        for verts, faces in capsule_half(C.PRIZE_RADIUS, *C.PILE_SEGMENTS, False):
            game(bottom, verts, faces, place)
    for part in tops + [bottom]:
        emit(part, coll)
    return centres, template


# =============================================================================
# Measuring the claw, and the promises
# =============================================================================


def world_verts(obj):
    return [obj.matrix_world @ v.co for v in obj.data.vertices]


def to_game(v: Vector) -> Vector:
    return Vector((v.x, v.z, -v.y))


def prong_points(obj, close: float, at: Vector):
    """A prong's vertices in game space, closed by ``close`` about its local X, with the claw at ``at``."""
    rest = Vector((C.REST_X, C.REST_Y, C.REST_Z))
    turn = obj.matrix_world @ Matrix.Rotation(close, 4, "X")   # local X is the same in both axes sets
    shift = at - rest
    return [to_game(turn @ v.co) + shift for v in obj.data.vertices]


def assert_claw(prongs, head, centres) -> dict:
    facts = {}
    rest = Vector((C.REST_X, C.REST_Y, C.REST_Z))
    # Lowest: the open prongs' lowest point touches the pit floor.
    low = min(p.y for obj in prongs for p in prong_points(obj, 0.0, rest))
    lowest_pivot = C.PIT_FLOOR_Y + (C.REST_Y - low)
    facts["lowest"] = lowest_pivot

    outward = [Vector((math.sin(math.radians(a)), 0.0, math.cos(math.radians(a)))) for a in C.PRONG_AZIMUTHS]

    def inner_reach(close):
        """How near the claw's axis the prongs' tips come, closed by ``close``: signed, past the axis is negative."""
        return min((p - rest).dot(d) for obj, d in zip(prongs, outward) for p in prong_points(obj, close, rest)
                   if p.y < low + 0.04)

    def solve(target):
        a, b = 0.0, 1.2
        for _ in range(40):
            m = (a + b) / 2
            if inner_reach(m) > target:
                a = m
            else:
                b = m
        return (a + b) / 2

    closed = solve(0.002)
    grip = solve(C.PRIZE_RADIUS)
    facts["closed"], facts["grip"] = closed, grip
    print(f"  measured: lowest pivot {lowest_pivot:.4f}, prongs meet at {closed:.4f} rad, grip at {grip:.4f} rad")
    assert abs(lowest_pivot - C.LOWEST_Y) < 0.005, f"CLAW_LOWEST_Y is {C.LOWEST_Y}; the open tips reach the floor at {lowest_pivot:.3f}"
    assert abs(closed - C.PRONG_CLOSED) < 0.02, f"CLAW_PRONG_CLOSED is {C.PRONG_CLOSED}; the tips meet at {closed:.3f} rad"
    assert abs(grip - C.PRONG_GRIP) < 0.02, f"CLAW_PRONG_GRIP is {C.PRONG_GRIP}; the tips touch a capsule at {grip:.3f} rad"
    # The prongs never pass through each other on the way shut.
    for close in (0.0, grip, closed):
        clouds = [[(p.x, p.y, p.z) for p in prong_points(obj, close, rest)] for obj in prongs]
        for i in range(3):
            for j in range(i + 1, 3):
                gap = min(math.dist(a, b) for a in clouds[i][::3] for b in clouds[j][::3])
                assert gap > 0.002 or close >= closed - 1e-6, f"prongs {i} and {j} touch at {close:.2f} rad ({gap:.4f} m)"

    # Anywhere in the play area, open or shut, the claw stays inside the glass with a margin,
    # and at rest height it clears the pile and the chute.
    pile_top = max(c.y for c in centres) + C.PRIZE_RADIUS
    head_pts = [to_game(v) for v in world_verts(head)]
    worst_wall, worst_above = 1e9, 1e9
    for x in (C.PLAY_MIN_X, C.PLAY_MAX_X):
        for z in (C.PLAY_MIN_Z, C.PLAY_MAX_Z):
            at = Vector((x, C.REST_Y, z))
            for close in (0.0, closed):
                pts = [p for obj in prongs for p in prong_points(obj, close, at)]
                pts += [p + (at - rest) for p in head_pts]
                worst_wall = min(worst_wall, min(min(p.x - C.GLASS_MIN_X, C.GLASS_MAX_X - p.x, p.z - C.GLASS_MIN_Z, C.GLASS_MAX_Z - p.z) for p in pts))
                worst_above = min(worst_above, min(p.y for p in pts) - max(pile_top, C.CHUTE_TOP_Y))
    facts["wall_margin"], facts["above_pile"] = worst_wall, worst_above
    assert worst_wall >= 0.01, f"the claw comes within {worst_wall:.3f} m of the glass somewhere in the play area"
    assert worst_above >= 0.03, f"the resting claw is only {worst_above:.3f} m above the pile or the chute"
    return facts


def assert_machine(centres, template) -> dict:
    objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    facts = {}
    # The footprint: everything inside the box the game collides.
    worst = 0.0
    for obj in objs.values():
        for v in world_verts(obj):
            g = to_game(v)
            worst = max(worst, abs(g.x) - C.HALF_X, abs(g.z) - C.HALF_Z, g.y - C.TOP_Y)
            assert g.y > -0.03, f"{obj.name} reaches {g.y:.3f} below the floor"
    assert worst <= 1e-6, f"something stands {worst:.4f} m outside the footprint or above CLAW_MACHINE_TOP_Y"

    def extent(name, axis, fn):
        return fn(to_game(v)[axis] for v in world_verts(objs[name]))

    def near(got, want, what, tol=1e-4):
        assert abs(got - want) <= tol, f"{what}: built {got:.4f}, the leaf says {want}"

    near(extent("pit-floor", 1, max), C.PIT_FLOOR_Y, "CLAW_PIT_FLOOR_Y")
    near(extent("panel", 1, max), C.PANEL_Y, "CLAW_MACHINE_PANEL_Y")
    near(extent("panel", 2, max), C.HALF_Z, "the ledge's front edge")
    near(extent("glass-front", 2, min), C.GLASS_MAX_Z, "CLAW_GLASS_MAX_Z")
    near(extent("glass-back", 2, max), C.GLASS_MIN_Z, "CLAW_GLASS_MIN_Z")
    near(extent("glass-left", 0, max), C.GLASS_MIN_X, "CLAW_GLASS_MIN_X")
    near(extent("glass-right", 0, min), C.GLASS_MAX_X, "CLAW_GLASS_MAX_X")
    near(extent("carriage", 1, min), C.GANTRY_Y, "CLAW_GANTRY_Y")
    near(extent("chute", 1, max), C.CHUTE_TOP_Y, "CLAW_CHUTE_TOP_Y", 2e-3)
    near(max(math.hypot(g.x - C.CHUTE_X, g.z - C.CHUTE_Z) for g in map(to_game, world_verts(objs["chute"]))),
         C.CHUTE_RADIUS, "CLAW_CHUTE_RADIUS", 2e-3)
    top_y = max(to_game(v).y for o in objs.values() for v in world_verts(o))
    facts["top"] = top_y
    # The roof's underside is the glass top.
    under = min(to_game(v).y for v in world_verts(objs["body"]) if to_game(v).y > 1.5)
    near(under, C.GLASS_TOP_Y, "CLAW_GLASS_TOP_Y")
    # The pivots.
    def pivot(name):
        return to_game(objs[name].matrix_world.translation)
    near(pivot("claw").y, C.REST_Y, "CLAW_REST_Y")
    near(pivot("claw").x, C.REST_X, "CLAW_REST_X")
    near(pivot("claw").z, C.REST_Z, "CLAW_REST_Z")
    near(pivot("chute-flap").y, C.DOOR_TOP_Y, "CLAW_DOOR_TOP_Y")
    near(pivot("chute-flap").x, C.DOOR_X, "CLAW_DOOR_X")
    # The prize door swings out towards her about its hinge, and stays inside the footprint.
    door_hinge = pivot("chute-flap")
    swing = Matrix.Rotation(-C.DOOR_OPEN, 3, "X")
    door_reach = max((door_hinge + swing @ (to_game(v) - door_hinge)).z for v in world_verts(objs["chute-flap"]))
    facts["door_reach"] = door_reach
    assert door_reach <= C.HALF_Z, f"the prize door, open {C.DOOR_OPEN} rad, reaches z {door_reach:.3f}: past the footprint"
    cable_low = min(to_game(v).y for v in world_verts(objs["claw-cable"]))
    near(C.GANTRY_Y - cable_low - 0.004, C.CABLE_REST, "CLAW_CABLE_REST", 1e-3)
    # The template capsule.
    t_pts = [to_game(v) - template for n in ("prize-capsule-top", "prize-capsule-bottom") for v in world_verts(objs[n])]
    radius = max(abs(p.y) for p in t_pts)
    near(radius, C.PRIZE_RADIUS, "CLAW_PRIZE_RADIUS", 1e-3)
    near((pivot("prize-capsule-bottom") - template).length, 0.0, "the bottom cup's origin is the capsule's centre")
    near((pivot("prize-capsule-top") - template - capsule_hinge()).length, 0.0, "the lid's origin is its hinge")
    # The lid swings clear: how far it opens (5° steps, up to flat open behind) before any
    # lid vertex is inside the bottom cup (below the seam, within the capsule's radius).
    hinge = pivot("prize-capsule-top")
    lid = [to_game(v) - hinge for v in world_verts(objs["prize-capsule-top"])]

    def lid_depth(degrees):
        turn = Matrix.Rotation(-math.radians(degrees), 3, "X")
        depth = 0.0
        for p in lid:
            q = hinge + turn @ p - template
            if q.y < -C.CAPSULE_SEAM:
                depth = max(depth, C.PRIZE_RADIUS - q.length)
        return depth

    open_max = 0
    while open_max < 180 and lid_depth(open_max + 5) <= 1e-4:
        open_max += 5
    facts["lid_open"] = open_max
    assert lid_depth(math.degrees(C.LID_OPEN)) <= 1e-4, (
        f"CLAW_CAPSULE_LID_OPEN ({math.degrees(C.LID_OPEN):.1f}°) puts the lid into the bottom cup; it clears to {open_max}°")
    room = min((to_game(v) - template).length for v in world_verts(objs["prize-capsule-bottom"]) if (to_game(v) - template).y < -0.02)
    near(room, C.PRIZE_ROOM, "CLAW_PRIZE_ROOM", 1e-3)
    facts["prize_room"] = room
    # Capsules: none overlaps another, the glass or the chute.
    r = C.PRIZE_RADIUS
    for i, a in enumerate(centres):
        assert a.x - r >= C.GLASS_MIN_X and a.x + r <= C.GLASS_MAX_X and a.z - r >= C.GLASS_MIN_Z and a.z + r <= C.GLASS_MAX_Z, f"capsule {i} is in the glass"
        assert a.y - r >= C.PIT_FLOOR_Y - 1e-6, f"capsule {i} is in the floor"
        assert math.hypot(a.x - C.CHUTE_X, a.z - C.CHUTE_Z) >= C.CHUTE_RADIUS + r, f"capsule {i} is in the chute"
        for b in centres[i + 1:]:
            assert (a - b).length >= 2 * r - 1e-6, f"capsules overlap at {tuple(a)}"
    facts["pile_top"] = max(c.y for c in centres) + r
    facts["capsules"] = len(centres)
    return facts


def triangles(names) -> int:
    total = 0
    for name in names:
        obj = bpy.data.objects[name]
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def main() -> None:
    reset_scene()
    coll = collection("claw-machine")
    build_cabinet(coll)
    build_controls(coll)
    build_glass(coll)
    build_gantry(coll)
    build_claw(coll)
    build_marquee(coll)
    centres, template = build_prizes(coll)
    bpy.context.view_layer.update()

    facts = assert_machine(centres, template)
    prongs = [bpy.data.objects[f"claw-prong-{k}"] for k in range(3)]
    facts.update(assert_claw(prongs, bpy.data.objects["claw"], centres))

    names = [o.name for o in bpy.data.objects if o.type == "MESH"]
    machine = [n for n in names if not n.startswith("prize-")]
    pile = [n for n in names if n.startswith("prize-pile-")]
    capsule = [n for n in names if n.startswith("prize-capsule-")]
    budget = {"machine": (triangles(machine), 9000), "pile": (triangles(pile), 10000), "capsule": (triangles(capsule), 500)}
    print(summarise())
    for what, (got, cap) in budget.items():
        assert got <= cap, f"the {what} is {got} triangles, over its {cap}"

    print("\nclaw machine:")
    print(f"  top {facts['top']:.3f} m; {facts['capsules']} capsules, pile top {facts['pile_top']:.3f} m")
    print(f"  claw: lowest pivot {facts['lowest']:.3f}, prongs meet at {facts['closed']:.3f} rad, grip a capsule at {facts['grip']:.3f} rad")
    print(f"  capsule: opens on a hinge at the back, the lid swings clear to {facts['lid_open']}° (the leaf allows {math.degrees(C.LID_OPEN):.0f}°); a prize fits inside r {facts['prize_room']:.3f} m")
    print(f"  prize door: open {C.DOOR_OPEN} rad it reaches z {facts['door_reach']:.3f} (footprint {C.HALF_Z})")
    print(f"  claw clearance: {facts['wall_margin']:.3f} m off the glass, {facts['above_pile']:.3f} m over the pile and chute")
    print("  triangles: " + ", ".join(f"{k} {v[0]} (≤ {v[1]})" for k, v in budget.items()))
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("saved", BLEND)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
