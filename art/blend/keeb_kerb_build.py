"""Builds Keeb-Kerb and saves ``art/blend/keeb_kerb.blend``.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/keeb_kerb_build.py

CLAUDE.md, "Characters are modelled in Blender": the game's Keeb-Kerb was
assembled in code from a checker sphere, capsules and discs, and read as
exactly that. This is the character modelled as continuous soft forms instead:

* **the body** is one pear-shaped surface, sat down on its boots, with a belly
  and soft cheeks pushed into it. The checks are edge loops in its topology,
  so they stay crisp, and the face is an oval **cut into the same topology**,
  so the face is painted into the body's own UV space (ART_DIRECTION §3) with
  no second surface to keep in step;
* **the ears** are swept leaves: they grow up off the top of the head, arch
  over and hang down the sides, wide and cupped, turned so their pale insides
  face forward, with a curl at the tip. Nothing about them is a tube;
* **the arms** are small soft mittens, so the ears never have to be arms;
* **the boots** are lofted, with a turned-up toe and a rolled cuff;
* **the sprout** is a curved stem with two unequal leaves (the head's
  asymmetric feature, ART_DIRECTION §4).

Every number is in ``keeb_kerb_constants.py``. Nothing here knows a colour:
each face carries a slot key (``K.SLOTS``) and whoever draws it paints it.
"""

import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import keeb_kerb_constants as K  # noqa: E402
import keeb_kerb_face as Face  # noqa: E402
from blendkit import collection, reset_scene, summarise, total_triangles  # noqa: E402

BLEND = os.path.join(K.REPO, "art", "blend", "keeb_kerb.blend")
TAU = math.tau
# Material slots, by index: the toon (slot colours), then the face's two islands.
MATERIALS = ("keebKerb-toon", "keebKerb-eyes", "keebKerb-mouth")


def material(name: str) -> bpy.types.Material:
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


# =============================================================================
# Curves
# =============================================================================


def catmull(points, per_segment: int = 32):
    """A dense Catmull-Rom polyline through ``points`` (any dimension)."""
    pts = [Vector(p) for p in points]
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for k in range(per_segment):
            t = k / per_segment
            t2, t3 = t * t, t * t * t
            out.append(
                0.5
                * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            )
    out.append(pts[-1].copy())
    return out


class Polyline:
    """A dense polyline addressed by arc length share ``s`` in 0..1."""

    def __init__(self, points, metric=None):
        self.points = points
        self.cum = [0.0]
        for a, b in zip(points, points[1:]):
            d = (metric(a, b) if metric else (b - a).length)
            self.cum.append(self.cum[-1] + d)
        self.length = self.cum[-1]

    def at(self, s: float):
        target = max(0.0, min(1.0, s)) * self.length
        lo, hi = 0, len(self.cum) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if self.cum[mid] < target:
                lo = mid
            else:
                hi = mid
        seg = self.cum[hi] - self.cum[lo]
        f = 0.0 if seg <= 0 else (target - self.cum[lo]) / seg
        return self.points[lo].lerp(self.points[hi], f)

    def tangent(self, s: float):
        e = 1e-3
        return (self.at(min(1.0, s + e)) - self.at(max(0.0, s - e))).normalized()


def table(rows, s: float):
    """Linear interpolation in a table of ``(s, value, value, …)`` rows."""
    if s <= rows[0][0]:
        return rows[0][1:]
    for a, b in zip(rows, rows[1:]):
        if s <= b[0]:
            f = (s - a[0]) / (b[0] - a[0])
            f = f * f * (3 - 2 * f)  # smooth, so no station shows a crease
            return tuple(x + (y - x) * f for x, y in zip(a[1:], b[1:]))
    return rows[-1][1:]


def cosine_spacing(count: int):
    """``count + 1`` stations in 0..1, dense at both ends (round caps need it)."""
    return [0.5 - 0.5 * math.cos(math.pi * i / count) for i in range(count + 1)]


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# =============================================================================
# Mesh assembly — slot per face, UV per corner
# =============================================================================


