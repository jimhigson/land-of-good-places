"""Builds the pets' authored meshes and saves ``art/blend/pets.blend``.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/pets_build.py

Jim, 20 December 2026: *"Model it all as real model meshes and re-model any
pets which are currently made from geometric primitives."* Until now the
bunny, the kitten and the mouse were two squashed spheres, two more spheres
for ears and a sausage for a tail, built at run time in
``src/art/models/pets.ts``. This script models them instead, in one piece where
a stuffed toy is one piece:

* **The body** is one continuous surface — tummy, seat, two front paws and two
  hind feet fused like a sewn plush (metaballs, polygonised once here and
  shipped as a mesh), with the cream belly cut into the *same* surface along a
  clean ellipse rather than laid on top as a second blob.
* **The head** is one skull with baby-fat cheeks whose **UVs are the face
  window**: the game paints the face into the head's own texture
  (``createBakedFace`` with ``uvsAuthored``), never onto a patch floating in
  front of it (``src/art/models/CLAUDE.md``).
* **Ears** are modelled: a bunny's long cupped ears (the right one's tip folds
  forward — the head's one asymmetric feature) and a mouse's round dishes,
  each with a pink inner panel recessed into the dish. The kitten's are
  Jim's approved pointed ears of #988, reproduced vertex for vertex.
* **Tails**: a lumpy cotton puff for the bunny, a curling tube for the kitten,
  a long thin curl for the mouse.

The three critters share one body and one head, so **one set of clothes fits
all three** (the wardrobe, which an Engineer builds on top of this).

## The seam with the game

* **This file owns shape** (numbers in ``pets_constants.py``): geometry, the
  head's face UVs, and one node per distinctly-coloured part. The ``.glb``
  carries **no colour and no material** — ``src/art/models/pets.ts`` paints
  each node from ``PALETTE``/``ART`` and adds the ink outlines.
* **Head nodes are hinged**: their vertices are written about the head pivot
  and the node carries that pivot as a pure translation, so the game puts
  them straight into the creature's ``head`` group and the pivot is read off
  the file, not typed twice. Everything else leaves Blender at identity.
* Sizes are the pet's own, before the sizer: the game measures the built pet
  and scales it to ``PET_RENDER_HEIGHT``, as it always has.

## Conventions (ART_DIRECTION §7)

1 Blender unit = 1 metre. **Blender −Y is the game's +Z**; every figure here is
written in game axes and converted once, by :func:`g2b`.
"""

import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import pets_constants as C  # noqa: E402
from blendkit import REPO, collection, reset_scene, summarise, total_triangles  # noqa: E402

BLEND = os.path.join(REPO, "art", "blend", "pets.blend")

# The whole kit's triangle budget. Checked at the end of the run, so a finer
# metaball or an extra lump cannot grow the boot chunk without the build failing.
TRIANGLE_BUDGET = 9000

# Every node this build emits, and which are hinged at the head pivot.
HEAD_NODES = {
    "critter-head",
    "bunny-ears",
    "bunny-ears-inner",
    "kitten-ears",
    "kitten-ears-inner",
    "mouse-ears",
    "mouse-ears-inner",
    "puff-curl",
}
BODY_NODES = {
    "critter-body",
    "critter-belly",
    "bunny-tail",
    "kitten-tail",
    "mouse-tail",
    "puff-feet",
}
EXPECTED = HEAD_NODES | BODY_NODES
# Named empties: no geometry, only a place. `puff-ball` carries the puff's
# ball as a translation (its pivot) and a scale (the critter head's, made the
# puff's); the rest are the wardrobe's attach points, `<plan>.attach.<slot>`.
EMPTIES = {"puff-ball"} | {f"critter.attach.{slot}" for slot in C.CRITTER_ATTACH} | {f"puff.attach.{slot}" for slot in C.PUFF_ATTACH}
# Nodes whose painted face lives in their own UVs — the only reason UVs ship.
PAINTED = {"critter-head"}


# =============================================================================
# Axes
# =============================================================================


def g2b(v) -> Vector:
    """Game (x right, y up, z forward) → Blender (x, −z, y)."""
    return Vector((v[0], -v[2], v[1]))


def b2g(v) -> Vector:
    return Vector((v[0], v[2], -v[1]))


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


# =============================================================================
# Emitting a node
# =============================================================================


