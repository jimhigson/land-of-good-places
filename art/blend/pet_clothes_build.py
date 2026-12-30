"""Builds the pets' clothes and saves ``art/blend/pet_clothes.blend``.

**These scripts no longer make the shipped file.** The hats are Sculta's now
(``art/sculta/pet_hats.sculta``), and the coats, dresses and shoes in
``src/art/assets/petClothes.glb`` have since had their linings taken out
(``scripts/lighten-pet-clothes.mts``). Kept as the record of how those were shaped.

    blender --background --factory-startup --python-exit-code 1 \
        --python art/blend/pet_clothes_build.py

Jim, 20 December 2026: *"The pets choose their own clothes themselves. They
don't start with clothes but they can choose jackets and hats in their
wardrobe. And where suitable, shoes. They can also choose dresses. Model it
all as real model meshes."*

The wardrobe (``src/art/models/petClothes.ts``) owns which garments exist,
their colours and which body suits which slot. This file owns their shapes,
**fitted to the pets' own bodies** (``pets_constants.py``):

* **Jackets and dresses** are the body plan's wrapped lobes pushed out by a
  little cloth and cut at the hem and up inside the chin, so a coat hugs the
  tummy and the critter's paws come out of its sleeves. One per body plan with
  a waist — the critter's (bunny, kitten and mouse share one body, so one coat
  fits all three) and RiPika's. A dress is the same cloth flared out below the
  waist into a bell, as wide as it has to be to clear the feet in their shoes.
* **Shoes** are the foot pushed out, its sole flat on the floor and cut at the
  ankle. The right one only; the game mirrors it.
* **Hats** are four, for a head one unit wide, and the game sizes them to the
  head they go on — every pet's, the snakes' and Keeb-Kerb's included.

Each garment is a ``main`` node and a ``trim`` node; the game paints them from
``PET_GARMENTS``. Shape only — no colour, no material, as the pets.

``--background --factory-startup`` deliberately: this must never touch a
running interactive Blender.
"""

import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import pet_clothes_constants as K  # noqa: E402
import pets_constants as P  # noqa: E402
from blendkit import REPO, collection, reset_scene, summarise, total_triangles  # noqa: E402
from pets_build import METABALL_THRESHOLD, Implicit, emit, metaball_surface, relax, vertex_normals  # noqa: E402

BLEND = os.path.join(REPO, "art", "blend", "pet_clothes.blend")

# How far each dress had to flare to clear the feet, for the report.
FLARES = {}


def node_key(style: str, plan: str | None) -> str:
    return style if plan is None else f"{style}.{plan}"


EXPECTED = set()
for _s in K.HAT_STYLES:
    EXPECTED |= {f"{_s}.main", f"{_s}.trim"}
for _plan in K.WAISTED_PLANS:
    for _s in K.JACKET_STYLES + K.DRESS_STYLES:
        EXPECTED |= {f"{_s}.{_plan}.main", f"{_s}.{_plan}.trim"}
for _plan in K.SHOD_PLANS:
    for _s in K.SHOE_STYLES:
        EXPECTED |= {f"{_s}.{_plan}.main", f"{_s}.{_plan}.trim"}

# Every node carries a translation: a body garment's attach point in its plan's
# own metres (the game checks it against the pets' own empties), a hat's the
# origin. The vertices are written about it.
HINGED = {name for name in EXPECTED if name.split(".")[0] not in K.HAT_STYLES}


# =============================================================================
# Meshes as lists
# =============================================================================


def to_bm(verts, faces):
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    return bm


def from_bm(bm):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.verts.index_update()
    verts = [tuple(v.co) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts, faces


def cut_y(verts, faces, low=None, high=None):
    """Keeps what lies between two heights, with clean edges on the planes."""
    bm = to_bm(verts, faces)
    if low is not None:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, low, 0.0), plane_no=(0.0, 1.0, 0.0), clear_inner=True)
    if high is not None:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, high, 0.0), plane_no=(0.0, 1.0, 0.0), clear_outer=True)
    return from_bm(bm)


