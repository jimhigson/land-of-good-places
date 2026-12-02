"""Keeb-Kerb's four copy-ability forms: the parts each one adds or swaps.

``keeb_kerb_build.py`` calls this for the hero level of detail. It is not a
script of its own. A form is Keeb-Kerb **remodelled**, not a hat on the base
(CLAUDE.md). The body, the face and the arms stay, so it is still her. These
parts replace or join the base parts at the same pivots:

| form   | ears (on the plain ears' chain)   | also                          | holds (right hand)       |
|--------|-----------------------------------|-------------------------------|--------------------------|
| bubble | the plain ears                    | —                             | a bubble wand            |
| spark  | chunky lightning bolts            | —                             | a storm cloud on a stick |
| leaf   | broad leaves (wings when raised)  | a flower on the sprout's tip  | a watering can           |
| boing  | coiled springs with a pom         | a spring under each boot      | a bouncy ball            |

**Every form's ears follow the plain ears' spine.** Each one starts from the
same hinge, has the same length and rides the same bone chain; only the shape
round the spine changes. At rest they hang the way the plain ears do, and the
game raises them (a Spark stands its bolts up).

Node names are ``keebKerb-<part>-<form>``. Items sit at ``keebKerb-hand-R``'s
rest position, with their grip at the node origin and the handle up (+Z here,
+Y in glTF). Coils have their origin at the sole, under each boot. The flower
has its origin at the sprout's tip. Every number is in ``keeb_kerb_constants``.
"""

import math

import bmesh
from mathutils import Matrix, Vector

import keeb_kerb_build as B
import keeb_kerb_constants as K
from blendkit import collection, ellipsoid, revolve

TAU = math.tau


def add_lists(shape, verts, faces, slot, matrix=None, slot_of_face=None):
    base = len(shape.verts)
    for v in verts:
        shape.vert(matrix @ Vector(v) if matrix is not None else v)
    for i, f in enumerate(faces):
        shape.face([base + j for j in f], slot_of_face(i, f) if slot_of_face else slot)


def soft_slab(outline, thickness, bevel, segments=3, slices=None):
    """A 2-D outline (x, y) extruded through ``thickness`` along z, with every edge rounded.

    ``slices`` cuts the slab across x at that many even stations. This gives a
    later bend some vertices to bend.
    """
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, -thickness / 2)) for x, y in outline]
    face = bm.faces.new(verts)
    bmesh.ops.recalc_face_normals(bm, faces=[face])
    if face.normal.z > 0:
        bmesh.ops.reverse_faces(bm, faces=[face])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    moved = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, thickness), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)
    if slices:
        xs = [v.co.x for v in bm.verts]
        lo, hi = min(xs), max(xs)
        for k in range(1, slices):
            x = lo + (hi - lo) * k / slices
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(x, 0, 0), plane_no=(1, 0, 0))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    verts = [tuple(v.co) for v in bm.verts]
    faces = [tuple(loop.vert.index for loop in f.loops) for f in bm.faces]
    bm.free()
    return verts, faces


def plane_matrix(origin: Vector, out: Vector, up: Vector):
    """Local (x = out, y = up, z = out × up) to world."""
    normal = out.cross(up).normalized()
    m = Matrix.Identity(4)
    for row in range(3):
        m[row][0], m[row][1], m[row][2], m[row][3] = out[row], up[row], normal[row], origin[row]
    return m


def tube_along(shape, points, radius, ring, slot):
    spine = B.Polyline(B.catmull([Vector(p) for p in points], 12))
    t0 = spine.tangent(0.0)
    up = Vector((0, 0, 1))
    width = up if abs(t0.dot(up)) < 0.9 else Vector((1, 0, 0))
    B.sweep(shape, spine, B.cosine_spacing(max(6, len(points) * 3)), ring,
            lambda s: (2 * radius, 2 * radius, 0.0, 0.0), width, lambda r, c: slot, round_from=0.08)


def emit_pair(left, coll, origin_left: Vector, name_left: str, name_right: str):
    left.name = name_left
    a = left.emit(coll, origin=origin_left)
    b = left.mirrored_x(name_right).emit(coll, origin=Vector((-origin_left.x, origin_left.y, origin_left.z)))
    return a, b


def spine_frame(spine, plane_n: Vector, s: float):
    """(point, tangent, in-plane normal) along an ear spine; the in-plane normal points away from the head."""
    t = spine.tangent(s)
    n = t.cross(plane_n).normalized()
    return spine.at(s), t, n