def emit(coll, name: str, verts_g, faces, *, smooth=True, normals_g=None, uvs=None, pivot_g=None):
    """One named object from game-space vertices.

    ``normals_g`` (one per vertex) become custom normals, which is how two
    nodes cut from one surface keep one smooth shading across the cut.
    ``uvs`` is one (u, v) per face corner, in face order. ``pivot_g`` makes the
    node hinged there: vertices are written relative to it and the object
    carries it as its location.
    """
    pivot = Vector(pivot_g) if pivot_g is not None else Vector((0.0, 0.0, 0.0))
    verts_b = [tuple(g2b(Vector(v) - pivot)) for v in verts_g]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts_b, [], [tuple(f) for f in faces])
    mesh.validate(verbose=False)
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        corner = 0
        for poly in mesh.polygons:
            for loop_index in poly.loop_indices:
                layer.data[loop_index].uv = uvs[corner]
                corner += 1
    if normals_g is not None:
        mesh.normals_split_custom_set_from_vertices([tuple(g2b(n).normalized()) for n in normals_g])
    obj = bpy.data.objects.new(name, mesh)
    obj.location = g2b(pivot) if pivot_g is not None else (0.0, 0.0, 0.0)
    coll.objects.link(obj)
    return obj


def vertex_normals(verts, faces):
    """Area-weighted smooth normals of an indexed game-space mesh."""
    acc = [Vector((0.0, 0.0, 0.0)) for _ in verts]
    for f in faces:
        pts = [Vector(verts[i]) for i in f]
        n = Vector((0.0, 0.0, 0.0))
        for k in range(len(pts)):
            a, b = pts[k], pts[(k + 1) % len(pts)]
            n += Vector((
                (a.y - b.y) * (a.z + b.z),
                (a.z - b.z) * (a.x + b.x),
                (a.x - b.x) * (a.y + b.y),
            ))
        for i in f:
            acc[i] += n
    return [n.normalized() if n.length > 1e-12 else Vector((0.0, 1.0, 0.0)) for n in acc]


def subset(verts, faces, keep):
    """The faces in ``keep`` (indices) as their own compact indexed mesh, plus the old→new vertex map."""
    remap = {}
    out_faces = []
    for fi in keep:
        out_faces.append(tuple(remap.setdefault(i, len(remap)) for i in faces[fi]))
    out_verts = [None] * len(remap)
    for old, new in remap.items():
        out_verts[new] = verts[old]
    return out_verts, out_faces, remap


# =============================================================================
# The critter body — one fused surface, the belly cut into it
# =============================================================================

METABALL_THRESHOLD = 0.6


def metaball_surface_fraction(stiffness: float) -> float:
    """Where a lone metaball element's surface is, as a fraction of its radius.

    Blender's field is ``stiffness * (1 − (d/R)²)³``, so the surface (field =
    threshold) is at ``d/R = sqrt(1 − (threshold/stiffness)^⅓)`` — 0.5742 at
    the default stiffness 2, which a probe of a lone element measured. A lobe's
    figures in pets_constants are its *surface*, not Blender's radius.
    """
    return math.sqrt(1.0 - (METABALL_THRESHOLD / stiffness) ** (1.0 / 3.0))