class Shape:
    """Vertices, faces, a slot per face and optional UVs per face corner."""

    def __init__(self, name: str):
        self.name = name
        self.verts: list[Vector] = []
        self.faces: list[tuple[int, ...]] = []
        self.slots: list[str] = []
        self.uvs: list[list[tuple[float, float]] | None] = []
        self.mats: list[int] = []

    def vert(self, co) -> int:
        self.verts.append(Vector(co))
        return len(self.verts) - 1

    def face(self, idx, slot: str, uv=None, mat: int = 0):
        self.faces.append(tuple(idx))
        self.slots.append(slot)
        self.uvs.append(uv)
        self.mats.append(mat)

    def mirrored_x(self, name: str) -> "Shape":
        out = Shape(name)
        out.verts = [Vector((-v.x, v.y, v.z)) for v in self.verts]
        out.faces = [tuple(reversed(f)) for f in self.faces]
        out.slots = list(self.slots)
        out.uvs = [list(reversed(u)) if u else None for u in self.uvs]
        out.mats = list(self.mats)
        return out

    def emit(self, coll, origin=(0.0, 0.0, 0.0)) -> bpy.types.Object:
        """A named object whose node sits at ``origin``; vertices are stored relative to it."""
        o = Vector(origin)
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([tuple(v - o) for v in self.verts], [], self.faces)
        mesh.validate(verbose=False)
        assert len(mesh.polygons) == len(self.faces), f"{self.name}: validate dropped faces"
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.shade_smooth()
        colour = mesh.color_attributes.new("slot", "FLOAT_COLOR", "CORNER")
        uv = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            key = K.SLOTS[self.slots[poly.index]][0]
            corners = self.uvs[poly.index]
            for step, li in enumerate(poly.loop_indices):
                colour.data[li].color = (*key, 1.0)
                uv.data[li].uv = corners[step] if corners else K.WHITE_UV
        mesh.color_attributes.active_color = colour
        mesh.color_attributes.render_color_index = mesh.color_attributes.active_color_index
        used = max(self.mats) if self.mats else 0
        for name in MATERIALS[: used + 1]:
            mesh.materials.append(material(name))
        mesh.polygons.foreach_set("material_index", self.mats)
        obj = bpy.data.objects.new(self.name, mesh)
        obj.location = o
        coll.objects.link(obj)
        return obj


def grid(shape: Shape, rings, slot_of, pole_start=None, pole_end=None, closed=True):
    """Quads between consecutive rings (+ fans to optional poles).

    ``slot_of(row, col)`` names each face; ``row`` counts from the start pole
    (fan row is 0 when there is a start pole).
    """
    n = len(rings[0])
    idx = [[shape.vert(p) for p in ring] for ring in rings]
    row = 0
    span = n if closed else n - 1
    if pole_start is not None:
        p = shape.vert(pole_start)
        for c in range(span):
            shape.face((p, idx[0][(c + 1) % n], idx[0][c]), slot_of(row, c))
        row += 1
    for r in range(len(rings) - 1):
        for c in range(span):
            c2 = (c + 1) % n
            shape.face((idx[r][c], idx[r][c2], idx[r + 1][c2], idx[r + 1][c]), slot_of(row, c))
        row += 1
    if pole_end is not None:
        p = shape.vert(pole_end)
        for c in range(span):
            shape.face((idx[-1][c], idx[-1][(c + 1) % n], p), slot_of(row, c))
    return idx


# =============================================================================
# The body
# =============================================================================


class Body:
    """The body surface as a function of (u around, s bottom→top)."""

    def __init__(self):
        dense = catmull([Vector(p) for p in K.BODY_PROFILE], 48)
        self.profile = Polyline(dense)

    def radius_height(self, s):
        p = self.profile.at(s)
        return max(0.0, p.x), p.y

    def point(self, u: float, s: float) -> Vector:
        r, h = self.radius_height(s)
        theta = u * TAU  # 0 is straight ahead (−Y), increasing towards +X
        front = max(0.0, math.cos(theta))
        bulge = K.BELLY * front * front * math.exp(-(((h - K.BELLY_HEIGHT) / 0.16) ** 2))
        for side in (-1.0, 1.0):
            d = math.atan2(math.sin(theta - side * K.CHEEK_AZIMUTH), math.cos(theta - side * K.CHEEK_AZIMUTH))
            bulge += K.CHEEK * math.exp(-((d / 0.34) ** 2)) * math.exp(-(((h - K.CHEEK_HEIGHT) / 0.085) ** 2))
        # Bulges fade to nothing at the poles, so the poles stay round.
        bulge *= smoothstep(0.0, 0.12, r)
        rr = r + bulge
        return Vector((rr * math.sin(theta), -rr * math.cos(theta) * K.BODY_DEPTH, K.BODY_BOTTOM + h))

    def outward(self, u: float, s: float) -> Vector:
        """The surface normal at (u, s), by finite differences."""
        e = 1e-3
        du = self.point(u + e, s) - self.point(u - e, s)
        ds = self.point(u, min(1, s + e)) - self.point(u, max(0, s - e))
        n = ds.cross(du).normalized()
        centre = Vector((0, 0, K.BODY_BOTTOM + self.radius_height(s)[1]))
        if n.dot(self.point(u, s) - centre) < 0:
            n = -n
        return n

    def s_at_height(self, h: float) -> float:
        lo, hi = 0.0, 1.0
        for _ in range(50):
            mid = (lo + hi) / 2
            if self.radius_height(mid)[1] < h:
                lo = mid
            else:
                hi = mid
        return (lo + hi) / 2