def sliced(verts, faces, planes):
    """The mesh with an edge loop laid along each plane ``(point, normal)``, so
    a region chosen by face afterwards has a clean edge on the plane rather
    than a staircase that pinches to a single vertex."""
    bm = to_bm(verts, faces)
    for co, no in planes:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)
    return from_bm(bm)


def split_faces(verts, faces, keep):
    """The faces ``keep`` says yes to, and the rest, each a compact mesh."""
    out = ([], []), ([], [])
    maps = {}, {}
    for f in faces:
        mid = sum((Vector(verts[i]) for i in f), Vector()) / len(f)
        side = 0 if keep(mid) else 1
        remap = maps[side]
        out[side][1].append(tuple(remap.setdefault(i, len(remap)) for i in f))
    for side in (0, 1):
        vs = [None] * len(maps[side])
        for old, new in maps[side].items():
            vs[new] = verts[old]
        out[side][0][:] = vs
    return out


def boundary_edges(faces):
    count = {}
    for f in faces:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            key = (min(a, b), max(a, b))
            count[key] = count.get(key, 0) + 1
    directed = []
    for f in faces:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            if count[(min(a, b), max(a, b))] == 1:
                directed.append((a, b))
    return directed


def solidify(verts, faces, thick):
    """Cloth with a thickness: the surface, a copy ``thick`` inside it, and a
    rim joining their open edges, so a hem or a collar reads as fabric from
    every side and the ink line has a closed body to follow."""
    normals = vertex_normals(verts, faces)
    n = len(verts)
    inner = [tuple(Vector(v) - normals[i] * thick) for i, v in enumerate(verts)]
    out_v = list(verts) + inner
    out_f = list(faces) + [tuple(i + n for i in reversed(f)) for f in faces]
    for a, b in boundary_edges(faces):
        out_f += [(b, a, a + n), (b, a + n, b + n)]
    return out_v, out_f


def merged(*meshes):
    verts, faces = [], []
    for v, f in meshes:
        base = len(verts)
        verts += list(v)
        faces += [tuple(i + base for i in face) for face in f]
    return verts, faces