def metaball_surface(name, lobes, resolution, target_tris):
    """Polygonises fused ellipsoid lobes into one mesh; returns game-space (verts, faces)."""
    mb = bpy.data.metaballs.new(name + ".mb")
    mb.resolution = resolution
    mb.render_resolution = resolution
    mb.threshold = METABALL_THRESHOLD
    obj = bpy.data.objects.new(name + ".mb", mb)
    bpy.context.scene.collection.objects.link(obj)
    for _lobe, centre, semi, yaw, stiffness in lobes:
        big = max(semi)
        e = mb.elements.new(type="ELLIPSOID")
        e.co = g2b(centre)
        e.radius = big / metaball_surface_fraction(stiffness)
        e.stiffness = stiffness
        # Blender axes: x = game x, y = game z (depth), z = game y (up).
        e.size_x = semi[0] / big
        e.size_y = semi[2] / big
        e.size_z = semi[1] / big
        e.rotation = Quaternion((0.0, 0.0, 1.0), yaw)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    dense = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph))
    # Polygonised fine (a coarse metaball is lumpy), then collapsed to the
    # budget, which keeps the shape far better than polygonising coarse.
    holder = bpy.data.objects.new(name + ".dense", dense)
    bpy.context.scene.collection.objects.link(holder)
    decimate = holder.modifiers.new("decimate", "DECIMATE")
    decimate.decimate_type = "COLLAPSE"
    decimate.ratio = min(1.0, target_tris / max(1, sum(len(p.vertices) - 2 for p in dense.polygons)))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(holder.evaluated_get(depsgraph))
    bpy.data.objects.remove(holder, do_unlink=True)
    bpy.data.meshes.remove(dense)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    verts = [tuple(b2g(v.co)) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.metaballs.remove(mb)
    bpy.data.meshes.remove(mesh)
    return verts, faces


def relax(verts, faces, passes, factor, pinned=frozenset()):
    """Laplacian smoothing, in place: evens the polygoniser's ripples."""
    neighbours = [set() for _ in verts]
    for f in faces:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            neighbours[a].add(b)
            neighbours[b].add(a)
    pts = [Vector(v) for v in verts]
    for _ in range(passes):
        nxt = []
        for i, p in enumerate(pts):
            if i in pinned or not neighbours[i]:
                nxt.append(p)
                continue
            mean = sum((pts[j] for j in neighbours[i]), Vector()) / len(neighbours[i])
            nxt.append(p.lerp(mean, factor))
        pts = nxt
    return [tuple(p) for p in pts]


def belly_level(x: float, y: float) -> float:
    """< 1 inside the belly ellipse, seen square on."""
    cx, cy = C.CRITTER_BELLY_CENTRE
    ax, ay = C.CRITTER_BELLY_SEMI
    return ((x - cx) / ax) ** 2 + ((y - cy) / ay) ** 2


class Implicit:
    """The fused lobes as Blender's own metaball field, evaluated here.

    ``stiffness · (1 − (d/R)²)³`` per lobe, ``d`` measured in the lobe's own
    scaled, turned frame — the function Blender polygonised. Two uses: every
    vertex is pulled back onto the true surface after the mesh is decimated
    and relaxed (which flattens it a little between vertices), and its normal
    is the field's own gradient, so the toon ramp's band edges run as smooth
    as on a sphere rather than wobbling with the triangles.
    """

    def __init__(self, lobes):
        self.lobes = []
        for _name, centre, semi, yaw, stiffness in lobes:
            big = max(semi)
            radius = big / metaball_surface_fraction(stiffness)
            turn = Matrix.Rotation(-yaw, 3, Vector((0.0, 1.0, 0.0)))
            scale = Matrix.Diagonal(Vector((big / semi[0], big / semi[1], big / semi[2])))
            self.lobes.append((Vector(centre), scale @ turn, radius * radius, stiffness))

    def field(self, p: Vector) -> float:
        total = 0.0
        for centre, frame, r2, stiffness in self.lobes:
            d2 = (frame @ (p - centre)).length_squared
            if d2 < r2:
                total += stiffness * (1.0 - d2 / r2) ** 3
        return total

    def gradient(self, p: Vector) -> Vector:
        h = 1e-5
        return Vector((
            (self.field(p + Vector((h, 0, 0))) - self.field(p - Vector((h, 0, 0)))) / (2 * h),
            (self.field(p + Vector((0, h, 0))) - self.field(p - Vector((0, h, 0)))) / (2 * h),
            (self.field(p + Vector((0, 0, h))) - self.field(p - Vector((0, 0, h)))) / (2 * h),
        ))

    def project(self, p: Vector) -> Vector:
        """Newton steps along the gradient onto the threshold surface."""
        q = p.copy()
        for _ in range(4):
            g = self.gradient(q)
            g2 = g.length_squared
            if g2 < 1e-12:
                break
            q -= g * ((self.field(q) - METABALL_THRESHOLD) / g2)
        return q

    def normal(self, p: Vector) -> Vector:
        """Outward: the field falls away from the inside."""
        return (-self.gradient(p)).normalized()


def build_critter_body(coll):
    verts, faces = metaball_surface("critter-body", C.CRITTER_BODY_LOBES, C.CRITTER_BODY_RESOLUTION, C.CRITTER_BODY_TRIANGLES)
    surface = Implicit(C.CRITTER_BODY_LOBES)
    passes, factor = C.CRITTER_BODY_RELAX
    verts = [tuple(surface.project(Vector(v))) for v in relax(verts, faces, passes=passes, factor=factor)]

    normals = vertex_normals(verts, faces)

    # The belly: every face whose middle is inside the ellipse and that looks
    # forward. Then the boundary is pulled onto the ellipse itself, so the cut
    # is a clean curve rather than the polygoniser's staircase.
    limbs = [lobe for lobe in C.CRITTER_BODY_LOBES if lobe[0] in C.CRITTER_NOT_BELLY]

    def on_limb(p: Vector) -> bool:
        for _name, centre, semi, yaw, _s in limbs:
            d = Matrix.Rotation(-yaw, 3, Vector((0.0, 1.0, 0.0))) @ (p - Vector(centre))
            if (d.x / semi[0]) ** 2 + (d.y / semi[1]) ** 2 + (d.z / semi[2]) ** 2 < 1.5:
                return True
        return False

    def is_belly(fi):
        f = faces[fi]
        mid = sum((Vector(verts[i]) for i in f), Vector()) / len(f)
        n = sum((normals[i] for i in f), Vector()).normalized()
        return belly_level(mid.x, mid.y) < 1.0 and n.z > C.CRITTER_BELLY_FACING and not on_limb(mid)

    belly_faces = {fi for fi in range(len(faces)) if is_belly(fi)}
    fur_faces = [fi for fi in range(len(faces)) if fi not in belly_faces]
    belly_verts = {i for fi in belly_faces for i in faces[fi]}
    fur_verts = {i for fi in fur_faces for i in faces[fi]}
    boundary = belly_verts & fur_verts

    # Snap each boundary vertex onto the ellipse along its own radius from the
    # ellipse's middle, then back onto the surface with a ray from in front.
    bvh = BVHTree.FromPolygons([Vector(v) for v in verts], faces)
    cx, cy = C.CRITTER_BELLY_CENTRE
    moved = list(verts)
    for i in boundary:
        x, y, z = verts[i]
        level = belly_level(x, y)
        if level <= 1e-9:
            continue
        k = 1.0 / math.sqrt(level)
        tx, ty = cx + (x - cx) * k, cy + (y - cy) * k
        hit, _n, _fi, _d = bvh.ray_cast(Vector((tx, ty, z + 0.2)), Vector((0.0, 0.0, -1.0)))
        if hit is not None and abs(hit.z - z) < 0.05:
            moved[i] = (tx, ty, hit.z)
    verts = [tuple(surface.project(Vector(v))) for v in moved]
    # Shading follows the whole surface — the field's own — before it is cut in two.
    normals = [surface.normal(Vector(v)) for v in verts]

    fv, ff, fmap = subset(verts, faces, fur_faces)
    emit(coll, "critter-body", fv, ff, normals_g=[normals[o] for o in sorted(fmap, key=fmap.get)])
    bv, bf, bmap = subset(verts, faces, sorted(belly_faces))
    emit(coll, "critter-belly", bv, bf, normals_g=[normals[o] for o in sorted(bmap, key=bmap.get)])
    return verts


# =============================================================================
# The critter head — face window in its own UVs
# =============================================================================


def skull_point(direction: Vector) -> Vector:
    """The skull's surface along a unit direction from the head pivot (game axes)."""
    sx, sy, sz = C.CRITTER_SKULL_SEMI
    # Baby-fat cheeks: the lower half widens, most at the jaw, and only at the
    # front and sides — the back of the head stays round.
    lower = smoothstep(0.25, -0.65, direction.y)
    front = smoothstep(-0.6, 0.4, direction.z)
    widen = 1.0 + C.CRITTER_CHEEK_BULGE * lower * front
    return Vector((direction.x * sx * widen, direction.y * sy, direction.z * sz))


def face_uv(p: Vector, ref_azimuth: float):
    """The face window's (u, v) at a head-space point — v pre-inverted for the exporter.

    The same parameterisation three.js's sphere and the old face patch used:
    azimuth round from dead ahead (+X to the right of the canvas), polar angle
    down from the top, the window ``CRITTER_FACE_SPREAD`` wide and
    ``CRITTER_FACE_TILT`` below the equator, inset by ``FACE_FILL_INSET``.
    """
    spread_x, spread_y = C.CRITTER_FACE_SPREAD
    inset = C.FACE_FILL_INSET
    span = 1.0 - 2.0 * inset
    azimuth = math.atan2(p.x, p.z)
    # Unwrap onto the face's own branch so no triangle straddles the cut at the back.
    while azimuth - ref_azimuth > math.pi:
        azimuth -= 2.0 * math.pi
    while azimuth - ref_azimuth < -math.pi:
        azimuth += 2.0 * math.pi
    polar = math.acos(max(-1.0, min(1.0, p.y / p.length)))
    theta0 = math.pi / 2.0 - spread_y / 2.0 + C.CRITTER_FACE_TILT
    u = inset + span * (azimuth + spread_x / 2.0) / spread_x
    v = inset + span * (theta0 + spread_y - polar) / spread_y
    return (u, 1.0 - v)


def build_critter_head(coll):
    around, rings = C.CRITTER_SKULL_SEGMENTS
    verts = []
    faces = []
    # A UV sphere, poles up and down (far from the face), deformed onto the skull.
    verts.append(tuple(skull_point(Vector((0.0, 1.0, 0.0)))))
    for r in range(1, rings):
        polar = math.pi * r / rings
        for a in range(around):
            az = 2.0 * math.pi * a / around
            d = Vector((math.sin(polar) * math.sin(az), math.cos(polar), math.sin(polar) * math.cos(az)))
            verts.append(tuple(skull_point(d)))
    verts.append(tuple(skull_point(Vector((0.0, -1.0, 0.0)))))
    top, bottom = 0, len(verts) - 1

    def ring_index(r, a):
        return 1 + (r - 1) * around + (a % around)

    for a in range(around):
        faces.append((top, ring_index(1, a + 1), ring_index(1, a)))
    for r in range(1, rings - 1):
        for a in range(around):
            faces.append((ring_index(r, a), ring_index(r, a + 1), ring_index(r + 1, a + 1), ring_index(r + 1, a)))
    for a in range(around):
        faces.append((bottom, ring_index(rings - 1, a), ring_index(rings - 1, a + 1)))
    # Wind outward: the sphere was built with +az turning toward +X from +Z,
    # which in these axes runs clockwise seen from outside — flip every face.
    faces = [tuple(reversed(f)) for f in faces]

    uvs = []
    for f in faces:
        mid = sum((Vector(verts[i]) for i in f), Vector()) / len(f)
        ref = math.atan2(mid.x, mid.z)
        for i in f:
            uvs.append(face_uv(Vector(verts[i]), ref))

    pivot = Vector(C.CRITTER_HEAD_PIVOT)
    world = [tuple(Vector(v) + pivot) for v in verts]
    emit(coll, "critter-head", world, faces, normals_g=vertex_normals(verts, faces), uvs=uvs, pivot_g=pivot)


# =============================================================================
# Ears — head space
# =============================================================================


def skull_reach(around: float, sink: float, squash=None, radius=None) -> float:
    """How far from the pivot an ear's base sits, along `around` from the top."""
    out, up = math.sin(around), math.cos(around)
    if squash is None:
        sx, sy = C.CRITTER_SKULL_SEMI[0], C.CRITTER_SKULL_SEMI[1]
    else:
        sx, sy = radius * squash[0], radius * squash[1]
    return 1.0 / math.hypot(out / sx, up / sy) - sink


def build_kitten_ears(coll):
    """`pointedEars()` of pets.ts (#988), vertex for vertex — Jim's approved ears."""
    e = C.KITTEN_EAR
    w, h, d = e["width"], e["height"], e["depth"]
    A = Vector((-w / 2, 0.0, d / 2))
    B = Vector((w / 2, 0.0, d / 2))
    back_a = Vector((-w / 2, 0.0, -d / 2))
    back_b = Vector((w / 2, 0.0, -d / 2))
    tip = Vector((0.0, h, -d / 4))
    front_normal = (B - A).cross(tip - A).normalized()
    centre = Vector((0.0, 0.0, d / 2)).lerp(tip, e["inner_centre"])

    def inset(corner):
        return corner.lerp(centre, e["inner_toward"]) - front_normal * e["inner_recess"]

    a, b, t = inset(A), inset(B), inset(tip)
    fur_tris = [
        (A, B, b), (A, b, a),
        (B, tip, t), (B, t, b),
        (tip, A, a), (tip, a, t),
        (back_b, back_a, tip),
        (back_a, A, tip),
        (B, back_b, tip),
        (A, back_a, back_b), (A, back_b, B),
    ]
    pink_tris = [(a, b, t)]

    out, up = math.sin(e["around"]), math.cos(e["around"])
    reach = skull_reach(e["around"], e["sink"], C.KITTEN_EAR_SKULL_SQUASH, C.KITTEN_EAR_SKULL_R)
    pivot = Vector(C.CRITTER_HEAD_PIVOT)
    placements = []
    for side in (-1.0, 1.0):
        rot = Matrix.Rotation(-side * e["tilt"], 4, Vector((0.0, 0.0, 1.0)))
        placements.append(Matrix.Translation(Vector((side * out * reach, up * reach, -e["back"]))) @ rot)

    def soup(tris):
        verts, faces = [], []
        for placement in placements:
            for tri in tris:
                base = len(verts)
                for corner in tri:
                    verts.append(tuple(placement @ corner + pivot))
                faces.append((base, base + 1, base + 2))
        return verts, faces

    # Non-indexed and flat, as the original: crisp folds, like felt.
    fv, ff = soup(fur_tris)
    emit(coll, "kitten-ears", fv, ff, smooth=False, pivot_g=pivot)
    pv, pf = soup(pink_tris)
    emit(coll, "kitten-ears-inner", pv, pf, smooth=False, pivot_g=pivot)


def leaf_half_width(t: float, e) -> float:
    """Half the ear's width at `t` along it (0 base, 1 tip): rounded tip."""
    half = e["width"] / 2.0
    widest = e["widest"]
    if t <= widest:
        return half * (e["base_w"] + (1.0 - e["base_w"]) * smoothstep(0.0, 1.0, t / widest))
    k = (t - widest) / (1.0 - widest)
    return half * math.sqrt(max(0.0, 1.0 - k * k))


def build_leaf_ears(coll, name: str, e):
    """A pair of cupped leaf ears, fur outside, a pink panel cut into the dish."""
    across, along = e["segments"]
    L = e["length"]
    inner_s, t0, t1 = e["inner"]
    # Stations along: closer together toward the tip, where the outline turns
    # fastest, plus the panel's two ends exactly.
    ts = sorted(set([math.sin(0.5 * math.pi * i / along) for i in range(along + 1)] + [t0, t1]))
    ts = [t for t in ts if t < 1.0] + [1.0]
    # Stations across the front: the panel's edge exactly at ±inner_s.
    half = across // 2
    inner_n = max(2, round(half * inner_s))
    side_s = [inner_s * k / inner_n for k in range(inner_n + 1)]
    side_s += [inner_s + (1.0 - inner_s) * k / (half - inner_n) for k in range(1, half - inner_n + 1)]
    front_sigmas = sorted(set([-s for s in side_s] + side_s))
    back_sigmas = [-1.0 + 2.0 * k / (2 * half) for k in range(2 * half + 1)]

    tq0 = t0 + (t1 - t0) * 0.22
    tq1 = t0 + (t1 - t0) * 0.62

    def panel_q(t):
        """How wide the pink panel is at `t`, as a share of `inner_s`: rounded ends."""
        tc = min(t1, max(t0, t))
        if tc < tq0:
            k = (tq0 - tc) / (tq0 - t0)
            return max(0.2, math.sqrt(max(0.0, 1.0 - k * k)))
        if tc > tq1:
            k = (tc - tq1) / (t1 - tq1)
            return max(0.2, math.sqrt(max(0.0, 1.0 - k * k)))
        return 1.0

    def front_s(sigma, t):
        q = panel_q(t)
        a = abs(sigma)
        if a <= inner_s:
            s = a * q
        else:
            s = inner_s * q + (a - inner_s) / (1.0 - inner_s) * (1.0 - inner_s * q)
        return math.copysign(s, sigma)

    def thickness(s, t):
        lens = math.sqrt(max(0.0, 1.0 - s * s))
        taper = 0.55 + 0.45 * (1.0 - t)
        # …and rounded off over the top, as across: a blunt cap at the tip is a
        # hard edge whose ink hull shows through the front.
        cap = math.sqrt(max(0.0, 1.0 - t**8))
        return e["thick"] / 2.0 * lens * taper * cap

    def dish(s, t):
        # Gentle walls all round: where a wall of the dish turns away from the
        # camera, the ink hull behind it shows through as a hairline just
        # inside the rim. (A `sin^0.6` profile, steep at the top, did exactly
        # that on the mouse.)
        return e["cup"] * (1.0 - s * s) * math.sin(math.pi * t)

    in_panel_t = lambda t: t0 - 1e-9 <= t <= t1 + 1e-9  # noqa: E731

    def front_point(sigma, t):
        s = front_s(sigma, t)
        w = leaf_half_width(t, e)
        return Vector((s * w, t * L, thickness(s, t) - dish(s, t)))

    def back_point(sigma, t):
        w = leaf_half_width(t, e)
        return Vector((sigma * w, t * L, -thickness(sigma, t) - dish(sigma, t)))

    # One ear, in its own frame: base on y = 0, tip up +Y, front +Z.
    verts = []
    index = {}

    def vid(key, p):
        if key not in index:
            index[key] = len(verts)
            verts.append(p)
        return index[key]

    # Every station at the very tip is one point on the ear's middle line.
    tip_point = Vector((0.0, L, 0.0))
    fur, pink = [], []
    nf, nb = len(front_sigmas), len(back_sigmas)
    for j in range(len(ts) - 1):
        ta, tb = ts[j], ts[j + 1]
        for i in range(nf - 1):
            sa, sb = front_sigmas[i], front_sigmas[i + 1]
            keys = []
            for sg, t in ((sa, ta), (sb, ta), (sb, tb), (sa, tb)):
                if t == 1.0:
                    key = ("tip",)
                elif abs(abs(sg) - 1.0) < 1e-9:
                    key = ("rim", math.copysign(1.0, sg), t)  # shared with the back
                else:
                    key = ("f", round(sg, 6), t)
                keys.append(vid(key, tip_point if key[0] == "tip" else back_point(sg, t) if key[0] == "rim" else front_point(sg, t)))
            quad = (keys[0], keys[1], keys[2], keys[3])
            panel = in_panel_t(ta) and in_panel_t(tb) and abs(sa) <= inner_s + 1e-9 and abs(sb) <= inner_s + 1e-9
            (pink if panel else fur).append(quad)
        for i in range(nb - 1):
            sa, sb = back_sigmas[i], back_sigmas[i + 1]
            keys = []
            for sg, t in ((sb, ta), (sa, ta), (sa, tb), (sb, tb)):
                if t == 1.0:
                    key = ("tip",)
                elif abs(abs(sg) - 1.0) < 1e-9:
                    key = ("rim", math.copysign(1.0, sg), t)
                else:
                    key = ("b", round(sg, 6), t)
                keys.append(vid(key, tip_point if key[0] == "tip" else back_point(sg, t)))
            fur.append(tuple(keys))
    # Drop the faces a collapsed tip made degenerate.
    def clean(quads):
        out = []
        for q in quads:
            uniq = []
            for i in q:
                if i not in uniq:
                    uniq.append(i)
            if len(uniq) >= 3:
                out.append(tuple(uniq))
        return out

    fur, pink = clean(fur), clean(pink)

    # The right ear's tip folds forward (the one asymmetric feature).
    def droop(p: Vector, amount: float) -> Vector:
        y0 = e["droop_from"] * L
        if amount <= 0.0 or p.y <= y0:
            return p
        rho = (L - y0) / amount
        alpha = (p.y - y0) / rho
        return Vector((p.x, y0 + rho * math.sin(alpha) - p.z * math.sin(alpha), rho * (1.0 - math.cos(alpha)) + p.z * math.cos(alpha)))

    out, up = math.sin(e["around"]), math.cos(e["around"])
    reach = skull_reach(e["around"], e["sink"])
    pivot = Vector(C.CRITTER_HEAD_PIVOT)
    all_verts, fur_faces, pink_faces = [], [], []
    for side in (-1.0, 1.0):
        place = (
            Matrix.Translation(Vector((side * out * reach, up * reach, 0.0)))
            @ Matrix.Rotation(-side * e["tilt"], 4, Vector((0.0, 0.0, 1.0)))
            @ Matrix.Rotation(-e["lean_back"], 4, Vector((1.0, 0.0, 0.0)))
        )
        amount = e["droop"] if side > 0 else 0.0
        base = len(all_verts)
        for p in verts:
            all_verts.append(tuple(place @ droop(p, amount) + pivot))
        fur_faces += [tuple(i + base for i in f) for f in fur]
        pink_faces += [tuple(i + base for i in f) for f in pink]

    # Wind outward: front quads run +s then up, which faces +Z.
    normals = vertex_normals(all_verts, fur_faces + pink_faces)
    fv, ff, fmap = subset(all_verts, fur_faces + pink_faces, range(len(fur_faces)))
    emit(coll, f"{name}-ears", fv, ff, normals_g=[normals[o] for o in sorted(fmap, key=fmap.get)], pivot_g=pivot)
    pv, pf, pmap = subset(all_verts, fur_faces + pink_faces, range(len(fur_faces), len(fur_faces) + len(pink_faces)))
    # The panel is the same surface as the fur round it: the same normals.
    emit(coll, f"{name}-ears-inner", pv, pf, normals_g=[normals[o] for o in sorted(pmap, key=pmap.get)], pivot_g=pivot)


# =============================================================================
# Tails — body space
# =============================================================================


def catmull_rom(points, steps):
    pts = [Vector(p) for p in points]
    out = []
    n = len(pts)
    for k in range(steps + 1):
        g = k / steps * (n - 1)
        i = min(int(g), n - 2)
        t = g - i
        p0 = pts[max(i - 1, 0)]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[min(i + 2, n - 1)]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return out


def tube_tail(coll, name, path, radii, pivot_g=None):
    """A tapering round tube on a spline, parallel-transported, with a round tip.

    ``path`` is in body space; ``pivot_g`` hinges the node there (a head part).
    """
    spine = catmull_rom(path, C.TAIL_STEPS)
    sides = C.TAIL_SIDES
    r0, r1 = radii
    tangents = []
    for i in range(len(spine)):
        a = spine[max(i - 1, 0)]
        b = spine[min(i + 1, len(spine) - 1)]
        tangents.append((b - a).normalized())
    normal = tangents[0].cross(Vector((0.0, 1.0, 0.0)))
    if normal.length < 1e-6:
        normal = Vector((1.0, 0.0, 0.0))
    normal.normalize()
    frames = []
    for t in tangents:
        normal = (normal - t * normal.dot(t)).normalized()
        frames.append((normal.copy(), t.cross(normal).normalized()))
    verts, faces = [], []
    count = len(spine)
    for i, (p, (n, bvec)) in enumerate(zip(spine, frames)):
        f = i / (count - 1)
        r = r0 + (r1 - r0) * f
        for k in range(sides):
            ang = 2.0 * math.pi * k / sides
            verts.append(tuple(p + n * (math.cos(ang) * r) + bvec * (math.sin(ang) * r)))
    for i in range(count - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k))
    # A round tip: three shrinking rings and a point, along the last tangent.
    tip, (n, bvec), t = spine[-1], frames[-1], tangents[-1]
    last = (count - 1) * sides
    for ring in (1, 2, 3):
        ang = ring / 4.0 * (math.pi / 2.0)
        rr = r1 * math.cos(ang)
        c = tip + t * (r1 * math.sin(ang))
        start = len(verts)
        for k in range(sides):
            a = 2.0 * math.pi * k / sides
            verts.append(tuple(c + n * (math.cos(a) * rr) + bvec * (math.sin(a) * rr)))
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((last + k, last + k2, start + k2, start + k))
        last = start
    point = len(verts)
    verts.append(tuple(tip + t * r1))
    for k in range(sides):
        faces.append((last + k, last + (k + 1) % sides, point))
    # The base end is buried in the body; capped all the same, so the tail is closed.
    base_c = len(verts)
    verts.append(tuple(spine[0]))
    for k in range(sides):
        faces.append(((k + 1) % sides, k, base_c))
    # Check the winding faces out; flip if the first quad points inward.
    first = faces[0]
    a, b, c = (Vector(verts[i]) for i in first[:3])
    if (b - a).cross(c - a).dot(a - spine[0]) < 0:
        faces = [tuple(reversed(f)) for f in faces]
    emit(coll, name, verts, faces, normals_g=vertex_normals(verts, faces), pivot_g=pivot_g)