# =============================================================================
# Ears, all on the plain ears' spine
# =============================================================================


def spark_ear(body, lod):
    spine, root, out, up = B.ear_spine(body)
    plane_n = up.cross(out).normalized()
    length = spine.length
    outline = [(u * length, v) for u, v in K.SPARK_EAR_OUTLINE]
    verts, faces = soft_slab(outline, K.SPARK_EAR_THICKNESS, K.SPARK_EAR_BEVEL, slices=lod["ear_stations"])
    bent = []
    for x, y, z in verts:
        s = max(0.0, min(1.0, x / length))
        p, _, n = spine_frame(spine, plane_n, s)
        over = x - s * length  # the bevel runs a little past either end
        bent.append(p + spine.tangent(s) * over + n * y + plane_n * z)
    shape = B.Shape("ear")
    add_lists(shape, bent, faces, "ear")
    return shape, root


def leaf_ear(body, lod):
    spine, root, out, up = B.ear_spine(body)
    plane_n = up.cross(out).normalized()
    ring = lod["ring"]
    in_plane = spine.tangent(0.0).cross(plane_n).normalized()

    # Where it hangs, the blade stands off the head's side: its midrib follows
    # the spine shifted outwards by a share of its half-width.
    def shifted(s):
        p, _, n = spine_frame(spine, plane_n, s)
        (share,) = B.table(K.LEAF_EAR_OUTLINE, s)
        return p + n * (K.LEAF_EAR_WIDTH * share * 0.5 * K.LEAF_EAR_STAND_OFF * B.smoothstep(0.30, 0.50, s))

    spine = B.Polyline([shifted(i / 200) for i in range(201)])

    def section(s):
        (share,) = B.table(K.LEAF_EAR_OUTLINE, s)
        return K.LEAF_EAR_WIDTH * share, K.LEAF_EAR_THICKNESS * (0.5 + 0.5 * share), -K.LEAF_EAR_FOLD * share, 0.0

    def slot(row, col):
        mid = TAU * (col + 0.5) / ring
        return "earInner" if abs(math.cos(mid)) < K.LEAF_EAR_RIB else "ear"

    shape = B.Shape("ear")
    B.sweep(shape, spine, B.cosine_spacing(lod["ear_stations"]), ring, section, in_plane, slot)
    return shape, root