def lathe_open(profile, sides, closed_top=False):
    """A surface of revolution round +y through ``(radius, height)`` points,
    bottom first; capped with a point if ``closed_top``."""
    verts, faces = [], []
    for r, y in profile:
        for k in range(sides):
            a = 2.0 * math.pi * k / sides
            verts.append((r * math.sin(a), y, r * math.cos(a)))
    for i in range(len(profile) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            a, b, c, d = i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k
            faces += [(a, b, c), (a, c, d)]
    if closed_top:
        apex = len(verts)
        verts.append((0.0, profile[-1][1], 0.0))
        last = (len(profile) - 1) * sides
        for k in range(sides):
            faces.append((last + k, last + (k + 1) % sides, apex))
    return verts, faces


def sphere(centre, radius, around=10, down=7, squash=(1.0, 1.0, 1.0)):
    verts, faces = [], []
    for j in range(1, down):
        t = math.pi * j / down
        for k in range(around):
            a = 2.0 * math.pi * k / around
            verts.append((
                centre[0] + radius * squash[0] * math.sin(t) * math.sin(a),
                centre[1] + radius * squash[1] * math.cos(t),
                centre[2] + radius * squash[2] * math.sin(t) * math.cos(a),
            ))
    top, bottom = len(verts), len(verts) + 1
    verts += [(centre[0], centre[1] + radius * squash[1], centre[2]), (centre[0], centre[1] - radius * squash[1], centre[2])]
    for k in range(around):
        k2 = (k + 1) % around
        faces.append((top, k, k2))
        for j in range(down - 2):
            a, b = j * around + k, j * around + k2
            c, d = (j + 1) * around + k2, (j + 1) * around + k
            faces += [(a, d, c), (a, c, b)]
        last = (down - 2) * around
        faces.append((bottom, last + k2, last + k))
    return verts, faces


def disc_on(point, normal, radius, height, sides=8):
    """A little raised disc lying on a surface: a dot, a button's face."""
    n = Vector(normal).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    verts = [tuple(Vector(point) + n * height)]
    for k in range(sides):
        a = 2.0 * math.pi * k / sides
        verts.append(tuple(Vector(point) + (u * math.cos(a) + v * math.sin(a)) * radius + n * height))
    for k in range(sides):
        a = 2.0 * math.pi * k / sides
        verts.append(tuple(Vector(point) + (u * math.cos(a) + v * math.sin(a)) * radius * 1.05 - n * height))
    faces = []
    for k in range(sides):
        k2 = (k + 1) % sides
        faces.append((0, 1 + k, 1 + k2))
        faces += [(1 + k, 1 + sides + k, 1 + sides + k2), (1 + k, 1 + sides + k2, 1 + k2)]
    return verts, faces


def flower_on(point, normal, radius, height):
    """Five round petals and a middle, lying on a surface."""
    n = Vector(normal).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    parts = []
    for k in range(5):
        a = 2.0 * math.pi * k / 5
        at = Vector(point) + (u * math.cos(a) + v * math.sin(a)) * radius * 0.55
        parts.append(disc_on(at, n, radius * 0.45, height, 8))
    return merged(*parts)


# =============================================================================
# Body garments
# =============================================================================


def inflated(lobes, by):
    return [(name, centre, tuple(s + by for s in semi), yaw, stiffness) for name, centre, semi, yaw, stiffness in lobes]


def wrapped_lobes(plan):
    return K.CRITTER_WRAPPED if plan == "critter" else K.RIPIKA_WRAPPED


def body_field(plan):
    """The body a garment must stay outside of: every lobe the plan's body is."""
    if plan == "critter":
        return Implicit(P.CRITTER_BODY_LOBES)
    return Implicit(K.RIPIKA_WRAPPED)


def cloth(plan, name, hem):
    """The wrapped lobes pushed out by the plan's offset, between ``hem`` and the neck."""
    s = K.SHELL[plan]
    lobes = inflated(wrapped_lobes(plan), s["offset"])
    verts, faces = metaball_surface(f"{name}.cloth", lobes, s["resolution"], s["triangles"])
    surface = Implicit(lobes)
    verts = [tuple(surface.project(Vector(v))) for v in relax(verts, faces, passes=4, factor=0.4)]
    verts, faces = cut_y(verts, faces, low=hem, high=s["neck"])
    return verts, faces


def around(plan, p):
    """Bearing round the plan's middle, 0 straight ahead (+z), and the radius."""
    ax, az = K.SHELL[plan]["axis"]
    return math.atan2(p[0] - ax, p[2] - az), math.hypot(p[0] - ax, p[2] - az)


def flared(plan, verts, flare):
    """Below the waist, every point pushed straight out from the middle by a
    bell's curve, ``flare`` at the hem."""
    s = K.SHELL[plan]
    top, hem = s["flare_from"], s["dress_hem"]
    ax, az = s["axis"]
    out = []
    for x, y, z in verts:
        t = max(0.0, min(1.0, (top - y) / (top - hem)))
        push = flare * t**1.6
        r = math.hypot(x - ax, z - az)
        if r > 1e-9 and push > 0.0:
            x, z = ax + (x - ax) * (r + push) / r, az + (z - az) * (r + push) / r
        out.append((x, y, z))
    return out


def pushed(verts, faces, by):
    """Every point out along its normal by ``by(point)``."""
    normals = vertex_normals(verts, faces)
    return [tuple(Vector(v) + normals[i] * by(Vector(v))) for i, v in enumerate(verts)]


def surface_points(verts, faces):
    return BVHTree.FromPolygons([Vector(v) for v in verts], faces)


def on_front(bvh, plan, bearing, y):
    """Where a ray from outside at ``bearing`` and height ``y`` meets the cloth."""
    ax, az = K.SHELL[plan]["axis"]
    d = Vector((math.sin(bearing), 0.0, math.cos(bearing)))
    origin = Vector((ax, y, az)) + d * 1.0
    hit, normal, _i, _d = bvh.ray_cast(origin, -d)
    return hit, normal


def collar_and_hem(plan, verts, faces, hem):
    """The cloth split into its body and the trim bands at its two edges."""
    collar_from, hem_depth = K.SHELL[plan]["collar_from"], K.HEM_DEPTH[plan]
    up = (0.0, 1.0, 0.0)
    verts, faces = sliced(verts, faces, (((0.0, collar_from, 0.0), up), ((0.0, hem + hem_depth, 0.0), up)))
    return split_faces(verts, faces, lambda m: hem + hem_depth < m.y < collar_from)


def under_skull(plan, p):
    """Is ``p`` inside the head (cheeks included), so hidden from every side?"""
    centre, semi = K.SKULL[plan]
    d = Vector(p) - Vector(centre)
    bulge = 1.0 + (K.CHEEK_BULGE if d.y < 0.0 else 0.0)
    return (d.x / (semi[0] * bulge)) ** 2 + (d.y / semi[1]) ** 2 + (d.z / (semi[2] * bulge)) ** 2 < 1.0


def prove_collar(plan, verts):
    """The cloth's top edge is inside the head all the way round, and the
    collar's lowest edge is outside it at the front, so a band of collar
    shows and no raw edge does."""
    s = K.SHELL[plan]
    edge = [Vector(v) for v in verts if abs(v[1] - s["neck"]) < 1e-6]
    assert edge, f"{plan}: no cloth at the neck cut"
    shown = [p for p in edge if not under_skull(plan, p)]
    assert not shown, f"{plan}: the cloth's top edge shows outside the head at {len(shown)} of {len(edge)} points, e.g. {tuple(round(c, 3) for c in shown[0])}"
    near = [Vector(v) for v in verts if abs(v[1] - s["collar_from"]) < 0.01 and v[2] > 0.0 and abs(v[0]) < 0.05]
    assert near and not all(under_skull(plan, p) for p in near), f"{plan}: the collar's lowest edge is hidden under the chin — lower collar_from"


def garment_jacket(plan, style):
    s = K.SHELL[plan]
    hem = s["jacket_hem"]
    verts, faces = cloth(plan, f"{style}.{plan}", hem)
    prove_collar(plan, verts)
    if style == "puffer":
        band, puff, extra = K.PUFFER_BAND[plan], K.PUFFER_PUFF[plan], K.PUFFER_EXTRA[plan]
        verts = pushed(verts, faces, lambda p: extra + puff * math.sin(math.pi * ((p.y - hem) / band % 1.0)))
    (body_v, body_f), (band_v, band_f) = collar_and_hem(plan, verts, faces, hem)
    raise_by = K.TRIM_RAISE[plan]
    band_v = pushed(band_v, band_f, lambda p: raise_by)
    trims = [solidify(band_v, band_f, s["thick"])]
    if style == "cardigan":
        half = K.PLACKET_HALF[plan]
        across = (1.0, 0.0, 0.0)
        body_v, body_f = sliced(body_v, body_f, (((half, 0.0, 0.0), across), ((-half, 0.0, 0.0), across)))
        (placket_v, placket_f), (body_v, body_f) = split_faces(body_v, body_f, lambda m: abs(m.x) < half and m.z > 0.0)
        placket_v = pushed(placket_v, placket_f, lambda p: raise_by)
        trims.append(solidify(placket_v, placket_f, s["thick"]))
    main = solidify(body_v, body_f, s["thick"])
    if style in ("cardigan", "raincoat"):
        bvh = surface_points(verts, faces)
        r = K.BUTTON_RADIUS[plan]
        top, bottom = s["collar_from"] - 2.5 * r, hem + K.HEM_DEPTH[plan] + 2.0 * r
        for k in range(K.BUTTONS):
            y = top + (bottom - top) * k / max(1, K.BUTTONS - 1)
            hit, normal = on_front(bvh, plan, 0.0, y)
            if hit is None:
                continue
            if style == "cardigan":
                trims.append(sphere(tuple(hit + normal * (raise_by + r * 0.35)), r, around=8, down=5, squash=(1.0, 1.0, 0.55)))
            else:
                # A raincoat's toggle: a little bar across the front.
                trims.append(sphere(tuple(hit + normal * (r * 0.5)), r, around=8, down=5, squash=(1.9, 0.75, 0.7)))
    return main, merged(*trims)


def shoe_clearance(plan):
    """The feet in their biggest shoes, as ellipsoids a skirt must stay out of."""
    centre, semi, _yaw = K.FEET[plan]
    by = K.SHOE_OFFSET[plan] + 0.004
    big = tuple(s + by for s in semi)
    tall = centre[1] + semi[1] + by
    return [((side * centre[0], centre[1], centre[2]), big, tall) for side in (-1, 1)]


def inside_feet(plan, p):
    for centre, semi, tall in shoe_clearance(plan):
        if p.y > tall:
            continue
        d = Vector(((p.x - centre[0]) / semi[0], (min(p.y, centre[1]) - centre[1]) / semi[1], (p.z - centre[2]) / semi[2]))
        if d.length < 1.0:
            return True
    return False


def garment_dress(plan, style):
    s = K.SHELL[plan]
    hem = s["dress_hem"]
    base_v, base_f = cloth(plan, f"{style}.{plan}", hem)
    # As wide as it must be to clear her feet in their shoes: backtrack the
    # flare up until no point of the skirt is inside one.
    flare = s["flare"] * (1.25 if style == "partyDress" else 1.0)
    for _ in range(40):
        verts = flared(plan, base_v, flare)
        normals = vertex_normals(verts, base_f)
        inner = [Vector(v) - normals[i] * s["thick"] for i, v in enumerate(verts)]
        if not any(inside_feet(plan, Vector(v)) or inside_feet(plan, q) for v, q in zip(verts, inner)):
            break
        flare *= 1.08
    else:
        raise AssertionError(f"{style}.{plan}: no flare clears the feet")
    FLARES[f"{style}.{plan}"] = flare
    faces = base_f
    (body_v, body_f), (band_v, band_f) = collar_and_hem(plan, verts, faces, hem)
    raise_by = K.TRIM_RAISE[plan]
    if style == "partyDress":
        depth = K.FRILL_DEPTH[plan]
        band_v = pushed(band_v, band_f, lambda p: raise_by + (depth * (0.5 + 0.5 * math.cos(K.FRILL_WAVES * around(plan, p)[0])) if p.y < hem + K.HEM_DEPTH[plan] * 1.5 else 0.0))
    else:
        band_v = pushed(band_v, band_f, lambda p: raise_by)
    trims = [solidify(band_v, band_f, s["thick"])]
    main = solidify(body_v, body_f, s["thick"])
    bvh = surface_points(verts, faces)
    r = K.DOT_RADIUS[plan]
    skirt_mid = hem + K.HEM_DEPTH[plan] + (s["flare_from"] - hem - K.HEM_DEPTH[plan]) * 0.45
    if style == "partyDress":
        rows = ((skirt_mid, 0.0), (skirt_mid + (s["flare_from"] - skirt_mid) * 0.9, 0.5))
        for y, phase in rows:
            for k in range(K.DOTS_AROUND):
                hit, normal = on_front(bvh, plan, 2.0 * math.pi * (k + phase) / K.DOTS_AROUND, y)
                if hit is not None:
                    trims.append(disc_on(hit, normal, r, raise_by * 0.6))
    else:
        for bearing in (-0.55, 0.0, 0.55):
            hit, normal = on_front(bvh, plan, bearing, skirt_mid)
            if hit is not None:
                trims.append(flower_on(hit, normal, r * 1.5, raise_by * 0.6))
    return main, merged(*trims)


def garment_shoe(plan, style):
    """The right shoe, about the right foot's attach point."""
    centre, semi, yaw = K.FEET[plan]
    by = K.SHOE_OFFSET[plan]
    a, b, c = (s + by for s in semi)
    top = centre[1] + semi[1] * K.SHOE_TOP[style]
    turn = Matrix.Rotation(yaw, 3, Vector((0.0, 1.0, 0.0)))
    around_n, down_n = K.SHOE_SEGMENTS
    # Heights from the floor to the cut, as latitudes on the foot's ellipsoid.
    rows = []
    for j in range(down_n + 1):
        y = top * j / down_n
        rows.append(y)
    verts, faces = [], []
    sole = len(verts)
    verts.append(tuple(Vector(centre[0:1] + (0.0,) + centre[2:3])))
    for y in rows:
        t = max(-1.0, min(1.0, (y - centre[1]) / b))
        # The foot's own curve, round under the toes and in over the top to
        # the ankle; flat underneath where the sole is.
        k = math.sqrt(max(0.0, 1.0 - t * t))
        k = max(k, K.SHOE_ANKLE if y > centre[1] else 0.55)
        for i in range(around_n):
            ang = 2.0 * math.pi * i / around_n
            local = Vector((a * k * math.sin(ang), 0.0, c * k * math.cos(ang)))
            p = Vector(centre) + turn @ local
            verts.append((p.x, y, p.z))
    for i in range(around_n):
        faces.append((sole, 1 + (i + 1) % around_n, 1 + i))
    for j in range(len(rows) - 1):
        for i in range(around_n):
            i2 = (i + 1) % around_n
            p, q = 1 + j * around_n + i, 1 + j * around_n + i2
            r, s = 1 + (j + 1) * around_n + i2, 1 + (j + 1) * around_n + i
            faces += [(p, q, r), (p, r, s)]
    thick = K.SHELL["ripika"]["thick"] if plan == "ripika" else K.SHELL["critter"]["thick"]
    height = top
    if style == "trainers":
        (sole_v, sole_f), (upper_v, upper_f) = split_faces(verts, faces, lambda m: m.y < height * K.SOLE_DEPTH)
        sole_v = pushed(sole_v, sole_f, lambda p: thick * 0.6)
        main = solidify(upper_v, upper_f, thick)
        trim = [solidify(sole_v, sole_f, thick)]
        # Laces: three little bars across the top of the toe.
        for k in range(3):
            z = c * (0.15 + 0.18 * k)
            p = Vector(centre) + turn @ Vector((0.0, 0.0, z))
            y = centre[1] + b * math.sqrt(max(0.0, 1.0 - (z / c) ** 2)) * 0.95
            trim.append(sphere((p.x, min(y, top), p.z), a * 0.16, around=8, down=5, squash=(2.2, 0.6, 0.8)))
        trim = merged(*trim)
    elif style == "wellies":
        (cuff_v, cuff_f), (boot_v, boot_f) = split_faces(verts, faces, lambda m: m.y > height * (1.0 - K.WELLY_CUFF))
        cuff_v = pushed(cuff_v, cuff_f, lambda p: thick * 0.8)
        main = solidify(boot_v, boot_f, thick)
        trim = solidify(cuff_v, cuff_f, thick)
    else:
        main = solidify(verts, faces, thick)
        toe = Vector(centre) + turn @ Vector((0.0, 0.0, c * 0.55))
        trim = sphere((toe.x, top + a * K.POMPOM * 0.35, toe.z), a * K.POMPOM, around=10, down=7)
    return main, trim


# =============================================================================
# Hats, for a head one unit wide
# =============================================================================


def bobble_hat():
    h = K.BOBBLE
    rx, ry = h["dome"]
    profile = []
    for j in range(7):
        t = (math.pi / 2) * j / 6
        profile.append((max(1e-4, rx * math.cos(t)), -0.04 + ry * math.sin(t)))
    verts, faces = lathe_open(profile, K.HAT_SIDES * 2, closed_top=True)
    # Knitted ribs: the dome's radius rippled round its middle.
    ribbed = []
    for x, y, z in verts:
        ang = math.atan2(x, z)
        k = 1.0 + h["rib"] * math.cos(h["ribs"] * ang) * (1.0 - max(0.0, y) / ry)
        ribbed.append((x * k, y, z * k))
    # No thickness: its open edge is inside the turned-up band.
    main = (ribbed, faces)
    turn_profile = []
    r0, depth = K.BAND_RADIUS + 0.015, h["turnup"]
    for j in range(7):
        t = math.pi * j / 6
        turn_profile.append((r0 + depth * 0.45 * math.sin(t), -0.05 + depth * (1.0 - math.cos(t))))
    trim = [lathe_open(turn_profile, K.HAT_SIDES * 2)]
    trim.append(sphere((0.0, -0.04 + ry + h["bobble"] * 0.7, 0.0), h["bobble"], around=14, down=10))
    return main, merged(*trim)


def top_hat():
    h = K.TOP_HAT
    brim, crown_lo, crown_hi = h["brim"], h["crown"][0], h["crown"][1]
    profile = [
        (crown_lo, -0.01),
        (brim * 0.97, -0.005),
        (brim, 0.012),
        (brim * 0.98, 0.022),
        (crown_lo * 1.02, h["brim_thick"]),
        (crown_lo, h["brim_thick"] + 0.01),
        (crown_hi, h["height"]),
        (crown_hi * 0.6, h["height"] + 0.004),
    ]
    main = lathe_open(profile, K.HAT_SIDES, closed_top=True)
    band = [(crown_lo * 1.035, h["brim_thick"] + 0.01), (crown_lo + (crown_hi - crown_lo) * 0.25 + 0.008, h["brim_thick"] + h["band"])]
    band_v, band_f = lathe_open(band, K.HAT_SIDES)
    return main, solidify(band_v, band_f, 0.012)


def sun_hat():
    h = K.SUN_HAT
    brim, droop, crx, cry = h["brim"], h["brim_droop"], h["crown"][0], h["crown"][1]
    profile = [(crx * 0.98, -0.02)]
    for j in range(5):
        t = j / 4
        r = crx + (brim - crx) * t
        profile.append((r, -0.01 - droop * t * t))
    profile += [(brim + 0.012, -0.012 - droop), (brim * 0.98, -droop + 0.01 - 0.01)]
    for j in range(5):
        t = j / 4
        r = brim * 0.98 + (crx - brim * 0.98) * t
        profile.append((r, -droop * (1 - t) ** 2 + h["brim_thick"] * t))
    for j in range(1, 6):
        t = (math.pi / 2) * j / 5
        profile.append((max(1e-4, crx * math.cos(t)), h["brim_thick"] + cry * math.sin(t)))
    main = lathe_open(profile, int(K.HAT_SIDES * 1.6), closed_top=True)
    band = [(crx * 1.03, h["brim_thick"]), (crx * 0.99, h["brim_thick"] + h["band"])]
    band_v, band_f = lathe_open(band, int(K.HAT_SIDES * 1.6))
    side = Vector((math.sin(-0.7), 0.0, math.cos(-0.7)))
    at = side * crx * 1.02 + Vector((0.0, h["brim_thick"] + h["band"] * 0.5, 0.0))
    trim = merged(solidify(band_v, band_f, 0.01), flower_on(at, side, h["flower"], 0.012))
    return main, trim


def party_hat():
    h = K.PARTY_HAT
    base, height = h["base"], h["height"]
    profile = []
    for j in range(9):
        t = j / 8
        profile.append((max(1e-4, base * (1.0 - t) ** 1.08), -0.02 + height * t))
    # No thickness: its open edge sits on the head.
    main = lathe_open(profile, K.HAT_SIDES, closed_top=True)
    trim = [sphere((0.0, -0.02 + height + h["pompom"] * 0.6, 0.0), h["pompom"], around=14, down=10)]
    for at in h["stripes"]:
        r = base * (1.0 - at / height) ** 1.08 + 0.008
        r2 = base * (1.0 - (at + h["stripe"]) / height) ** 1.08 + 0.008
        ring_v, ring_f = lathe_open([(r, -0.02 + at), (r2, -0.02 + at + h["stripe"])], K.HAT_SIDES)
        trim.append(solidify(ring_v, ring_f, 0.01))
    return main, merged(*trim)


HATS = {"bobbleHat": bobble_hat, "topHat": top_hat, "sunHat": sun_hat, "partyHat": party_hat}


# =============================================================================
# Fit, measured on what was built
# =============================================================================


def worst_inside(plan, verts, ignore_above=None):
    """How far the deepest cloth point sits inside the fur, as a field excess."""
    field = body_field(plan)
    worst = 0.0
    for v in verts:
        p = Vector(v)
        if ignore_above is not None and p.y > ignore_above:
            continue
        excess = field.field(p) - METABALL_THRESHOLD
        worst = max(worst, excess)
    return worst


def emit_garment(coll, key, main, trim, pivot):
    for part, (verts, faces) in (("main", main), ("trim", trim)):
        assert faces, f"{key}.{part} is empty"
        emit(coll, f"{key}.{part}", [tuple(Vector(v)) for v in verts], faces, normals_g=vertex_normals(verts, faces), pivot_g=pivot)


def main() -> None:
    reset_scene()
    coll = collection("pet-clothes")
    report = []
    for style, make in HATS.items():
        main_part, trim = make()
        emit_garment(coll, style, main_part, trim, None)
    for plan in K.WAISTED_PLANS:
        pivot = K.ATTACH[plan]["torso"]
        chin = K.CRITTER_CHIN_Y if plan == "critter" else K.RIPIKA_CHIN_Y
        for style in K.JACKET_STYLES:
            main_part, trim = garment_jacket(plan, style)
            # Clear of the fur below the chin, where the cloth shows.
            depth = worst_inside(plan, main_part[0] + trim[0], ignore_above=chin)
            report.append(f"{style}.{plan}: deepest into the fur {depth:.3f}")
            emit_garment(coll, f"{style}.{plan}", main_part, trim, pivot)
        for style in K.DRESS_STYLES:
            main_part, trim = garment_dress(plan, style)
            depth = worst_inside(plan, main_part[0] + trim[0], ignore_above=chin)
            report.append(f"{style}.{plan}: deepest into the fur {depth:.3f}, flared {FLARES[f'{style}.{plan}']:.3f} at the hem")
            emit_garment(coll, f"{style}.{plan}", main_part, trim, pivot)
    for plan in K.SHOD_PLANS:
        pivot = K.ATTACH[plan]["foot.R"]
        for style in K.SHOE_STYLES:
            main_part, trim = garment_shoe(plan, style)
            emit_garment(coll, f"{style}.{plan}", main_part, trim, pivot)

    names = {obj.name for obj in bpy.data.objects if obj.type == "MESH"}
    assert names == EXPECTED, f"built {sorted(names - EXPECTED)} unexpected, {sorted(EXPECTED - names)} missing"
    for line in report:
        print("  " + line)
    tris = total_triangles()
    print(summarise())
    print(f"\n  {tris} triangles (budget {K.TRIANGLE_BUDGET})")
    assert tris <= K.TRIANGLE_BUDGET, f"{tris} triangles is over the {K.TRIANGLE_BUDGET} budget"
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("  wrote", BLEND)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