def bunny_tail(coll):
    """A cotton puff: an icosphere with a few soft lumps."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    bumps = [Vector(d).normalized() for d in ((1, 0.4, 0.2), (-0.8, 0.6, -0.3), (0.2, -0.5, 1), (-0.3, 0.9, 0.6), (0.6, -0.2, -0.9), (-0.7, -0.6, 0.4))]
    centre = Vector(C.BUNNY_TAIL_CENTRE)
    verts = []
    for v in bm.verts:
        d = b2g(v.co).normalized()
        lump = sum(max(0.0, d.dot(b)) ** 4 for b in bumps)
        r = C.BUNNY_TAIL_RADIUS * (1.0 + C.BUNNY_TAIL_LUMPS * (lump - 0.3))
        verts.append(tuple(centre + d * r))
    bm.verts.index_update()
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    # bmesh's icosphere is wound outward in Blender axes; b2g is a rotation, so still outward.
    emit(coll, "bunny-tail", verts, faces, normals_g=vertex_normals(verts, faces))


# =============================================================================
# Main
# =============================================================================


# =============================================================================
# The singing puff
# =============================================================================


def build_puff(coll):
    """The puff's own parts: its curl and its feet, and the empty that makes
    the critter's head mesh its ball (see ``PUFF_BALL_SEMI``)."""
    pivot = Vector(C.PUFF_HEAD_PIVOT)
    tube_tail(coll, "puff-curl", [tuple(Vector(p) + pivot) for p in C.PUFF_CURL_PATH], C.PUFF_CURL_RADIUS, pivot_g=pivot)

    verts, faces = metaball_surface("puff-feet", C.PUFF_FEET_LOBES, C.PUFF_FEET_RESOLUTION, C.PUFF_FEET_TRIANGLES)
    surface = Implicit(C.PUFF_FEET_LOBES)
    verts = [tuple(surface.project(Vector(v))) for v in relax(verts, faces, passes=4, factor=0.4)]
    emit(coll, "puff-feet", verts, faces, normals_g=[surface.normal(Vector(v)) for v in verts])

    scale = tuple(C.PUFF_BALL_SEMI[k] / C.CRITTER_SKULL_SEMI[k] for k in range(3))
    emit_empty(coll, "puff-ball", C.PUFF_HEAD_PIVOT, scale)