def head_depth(body: Body, p: Vector) -> float:
    """How far ``p`` is inside the body (positive) or outside (negative), ignoring the soft bulges."""
    h = p.z - K.BODY_BOTTOM
    if h <= 0 or h >= K.BODY_HEIGHT:
        return -1.0
    r = body.radius_height(body.s_at_height(h))[0]
    return r - math.hypot(p.x, p.y / K.BODY_DEPTH)


def ear_clearance(body: Body, ear: bpy.types.Object) -> list[tuple[float, float]]:
    """(hinge angle, least clearance off the head) for the hinge's whole range.

    The ear's own root is buried in the head on purpose, so only vertices
    further than its first share from the pivot are asked.
    """
    pivot = ear.location
    verts = [pivot + v.co for v in ear.data.vertices if v.co.length > K.EAR_ROOT_SINK + 0.095]
    rows = []
    steps = 24
    for i in range(steps + 1):
        angle = K.EAR_HINGE_MAX * i / steps
        rot = Matrix.Rotation(-angle if pivot.x > 0 else angle, 3, "Y")
        worst = min(-head_depth(body, pivot + rot @ (v - pivot)) for v in verts)
        rows.append((angle, worst))
    return rows


def ear_rotation(raise_: float, back: float, left: bool = True) -> Matrix:
    """An ear's pose, in Blender axes: raise about the forward axis, then back about the side axis."""
    hinge = Matrix.Rotation(-raise_ if left else raise_, 3, "Y")
    return Matrix.Rotation(back, 3, "X") @ hinge


def ear_pose_clearance(body: Body, ear: bpy.types.Object, raise_: float, back: float) -> float:
    pivot = ear.location
    rot = ear_rotation(raise_, back, pivot.x > 0)
    verts = [pivot + v.co for v in ear.data.vertices if v.co.length > K.EAR_ROOT_SINK + 0.095]
    return min(-head_depth(body, pivot + rot @ (v - pivot)) for v in verts)


def face_f(p: Vector) -> float:
    """< 0 inside the face oval (front view), > 0 outside; the back is always outside."""
    if p.y > -0.05:
        return 1.0
    n = K.FACE_ROUNDNESS
    return (abs(p.x) / K.FACE_HALF_WIDTH) ** n + (abs(p.z - K.FACE_CENTRE_Z) / K.FACE_HALF_HEIGHT) ** n - 1.0


def mouth_split(p: Vector) -> float:
    """< 0 below the curve between the eyes and the mouth (the mouth island), > 0 above."""
    return (p.z - K.FACE_CENTRE_Z) - (K.MOUTH_SPLIT_Z - K.MOUTH_SPLIT_BEND * p.x * p.x)