def boing_ear(body, lod):
    spine, root, out, up = B.ear_spine(body)
    plane_n = up.cross(out).normalized()
    steps = int(K.BOING_EAR_TURNS * 18)
    pts = []
    for i in range(steps + 1):
        s = i / steps
        p, _, n = spine_frame(spine, plane_n, s)
        t = TAU * K.BOING_EAR_TURNS * s
        grow = (0.35 + 0.65 * B.smoothstep(K.BOING_EAR_GROW[0], K.BOING_EAR_GROW[1], s)) * B.smoothstep(0.0, 0.06, s) * (1 - 0.35 * B.smoothstep(0.85, 1.0, s))
        away = n * (K.BOING_EAR_COIL_OUT * B.smoothstep(0.30, 0.55, s))  # stands off the head's side
        pts.append(p + away + (n * math.cos(t) + plane_n * math.sin(t)) * (K.BOING_EAR_COIL_RADIUS * grow))
    helix = B.Polyline(pts)
    shape = B.Shape("ear")
    B.sweep(shape, helix, [i / (steps * 2) for i in range(steps * 2 + 1)], max(8, lod["ring"] // 2),
            lambda s: (2 * K.BOING_EAR_WIRE, 2 * K.BOING_EAR_WIRE, 0.0, 0.0), plane_n, lambda r, c: "ear", round_from=0.02)
    _, _, n_tip = spine_frame(spine, plane_n, 1.0)
    tip = spine.at(1.0) + n_tip * K.BOING_EAR_COIL_OUT + spine.tangent(1.0) * (K.BOING_EAR_POM * 0.55)
    v, f = ellipsoid(K.BOING_EAR_POM, K.BOING_EAR_POM, K.BOING_EAR_POM * 0.92, 2)
    add_lists(shape, v, f, "earInner", Matrix.Translation(tip))
    return shape, root


# =============================================================================
# Flower, coils
# =============================================================================


def flower(body):
    tip = B.sprout_tip(body)
    shape = B.Shape("flower")
    tilt = math.radians(K.LEAF_FLOWER_TILT)
    face_n = Vector((0, -math.sin(tilt), math.cos(tilt)))
    a1 = Vector((1, 0, 0))
    a2 = face_n.cross(a1).normalized()
    length, width = K.LEAF_FLOWER_PETAL
    for p in range(K.LEAF_FLOWER_PETALS):
        ang = TAU * p / K.LEAF_FLOWER_PETALS + math.pi / 2
        d = (a1 * math.cos(ang) + a2 * math.sin(ang)).normalized()
        spine = B.Polyline(B.catmull([tip, tip + d * length * 0.5 + face_n * 0.006, tip + d * length], 12))

        def petal(s, width=width):
            share = math.sin(math.pi * min(1.0, 0.15 + s * 0.85)) ** 0.7
            return width * share, 0.016, -0.006, 0.0

        B.sweep(shape, spine, B.cosine_spacing(6), 8, petal, face_n.cross(d).normalized(), lambda r, c: "accentC", round_from=0.25)
    v, f = ellipsoid(K.LEAF_FLOWER_CENTRE, K.LEAF_FLOWER_CENTRE, K.LEAF_FLOWER_CENTRE * 0.7, 2)
    rot = Vector((0, 0, 1)).rotation_difference(face_n).to_matrix().to_4x4()
    add_lists(shape, v, f, "accentB", Matrix.Translation(tip + face_n * 0.012) @ rot)
    return shape, tip


def coil(side: float):
    """A spring under one boot: origin at the boot's sole, hanging down BOING_SPRING_HEIGHT.

    It belongs on the boot's ``sole`` socket. The game lifts the boot by the
    coil's height, and squashes the coil along its height (×0.55 to ×1).
    """
    sole = B.boot_sole(side)
    shape = B.Shape("coil")
    turns = K.BOING_SPRING_TURNS
    steps = int(turns * 16)
    h = K.BOING_SPRING_HEIGHT
    pad_h = 0.022
    pts = []
    for i in range(steps + 1):
        t = i / steps * turns * TAU
        z = -h + pad_h + (h - pad_h - K.BOING_SPRING_WIRE) * i / steps
        pts.append(sole + Vector((math.cos(t) * K.BOING_SPRING_RADIUS, math.sin(t) * K.BOING_SPRING_RADIUS * 1.3, z)))
    B.sweep(shape, B.Polyline(pts), [i / (steps * 2) for i in range(steps * 2 + 1)], 8,
            lambda s: (2 * K.BOING_SPRING_WIRE,) * 2 + (0.0, 0.0), Vector((0, 0, 1)), lambda r, c: "accentC", round_from=0.02)
    pad = [(0.0, 0.0), (0.085, 0.0), (0.095, 0.010), (0.085, pad_h), (0.0, pad_h)]
    v, f = revolve(pad, 20)
    add_lists(shape, v, f, "accentC", Matrix.Translation(sole - Vector((0, 0, h))) @ Matrix.Diagonal((1.0, 1.35, 1.0, 1.0)))
    return shape, sole


# =============================================================================
# Held items: grip at the right hand, handle up
# =============================================================================

OUT = Vector((-1, 0, 0))   # away from the body, for the right hand
UP = Vector((0, 0, 1))
FWD = Vector((0, -1, 0))


def bubble_wand(hand: Vector):
    shape = B.Shape("item")
    film = B.Shape("film")
    top = hand + UP * K.BUBBLE_WAND_STICK
    tube_along(shape, [hand - UP * 0.03, hand + UP * K.BUBBLE_WAND_STICK * 0.5, top], K.BUBBLE_WAND_STICK_RADIUS, 8, "accentA")
    centre = top + UP * K.BUBBLE_WAND_RING
    n = 28
    ring_pts = [centre + (OUT * math.sin(TAU * i / n) - UP * math.cos(TAU * i / n)) * K.BUBBLE_WAND_RING for i in range(n + 1)]
    B.sweep(shape, B.Polyline(ring_pts), [i / (n * 2) for i in range(n * 2 + 1)], 8,
            lambda s: (2 * K.BUBBLE_WAND_RING_TUBE,) * 2 + (0.0, 0.0), FWD, lambda r, c: "accentA")
    v, f = ellipsoid(K.BUBBLE_WAND_RING * 0.97, K.BUBBLE_WAND_RING * 0.97, 0.008, 2)
    rot = Vector((0, 0, 1)).rotation_difference(FWD).to_matrix().to_4x4()
    add_lists(film, v, f, "film", Matrix.Translation(centre) @ rot)
    return shape, film


def storm_cloud(hand: Vector):
    shape = B.Shape("item")
    top = hand + UP * K.SPARK_STICK
    tube_along(shape, [hand - UP * 0.03, hand + UP * K.SPARK_STICK * 0.5, top], 0.013, 8, "accentC")
    for a, b, c, r in K.SPARK_CLOUD_BLOBS:
        v, f = ellipsoid(r, r * 0.9, r * 0.85, 2)
        add_lists(shape, v, f, "accentA", Matrix.Translation(top + OUT * a + UP * (b + 0.04) + FWD * c))
    verts, faces = soft_slab(K.SPARK_BOLT_OUTLINE, 0.026, 0.008, 2)
    add_lists(shape, verts, faces, "accentB", plane_matrix(top + OUT * 0.02 + FWD * 0.06, OUT, UP))
    return shape


def watering_can(hand: Vector):
    shape = B.Shape("item")
    r, h = K.LEAF_CAN_RADIUS, K.LEAF_CAN_HEIGHT
    base = hand - UP * (h + 0.045)
    profile = [(0.0, 0.0), (r * 0.85, 0.0), (r, h * 0.12), (r * 1.02, h * 0.55), (r * 0.9, h * 0.92), (r * 0.6, h), (0.0, h)]
    v, f = revolve(profile, 24)
    add_lists(shape, v, f, "accentA", Matrix.Translation(base))
    arch = [base + UP * h - FWD * (r * 0.5), base + UP * (h + 0.035) - FWD * (r * 0.3), hand,
            base + UP * (h + 0.035) + FWD * (r * 0.3), base + UP * h + FWD * (r * 0.5)]
    tube_along(shape, arch, 0.012, 8, "accentB")
    start = base + UP * (h * 0.35) + FWD * (r * 0.8)
    spout = [start, start + FWD * K.LEAF_CAN_SPOUT * 0.5 + UP * 0.03, start + FWD * K.LEAF_CAN_SPOUT + UP * 0.085]
    tube_along(shape, spout, 0.014, 8, "accentA")
    d = (spout[-1] - spout[-2]).normalized()
    v, f = ellipsoid(0.03, 0.03, 0.014, 2)
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
    add_lists(shape, v, f, "accentB", Matrix.Translation(spout[-1] + d * 0.01) @ rot)
    return shape


def bouncy_ball(hand: Vector):
    shape = B.Shape("item")
    centre = hand + UP * (K.BOING_BALL + 0.01)
    v, f = ellipsoid(K.BOING_BALL, K.BOING_BALL, K.BOING_BALL, 3)

    def band(i, face):
        z = sum(v[j][2] for j in face) / len(face) / K.BOING_BALL
        return "accentB" if abs(z) < 0.28 else "accentA"

    add_lists(shape, v, f, "accentA", Matrix.Translation(centre) @ Matrix.Rotation(0.5, 4, "Y"), slot_of_face=band)
    return shape


# =============================================================================


def build_forms(body, lod, hand_r: Vector):
    for form in K.FORMS:
        coll = collection(f"keebKerb-{form}")
        maker = {"spark": spark_ear, "leaf": leaf_ear, "boing": boing_ear}.get(form)
        if maker:
            ear, root = maker(body, lod)
            emit_pair(ear, coll, root, f"keebKerb-ear-L-{form}", f"keebKerb-ear-R-{form}")
        if form == "leaf":
            bloom, tip = flower(body)
            bloom.name = "keebKerb-flower-leaf"
            bloom.emit(coll, origin=tip)
        if form == "boing":
            for side, tag in ((1.0, "L"), (-1.0, "R")):
                spring, centre = coil(side)
                spring.name = f"keebKerb-coil-{tag}-boing"
                spring.emit(coll, origin=centre)
        if form == "bubble":
            item, film = bubble_wand(hand_r)
            film.name = "keebKerb-item-bubble-film"
            film.emit(coll, origin=hand_r)
        elif form == "spark":
            item = storm_cloud(hand_r)
        elif form == "leaf":
            item = watering_can(hand_r)
        else:
            item = bouncy_ball(hand_r)
        item.name = f"keebKerb-item-{form}"
        item.emit(coll, origin=hand_r)