def emit_empty(coll, name: str, position_g, scale_g=(1.0, 1.0, 1.0)):
    """A named empty at a game-space point, scaled along the game's axes."""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.02
    obj.location = g2b(Vector(position_g))
    sx, sy, sz = scale_g
    obj.scale = (sx, sz, sy)  # game (x, y, z) is Blender (x, −z, y); a scale has no sign
    coll.objects.link(obj)
    return obj


def build_attach_points(coll):
    for slot, at in C.CRITTER_ATTACH.items():
        emit_empty(coll, f"critter.attach.{slot}", at)
    for slot, at in C.PUFF_ATTACH.items():
        emit_empty(coll, f"puff.attach.{slot}", at)


def main() -> None:
    reset_scene()
    coll = collection("pets")
    build_critter_body(coll)
    build_critter_head(coll)
    build_kitten_ears(coll)
    build_leaf_ears(coll, "bunny", C.BUNNY_EAR)
    build_leaf_ears(coll, "mouse", C.MOUSE_EAR)
    bunny_tail(coll)
    tube_tail(coll, "kitten-tail", C.KITTEN_TAIL_PATH, C.KITTEN_TAIL_RADIUS)
    tube_tail(coll, "mouse-tail", C.MOUSE_TAIL_PATH, C.MOUSE_TAIL_RADIUS)
    build_puff(coll)
    build_attach_points(coll)

    names = {obj.name for obj in bpy.data.objects if obj.type == "MESH"}
    assert names == EXPECTED, f"built {sorted(names - EXPECTED)} unexpected, {sorted(EXPECTED - names)} missing"
    empties = {obj.name for obj in bpy.data.objects if obj.type == "EMPTY"}
    assert empties == EMPTIES, f"built empties {sorted(empties - EMPTIES)} unexpected, {sorted(EMPTIES - empties)} missing"
    tris = total_triangles()
    print(summarise())
    print(f"\n  {tris} triangles (budget {TRIANGLE_BUDGET})")
    assert tris <= TRIANGLE_BUDGET, f"{tris} triangles is over the {TRIANGLE_BUDGET} budget"
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("  wrote", BLEND)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