def build_body(body: Body, lod: dict, name: str, coll) -> bpy.types.Object:
    pc = lod["per_check"]
    cols = K.CHECKS_AROUND * pc
    rows = K.CHECK_ROWS * pc

    bm = bmesh.new()
    lu = bm.verts.layers.float.new("u")
    ls = bm.verts.layers.float.new("s")
    cell = bm.faces.layers.int.new("cell")

    def add(u, s):
        v = bm.verts.new(body.point(u, s))
        v[lu] = u
        v[ls] = s
        return v

    bottom = add(0.0, 0.0)
    ring = [[add(c / cols, r / rows) for c in range(cols)] for r in range(1, rows)]
    top = add(0.0, 1.0)

    def mkface(verts, row, col):
        f = bm.faces.new(verts)
        f[cell] = row * cols + col

    for c in range(cols):
        c2 = (c + 1) % cols
        mkface((bottom, ring[0][c2], ring[0][c]), 0, c)
        for r in range(rows - 2):
            mkface((ring[r][c], ring[r][c2], ring[r + 1][c2], ring[r + 1][c]), r + 1, c)
        mkface((ring[-1][c], ring[-1][c2], top), rows - 1, c)

    # ---- cut the face oval into the topology --------------------------------
    def params_lerp(a, b, t):
        ua, ub = a[lu], b[lu]
        if ub - ua > 0.5:
            ub -= 1.0
        elif ua - ub > 0.5:
            ub += 1.0
        return (ua + (ub - ua) * t) % 1.0, a[ls] + (b[ls] - a[ls]) * t

    def zero_on_edge(a, b, fn=face_f):
        """The (u, s) where ``fn`` crosses zero between a and b, on the true surface."""
        lo, hi = 0.0, 1.0
        fa = fn(body.point(a[lu], a[ls]))
        for _ in range(40):
            mid = (lo + hi) / 2
            fm = fn(body.point(*params_lerp(a, b, mid)))
            if (fm < 0) == (fa < 0):
                lo = mid
            else:
                hi = mid
        return params_lerp(a, b, (lo + hi) / 2), (lo + hi) / 2

    on = set()
    # Snap vertices that sit near the oval onto it, so the cut leaves no slivers.
    for edge in list(bm.edges):
        a, b = edge.verts
        if a in on or b in on:
            continue
        fa, fb = face_f(a.co), face_f(b.co)
        if fa * fb >= 0:
            continue
        (u, s), t = zero_on_edge(a, b)
        target = a if t < 0.3 else b if t > 0.7 else None
        if target is None:
            continue
        target[lu], target[ls] = u, s
        target.co = body.point(u, s)
        on.add(target)
    # Split every edge still crossing it.
    for edge in list(bm.edges):
        a, b = edge.verts
        if a in on or b in on:
            continue
        fa, fb = face_f(a.co), face_f(b.co)
        if fa * fb >= 0:
            continue
        (u, s), t = zero_on_edge(a, b)
        _, v = bmesh.utils.edge_split(edge, a, t)
        v[lu], v[ls] = u, s
        v.co = body.point(u, s)
        on.add(v)
    odd = 0
    for f in list(bm.faces):
        verts = list(f.verts)
        mine = [v for v in verts if v in on]
        if len(mine) < 2:
            continue
        if len(mine) > 2:
            odd += 1
            continue
        i, j = verts.index(mine[0]), verts.index(mine[1])
        if abs(i - j) in (1, len(verts) - 1):
            continue  # the oval already runs along this face's edge
        bmesh.utils.face_split(f, mine[0], mine[1])
    assert odd == 0, f"{name}: {odd} faces met the oval more than twice — refine the grid"

    # ---- inside the face, cut the curve between the eyes and the mouth ------
    def centre_of(f):
        return sum((v.co for v in f.verts), Vector()) / len(f.verts)

    inside = [f for f in bm.faces if face_f(centre_of(f)) < 0]
    edges = list({e for f in inside for e in f.edges})
    on_split = set()
    for edge in edges:
        a, b = edge.verts
        if a in on_split or b in on_split:
            continue
        if mouth_split(a.co) * mouth_split(b.co) >= 0:
            continue
        (u, s), t = zero_on_edge(a, b, mouth_split)
        target = a if t < 0.3 else b if t > 0.7 else None
        if target is None or target in on:
            continue  # never pull a vertex off the face's own edge
        target[lu], target[ls] = u, s
        target.co = body.point(u, s)
        on_split.add(target)
    for edge in edges:
        if not edge.is_valid:
            continue
        a, b = edge.verts
        if a in on_split or b in on_split:
            continue
        if mouth_split(a.co) * mouth_split(b.co) >= 0:
            continue
        (u, s), t = zero_on_edge(a, b, mouth_split)
        _, v = bmesh.utils.edge_split(edge, a, t)
        v[lu], v[ls] = u, s
        v.co = body.point(u, s)
        on_split.add(v)
    odd = 0
    for f in [f for f in bm.faces if face_f(centre_of(f)) < 0]:
        verts = list(f.verts)
        mine = [v for v in verts if v in on_split]
        if len(mine) < 2:
            continue
        if len(mine) > 2:
            odd += 1
            continue
        i, j = verts.index(mine[0]), verts.index(mine[1])
        if abs(i - j) in (1, len(verts) - 1):
            continue
        bmesh.utils.face_split(f, mine[0], mine[1])
    assert odd == 0, f"{name}: {odd} faces met the mouth curve more than twice"

    # ---- slot, island and UV per face ---------------------------------------
    shape = Shape(name)
    index = {}
    for v in bm.verts:
        index[v] = shape.vert(v.co)
    islands = {1: 0, 2: 0}
    for f in bm.faces:
        centre = centre_of(f)
        if face_f(centre) < 0:
            kind, mat = ("mouth", 2) if mouth_split(centre) < 0 else ("eyes", 1)
            shape.face([index[v] for v in f.verts], "face", [Face.uv_of(v.co.x, v.co.z, kind) for v in f.verts], mat)
            islands[mat] += 1
            continue
        col = f[cell] % cols
        row_from_top = rows - 1 - f[cell] // cols
        parity = (col // pc + row_from_top // pc) % 2
        shape.face([index[v] for v in f.verts], "checkA" if parity == 0 else "checkB")
    bm.free()
    assert islands[1] > 0 and islands[2] > 0, f"{name}: a face island is empty: {islands}"
    obj = shape.emit(coll)
    add_face_keys(obj)
    return obj


def add_face_keys(obj):
    """cheekPuff and inhale, on a body mesh (its node sits at the origin)."""
    mesh = obj.data
    obj.shape_key_add(name="Basis", from_mix=False)
    puff = obj.shape_key_add(name="cheekPuff", from_mix=False)
    inhale = obj.shape_key_add(name="inhale", from_mix=False)
    puff.value = inhale.value = 0.0  # Blender 5 adds a key switched fully on
    a, b, cz = K.FACE_HALF_WIDTH, K.FACE_HALF_HEIGHT, K.FACE_CENTRE_Z
    mz = cz + K.MOUTH_Y * b
    rx, rz = K.INHALE_RADIUS
    for v in mesh.vertices:
        p, n = v.co, v.normal
        if p.y > -0.05:
            continue
        for side in (-1, 1):
            d2 = (p.x - side * K.CHEEK_X * a) ** 2 + (p.z - (cz + K.CHEEK_Y * b)) ** 2
            puff.data[v.index].co = puff.data[v.index].co + n * (K.CHEEK_PUFF * math.exp(-d2 / K.CHEEK_PUFF_RADIUS ** 2))
        r = math.hypot(p.x / rx, (p.z - mz) / rz)
        w = 1.0 - smoothstep(0.35, 1.0, r)
        if w > 0:
            grow = (K.INHALE_STRETCH - 1.0) * w
            inhale.data[v.index].co = Vector((p.x * (1 + grow), p.y - K.INHALE_PUSH * w, mz + (p.z - mz) * (1 + grow)))


def add_empty_keys(obj):
    """The same morph set as a body, all zero, so every skinned mesh is one shader program."""
    obj.shape_key_add(name="Basis", from_mix=False)
    for name in ("cheekPuff", "inhale"):
        obj.shape_key_add(name=name, from_mix=False).value = 0.0


# =============================================================================
# Swept leaves: ears, arms, stem, sprout leaves
# =============================================================================


def sweep(shape: Shape, spine: Polyline, stations, ring_n, section, width_axis, slot_of, round_from=None, round_start=0.0):
    """A closed tube along ``spine`` with a shaped cross-section.

    ``section(s)`` → (width, thickness, bow, twist rad). Ring point k at angle
    φ = 2πk/n sits at  B·(w/2)cos φ + N·((t/2) sin φ − bow·(1 − cos²φ)), with
    N = B × T the **inner** normal (the concave side) and B the width axis.
    The ends close on poles; ``round_from`` rounds the far end off over the
    last share of the length, ``round_start`` the near end.
    """
    frames = []
    b_prev = Vector(width_axis)
    for s in stations:
        t = spine.tangent(s)
        b = (b_prev - t * b_prev.dot(t)).normalized()
        b_prev = b
        frames.append((spine.at(s), t, b))
    rings = []
    for (centre, t, b), s in zip(frames, stations):
        w, th, bow, twist = section(s)
        scale = 1.0
        if round_from is not None and s > 1 - round_from:
            x = (s - (1 - round_from)) / round_from
            scale = math.sqrt(max(0.0, 1 - x * x))
        if round_start and s < round_start:
            x = (round_start - s) / round_start
            scale = min(scale, math.sqrt(max(0.0, 1 - x * x)))
        n = b.cross(t).normalized()
        rot = Matrix.Rotation(twist, 3, t)
        b2, n2 = rot @ b, rot @ n
        ring = []
        for k in range(ring_n):
            phi = TAU * k / ring_n
            c, sn = math.cos(phi), math.sin(phi)
            off = b2 * (w * 0.5 * c) + n2 * (th * 0.5 * sn - bow * (1 - c * c))
            ring.append(centre + off * scale)
        rings.append(ring)
    first = frames[0][0]
    last = frames[-1][0]
    # A collapsed end ring is replaced by its pole; an open end fans to a pole
    # just past it, which rounds it a little.
    use = rings
    if round_from is not None:
        use = use[:-1]
    if round_start:
        use = use[1:]
    pole_start = first if round_start else first - frames[0][1] * 0.25 * section(0.0)[1]
    return grid(shape, use, slot_of, pole_start=pole_start, pole_end=last)


def plane_axes(azimuth: float):
    """(out, up, forward) for a part set at ``azimuth`` round the body."""
    out = Vector((math.sin(azimuth), -math.cos(azimuth), 0.0))
    up = Vector((0.0, 0.0, 1.0))
    fwd = Vector((0.0, -1.0, 0.0))
    return out, up, fwd


def ear_root(body: Body):
    """The left (+X) ear's pivot, and its plane's (out, up) axes. Every form's ears share it."""
    s_root = body.s_at_height(K.EAR_ROOT_HEIGHT)
    u_root = K.EAR_ROOT_AZIMUTH / TAU
    surface = body.point(u_root, s_root)
    normal = body.outward(u_root, s_root)
    out, up, _ = plane_axes(K.EAR_ROOT_AZIMUTH)
    return surface - normal * K.EAR_ROOT_SINK, out, up


def ear_spine(body: Body):
    """The left (+X) ear's spine — the one path every form's ears follow — and its frame."""
    root, out, up = ear_root(body)
    return Polyline(catmull([root + out * a + up * b for a, b in K.EAR_SPINE], 24)), root, out, up


def sprout_tip(body: Body) -> Vector:
    crown = body.point(0.0, 1.0)
    base = crown - Vector((0, 0, K.SPROUT_ROOT_SINK))
    return base + Vector((K.SPROUT_STEM[-1][0], 0.0, K.SPROUT_STEM[-1][1]))


def build_ear(body: Body, lod: dict, name: str, coll):
    spine, root, out, up = ear_spine(body)
    width_axis = up.cross(out).normalized()
    m = lod["ear_stations"]
    stations = cosine_spacing(m)
    ring_n = lod["ring"]
    inner_rows = set()
    for i in range(m):
        mid = (stations[i] + stations[i + 1]) / 2
        if K.EAR_INNER_FROM <= mid <= K.EAR_INNER_TO:
            inner_rows.add(i + 1)  # +1: row 0 is the root pole's fan

    def slot_of(row, col):
        a, b = TAU * col / ring_n, TAU * (col + 1) / ring_n
        inner = math.sin(a) > 1e-6 and math.sin(b) > 1e-6
        inner = inner and abs(math.cos(a)) <= K.EAR_INNER_RIM + 1e-6 and abs(math.cos(b)) <= K.EAR_INNER_RIM + 1e-6
        return "earInner" if inner and row in inner_rows else "ear"

    def section(s):
        w, th, bow, twist = table(K.EAR_SECTIONS, s)
        return w, th, bow, -math.radians(twist)  # negative: the inside turns to face forward

    shape = Shape(name)
    sweep(shape, spine, stations[:-1] + [1.0], ring_n, section, width_axis, slot_of, round_from=K.EAR_TIP_ROUND)
    return shape, root


def build_arm(body: Body, lod: dict, name: str):
    s_root = body.s_at_height(K.ARM_ROOT_HEIGHT)
    u_root = K.ARM_ROOT_AZIMUTH / TAU
    surface = body.point(u_root, s_root)
    normal = body.outward(u_root, s_root)
    root = surface - normal * K.ARM_ROOT_SINK
    out, up, fwd = plane_axes(K.ARM_ROOT_AZIMUTH)
    spine = Polyline(catmull([root + out * a - up * b + fwd * c for a, b, c in K.ARM_SPINE], 24))
    m = lod["arm_stations"]
    stations = cosine_spacing(m)
    ring_n = lod["ring"]

    paw_rows = set()
    for i in range(m):
        if (stations[i] + stations[i + 1]) / 2 >= K.ARM_PAW_FROM:
            paw_rows.add(i + 1)
    last_row = m  # the tip pole's fan

    def slot_of(row, col):
        return "paw" if row in paw_rows or row >= last_row else "checkA"

    def section(s):
        ra, rt = table(K.ARM_SECTIONS, s)
        return 2 * ra, 2 * rt, 0.0, 0.0

    shape = Shape(name)
    sweep(shape, spine, stations, ring_n, section, up, slot_of, round_from=K.ARM_TIP_ROUND)
    tip = spine.at(1.0)
    hand = spine.at(1.0 - K.ARM_TIP_ROUND * 0.6)
    return shape, root, hand, tip


def boot_sole(side: float) -> Vector:
    """The middle of a boot's footprint, on the ground: its pivot and its ``sole`` socket."""
    toe = max(r[1] for r in K.BOOT_PROFILE)
    heel = max(r[2] for r in K.BOOT_PROFILE)
    return Vector((side * K.BOOT_X, K.BOOT_Y - (toe - heel) / 2, 0.0))


def build_boot(lod: dict, name: str, coll, side: float):
    pts = [Vector(p) for p in K.BOOT_PROFILE]
    dense = catmull(pts, 24)
    line = Polyline(dense, metric=lambda a, b: math.hypot(b[0] - a[0], b[3] - a[3]))
    rows = lod["boot_rows"]
    n = lod["boot_ring"]
    centre = Vector((side * K.BOOT_X, K.BOOT_Y, 0.0))
    rings = []
    heights = []
    for j in range(1, rows):
        h, toe, heel, half = line.at(j / rows)
        heights.append(h)
        ring = []
        for k in range(n):
            th = TAU * k / n
            c = math.cos(th)
            reach = heel + (toe - heel) * smoothstep(-0.35, 0.35, c)
            lift = K.BOOT_TOE_LIFT * max(0.0, c) ** 3 * max(0.0, 1 - h / 0.09)
            ring.append(centre + Vector((half * math.sin(th), -reach * c, h + lift)))
        rings.append(ring)
    top_h = line.at(1.0)[0]
    cuff_ring = min(range(len(heights)), key=lambda j: abs(heights[j] - K.BOOT_CUFF_FROM))

    def slot_of(row, col):
        return "cuff" if row > cuff_ring else "boot"

    shape = Shape(name)
    grid(shape, rings, slot_of, pole_start=centre + Vector((0, 0, 0.0)), pole_end=centre + Vector((0, 0, top_h)))
    return shape.emit(coll, origin=boot_sole(side))


def build_sprout(body: Body, lod: dict, name: str, coll):
    crown = body.point(0.0, 1.0)
    base = crown - Vector((0, 0, K.SPROUT_ROOT_SINK))
    shape = Shape(name)
    stem = Polyline(catmull([base + Vector((a, 0.0, b)) for a, b in K.SPROUT_STEM], 16))
    ring_n = max(6, lod["ring"] // 2)
    r0, r1 = K.SPROUT_STEM_RADIUS

    def stem_section(s):
        r = r0 + (r1 - r0) * s
        return 2 * r, 2 * r, 0.0, 0.0

    sweep(shape, stem, cosine_spacing(max(4, lod["arm_stations"] // 2)), ring_n, stem_section, Vector((0, 1, 0)), lambda r, c: "stem", round_from=0.3)
    top = stem.at(1.0)
    for length, width, lift, yaw, droop, roll in K.SPROUT_LEAVES:
        yw, lf = math.radians(yaw), math.radians(lift)
        d = Vector((math.cos(yw) * math.cos(lf), math.sin(yw) * math.cos(lf), math.sin(lf)))
        side = Vector((0, 0, 1)).cross(d).normalized()
        upish = d.cross(side).normalized()
        ctrl = [top - d * 0.01]
        for f in (0.33, 0.66, 1.0):
            ctrl.append(top + d * (length * f) - upish * (droop * f * f))
        spine = Polyline(catmull(ctrl, 16))

        # Roll the face towards the front, whichever way the leaf points.
        turn = math.radians(roll) * (1.0 if math.cos(yw) >= 0 else -1.0)

        def leaf_section(s, width=width, turn=turn):
            (share,) = table(K.LEAF_OUTLINE, s)
            w = width * share
            return w, K.LEAF_THICKNESS * (0.4 + 0.6 * share), -K.LEAF_FOLD * share, turn

        sweep(shape, spine, cosine_spacing(max(5, lod["arm_stations"] // 2 + 2)), ring_n, leaf_section, side, lambda r, c: "leaf")
    return shape.emit(coll, origin=crown), crown


# =============================================================================
# Main
# =============================================================================


def socket(name: str, at: Vector, coll, parent=None):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.05
    coll.objects.link(empty)
    if parent is not None:
        empty.parent = parent
        empty.location = at - parent.location
    else:
        empty.location = at
    return empty


def build_lod(body: Body, lod_name: str):
    lod = K.LOD[lod_name]
    suffix = "" if lod_name == "hero" else "-low"
    coll = collection(f"keebKerb{suffix or '-hero'}")
    objs = {}
    objs["body"] = build_body(body, lod, f"keebKerb-body{suffix}", coll)
    ear, ear_root = build_ear(body, lod, f"keebKerb-ear-L{suffix}", coll)
    objs["ear-L"] = ear.emit(coll, origin=ear_root)
    objs["ear-R"] = ear.mirrored_x(f"keebKerb-ear-R{suffix}").emit(coll, origin=Vector((-ear_root.x, ear_root.y, ear_root.z)))
    arm, arm_root, hand, _ = build_arm(body, lod, f"keebKerb-arm-L{suffix}")
    objs["arm-L"] = arm.emit(coll, origin=arm_root)
    objs["arm-R"] = arm.mirrored_x(f"keebKerb-arm-R{suffix}").emit(coll, origin=Vector((-arm_root.x, arm_root.y, arm_root.z)))
    objs["boot-L"] = build_boot(lod, f"keebKerb-boot-L{suffix}", coll, 1.0)
    objs["boot-R"] = build_boot(lod, f"keebKerb-boot-R{suffix}", coll, -1.0)
    objs["sprout"], crown = build_sprout(body, lod, f"keebKerb-sprout{suffix}", coll)
    # Sockets and pivots; the low LOD has the same names, with its suffix.
    socket(f"keebKerb-middle{suffix}", Vector((0.0, 0.0, middle_height())), coll)
    socket(f"keebKerb-hand-L{suffix}", hand, coll, objs["arm-L"])
    socket(f"keebKerb-hand-R{suffix}", Vector((-hand.x, hand.y, hand.z)), coll, objs["arm-R"])
    socket(f"keebKerb-crown{suffix}", crown, coll)
    socket(f"keebKerb-sprout-tip{suffix}", sprout_tip(body), coll, objs["sprout"])
    socket(f"keebKerb-sole-L{suffix}", boot_sole(1.0), coll, objs["boot-L"])
    socket(f"keebKerb-sole-R{suffix}", boot_sole(-1.0), coll, objs["boot-R"])
    if lod_name == "hero":
        import keeb_kerb_forms  # noqa: PLC0415  (it imports this module)

        keeb_kerb_forms.build_forms(body, lod, Vector((-hand.x, hand.y, hand.z)))
    for obj in coll.all_objects:
        if obj.type == "MESH" and obj.name.startswith("keebKerb-ear-"):
            add_empty_keys(obj)
    for sub in coll.children:
        for obj in sub.all_objects:
            if obj.type == "MESH" and obj.name.startswith("keebKerb-ear-"):
                add_empty_keys(obj)
    return coll, objs


def middle_height() -> float:
    """The ball's middle: the nod pivot."""
    return K.BODY_BOTTOM + K.BODY_HEIGHT / 2


def main():
    reset_scene()
    body = Body()
    report = {}
    for lod_name in ("hero", "low"):
        coll, objs = build_lod(body, lod_name)
        tris = 0
        for obj in objs.values():
            obj.data.calc_loop_triangles()
            tris += len(obj.data.loop_triangles)
        report[lod_name] = tris
        print(f"\n{lod_name}: {tris} triangles")
        print(summarise(list(objs.values())))
    bpy.context.view_layer.update()
    ears = sorted(o.name for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("keebKerb-ear-L") and not o.name.endswith("-low"))
    for name in ears:
        rows = ear_clearance(body, bpy.data.objects[name])
        worst = min(rows, key=lambda r: r[1])
        print(f"{name}: hinge 0..{K.EAR_HINGE_MAX} rad, least clearance off the head {worst[1]:+.3f} m at {worst[0]:.2f} rad")
        assert worst[1] >= K.EAR_CLEARANCE, f"{name}: the raised ear goes into the head: {worst}"
    for form, persona in K.PERSONAS.items():
        name = "keebKerb-ear-L" if form in ("base", "bubble") else f"keebKerb-ear-L-{form}"
        for side, (raise_, back) in zip(("L", "R"), persona["ears"]):
            # the right ear is the mirror: test its pose on the left ear's mirror image
            gap = ear_pose_clearance(body, bpy.data.objects[name], raise_, back)
            print(f"  {form} ear {side} at raise {raise_:.2f}, back {back:.2f}: clearance {gap:+.3f} m")
            assert gap >= K.EAR_CLEARANCE, f"{form}: the {side} ear's rest pose goes into the head ({gap:+.3f} m)"
    top = max((o.matrix_world @ Vector(c)).z for o in bpy.data.objects if o.type == "MESH" and not o.name.endswith("-low") for c in o.bound_box)
    print(f"\ntotal height (hero): {top:.3f} m;  all triangles {total_triangles()}")
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print(f"saved {BLEND}")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
