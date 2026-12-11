"""Builds the railway bridge — the one canonical model the game bends onto
every crossing — as a single closed masonry shell.

    pnpm run export:bridge-canonical
    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_build.py -- [skeleton.json] [--stage base]

Reads the canonical skeleton ``scripts/export-bridge-canonical.mts`` writes
(default ``art/blend/bridge_shell/canonical.skeleton.json``): a straight bridge
on level ground, along game ``+X``, with every height the game's own
(``src/world/train/bridgeCanonical.ts``). Writes
``art/blend/bridge_shell/bridge.blend`` holding one object, ``bridge``;
``bridge_shell_export.py`` writes the ``.glb`` the game loads, and
``bridge_shell_check.py`` proves it is one closed shell. The game bends it onto
each crossing (``src/world/train/bridgeDeform.ts``); nothing here knows a park.

## What it builds, in order

1. **The envelope, as one closed solid.** A cross-section — foundation or
   soffit, outer face, coping band, coping top, inner face, road bed, and the
   same mirrored — is swept along the crossing's own spine through the rings
   of the skeleton it needs to stay within ``CHORD_TOLERANCE`` of it (the
   soffit's own, closer, through the arch). Inside the tunnel the section's floor *is* the soffit;
   at each tunnel wall — square across the path at ``archSpanHalf``, where
   the arch springs from the wall's top — the floor steps down to the foundation on a
   vertical face, and the two flank faces there are pentagons carrying the
   springing vertex, so no edge is ever shared by more or fewer than two faces.
   The result is closed and of genus one: a block with a tunnel through it.
   Every height in it is the game's — the road bed is ``heightAt`` less the bed
   drop, the parapet top is the parapet line plus the coping where the
   canonical parapet is a block tall, the soffit is ``soffitYAt``.
2. **The stonework, cut into that one surface.** Plane cuts lay out the
   courses (level in the crossing's own tangent frame, so a joint lands exactly
   on the springing on both faces), the voussoir ring and keystone, the
   quoins, the coping blocks, the barrel's courses and the abutments' — all on
   the closed mesh, so every cut splits the faces on both sides of an edge and
   the shell stays closed. Every face is then assigned to one stone.
3. **Relief.** Each stone is inset, and its joint line pushed into the
   masonry, so every joint is a V-groove — and where two grooves meet, a
   mitre; each kind of stone is set back from the envelope by its own
   ``RECESS``. Relief only ever goes inward, so the
   envelope — what the colliders and the train's clearance were measured
   against — is never exceeded.
4. **Surface.** Metric UVs that run continuously along the bridge (the coping
   unrolls over its top so the grain wraps it), a per-stone tone in vertex
   colour, a tiling grain texture and a tiling normal map over everything.
5. **Its far level** (``bridge-far``, section 6). The same envelope, thinned to
   ``FAR_CHORD_TOLERANCE``, with the bend's seams and the coping's steps where
   the model up close has them, so it keeps the silhouette — the arch ring,
   the coping line, the ramps — as geometry and is one closed piece. Its
   surface is the same unrolling (``Unroll``) packed into one atlas, and the
   model up close is baked onto it in Cycles: the stones' colour, and their
   relief as a normal map. Built in this one run from the model it was baked
   from, so the two can never drift.
"""

import hashlib
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_shell_constants as C  # noqa: E402
from blendkit import REPO  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
STAGE = "all"
if "--stage" in argv:
    STAGE = argv[argv.index("--stage") + 1]
    del argv[argv.index("--stage") : argv.index("--stage") + 2]
SKELETON = argv[0] if argv else os.path.join(C.OUT_DIR, "canonical.skeleton.json")


# =============================================================================
# Coordinates. The skeleton is in game world coordinates, y up. Blender is z
# up, and the glTF exporter maps Blender (x, y, z) to glTF (x, z, -y) — so game
# (X, Y, Z) is built at Blender (X, -Z, Y), and exports back to exactly where
# the game measured it.
# =============================================================================


def g2b(p):
    return Vector((p[0], -p[2], p[1]))


def b2g(v):
    return (v.x, v.z, -v.y)


def lerp(a, b, t):
    return a + (b - a) * t


# =============================================================================
# The skeleton: one bridge's frame, surfaces and arch, as functions.
# =============================================================================


class Skeleton:
    def __init__(self, data):
        self.d = data
        self.name = data["name"]
        self.H = data["halfAcross"]
        self.R = data["roadHalf"]
        self.span = data["archSpanHalf"]
        self.bed_drop = data["roadBedDrop"]
        self.lift = data["copingLift"]
        self.bend_seams = data["bendSeams"]
        self.across = data["across"]  # [-H, -R, 0, R, H]
        self.rings = data["rings"]
        self.alongs = [r["along"] for r in self.rings]
        self.pline = data["parapetLine"]
        self.coped = data["coped"]
        t = data["tangent"]
        self.o = t["origin"]
        self.up = t["up"]
        arch = data["arch"]
        self.arch_samples = arch["samples"]
        self.arc_half = arch["arcHalf"]
        self.spring_rise = arch["springRise"]
        self.crown_rise = arch["crownRise"]

    # --- rings -------------------------------------------------------------
    def _bracket(self, xs, a):
        lo, hi = 0, len(xs) - 1
        if a <= xs[0]:
            return 0, 1
        if a >= xs[-1]:
            return len(xs) - 2, len(xs) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if xs[mid] <= a:
                lo = mid
            else:
                hi = mid
        return lo, hi

    def ring_at(self, a):
        i, j = self._bracket(self.alongs, a)
        ri, rj = self.rings[i], self.rings[j]
        t = (a - ri["along"]) / (rj["along"] - ri["along"])
        out = {"along": a}
        for key in ("centre", "acrossDir", "dir", "surface", "ground"):
            out[key] = [lerp(p, q, t) for p, q in zip(ri[key], rj[key])]
        for key in ("acrossDir", "dir"):
            n = math.hypot(*out[key])
            out[key] = [c / n for c in out[key]]
        if ri["soffit"] is not None and rj["soffit"] is not None:
            out["soffit"] = [lerp(p, q, t) for p, q in zip(ri["soffit"], rj["soffit"])]
        else:
            out["soffit"] = ri["soffit"] if t < 0.5 else rj["soffit"]
            if out["soffit"] is None:
                out["soffit"] = ri["soffit"] or rj["soffit"]
        return out

    def across_value(self, samples, across):
        xs = self.across
        i, j = self._bracket(xs, across)
        t = (across - xs[i]) / (xs[j] - xs[i])
        return lerp(samples[i], samples[j], t)

    def plan(self, ring, across):
        c, n = ring["centre"], ring["acrossDir"]
        return (c[0] + n[0] * across, c[1] + n[1] * across)

    # --- the parapet top, as the colliders have it ---------------------------
    def top_at(self, a, side):
        """World height of the wall top on ``side`` (0: across +, 1: across −):
        the drawn wall top (``parapetLine``), piecewise linear between its
        rings exactly as the collider pieces are, plus the coping on a coped
        stretch."""
        xs = [p["along"] for p in self.pline]
        i, j = self._bracket(xs, a)
        t = (a - xs[i]) / (xs[j] - xs[i])
        top = lerp(self.pline[i]["top"][side], self.pline[j]["top"][side], t)
        return top + (self.lift if self.coped[side][i] else 0.0)

    def surface_at(self, a, across):
        return self.across_value(self.ring_at(a)["surface"], across)

    # --- the crossing's tangent frame -----------------------------------------
    def rise_to_y(self, x, z, rise):
        o, u = self.o, self.up
        return o[1] - ((x - o[0]) * u[0] + (z - o[2]) * u[2]) / u[1] + rise / u[1]

    def y_to_rise(self, x, y, z):
        o, u = self.o, self.up
        return (y - o[1] + ((x - o[0]) * u[0] + (z - o[2]) * u[2]) / u[1]) * u[1]

    def up_vec(self):
        return (self.up[0], self.up[1], self.up[2])

    # --- the arch, in the tangent frame -----------------------------------
    def arch_at(self, s):
        """(along, rise, normalAlong, normalRise) on the intrados at arc length s."""
        xs = [p[0] for p in self.arch_samples]
        i, j = self._bracket(xs, s)
        t = (s - xs[i]) / (xs[j] - xs[i])
        p, q = self.arch_samples[i], self.arch_samples[j]
        return tuple(lerp(p[k], q[k], t) for k in range(1, 5))

    def world_at(self, along, across, rise):
        r = self.ring_at(along)
        x, z = self.plan(r, across)
        return (x, self.rise_to_y(x, z, rise), z)

    # --- inverse frame ----------------------------------------------------
    def project(self, x, z):
        """(along, across) of a game plan point, against the dense rings."""
        rings = self.rings

        def t_of(k):
            r = rings[k]
            return (x - r["centre"][0]) * r["dir"][0] + (z - r["centre"][1]) * r["dir"][1]

        lo, hi = 0, len(rings) - 1
        if t_of(lo) <= 0:
            k = 0
        elif t_of(hi) >= 0:
            k = hi - 1
        else:
            while hi - lo > 1:
                mid = (lo + hi) // 2
                if t_of(mid) >= 0:
                    lo = mid
                else:
                    hi = mid
            k = lo
        r0, r1 = rings[k], rings[k + 1]
        t0, t1 = t_of(k), t_of(k + 1)
        f = t0 / (t0 - t1) if abs(t0 - t1) > 1e-12 else 0.0
        if k == 0 and t0 <= 0:
            f = 0.0
            along = r0["along"] + t0
        elif k == len(rings) - 2 and t1 >= 0:
            f = 1.0
            along = r1["along"] + t1
        else:
            along = lerp(r0["along"], r1["along"], f)
        across0 = (x - r0["centre"][0]) * r0["acrossDir"][0] + (z - r0["centre"][1]) * r0["acrossDir"][1]
        across1 = (x - r1["centre"][0]) * r1["acrossDir"][0] + (z - r1["centre"][1]) * r1["acrossDir"][1]
        return along, lerp(across0, across1, f)


# =============================================================================
# 1. The envelope: one closed solid.
# =============================================================================

# Profile slots round the cross-section, starting at the + flank's foot and
# going up and over to the − flank's foot. The last edge (slot 11 → slot 0)
# is the floor: the foundation outside the tunnel, the soffit inside it.
P_FOOT_P, P_BAND_O_P, P_TOP_O_P, P_TOP_I_P, P_BAND_I_P, P_BED_P = range(6)
P_BED_M, P_BAND_I_M, P_TOP_I_M, P_TOP_O_M, P_BAND_O_M, P_FOOT_M = range(6, 12)
SLOTS = 12

#: What each strip between two rings is, by the slot it starts at.
STRIP_KIND = {
    0: ("flank", 0),
    1: ("band_o", 0),
    2: ("top", 0),
    3: ("band_i", 0),
    4: ("inner", 0),
    5: ("bed", None),
    6: ("inner", 1),
    7: ("band_i", 1),
    8: ("top", 1),
    9: ("band_o", 1),
    10: ("flank", 1),
    11: ("floor", None),
}

STEP_SPLIT = 0.002  # either side of a ring where the coping starts or stops


def point_off_segment(p, a, b):
    """How far point ``p`` stands from the segment ``a`` → ``b`` (3-vectors)."""
    ab = [b[i] - a[i] for i in range(3)]
    ap = [p[i] - a[i] for i in range(3)]
    L2 = sum(c * c for c in ab)
    t = 0.0 if L2 <= 0 else max(0.0, min(1.0, sum(ab[i] * ap[i] for i in range(3)) / L2))
    return math.sqrt(sum((ap[i] - ab[i] * t) ** 2 for i in range(3)))


def thin_rings(sk, steps, span_slots, tolerance, longest):
    """The skeleton's rings the sweep actually needs, for the section points
    ``span_slots`` inside the span (all twelve outside it).

    The skeleton samples the arch every 5 cm of arc — 190 rings across the
    span, under a millimetre apart where the arch stands vertical at the
    springing. A ring is dropped wherever every point asked about, carried
    straight between the rings either side that are kept, stays within
    ``tolerance`` of where the skeleton puts it; and no two kept rings are
    further apart than ``longest`` — for the model up close, the game's own
    parapet pieces (``PARAPET_RING_STEP``).

    Always kept: the ends, the tunnel walls (the bend's seams), every coping
    step, and the crown — and the rest is chosen outward from the crown on
    each side, so a symmetric skeleton gives a symmetric bridge."""
    span = sk.span
    alongs = sk.alongs
    must = {0, len(alongs) - 1}
    for i, a in enumerate(alongs):
        if abs(abs(a) - span) < 1e-6 or round(a, 6) in steps or abs(a) < 1e-9:
            must.add(i)
        if any(abs(abs(a) - s) < 1e-6 for s in sk.bend_seams["along"]):
            must.add(i)
    crown = min(range(len(alongs)), key=lambda i: abs(alongs[i]))
    must.add(crown)

    def sec(i, mid):
        return section(sk, alongs[i], "in" if abs(mid) < span else "out")

    def fits(i, j):
        if abs(alongs[j] - alongs[i]) > longest + 1e-9:
            return False
        lo, hi = min(i, j), max(i, j)
        mid = 0.5 * (alongs[lo] + alongs[hi])
        a, b = sec(lo, mid), sec(hi, mid)
        slots = span_slots if abs(mid) < span else range(SLOTS)
        for k in range(lo + 1, hi):
            p = sec(k, mid)
            if any(point_off_segment(p[s], a[s], b[s]) > tolerance for s in slots):
                return False
        return True

    keep = {crown}
    for step in (1, -1):
        i = crown
        while 0 <= i + step < len(alongs):
            j = i + step
            while j not in must and 0 <= j + step < len(alongs) and fits(i, j + step):
                j += step
            keep.add(j)
            i = j
    return [alongs[i] for i in sorted(keep)]


def mesh_alongs(sk, tolerance=C.CHORD_TOLERANCE, longest=C.PARAPET_RING_STEP):
    """Every ring the sweep is built through, and which of them are only the
    soffit's.

    The arch is the one curve in the bridge that needs its rings close — and
    only the soffit follows it. The coping, the inner face and the road bed
    over the span are a gentle hump that needs a fraction of them, so the two
    are thinned apart (``thin_rings``): a ring the soffit needs and the rest
    of the section does not carries only the soffit's two points, and the
    flank above it is one face along the arch (``build_envelope``).

    A ring where the coping starts or stops is split in two either side of
    it, so the coping's end is a face of its own and not a crease."""
    steps = set()
    for k in range(1, len(sk.pline) - 1):
        for side in (0, 1):
            if sk.coped[side][k - 1] != sk.coped[side][k]:
                steps.add(round(sk.pline[k]["along"], 6))
    full = thin_rings(sk, steps, range(P_BAND_O_P, P_FOOT_M), tolerance, longest)
    arch = thin_rings(sk, steps, (P_FOOT_P, P_FOOT_M), tolerance, longest)
    out = []
    for a in full:
        if round(a, 6) in steps:
            out.extend([a - STEP_SPLIT, a + STEP_SPLIT])
        else:
            out.append(a)
    keyed = {round(a, 9) for a in out}
    soffit_only = sorted(a for a in arch if round(a, 9) not in keyed and abs(a) < sk.span - 1e-6)
    return sorted(out + soffit_only), steps, {round(a, 9) for a in soffit_only}


def section(sk, a, variant):
    """The cross-section at ``along`` as twelve game-space points."""
    r = sk.ring_at(a)
    H, R = sk.H, sk.R
    top = [sk.top_at(a, 0), sk.top_at(a, 1)]
    bed = [sk.across_value(r["surface"], R) - sk.bed_drop, sk.across_value(r["surface"], -R) - sk.bed_drop]
    if variant == "in":
        foot = [sk.across_value(r["soffit"], H), sk.across_value(r["soffit"], -H)]
    else:
        bury = min(r["ground"]) - C.FOUNDATION
        foot = [bury, bury]
    band_o = [min(C.COPING_BAND, 0.4 * (top[s] - foot[s])) for s in (0, 1)]
    band_i = [min(C.COPING_BAND, 0.45 * (top[s] - bed[s])) for s in (0, 1)]
    spec = [
        (H, foot[0]),
        (H, top[0] - band_o[0]),
        (H, top[0]),
        (R, top[0]),
        (R, top[0] - band_i[0]),
        (R, bed[0]),
        (-R, bed[1]),
        (-R, top[1] - band_i[1]),
        (-R, top[1]),
        (-H, top[1]),
        (-H, top[1] - band_o[1]),
        (-H, foot[1]),
    ]
    out = []
    for across, y in spec:
        x, z = sk.plan(r, across)
        out.append((x, y, z))
    return out


def build_envelope(sk, tolerance=C.CHORD_TOLERANCE, longest=C.PARAPET_RING_STEP):
    alongs, steps, soffit_only = mesh_alongs(sk, tolerance, longest)
    span = sk.span
    verts = []
    kinds = []  # per face: (kind, side)

    def add(p):
        verts.append(p)
        return len(verts) - 1

    rings = []
    arch_feet = []  # per full ring: the soffit-only rings after it, up to the next
    for a in alongs:
        abut = abs(abs(a) - span) < 1e-6
        inside = abs(a) < span - 1e-6
        if round(a, 9) in soffit_only:
            sec_in = section(sk, a, "in")
            arch_feet[-1].append((add(sec_in[P_FOOT_P]), add(sec_in[P_FOOT_M])))
            continue
        arch_feet.append([])
        if abut:
            outer = section(sk, a, "out")
            inner = section(sk, a, "in")
            ids_out = [add(p) for p in outer]
            ids_in = list(ids_out)
            ids_in[P_FOOT_P] = add(inner[P_FOOT_P])
            ids_in[P_FOOT_M] = add(inner[P_FOOT_M])
            rings.append({"a": a, "out": ids_out, "in": ids_in, "abut": True})
        else:
            ids = [add(p) for p in section(sk, a, "in" if inside else "out")]
            rings.append({"a": a, "out": ids, "in": ids, "abut": False})

    faces = []
    for j in range(len(rings) - 1):
        r0, r1 = rings[j], rings[j + 1]
        mid = 0.5 * (r0["a"] + r1["a"])
        variant = "in" if abs(mid) < span else "out"
        v0, v1 = r0[variant], r1[variant]
        feet = arch_feet[j]
        for k in range(SLOTS):
            k1 = (k + 1) % SLOTS
            face = [v0[k], v1[k], v1[k1], v0[k1]]
            if feet and k == P_FOOT_P:
                # The flank over the arch: one face, its foot along every
                # soffit-only ring between the two full ones.
                face = [v0[k]] + [p for p, m in feet] + [v1[k], v1[k1], v0[k1]]
            if feet and k == P_BAND_O_M:
                face = [v0[k], v1[k], v1[k1]] + [m for p, m in reversed(feet)] + [v0[k1]]
            if feet and k == P_FOOT_M:
                # The soffit: a strip between every pair of neighbouring rings.
                chain = [(v0[P_FOOT_P], v0[P_FOOT_M])] + feet + [(v1[P_FOOT_P], v1[P_FOOT_M])]
                for (p0, m0), (p1, m1) in zip(chain[:-1], chain[1:]):
                    faces.append([m0, m1, p1, p0])
                    kinds.append(("soffit", None))
                continue
            # An outside strip beside an abutment: the flank face's edge on the
            # abutment ring runs foundation → band, and the springing vertex
            # sits on it. Carry it, or the edge would be shared by three faces.
            if variant == "out" and r1["abut"] and k == P_FOOT_P:
                face = [v0[k], v1[k], r1["in"][P_FOOT_P], v1[k1], v0[k1]]
            if variant == "out" and r1["abut"] and k == P_BAND_O_M:
                face = [v0[k], v1[k], r1["in"][P_FOOT_M], v1[k1], v0[k1]]
            if variant == "out" and r0["abut"] and k == P_FOOT_P:
                face = [v0[k], v1[k], v1[k1], v0[k1], r0["in"][P_FOOT_P]]
            if variant == "out" and r0["abut"] and k == P_BAND_O_M:
                face = [v0[k], v1[k], v1[k1], v0[k1], r0["in"][P_FOOT_M]]
            faces.append(face)
            kind = STRIP_KIND[k]
            if kind[0] == "floor":
                kind = ("soffit", None) if variant == "in" else ("foundation", None)
            kinds.append(kind)
    # The abutment faces: the tunnel's side walls below the springing.
    for r in rings:
        if r["abut"]:
            faces.append([r["out"][P_FOOT_P], r["in"][P_FOOT_P], r["in"][P_FOOT_M], r["out"][P_FOOT_M]])
            kinds.append(("abutment", 0 if r["a"] > 0 else 1))
    # End caps.
    faces.append(list(reversed(rings[0]["out"])))
    kinds.append(("cap", None))
    faces.append(list(rings[-1]["out"]))
    kinds.append(("cap", None))
    return verts, faces, kinds, [r["a"] for r in rings], steps


def make_bmesh(verts, faces, kinds):
    bm = bmesh.new()
    kind_layer = bm.faces.layers.int.new("kind")
    side_layer = bm.faces.layers.int.new("side")
    bv = [bm.verts.new(g2b(p)) for p in verts]
    for f, (kind, side) in zip(faces, kinds):
        face = bm.faces.new([bv[i] for i in f])
        face[kind_layer] = KIND_ID[kind]
        face[side_layer] = -1 if side is None else side
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


KINDS = ["flank", "band_o", "top", "band_i", "inner", "bed", "soffit", "foundation", "abutment", "cap"]
KIND_ID = {k: i for i, k in enumerate(KINDS)}


def canonical(bm):
    """The same mesh, rebuilt in an order fixed by geometry alone.

    BMesh operators break ties by element order — ``dissolve_limit``'s heap of
    exactly-coplanar edges, triangulation, which face seeds a cluster — and
    after ``bisect_plane`` the order elements were created in differs from one
    run to the next (memory addresses leak into it), although the geometry is
    identical. Two builds of one skeleton then came out with different
    triangle counts. So the cut mesh is rebuilt from scratch: vertices sorted
    by position, each face started at its lowest vertex and the faces sorted,
    edges created by the faces in that order; face layers and seams carried
    across. Everything after it sees one mesh in one order."""
    pos = lambda co: (round(co.x, 6), round(co.y, 6), round(co.z, 6))  # noqa: E731
    old_verts = sorted(bm.verts, key=lambda v: pos(v.co))
    index = {v: i for i, v in enumerate(old_verts)}
    rows = []
    for f in bm.faces:
        ids = [index[v] for v in f.verts]
        k = ids.index(min(ids))
        rows.append((tuple(ids[k:] + ids[:k]), f))
    rows.sort(key=lambda r: r[0])
    out = bmesh.new()
    layers = [(name, bm.faces.layers.int[name], out.faces.layers.int.new(name)) for name in bm.faces.layers.int.keys()]
    nv = [out.verts.new(v.co) for v in old_verts]
    for ids, f in rows:
        g = out.faces.new([nv[i] for i in ids])
        for _, src, dst in layers:
            g[dst] = f[src]
        g.material_index = f.material_index
        g.smooth = f.smooth
    for e in bm.edges:
        if e.seam:
            out.edges.get([nv[index[v]] for v in e.verts]).seam = True
    out.verts.ensure_lookup_table()
    out.faces.ensure_lookup_table()
    out.normal_update()
    bm.free()
    return out


def geometry_sha(bm):
    """A hash of the finished geometry — every vertex to 0.01 mm and every
    face's vertex positions — independent of element order, so two builds of
    one skeleton can be compared exactly (the build must be deterministic)."""
    q = lambda co: (round(co.x, 5), round(co.y, 5), round(co.z, 5))  # noqa: E731
    faces = sorted(tuple(sorted(q(v.co) for v in f.verts)) for f in bm.faces)
    return hashlib.sha256(repr(faces).encode()).hexdigest()


def shell_report(bm):
    bm.verts.index_update()
    boundary = sum(1 for e in bm.edges if len(e.link_faces) == 1)
    multi = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    vol = bm.calc_volume(signed=True)
    shortest = min((e.calc_length() for e in bm.edges), default=0.0)
    # Vertex pairs a half-millimetre weld would merge (``bridge_shell_check.py``
    # welds at that, as a loader might): must be none, or the weld changes the
    # topology the build proved.
    kd = KDTree(len(bm.verts))
    for i, v in enumerate(bm.verts):
        kd.insert(v.co, i)
    kd.balance()
    near = sum(1 for v in bm.verts for (_, j, _) in kd.find_range(v.co, 0.0005) if j != v.index) // 2
    return {
        "verts": len(bm.verts), "faces": len(bm.faces), "boundary": boundary, "multi": multi,
        "volume": round(vol, 3), "shortest_edge_mm": round(shortest * 1000, 3), "weld_pairs": near,
        "sha": geometry_sha(bm)[:10],
    }



# =============================================================================
# 2. The stonework: where every joint goes.
# =============================================================================

import numpy as np  # noqa: E402  (Blender ships numpy)


#: The along/rise sample step for measuring the field a course really has, and
#: the smallest piece of a course, as a fraction of a whole stone, that is left
#: as a stone of its own rather than merged into its neighbour.
FIELD_STEP = 0.035
MIN_PIECE = 0.3
#: A vertex this close to a cutting plane is taken as on it, rather than given
#: a hair-thin edge to the new one. Comfortably over the half-millimetre weld
#: ``bridge_shell_check.py`` (and any loader) applies, which would otherwise
#: collapse such an edge and tear the shell open.
SNAP = 0.001
#: Neighbouring faces of one stone within this many degrees are merged.
DISSOLVE_ANGLE = 0.5
#: The coping's top merges only faces this nearly flat: its straight runs,
#: never a chord across the hump (a 0.86 m block at this angle stands off its
#: curve by a fifth of ``CHORD_TOLERANCE``).
TOP_DISSOLVE_ANGLE = 0.05
#: Faces meeting at more than this many degrees are shaded as a sharp edge.
SHARP_ANGLE = 30.0
#: Two faces round a vertex more than this many degrees apart are two planes
#: (a fold) rather than one gently curving surface.
FOLD_ANGLE = 20.0
#: How steeply a groove may fade out towards a face with no relief: depth per
#: metre of distance from it (1 = 45°).
TAPER = 1.0
#: Where the parapet stands less than this over the road bed it is a kerb, not
#: a wall: its inside face is part of the coping stone, with no joint of its
#: own — a groove deeper than the face is tall would turn the face over.
LOW_PARAPET = 0.35
#: A stone narrower than this on average (twice its area over its perimeter)
#: is a sliver and joins a neighbour rather than being carved on its own.
MIN_STONE_WIDTH = 0.06


class Layout:
    """Every joint on one bridge, in the crossing's own coordinates — the arch's
    arc length ``s``, the spine's ``along``, the section's ``across`` and the
    tangent frame's ``rise`` — so the cuts and the classification of faces into
    stones ask the same numbers and cannot disagree about where a stone ends."""

    def __init__(self, sk, steps):
        self.sk = sk
        smp = np.array(sk.arch_samples)
        self.s_arr, self.a_arr, self.r_arr, self.na_arr, self.nr_arr = (smp[:, k] for k in range(5))
        H = sk.H
        # --- the ring: a keystone at the crown, voussoirs to each springing ----
        kh = C.KEYSTONE_PITCH / 2
        n = max(1, round((sk.arc_half - kh) / C.VOUSSOIR_PITCH))
        pitch = (sk.arc_half - kh) / n
        right = [kh + i * pitch for i in range(n + 1)]
        self.ring_joints = sorted([-x for x in right] + right)
        self.ring_stones = []  # (s0, s1, depth, kind)
        for s0, s1 in zip(self.ring_joints[:-1], self.ring_joints[1:]):
            key = abs(s0 + s1) < 1e-9
            self.ring_stones.append((s0, s1, C.KEYSTONE_DEPTH if key else C.VOUSSOIR_DEPTH, "keystone" if key else "voussoir"))
        self.max_depth = max(st[2] for st in self.ring_stones)
        # --- courses: running bond, each flank on its own --------------------
        self.spring = sk.spring_rise
        self.course_joints = self.lay_courses()
        L = C.STONE_LENGTH
        reach = max(sk.d["lengthNeg"], sk.d["lengthPos"]) + L
        # --- the inner face: one course, its own joints ------------------------
        self.inner_joints = [(i + 0.5) * L for i in range(-int(reach / L) - 2, int(reach / L) + 2)]
        # --- coping blocks: evenly spaced between the ends and the steps -------
        self.side_steps = [
            [sk.pline[k]["along"] for k in range(1, len(sk.pline) - 1) if sk.coped[side][k - 1] != sk.coped[side][k]]
            for side in (0, 1)
        ]
        self.coping_breaks = []
        for side in (0, 1):
            breaks = [-sk.d["lengthNeg"], sk.d["lengthPos"]]
            for k in range(1, len(sk.pline) - 1):
                if sk.coped[side][k - 1] != sk.coped[side][k]:
                    breaks.append(sk.pline[k]["along"])
            breaks.sort()
            joints = []
            for a0, a1 in zip(breaks[:-1], breaks[1:]):
                m = max(1, round((a1 - a0) / C.COPING_LENGTH))
                joints.extend(a0 + (a1 - a0) * i / m for i in range(1, m))
            self.coping_breaks.append((breaks, sorted(joints)))
        self.kerb_blocks = self.lay_kerbs()
        # --- the barrel: each ring stone's course runs through the tunnel -----
        self.barrel = []
        for i, (s0, s1, depth, kind) in enumerate(self.ring_stones):
            mp = C.BARREL_MOUTH_LONG if i % 2 == 0 else C.BARREL_MOUTH_SHORT
            mm = C.BARREL_MOUTH_SHORT if i % 2 == 0 else C.BARREL_MOUTH_LONG
            lo, hi = -H + mm, H - mp
            m = max(1, round((hi - lo) / L))
            mids = [lo + (hi - lo) * j / m for j in range(1, m)]
            self.barrel.append({"plus": hi, "minus": lo, "cuts": sorted([lo, hi] + mids)})
        # --- the abutments' own faces --------------------------------------
        self.abut = {}
        for k in range(-12, 0):
            r = C.QUOIN_SHORT if k % 2 == 0 else C.QUOIN_LONG
            lo, hi = -H + r, H - r
            m = max(1, round((hi - lo) / L))
            self.abut[k] = {"r": r, "cuts": sorted([lo, hi] + [lo + (hi - lo) * j / m for j in range(1, m)])}

    # --- the arch, as a curve in (along, rise) ---------------------------------
    def arch_param(self, along, rise):
        """(s, d): arc length of the nearest intrados point, and how far the
        point stands outside the opening (into the masonry). Below the
        springing the opening's edge is the abutment face, straight down."""
        if rise <= self.spring:
            side = 1.0 if along >= 0 else -1.0
            return side * self.sk.arc_half, abs(along) - self.sk.span
        da = self.a_arr - along
        dr = self.r_arr - rise
        i = int(np.argmin(da * da + dr * dr))
        # Refine between samples: project onto the polyline either side of the
        # nearest sample, so ``s`` is continuous (UVs are read off it).
        best = (float(da[i] * da[i] + dr[i] * dr[i]), float(self.s_arr[i]), i, 0.0)
        for j in (i - 1, i + 1):
            if 0 <= j < len(self.s_arr):
                ea, er = self.a_arr[j] - self.a_arr[i], self.r_arr[j] - self.r_arr[i]
                L2 = ea * ea + er * er
                if L2 <= 0:
                    continue
                t = min(1.0, max(0.0, ((along - self.a_arr[i]) * ea + (rise - self.r_arr[i]) * er) / L2))
                pa, pr = self.a_arr[i] + ea * t, self.r_arr[i] + er * t
                dd = (along - pa) ** 2 + (rise - pr) ** 2
                if dd < best[0]:
                    best = (float(dd), float(self.s_arr[i] + (self.s_arr[j] - self.s_arr[i]) * t), j, t)
        s = best[1]
        k = best[2]
        na = self.na_arr[i] + (self.na_arr[k] - self.na_arr[i]) * best[3]
        nr = self.nr_arr[i] + (self.nr_arr[k] - self.nr_arr[i]) * best[3]
        pa = self.a_arr[i] + (self.a_arr[k] - self.a_arr[i]) * best[3]
        pr = self.r_arr[i] + (self.r_arr[k] - self.r_arr[i]) * best[3]
        d = (along - pa) * na + (rise - pr) * nr
        return float(s), float(d)

    def ring_point(self, s, depth):
        a, r, na, nr = self.sk.arch_at(s)
        return a + na * depth, r + nr * depth

    def in_ring(self, along, rise):
        """Which ring stone (index) a point in the face plane belongs to, or None."""
        if rise < self.spring - 1e-9:
            return None
        s, d = self.arch_param(along, rise)
        if d < -C.ARRIS_CHAMFER - 0.02:
            return None  # in the opening (a little slack: the mouth's chamfer)
        for i, (s0, s1, depth, kind) in enumerate(self.ring_stones):
            if s0 - 1e-9 <= s <= s1 + 1e-9:
                e0 = self.ring_point(s0, depth)
                e1 = self.ring_point(s1, depth)
                # Inside the chord: on the intrados's side of the line e0 → e1.
                ta, tr = e1[0] - e0[0], e1[1] - e0[1]
                cross = ta * (rise - e0[1]) - tr * (along - e0[0])
                ref_a, ref_r = self.sk.arch_at(0.5 * (s0 + s1))[:2]
                ref = ta * (ref_r - e0[1]) - tr * (ref_a - e0[0])
                return i if cross * ref >= 0 else None
        return None

    def block_of(self, along, side):
        breaks, joints = self.coping_breaks[side]
        return bisect_left(sorted(breaks + joints), along)

    def low_parapet(self, along, side):
        """Is ``along`` in a coping block that is a kerb — one whose parapet
        stands less than ``LOW_PARAPET`` over the road bed anywhere along it?
        Decided per block, so the change from wall to kerb always falls on a
        block joint, where there is a groove to end the inner face's own."""
        return self.block_of(along, side) in self.kerb_blocks[side]

    def lay_kerbs(self):
        sk = self.sk
        out = []
        for side in (0, 1):
            across = sk.R if side == 0 else -sk.R
            breaks, joints = self.coping_breaks[side]
            edges = sorted(breaks + joints)
            kerb = set()
            for i in range(len(edges) - 1):
                a0, a1 = edges[i], edges[i + 1]
                for t in np.linspace(0.0, 1.0, 9):
                    a = a0 + (a1 - a0) * t
                    if sk.top_at(a, side) - (sk.surface_at(a, across) - sk.bed_drop) < LOW_PARAPET:
                        kerb.add(i + 1)
                        break
            out.append(kerb)
        return out

    def course_of(self, rise):
        return int(math.floor((rise - self.spring) / C.COURSE_HEIGHT + 1e-9))

    def lay_courses(self):
        """Head joints, per flank and per course: running bond (each course
        offset half a stone from the last), then every piece the bond leaves too
        small — a wedge where a level course runs into the sloping coping or the
        ring's extrados, a sliver above the ground — merged into a neighbour.
        Measured on the field the flank really has (between the ground and the
        coping band, outside the opening and the ring), sampled every
        ``FIELD_STEP``."""
        sk = self.sk
        L = C.STONE_LENGTH
        a0, a1 = -sk.d["lengthNeg"], sk.d["lengthPos"]
        A = np.arange(a0 + 0.5 * FIELD_STEP, a1, FIELD_STEP)
        zone = sk.span + self.max_depth + 0.2
        crown_top = max(self.ring_point(0.0, self.max_depth)[1], sk.crown_rise) + 0.2
        rows = np.arange(self.spring + 0.5 * FIELD_STEP, crown_top, FIELD_STEP)
        # Is (along, rise) masonry field, rather than opening or ring? Only the
        # ring zone needs asking; below the springing it is the pier's edge.
        zone_cols = np.where(np.abs(A) < zone)[0]
        field = np.ones((len(zone_cols), len(rows)), dtype=bool)
        for ci, c in enumerate(zone_cols):
            for ri, r in enumerate(rows):
                s_, d_ = self.arch_param(A[c], r)
                field[ci, ri] = d_ >= 0 and self.in_ring(A[c], r) is None
        col_of = {c: ci for ci, c in enumerate(zone_cols)}
        out = {}
        for side in (0, 1):
            across = sk.H if side == 0 else -sk.H
            g_rise = np.empty(len(A))
            t_rise = np.empty(len(A))
            for n, a in enumerate(A):
                r = sk.ring_at(a)
                x, z = sk.plan(r, across)
                g_rise[n] = sk.y_to_rise(x, sk.across_value(r["ground"], across), z)
                t_rise[n] = sk.y_to_rise(x, sk.top_at(a, side) - C.COPING_BAND, z)
            k_lo = self.course_of(float(g_rise.min())) - 1
            k_hi = self.course_of(float(t_rise.max())) + 1
            for k in range(k_lo, k_hi + 1):
                lo = self.spring + k * C.COURSE_HEIGHT
                hi = lo + C.COURSE_HEIGHT
                h = np.zeros(len(A))
                for n in range(len(A)):
                    b0, b1 = max(lo, g_rise[n]), min(hi, t_rise[n])
                    if b1 <= b0:
                        continue
                    # Below the springing: masonry unless it is the opening.
                    below = max(0.0, min(self.spring, b1) - b0) if abs(A[n]) >= sk.span else 0.0
                    # Above it: the ring zone is sampled; beyond it all field.
                    top0 = max(b0, self.spring)
                    if b1 <= top0:
                        above = 0.0
                    elif n in col_of:
                        sel = (rows >= top0) & (rows < b1)
                        above = float(field[col_of[n], sel].sum()) * FIELD_STEP
                    else:
                        above = b1 - top0
                    h[n] = below + above
                if h.sum() * FIELD_STEP < 1e-3:
                    continue
                off = 0.5 * L * (k % 2)
                joints = [j for j in (off + i * L for i in range(int(a0 / L) - 2, int(a1 / L) + 3)) if a0 < j < a1]
                edges = [a0] + joints + [a1]
                area = [float(h[(A >= p) & (A < q)].sum()) * FIELD_STEP for p, q in zip(edges[:-1], edges[1:])]
                full = C.COURSE_HEIGHT * L
                while True:
                    small = [(ar, i) for i, ar in enumerate(area) if 1e-4 < ar < MIN_PIECE * full]
                    if not small or len(area) < 2:
                        break
                    ar, i = min(small)
                    # Merge into the neighbour it actually shares masonry with;
                    # of two, the smaller, so no stone grows past two lengths.
                    cands = [j for j in (i - 1, i + 1) if 0 <= j < len(area) and area[j] > 1e-4]
                    if not cands:
                        cands = [j for j in (i - 1, i + 1) if 0 <= j < len(area)]
                    j = min(cands, key=lambda q: area[q])
                    lo_i = min(i, j)
                    area[lo_i] = area[i] + area[j]
                    del area[lo_i + 1]
                    del joints[lo_i]
                out[(side, k)] = joints
        return out


# --- planes, built in game coordinates and handed to Blender ----------------


def plane_points(p1, p2, p3):
    a = Vector(p2) - Vector(p1)
    b = Vector(p3) - Vector(p1)
    n = a.cross(b)
    n.normalize()
    return g2b(p1), g2b(n)


def plane_rise(sk, rise):
    o, u = Vector(sk.o), Vector(sk.up)
    return g2b(o + u * rise), g2b(u)


def plane_along(sk, along):
    r = sk.ring_at(along)
    c, d = r["centre"], r["dir"]
    return g2b((c[0], 0.0, c[1])), g2b((d[0], 0.0, d[1]))


def plane_across(sk, across, at_along):
    r = sk.ring_at(at_along)
    x, z = sk.plan(r, across)
    n = r["acrossDir"]
    return g2b((x, 0.0, z)), g2b((n[0], 0.0, n[1]))


# --- per-face frame coordinates -------------------------------------------------


class Frames:
    def __init__(self, bm, sk, layout):
        self.bm, self.sk, self.lay = bm, sk, layout
        self.kind = bm.faces.layers.int["kind"]
        self.side = bm.faces.layers.int["side"]

    def of(self, f):
        x, y, z = b2g(f.calc_center_median())
        along, across = self.sk.project(x, z)
        rise = self.sk.y_to_rise(x, y, z)
        return along, across, rise, y

    def top_of(self, f):
        return max(b2g(v.co)[1] for v in f.verts)

    def ground_at(self, along, across):
        return self.sk.across_value(self.sk.ring_at(along)["ground"], across)


def cut(bm, faces, co, no):
    """Bisect ``faces`` by a plane; return the faces that region now consists
    of. Every edge the cut lays is marked as a seam, so thinning the mesh later
    can never dissolve a joint or a groove's shoulder."""
    if not faces:
        return faces
    # Ordered, never a set: a set of BMesh elements iterates in memory-address
    # order, which differs run to run, and the order new vertices are made in
    # decides which one survives the weld after the cuts — the build then
    # differs by up to a millimetre between two runs of one skeleton.
    edges = list(dict.fromkeys(e for f in faces for e in f.edges))
    verts = list(dict.fromkeys(v for f in faces for v in f.verts))
    res = bmesh.ops.bisect_plane(bm, geom=list(faces) + list(edges) + list(verts), dist=SNAP, plane_co=co, plane_no=no)
    for g in res["geom_cut"]:
        if isinstance(g, bmesh.types.BMEdge):
            g.seam = True
    return [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]


def cut3(bm, faces, co, no):
    """A joint: its own plane, and a plane ``JOINT_HALF`` either side of it —
    the groove's two shoulders. ``bisect_plane`` never moves a vertex, so the
    shoulders lie exactly on the surface, at exactly the joint's half-width,
    whatever the faces they cross; the relief is then a function of distance
    alone (``carve``) and cannot fold."""
    no = Vector(no).normalized()
    co = Vector(co)
    for off in (-C.JOINT_HALF, 0.0, C.JOINT_HALF):
        faces = cut(bm, faces, co + no * off, no)
    return faces


def profile_grooves(bm, fr):
    """The shoulders of the joints that are not planes but swept edges of the
    section — the coping band's foot on the outer face, the inner band's foot,
    and the road bed's edge on the inner face. Each sweep strip is cut on its
    own, by a plane through its own stretch of that edge lifted (or dropped)
    ``JOINT_HALF``, so the shoulder follows the hump ring by ring."""
    up = Vector((0.0, 0.0, 1.0))  # game +y
    pairs = {
        ("flank", "band_o"): -1.0,
        ("band_o", "flank"): 1.0,
        ("band_i", "inner"): 1.0,
        ("inner", "band_i"): -1.0,
        ("inner", "bed"): 1.0,
    }
    jobs = []
    for f in bm.faces:
        kind = KINDS[f[fr.kind]]
        for e in f.edges:
            for g in e.link_faces:
                if g is f:
                    continue
                sign = pairs.get((kind, KINDS[g[fr.kind]]))
                if sign is not None:
                    jobs.append((f, e, sign))
    done = 0
    for f, e, sign in jobs:
        if not f.is_valid or not e.is_valid:
            continue
        off = min(C.JOINT_HALF, 0.3 * face_width(f, e))
        if off < 0.01:
            continue
        p0 = e.verts[0].co + up * (sign * off)
        p1 = e.verts[1].co + up * (sign * off)
        no = (p1 - p0).cross(f.normal)
        if no.length < 1e-9:
            continue
        cut(bm, [f], p0, no.normalized())
        done += 1
    return done


def faces_of(bm, fr, kinds, pred=None):
    out = []
    want = {KIND_ID[k] for k in kinds}
    for f in bm.faces:
        if f[fr.kind] in want and (pred is None or pred(f)):
            out.append(f)
    return out


def above_ground(fr, f):
    along, across, rise, y = fr.of(f)
    return fr.top_of(f) > fr.ground_at(along, across) - 0.03


def face_width(f, e):
    """How far a face reaches from edge ``e``: its furthest vertex from the
    edge's line."""
    p0, p1 = e.verts[0].co, e.verts[1].co
    d = p1 - p0
    L2 = d.length_squared
    best = 0.0
    for v in f.verts:
        if v in e.verts:
            continue
        t = (v.co - p0).dot(d) / L2 if L2 > 0 else 0.0
        best = max(best, (v.co - (p0 + d * t)).length)
    return best


def bevel_arrises(bm, fr, steps):
    """Chamfers the coping's two top edges — and only those.

    Not the tunnel mouth's edge, nor the piers' corners: near the springing
    the arch's arris runs all but vertically beside sweep strips a few
    millimetres wide (the rings are spaced by arc length there), a chamfer
    cannot be offset across them, and the bevel folded the flank back over
    itself — a face turned inside out at the very edge a child looks through.
    Those arrises stay square, which is also the more toy-like of the two.

    Not across a coping step: the step face is ``2 · STEP_SPLIT`` wide, far
    narrower than the chamfer, so its edges stay sharp — the end of a coping
    run is a square stone end anyway. Unclamped, because Blender's overlap
    clamp is global and those 4 mm faces would shrink every chamfer on the
    bridge to nothing."""
    relief = {KIND_ID[k] for k in ("band_o", "top", "band_i")}
    step_alongs = list(steps)

    def near_step(v):
        x, y, z = b2g(v.co)
        along, across = fr.sk.project(x, z)
        return any(abs(along - a) < 4 * STEP_SPLIT for a in step_alongs)

    edges = []
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        if near_step(e.verts[0]) or near_step(e.verts[1]):
            continue
        if min(face_width(f, e) for f in e.link_faces) < 2.2 * C.ARRIS_CHAMFER:
            # The parapet tapers to nothing at the ramp ends: a chamfer wider
            # than the face beside it runs past that face's far edge and turns
            # it inside out. The arris stays square there.
            continue
        f0, f1 = e.link_faces
        if f0[fr.kind] not in relief or f1[fr.kind] not in relief:
            continue
        if f0.normal.angle(f1.normal) > math.radians(40):
            edges.append(e)
    verts = list(dict.fromkeys(v for e in edges for v in e.verts))  # ordered: see ``cut``
    bmesh.ops.bevel(
        bm, geom=list(edges) + list(verts), offset=C.ARRIS_CHAMFER, offset_type="OFFSET", segments=1,
        profile=0.5, affect="EDGES", clamp_overlap=False,
    )
    return len(edges)


def cut_stonework(bm, sk, lay):
    fr = Frames(bm, sk, lay)
    H = sk.H
    counts = {"profile_shoulders": profile_grooves(bm, fr)}

    # 1. Course lines, level in the tangent frame, over both flanks and the
    #    abutments' faces. One joint lands exactly on the springing.
    # The barrel's foot is in the family too: the springing's joint between the
    # abutment's face and the barrel needs its upper shoulder on the barrel.
    family = faces_of(bm, fr, ("flank", "abutment"), lambda f: above_ground(fr, f)) + faces_of(
        bm, fr, ("soffit",), lambda f: fr.of(f)[2] < lay.spring + 0.3)
    rises = [fr.of(f)[2] for f in family]
    k_lo, k_hi = lay.course_of(min(rises)) - 1, lay.course_of(max(rises)) + 1
    for k in range(k_lo, k_hi + 1):
        co, no = plane_rise(sk, lay.spring + k * C.COURSE_HEIGHT)
        family = cut3(bm, family, co, no)
    counts["courses"] = k_hi - k_lo + 1

    # 2. The ring. ``bisect_plane`` cuts a face right across, so a joint can
    #    only be as short as the faces it is given; the rule that keeps the
    #    stones honest is therefore *every face that straddles a joint's plane
    #    inside the ring zone is cut by it*, so afterwards every face lies wholly
    #    on one side of every joint and is classified by its centroid exactly.
    #    The ring zone is a box ``RING_MARGIN`` past the deepest stone: after the
    #    course lines no face is taller than a course, so any face that overlaps
    #    the ring at all has every vertex inside that box. A joint runs on past
    #    its stone into the margin — those extra edges lie inside one field stone
    #    and so cut no groove.
    RING_MARGIN = C.COURSE_HEIGHT + 0.1

    def vertex_sd(v):
        x, y, z = b2g(v.co)
        along, across = sk.project(x, z)
        return lay.arch_param(along, sk.y_to_rise(x, y, z))

    def straddles(f, co, no):
        side = [(v.co - co).dot(no) for v in f.verts]
        return min(side) < -1e-5 and max(side) > 1e-5

    def in_zone(f, s_mid, s_reach, d_hi):
        along, across, rise, y = fr.of(f)
        if abs(along) > sk.span + d_hi + 1.0:
            return False
        for v in f.verts:
            sv, dv = vertex_sd(v)
            if -0.05 < dv < d_hi and abs(sv - s_mid) < s_reach:
                return True
        return False

    zone = lay.max_depth + RING_MARGIN
    for s in lay.ring_joints:
        if abs(abs(s) - sk.arc_half) < 1e-6:
            continue  # the springing: the course line already put a joint there
        a, r, na, nr = sk.arch_at(s)
        p1 = sk.world_at(a, H, r)
        p2 = sk.world_at(a + na, H, r + nr)
        p3 = sk.world_at(a, -H, r)
        co, no = plane_points(p1, p2, p3)
        co, no = Vector(co), Vector(no)
        fam = faces_of(bm, fr, ("flank", "soffit"), lambda f: in_zone(f, s, zone + 0.5, zone))
        cut3(bm, fam, co, no)
    for s0, s1, depth, kind in lay.ring_stones:
        e0, e1 = lay.ring_point(s0, depth), lay.ring_point(s1, depth)
        p1 = sk.world_at(e0[0], H, e0[1])
        p2 = sk.world_at(e1[0], H, e1[1])
        p3 = sk.world_at(e0[0], -H, e0[1])
        co, no = plane_points(p1, p2, p3)
        co, no = Vector(co), Vector(no)

        def in_wedge(f, s0=s0, s1=s1, depth=depth):
            along, across, rise, y = fr.of(f)
            if rise < lay.spring - 1e-6:
                return False
            sc, dc = lay.arch_param(along, rise)
            return s0 <= sc <= s1 and -0.05 < dc < depth + RING_MARGIN

        cut3(bm, faces_of(bm, fr, ("flank",), in_wedge), co, no)
    counts["ring_stones"] = len(lay.ring_stones)

    # 3. Head joints: the flanks' field, course by course.
    for side in (0, 1):
        sign = 1 if side == 0 else -1
        for (jside, k), joints in lay.course_joints.items():
            if jside != side:
                continue
            lo = lay.spring + k * C.COURSE_HEIGHT

            def in_course(f, lo=lo, sign=sign):
                along, across, rise, y = fr.of(f)
                return across * sign > 0 and lo < rise < lo + C.COURSE_HEIGHT and lay.in_ring(along, rise) is None and above_ground(fr, f)

            fam = faces_of(bm, fr, ("flank",), in_course)
            if not fam:
                continue
            a_lo = min(fr.of(f)[0] for f in fam) - 0.1
            a_hi = max(fr.of(f)[0] for f in fam) + 0.1
            for j in joints:
                if a_lo < j < a_hi:
                    co, no = plane_along(sk, j)
                    fam = cut3(bm, fam, co, no)

    # 4. The inner faces: one course, its own joints.
    for side in (0, 1):
        fam = faces_of(bm, fr, ("inner",), lambda f, side=side: f[fr.side] == side and not lay.low_parapet(fr.of(f)[0], side))
        for j in lay.inner_joints:
            if -sk.d["lengthNeg"] < j < sk.d["lengthPos"]:
                co, no = plane_along(sk, j)
                fam = cut3(bm, fam, co, no)

    # 5. The coping blocks: across the band, over the top, down the inner band.
    for side in (0, 1):
        # The inner face too, all of it: where a block is a kerb its joint runs
        # on down to the road, and where the wall becomes a kerb the inner
        # face's stones must end exactly on a block joint.
        fam = faces_of(bm, fr, ("band_o", "top", "band_i", "inner"), lambda f, side=side: f[fr.side] == side)
        for j in lay.coping_breaks[side][1]:
            co, no = plane_along(sk, j)
            fam = cut3(bm, fam, co, no)

    # 6. The barrel: each ring course's stones, across the tunnel.
    for i, (s0, s1, depth, kind) in enumerate(lay.ring_stones):

        def in_barrel(f, s0=s0, s1=s1):
            along, across, rise, y = fr.of(f)
            s, d = lay.arch_param(along, rise)
            return s0 <= s <= s1

        fam = faces_of(bm, fr, ("soffit",), in_barrel)
        for c in lay.barrel[i]["cuts"]:
            co, no = plane_across(sk, c, 0.0)
            fam = cut3(bm, fam, co, no)

    # 7. The abutments' faces, course by course.
    for end in (1, -1):
        for k, spec in lay.abut.items():
            lo = lay.spring + k * C.COURSE_HEIGHT

            def in_abut(f, lo=lo, end=end):
                along, across, rise, y = fr.of(f)
                return along * end > 0 and lo < rise < lo + C.COURSE_HEIGHT and above_ground(fr, f)

            fam = faces_of(bm, fr, ("abutment",), in_abut)
            for c in spec["cuts"]:
                co, no = plane_across(sk, c, end * sk.span)
                fam = cut3(bm, fam, co, no)
    return counts


# =============================================================================
# 3. Relief: every face to a stone, every joint a groove.
# =============================================================================

from bisect import bisect_left  # noqa: E402
from collections import defaultdict  # noqa: E402


def classify(fr, lay, steps, f):
    """The stone a face belongs to, as a tuple, or None for a face with no
    relief (the road bed under the paving, the foundation, the ramp-end caps,
    anything wholly underground)."""
    sk = fr.sk
    kind = KINDS[f[fr.kind]]
    side = f[fr.side]
    if kind in ("bed", "foundation", "cap"):
        return None
    along, across, rise, y = fr.of(f)
    if kind in ("band_o", "top", "band_i"):
        breaks, joints = lay.coping_breaks[side]
        if any(abs(along - b) < 3 * STEP_SPLIT for b in lay.side_steps[side]):
            # A coping step on this side: the 4 mm strip the step is swept
            # through is the lifted run's square end, left flush and uncarved.
            # Carved, an inset would have to wrap its near-degenerate shear.
            return None
        return ("coping", side, bisect_left(sorted(breaks + joints), along))
    if kind == "inner":
        if lay.low_parapet(along, side):
            breaks, joints = lay.coping_breaks[side]
            return ("coping", side, bisect_left(sorted(breaks + joints), along))
        return ("inner", side, bisect_left(lay.inner_joints, along))
    if kind in ("flank", "abutment") and not above_ground(fr, f):
        return None
    k = lay.course_of(rise)
    if kind == "flank":
        ring = lay.in_ring(along, rise)
        if ring is not None:
            return ("ring", ring, side)
        joints = lay.course_joints.get((side, k), [])
        piece = bisect_left(joints, along)
        if k < 0:
            # The piece that meets the pier's corner is the same stone as the
            # corner piece of the abutment's own face: one quoin, round the arris.
            end = 1 if along > 0 else -1
            if piece == bisect_left(joints, end * (sk.span + 0.01)):
                return ("quoin", end, side, k)
        return ("field", side, k, piece)
    if kind == "soffit":
        s, d = lay.arch_param(along, rise)
        for i, (s0, s1, depth, rkind) in enumerate(lay.ring_stones):
            if s0 - 1e-6 <= s <= s1 + 1e-6:
                b = lay.barrel[i]
                if across > b["plus"]:
                    return ("ring", i, 0)
                if across < b["minus"]:
                    return ("ring", i, 1)
                return ("barrel", i, bisect_left(b["cuts"], across))
        return None
    if kind == "abutment":
        end = 1 if along > 0 else -1
        spec = lay.abut.get(k)
        if spec is None:
            return ("abutment", end, k, 0)
        if across > sk.H - spec["r"]:
            return ("quoin", end, 0, k)
        if across < -sk.H + spec["r"]:
            return ("quoin", end, 1, k)
        return ("abutment", end, k, bisect_left(spec["cuts"], across))
    return None


def recess_of(lay, sid):
    if sid[0] == "ring":
        return C.RECESS[lay.ring_stones[sid[1]][3]]
    return C.RECESS[sid[0]]


def area_normal(v):
    """A vertex's normal weighted by the area of the faces round it. Blender's
    own is angle-weighted, and a hair-thin face left where two cuts nearly
    coincide has a corner of almost 180° and a normal that is all rounding
    error — enough to push a vertex sideways into a spike."""
    n = Vector((0.0, 0.0, 0.0))
    for f in v.link_faces:
        n += f.normal * f.calc_area()
    if n.length < 1e-12:
        return v.normal.copy()
    return n.normalized()


def inward(v, depth):
    """The move that puts a vertex ``depth`` behind every plane it lies on.

    On a flat stone face that is just ``depth`` along the face's normal. At a
    fold — the tunnel mouth's arris, the coping's corners, a pier's corner —
    the vertex lies on two or three planes at once, and moving it along any
    one averaged normal leaves it at the wrong depth behind each; on a bridge
    that leans, the larger face's normal also carries a sideways component, and
    that pushed vertices out past ``halfAcross``. So the face normals round
    the vertex are clustered into the distinct planes it sits on, and the
    offset is the least-squares solution of ``n_i · δ = −depth`` for every
    one of them: exact for two or three planes, and plain ``−depth · n`` for
    one."""
    clusters = []
    # In an order of their own, not ``link_faces``' — that follows element
    # order, which differs between two runs of one build, and the first face
    # seeds each cluster: the offset, and so the bridge, came out a hair
    # different every time.
    for f in sorted(v.link_faces, key=lambda g: tuple(round(c, 6) for c in g.calc_center_median())):
        a = f.calc_area()
        if a < 1e-9:
            continue
        n = f.normal
        for c in clusters:
            if c[0].normalized().angle(n) < math.radians(FOLD_ANGLE):
                c[0] += n * a
                break
        else:
            clusters.append([n * a])
    if not clusters:
        return v.normal * -depth
    N = np.array([list(c[0].normalized()) for c in clusters])
    delta, *_ = np.linalg.lstsq(N, -depth * np.ones(len(clusters)), rcond=None)
    out = Vector(delta.tolist())
    if out.length > 3.0 * depth:  # near-parallel planes: fall back to the mean
        out = -depth * sum((Vector(c[0]) for c in clusters), Vector()).normalized()
    return out


def clear_passing_seams(bm, stone, kind_l):
    """Un-mark every cut edge inside one stone that is not a groove's shoulder.

    ``bisect_plane`` cuts right across the faces it is handed, so a cut runs
    on past the stone it bounds: a course line straight through every
    voussoir and quoin it crosses, a ring joint on into the field above, and
    every shoulder on across the groove of each joint it meets. Only a
    stone's own edge and its groove's shoulders — ``JOINT_HALF`` in from that
    edge — shape anything; every other cut edge inside one stone carries
    nothing, and as a seam it stops the thinning merging the faces round it.
    A cut edge between two faces of one plain surface (the road bed, the
    buried foundation) carries nothing either. Returns how many."""
    def owner(f):
        return f[stone] if f[stone] >= 0 else -1 - f[kind_l] - 1

    # Every stone's edge; and, apart, its edge against other stones — where
    # there is a groove, with shoulders of its own. Against a plain face (the
    # ground line, the road bed) a joint has no groove, only a taper.
    bounds = defaultdict(list)
    grooved = defaultdict(list)
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a, b = (owner(f) for f in e.link_faces)
        if a != b:
            ends = (e.verts[0].co.copy(), e.verts[1].co.copy())
            for o in (a, b):
                bounds[o].append(ends)
            if a >= 0 and b >= 0:
                grooved[a].append(ends)
                grooved[b].append(ends)

    def segments(found):
        out = {}
        for o, segs in found.items():
            A0 = np.array([g[0][:] for g in segs])
            A1 = np.array([g[1][:] for g in segs])
            out[o] = (A0, A1 - A0, np.maximum(((A1 - A0) ** 2).sum(axis=1), 1e-18))
        return out

    seg = segments(bounds)
    seg_grooved = segments(grooved)
    reach = C.JOINT_HALF + 2 * SNAP

    def off(o, co, table=seg):
        if o not in table:
            return math.inf
        A0, D, L2 = table[o]
        m = np.array(co[:])
        t = np.clip(((m - A0) * D).sum(axis=1) / L2, 0.0, 1.0)
        return float(np.sqrt(((m - (A0 + t[:, None] * D)) ** 2).sum(axis=1)).min())

    cleared = 0
    for e in bm.edges:
        if not e.seam or len(e.link_faces) != 2:
            continue
        a, b = (owner(f) for f in e.link_faces)
        if a != b:
            continue
        if a >= 0 and a in seg:
            # A shoulder runs beside its joint, so neither of its ends is on the
            # stone's edge and its middle is within a groove's width of it. A
            # shoulder's stub across a groove that meets it (one end on the
            # stone's edge) is not one: cleared, the two grooves meet in a
            # mitre — the same V, without the square of faces where they cross.
            ends = min(off(a, e.verts[0].co, seg_grooved), off(a, e.verts[1].co, seg_grooved))
            if ends > 2 * SNAP and off(a, (e.verts[0].co + e.verts[1].co) * 0.5) <= reach:
                continue
        e.seam = False
        cleared += 1
    # Which faces of each stone are its groove (between its edge and its
    # shoulders) rather than its face: the thinning keeps the two apart by
    # material, because a seam alone did not hold them — on a stone at the
    # ramp's toe ``bmesh.ops.dissolve_limit`` took every shoulder it had been
    # told to keep by seam, and the whole stone sank to the joint's depth.
    groove = set()
    for f in bm.faces:
        o = owner(f)
        if o >= 0 and off(o, f.calc_center_median(), seg_grooved) <= reach:
            groove.add(f)
    return cleared, groove


def carve(bm, sk, lay, steps):
    fr = Frames(bm, sk, lay)
    stone = bm.faces.layers.int.new("stone")
    ids = {}
    for f in bm.faces:
        sid = classify(fr, lay, steps, f)
        f[stone] = -1 if sid is None else ids.setdefault(sid, len(ids))
    first = {v: k for k, v in ids.items()}
    # One stone is one connected piece of surface: a layout cell the opening
    # or the ring splits in two is two stones, each with its own tone.
    names = {}
    seen = set()
    for f in bm.faces:
        if f[stone] < 0 or f in seen:
            continue
        old_id = f[stone]
        new_id = len(names)
        names[new_id] = first[old_id] + (len([n for n in names.values() if n[:-1] == first[old_id]]),)
        stack = [f]
        seen.add(f)
        members = []
        while stack:
            cur = stack.pop()
            members.append(cur)
            for e in cur.edges:
                for g in e.link_faces:
                    if g not in seen and g[stone] == old_id:
                        seen.add(g)
                        stack.append(g)
        for g in members:
            g[stone] = -2 - new_id  # parked negative until every face is renamed
    for f in bm.faces:
        if f[stone] <= -2:
            f[stone] = -2 - f[stone]
    groups = defaultdict(list)
    for f in bm.faces:
        if f[stone] >= 0:
            groups[f[stone]].append(f)

    # A stone too thin to carve (a sliver where a level course meets a sloping
    # edge at a shallow angle) joins the neighbour it shares most edge with.
    def width_of(fs):
        fset = set(fs)
        area = sum(f.calc_area() for f in fs)
        perim = sum(e.calc_length() for f in fs for e in f.edges if sum(1 for g in e.link_faces if g in fset) == 1)
        return 2 * area / perim if perim > 0 else 0.0

    merged = 0
    for sid in sorted(groups, key=lambda k: width_of(groups[k])):
        fs = groups.get(sid)
        if not fs or width_of(fs) >= MIN_STONE_WIDTH:
            continue
        shared = defaultdict(float)
        for f in fs:
            for e in f.edges:
                for g in e.link_faces:
                    if g[stone] >= 0 and g[stone] != sid:
                        shared[g[stone]] += e.calc_length()
        if not shared:
            continue
        # Prefer a neighbour of its own kind: a sliver of inner face folded
        # into a coping stone gives that stone a neck too thin to inset.
        same = {k: L for k, L in shared.items() if names[k][0] == names[sid][0]}
        into = max(same or shared, key=(same or shared).get)
        for f in fs:
            f[stone] = into
        groups[into].extend(fs)
        del groups[sid]
        merged += 1

    # Thin the mesh while it is still the envelope: the sweep's rings are ~5 cm
    # apart through the arch zone (the arch needs them) and run as strips
    # straight up every flat stone face above it. Dissolve every edge between
    # two near-coplanar faces of one stone (or of one plain surface) and every
    # vertex left in a straight line, so a flat stone is one polygon before it
    # is inset — its groove then has corners only where the stone does, and
    # triangulating it can never lay a diagonal over an existing edge.
    kind_l = bm.faces.layers.int["kind"]
    before = sum(len(f.verts) - 2 for f in bm.faces)
    cleared, groove = clear_passing_seams(bm, stone, kind_l)
    print("PASSING SEAMS cleared", cleared, "groove faces", len(groove))
    assert 2 * max(f[stone] for f in bm.faces) + 1 < 32000, "too many stones for the thinning's materials"
    for f in bm.faces:
        f.material_index = 2 * f[stone] + (f in groove) if f[stone] >= 0 else 32000 + f[kind_l]
    # The coping's top only where it is flat: it is the face her feet are
    # stopped at, and a chord across the hump would sag below the collider.
    # So its faces merge only at ``TOP_DISSOLVE_ANGLE`` — the ramps' straight
    # runs, block by block — and everything else at ``DISSOLVE_ANGLE``.
    keep = {KIND_ID["top"]}
    bmesh.ops.dissolve_limit(
        bm, angle_limit=math.radians(DISSOLVE_ANGLE), use_dissolve_boundaries=False,
        verts=[v for v in bm.verts if not any(f[kind_l] in keep for f in v.link_faces)],
        edges=[e for e in bm.edges if not any(f[kind_l] in keep for f in e.link_faces)],
        delimit={"MATERIAL", "SEAM"},
    )
    # Only the top's own edges and points, so this pass can touch nothing the
    # first one kept.
    bmesh.ops.dissolve_limit(
        bm, angle_limit=math.radians(TOP_DISSOLVE_ANGLE), use_dissolve_boundaries=False,
        verts=[v for v in bm.verts if all(f[kind_l] in keep for f in v.link_faces)],
        edges=[e for e in bm.edges if all(f[kind_l] in keep for f in e.link_faces)],
        delimit={"MATERIAL", "SEAM"},
    )
    for f in bm.faces:
        f.material_index = 0
    bm.normal_update()
    groups = defaultdict(list)
    for f in bm.faces:
        if f[stone] >= 0:
            groups[f[stone]].append(f)
    print("THINNED", before, "->", sum(len(f.verts) - 2 for f in bm.faces), json.dumps(shell_report(bm)))

    if STAGE == "classify":
        col = bm.loops.layers.float_color.new("stone_dbg")
        rnd = random.Random(1)
        palette = {sid: (rnd.random(), rnd.random(), rnd.random(), 1.0) for sid in names}
        for f in bm.faces:
            c = palette.get(f[stone], (0.2, 0.2, 0.2, 1.0))
            for loop in f.loops:
                loop[col] = c
        return names, merged, {}

    # Every stone's edge, as segments, with the stone across each one.
    edges_of = defaultdict(list)
    for e in bm.edges:
        owners = {f[stone] for f in e.link_faces}
        if len(owners) < 2:
            continue
        p0, p1 = e.verts[0].co, e.verts[1].co
        for o in owners:
            if o >= 0:
                other = max(owners - {o}) if (owners - {o}) - {-1} else -1
                edges_of[o].append((p0[:], p1[:], other))

    def recess(sid):
        return recess_of(lay, names[sid])

    # Push every vertex into the masonry. On a joint: the deeper of its stones'
    # recesses plus the joint's depth. Within ``JOINT_HALF`` of its stone's
    # edge: straight up the V to the stone's own recess — the shoulders the
    # cuts laid are exactly that far in, so the V is exact. Next to a face with no
    # relief (the road bed, the ground line, a ramp-end cap) the joint becomes a
    # plain slope down to the stone, and the edge itself stays on the envelope.
    h = C.JOINT_HALF
    moves = []
    per_stone = defaultdict(list)
    for v in bm.verts:
        sids = {f[stone] for f in v.link_faces}
        if -1 in sids or not sids:
            continue
        if len(sids) > 1:
            depth = max(recess(x) for x in sids) + C.JOINT_DEPTH
            moves.append((v, depth))
        else:
            per_stone[next(iter(sids))].append(v)
    for sid, vs in per_stone.items():
        segs = edges_of.get(sid)
        r_a = recess(sid)
        if not segs:
            moves.extend((v, r_a) for v in vs)
            continue
        P = np.array([v.co[:] for v in vs])
        A0 = np.array([g[0] for g in segs])
        A1 = np.array([g[1] for g in segs])
        D = A1 - A0
        L2 = np.maximum((D * D).sum(axis=1), 1e-18)
        t = np.clip(((P[:, None, :] - A0[None]) * D[None]).sum(axis=2) / L2[None], 0.0, 1.0)
        Q = A0[None] + t[..., None] * D[None]
        dist = np.sqrt(((P[:, None, :] - Q) ** 2).sum(axis=2))
        near = dist.argmin(axis=1)
        dmin = dist[np.arange(len(vs)), near]
        for v, dv, k in zip(vs, dmin, near):
            u = min(1.0, float(dv) / h)
            other = segs[k][2]
            if other < 0:
                depth = r_a * u
            else:
                top = max(r_a, recess(other)) + C.JOINT_DEPTH
                depth = top + (r_a - top) * u
            moves.append((v, depth))
    joint_verts = {v for v in bm.verts if len({f[stone] for f in v.link_faces} - {-1}) > 1}
    paint(bm, sk, lay, names, stone, joint_verts)
    # Fade every groove out as it reaches a face with no relief (the road bed,
    # the ground line, a coping step's end): no vertex may be deeper than it is
    # far from such a face, so a joint running down a kerb into the road eases
    # out at 45° rather than dropping 3.5 cm in a centimetre and folding.
    plain = KDTree(1 << 20)
    count = 0
    for e in bm.edges:
        if len(e.link_faces) == 2 and (e.link_faces[0][stone] < 0) != (e.link_faces[1][stone] < 0):
            a, b = e.verts[0].co, e.verts[1].co
            n = max(1, int((b - a).length / 0.005))
            for i in range(n + 1):
                plain.insert(a.lerp(b, i / n), count)
                count += 1
    plain.balance()
    if count:
        moves = [(v, min(d, TAPER * plain.find(v.co)[2])) for v, d in moves]
    # Displace, then relax: a groove at a corner can still be deeper than a
    # face beside it is wide (a kerb's inner band is ~4 cm tall, and a joint
    # vertex on its top corner moves 3.5 cm down it). Any face that turns over
    # has the depth at its vertices halved, and again, until none does. The
    # move is linear in depth, so each vertex's unit move is solved once, on
    # the undisplaced surface.
    #
    # "Turns over" is judged two ways, and either is enough: against the face's
    # own normal before any relief (it rotated past 90°), and against the
    # envelope's outward direction for its kind (``kind_normal``, the same
    # instrument ``verify`` counts with) — a face on a band only a few
    # centimetres tall can swing past the masonry's outward direction while
    # turning less than 90° from where it started, when a corner vertex is
    # carried down past the band's foot. The first pass's count is printed, so
    # the instrument is seen catching something before it is seen reading 0.
    # Triangulated first, on the flat surface: the faces judged below are then
    # the very faces that ship. Displacing an n-gon and triangulating it
    # afterwards splits it along a diagonal nobody checked, and that triangle
    # can be the one that turns over.
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.normal_update()
    depth = {v: d for v, d in moves if d > 0}
    unit = {v: inward(v, 1.0) for v in depth}
    home = {v: v.co.copy() for v in depth}
    before_n = {f: f.normal.copy() for f in bm.faces}
    outward = {f: kind_normal(sk, lay, KINDS[f[fr.kind]], f[fr.side], f) for f in bm.faces}
    for v, d in depth.items():
        v.co = home[v] + unit[v] * d

    def turned(f):
        if f.calc_area() < 1e-10:
            return False
        return f.normal.dot(before_n[f]) < 0.0 or Vector(b2g(f.normal)).dot(outward[f]) < -FLIP_TOLERANCE

    relaxed = set()
    first = None
    bad = []
    for _ in range(12):
        bm.normal_update()
        bad = [f for f in bm.faces if turned(f)]
        if first is None:
            first = len(bad)
        if not bad:
            break
        for f in bad:
            for v in f.verts:
                if v in depth:
                    depth[v] *= 0.5
                    v.co = home[v] + unit[v] * depth[v]
                    relaxed.add(v)
    bm.normal_update()
    print("RELAXED turned over after displacement:", first, "-> relaxed", len(relaxed), "vertices -> still turned over:", len(bad))

    by_kind = defaultdict(int)
    for sid in groups:
        by_kind[names[sid][0]] += 1
    return names, merged, dict(by_kind)


# =============================================================================
# 4. The surface: UVs that run on unbroken, a tone per stone, the grain.
# =============================================================================


def srgb_to_linear(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def tone_of(lay, name):
    """A stone's colour, linear: its kind's bias toward the light or dark pink
    plus a spread, from a generator seeded by the stone's own name, so a stone
    keeps its colour when an unrelated stone is added."""
    kind = lay.ring_stones[name[1]][3] if name[0] == "ring" else name[0]
    bias, spread = C.TONE[kind]
    rnd = random.Random(f"{C.SEED}:{name}")
    t = max(-1.0, min(1.0, bias + spread * (2.0 * rnd.random() - 1.0)))
    toward = C.STONE_PINK_LIGHT if t > 0 else C.STONE_PINK_DARK
    rgb = tuple(lerp(a, b, abs(t)) for a, b in zip(C.STONE_PINK, toward))
    return srgb_to_linear(rgb) + (1.0,)


OUTER_CHAIN = {"flank", "band_o", "top", "band_i", "inner"}
INTRADOS_CHAIN = {"soffit", "abutment"}


class Unroll:
    """The bridge's surface laid out flat, in metres — the one owner of it,
    for the near model's tiling texture (``paint``) and the far level's atlas
    (``far_atlas``) alike.

    * **Outer run, per side**: up the flank, over the coping, down the inside
      face to the road. ``v`` is distance along that profile (the flank's own
      rise, then across the top, then down), ``u`` is along the bridge.
    * **Intrados run**: up one pier inside the tunnel, over the barrel by arc
      length, down the other pier. ``u`` is across the tunnel."""

    def __init__(self, sk, lay):
        self.sk, self.lay = sk, lay
        self.frame = {}
        self.tops = {}

    def at(self, v):
        """(along, across, rise) of a vertex, cached."""
        got = self.frame.get(v)
        if got is None:
            x, y, z = b2g(v.co)
            a, c = self.sk.project(x, z)
            got = self.frame[v] = (a, c, self.sk.y_to_rise(x, y, z))
        return got

    def top_rises(self, a, side):
        key = (round(a, 5), side)
        got = self.tops.get(key)
        if got is None:
            sk = self.sk
            sig = 1.0 if side == 0 else -1.0
            ring = sk.ring_at(a)
            top = sk.top_at(a, side)
            xo, zo = sk.plan(ring, sig * sk.H)
            xi, zi = sk.plan(ring, sig * sk.R)
            got = self.tops[key] = (sk.y_to_rise(xo, top, zo), sk.y_to_rise(xi, top, zi))
        return got

    def outer(self, a, c, r, side):
        H, R = self.sk.H, self.sk.R
        sig = 1.0 if side == 0 else -1.0
        r_out, r_in = self.top_rises(a, side)
        w = sig * c
        r_top = lerp(r_out, r_in, (H - w) / (H - R))
        d_outer, d_inner, d_top = abs(w - H), abs(w - R), abs(r - r_top)
        if d_outer <= min(d_top, d_inner):
            v = r
        elif d_top <= d_inner:
            v = r_out + (H - w)
        else:
            v = r_out + (H - R) + (r_in - r)
        return sig * a, v

    def intrados(self, a, c, r):
        lay, sk = self.lay, self.sk
        if r > lay.spring:
            s, d = lay.arch_param(a, r)
            return c, lay.spring + sk.arc_half - s
        if a >= 0:
            return c, r
        return c, 2 * lay.spring + 2 * sk.arc_half - r


def paint(bm, sk, lay, names, stone, joint_verts):
    """UVs and colours, read off the envelope — called before the relief is
    pushed in, so the grooves carry the texture of the face they were cut in
    rather than stretching it.

    The UVs are metric (one unit = ``TEXTURE_METRES``) and *unrolled*: each run
    of surface is laid out flat as one continuous strip, so the grain neither
    jumps nor changes scale anywhere on it.

    * **Outer run, per side**: up the flank, over the coping, down the inside
      face to the road. ``v`` is distance along that profile (the flank's own
      rise, then across the top, then down), ``u`` is along the bridge.
    * **Intrados run**: up one pier inside the tunnel, over the barrel by arc
      length, down the other pier. ``u`` is across the tunnel.

    The only seams are where those runs meet — the tunnel mouth's arris and the
    ramp ends — which are corners of the solid, under a chamfer, where a stone
    turns a corner and its grain would change anyway."""
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.float_color.new("Color")
    kind_l = bm.faces.layers.int["kind"]
    side_l = bm.faces.layers.int["side"]
    M = C.TEXTURE_METRES
    un = Unroll(sk, lay)
    at, outer_uv, intrados_uv = un.at, un.outer, un.intrados

    tones = {sid: tone_of(lay, name) for sid, name in names.items()}
    mortar = srgb_to_linear(tuple(C.MORTAR_SHADE * x for x in C.STONE_PINK_DARK)) + (1.0,)
    buried = srgb_to_linear(C.STONE_PINK_DARK) + (1.0,)
    for f in bm.faces:
        kind = KINDS[f[kind_l]]
        side = f[side_l]
        for loop in f.loops:
            a, c, r = at(loop.vert)
            if kind in OUTER_CHAIN:
                u, v = outer_uv(a, c, r, side)
            elif kind in INTRADOS_CHAIN:
                u, v = intrados_uv(a, c, r)
            elif kind == "bed":
                u, v = a, c
            else:
                u, v = a, r
            loop[uv].uv = (u / M, v / M)
            if loop.vert in joint_verts:
                loop[col] = mortar
            elif f[stone] >= 0:
                loop[col] = tones[f[stone]]
            else:
                loop[col] = buried


def smooth_by_angle(bm, angle):
    """Smooth shading everywhere, sharp wherever two faces meet at more than
    ``angle``: the stones' faces stay smooth across the dense rings the sweep
    is built from, and every arris and groove stays crisp."""
    for f in bm.faces:
        f.smooth = True
    sharp = 0
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > angle:
            e.smooth = False
            sharp += 1
    return sharp


def grain_textures():
    """The tiling albedo grain and normal map, as numpy RGB arrays (rows from
    the bottom, as Blender stores pixels). Band-limited noise built in the
    frequency domain, so it tiles exactly; one generator, fixed seed, so the
    images are byte-identical on every build."""
    N = C.TEXTURE_SIZE
    rng = np.random.default_rng(C.SEED)
    f = np.sqrt(np.fft.fftfreq(N)[:, None] ** 2 + np.fft.fftfreq(N)[None, :] ** 2) * N  # cycles per tile

    def band(lo, hi, steep=1):
        spec = np.fft.fft2(rng.standard_normal((N, N)))
        filt = np.exp(-((f / hi) ** (2 * steep))) * (1.0 - np.exp(-((f / lo) ** 2)))
        out = np.real(np.fft.ifft2(spec * filt))
        return (out - out.mean()) / out.std()

    blotch = band(2.0, 6.0)
    grain = band(18.0, 40.0)
    albedo = 1.0 - C.GRAIN_ALBEDO_SPREAD * (0.5 + 0.5 * np.tanh(0.8 * blotch + 0.25 * grain))
    albedo = np.repeat(albedo[..., None], 3, axis=2)

    short, long = C.GRAIN_NORMAL_WAVELENGTH
    # A steep (super-Gaussian) cut-off: a slope field weights each frequency
    # by the frequency itself, so a Gaussian's tail still frays the edge of
    # every toon band crossing the stone. Cut hard, the swells are smooth.
    height = band(C.TEXTURE_METRES / long, C.TEXTURE_METRES / short, steep=3)
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    slope = np.sqrt(gx * gx + gy * gy)
    k = C.GRAIN_NORMAL_SLOPE / np.percentile(slope, 99)
    n = np.stack([-gx * k, -gy * k, np.ones_like(gx)], axis=2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return albedo, n * 0.5 + 0.5


def save_image(name, rgb, non_color):
    N = rgb.shape[0]
    img = bpy.data.images.new(name, N, N, alpha=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([rgb, np.ones((N, N, 1))], axis=2).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(C.OUT_DIR, f"{name}.png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    img.filepath = path
    return img


def stone_material():
    albedo, normal = grain_textures()
    a_img = save_image("bridge-stone-grain", albedo, non_color=False)
    n_img = save_image("bridge-stone-normal", normal, non_color=True)
    mat = bpy.data.materials.new("bridge-stone")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = a_img
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    a_in = next(x for x in mix.inputs if x.name == "A" and x.type == "RGBA")
    b_in = next(x for x in mix.inputs if x.name == "B" and x.type == "RGBA")
    out = next(x for x in mix.outputs if x.type == "RGBA")
    nt.links.new(tex.outputs["Color"], a_in)
    nt.links.new(vc.outputs["Color"], b_in)
    nt.links.new(out, bsdf.inputs["Base Color"])
    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = n_img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.uv_map = "UVMap"
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 1.0
    return mat


# =============================================================================
# 5. Proof that it is the same bridge: the envelope the game owns, sampled.
# =============================================================================


def kind_normal(sk, lay, kind, side, f):
    """The outward normal the envelope has at a face of this kind, in game
    coordinates, from the skeleton — never from the mesh being judged."""
    x, y, z = b2g(f.calc_center_median())
    a, c = sk.project(x, z)
    r = sk.ring_at(a)
    ax, az = r["acrossDir"]
    dx, dz = r["dir"]
    up = Vector(sk.up)
    sig = 1.0 if side == 0 else -1.0
    if kind in ("flank", "band_o"):
        return Vector((ax * sig, 0.0, az * sig))
    if kind in ("band_i", "inner"):
        return Vector((-ax * sig, 0.0, -az * sig))
    if kind in ("top", "bed"):
        return up
    if kind == "soffit":
        s_, d_ = lay.arch_param(a, sk.y_to_rise(x, y, z))
        _, _, na, nr = sk.arch_at(s_)
        return -(Vector((dx, 0.0, dz)) * na + up * nr)
    if kind == "abutment":
        return Vector((dx, 0.0, dz)) * (-1.0 if a > 0 else 1.0)
    if kind == "cap":
        return Vector((dx, 0.0, dz)) * (1.0 if a > 0 else -1.0)
    return -up  # foundation


#: A coping step's square end is a face of kind ``top`` that stands vertical,
#: so its normal is square to the one the test expects (dot ≈ −0.09 on seed 5
#: from the lean). Past this, a face really has turned over.
FLIP_TOLERANCE = 0.15
FLIP_SHOW = int(os.environ.get("BRIDGE_FLIP_SHOW", "0"))


def count_flipped(bm, sk, lay, show=0):
    """Faces turned over: a face whose normal opposes the envelope's own normal
    for its kind has been folded through itself. A groove's side leans at most
    ~66° off the envelope, a chamfer 45°, so anything past 90° is a fold."""
    kind_l = bm.faces.layers.int["kind"]
    side_l = bm.faces.layers.int["side"]
    bm.normal_update()
    n = 0
    for f in bm.faces:
        if f.calc_area() < 1e-8:
            continue
        want = kind_normal(sk, lay, KINDS[f[kind_l]], f[side_l], f)
        got = Vector(b2g(f.normal))
        if got.dot(want) < -FLIP_TOLERANCE:
            n += 1
            if n <= show:
                x, y, z = b2g(f.calc_center_median())
                a, c = sk.project(x, z)
                print("  FLIP", KINDS[f[kind_l]], f[side_l], round(a, 3), round(c, 3), round(sk.y_to_rise(x, y, z), 3),
                      "area", round(f.calc_area(), 5), "dot", round(got.dot(want), 3))
    return n


def envelope_chords(bm, sk, lay):
    """How far the bare envelope's own edge midpoints stand past the analytic
    ``halfAcross`` and into the analytic opening: the faceting every vertex
    laid on one of its edges inherits (see ``verify``)."""
    out_h = into = 0.0
    for e in bm.edges:
        x, y, z = b2g((e.verts[0].co + e.verts[1].co) / 2)
        a, c = sk.project(x, z)
        if -sk.d["lengthNeg"] + 0.05 < a < sk.d["lengthPos"] - 0.05:
            out_h = max(out_h, abs(c) - sk.H)
        r = sk.y_to_rise(x, y, z)
        if r > lay.spring + 0.01 and abs(c) < sk.H - 0.01:
            into = max(into, -lay.arch_param(a, r)[1])
    return {"chord_outside_halfAcross_mm": round(out_h * 1000, 2), "chord_into_opening_mm": round(into * 1000, 2)}


def verify(bm, sk, lay, envelope_bvh):
    """Measure the finished mesh against the numbers the game's colliders and
    clearances are built from (the skeleton), in game coordinates. Every relief
    is meant to go *inward*; this is where that is checked rather than assumed.

    * ``outside_halfAcross_mm`` — the furthest any vertex stands outside the
      footprint the bridge search proved clear (must be ~0);
    * ``above_parapet_mm`` — the furthest any vertex stands above the wall top
      the guard-rail colliders stop at (must be ~0), and
      ``coping_short_of_parapet_mm`` — how far the coping's top falls short of
      it (the drawn top must *reach* the collider, or she bumps an invisible
      lid);
    * ``into_opening_mm`` — the furthest any vertex hangs into the tunnel's
      opening below the arch the train is cleared against (must be ~0);
    * ``bed_error_mm`` — the road bed against ``heightAt − roadBedDrop``;
    * ``off_envelope_mm`` — how far any vertex is from the envelope at all: the
      deepest groove, and nothing else;
    * ``outside_envelope_mm`` — how far any vertex stands *outside* the
      envelope's own surface (signed along its outward normal): the direct
      test that every relief went inward.

    The first and fourth are against the analytic numbers, and so include the
    envelope's own faceting: its walls are straight chords between swept
    rings, and on the inside of a bend in plan (or under the arch's curve) a
    chord's middle stands a fraction of a millimetre past the curve it spans.
    A cut that lays a vertex on such a chord reports that sagitta without
    having moved anything. ``envelope_chords`` measures it on the bare
    envelope, so the two can be told apart."""
    kind_l = bm.faces.layers.int["kind"]
    side_l = bm.faces.layers.int["side"]
    H, R = sk.H, sk.R
    out_h = above = into = bed_err = off = outward = 0.0
    for v in bm.verts:
        x, y, z = b2g(v.co)
        a, c = sk.project(x, z)
        if -sk.d["lengthNeg"] + 0.05 < a < sk.d["lengthPos"] - 0.05:
            out_h = max(out_h, abs(c) - H)
        kinds = {KINDS[f[kind_l]] for f in v.link_faces}
        if abs(c) >= R - 1e-3:
            side = 0 if c > 0 else 1
            top = sk.top_at(a, side)
            above = max(above, y - top)
        r = sk.y_to_rise(x, y, z)
        if r > lay.spring + 0.01 and abs(c) < H - 0.01:
            s_, d_ = lay.arch_param(a, r)
            into = max(into, -d_)
        if kinds == {"bed"}:
            bed_err = max(bed_err, abs(y - (sk.surface_at(a, c) - sk.bed_drop)))
        hit = envelope_bvh.find_nearest(v.co)
        if hit[0] is not None:
            off = max(off, hit[3])
            outward = max(outward, (v.co - hit[0]).dot(hit[1]))
    # The coping's top against the collider top, by casting straight down the
    # middle of each wall every ``step``: a vertex test cannot see a flat face
    # with no vertex in its middle, and would only measure the joints.
    final_bvh = BVHTree.FromBMesh(bm)
    step = 0.02
    gaps = []
    a = -sk.d["lengthNeg"] + 0.05
    while a < sk.d["lengthPos"] - 0.05:
        for side, sig in ((0, 1.0), (1, -1.0)):
            if any(abs(a - b) < 0.01 for b in lay.side_steps[side]):
                continue
            top = sk.top_at(a, side)
            x, z = sk.plan(sk.ring_at(a), sig * 0.5 * (H + R))
            hit = final_bvh.ray_cast(g2b((x, top + 1.0, z)), Vector((0.0, 0.0, -1.0)), 2.0)
            if hit[0] is not None:
                gaps.append(b2g(hit[0])[1] - top)
        a += step
    gaps = np.array(gaps)
    flipped = count_flipped(bm, sk, lay, show=FLIP_SHOW)
    mm = lambda q: round(float(q) * 1000, 2)  # noqa: E731
    print("COPING-GAP percentiles mm (5/25/50/75/95):", [mm(q) for q in np.percentile(gaps, [5, 25, 50, 75, 95])])
    return {
        "outside_halfAcross_mm": mm(max(0.0, out_h)),
        "above_parapet_mm": mm(max(0.0, above)),
        "coping_top_samples": int(len(gaps)),
        "coping_top_within_1mm_of_collider": round(float((np.abs(gaps) < 0.001).mean()), 3),
        "coping_top_highest_mm": mm(gaps.max()),
        "into_opening_mm": mm(max(0.0, into)),
        "bed_error_mm": mm(bed_err),
        "off_envelope_mm": mm(off),
        "outside_envelope_mm": mm(max(0.0, outward)),
        "flipped_faces": flipped,
    }

# =============================================================================
# 6. The far level: the envelope, flat, the same stones baked into its maps.
# =============================================================================


def far_atlas(bm, sk, lay):
    """UVs for the far level: every face its own place in one atlas, laid out
    by the same unrolling the model up close is textured by (``Unroll``) — the
    two outer runs one above the other, the intrados turned on its side under
    them, and the faces nobody sees (``FAR_HIDDEN_SCALE``) beside it."""
    uv = bm.loops.layers.uv.new("UVMap")
    kind_l = bm.faces.layers.int["kind"]
    side_l = bm.faces.layers.int["side"]
    un = Unroll(sk, lay)
    ground = min(min(r["ground"]) for r in sk.rings) - C.FAR_BURIED_MARGIN

    def bury(r):
        return r if r >= ground else ground + (r - ground) * C.FAR_BURIED_SCALE

    placed = {}
    for f in bm.faces:
        kind = KINDS[f[kind_l]]
        side = f[side_l]
        for loop in f.loops:
            a, c, r = un.at(loop.vert)
            rb = bury(r)
            if kind in OUTER_CHAIN:
                island, (u, v) = ("outer", side), un.outer(a, c, rb, side)
            elif kind in INTRADOS_CHAIN:
                iu, iv = un.intrados(a, c, rb)
                island, (u, v) = ("intrados",), (iv, -iu)  # on its side
            elif kind == "cap":
                island, (u, v) = ("cap", 1 if a > 0 else 0), (c * C.FAR_CAP_SCALE, rb * C.FAR_CAP_SCALE)
            else:  # the road bed, the foundation
                island, (u, v) = (kind,), (a * C.FAR_HIDDEN_SCALE, c * C.FAR_HIDDEN_SCALE)
            placed[loop] = (island, u, v)
    box = {}
    for island, u, v in placed.values():
        b = box.setdefault(island, [u, u, v, v])
        b[0], b[1], b[2], b[3] = min(b[0], u), max(b[1], u), min(b[2], v), max(b[3], v)
    rows = [[("outer", 0)], [("outer", 1)], [("intrados",), ("bed",), ("foundation",), ("cap", 0), ("cap", 1)]]
    rows = [[i for i in row if i in box] for row in rows]
    rows = [row for row in rows if row]
    if set(box) != {i for row in rows for i in row}:
        raise RuntimeError(f"far_atlas: an island with no place: {sorted(set(box) - {i for row in rows for i in row})}")
    TW, TH = C.FAR_TEXTURE_SIZE
    P = C.FAR_PAD_TEXELS
    width = lambda i: box[i][1] - box[i][0]  # noqa: E731
    height = lambda i: box[i][3] - box[i][2]  # noqa: E731
    scale = min(
        min((TW - (len(row) + 1) * P) / sum(width(i) for i in row) for row in rows),
        (TH - (len(rows) + 1) * P) / sum(max(height(i) for i in row) for row in rows),
    )
    origin = {}
    y = TH - P
    for row in rows:
        y -= max(height(i) for i in row) * scale
        x = P
        for i in row:
            origin[i] = (x, y)
            x += width(i) * scale + P
        y -= P
    for loop, (island, u, v) in placed.items():
        x0, y0 = origin[island]
        loop[uv].uv = ((x0 + (u - box[island][0]) * scale) / TW, (y0 + (v - box[island][2]) * scale) / TH)
    return scale


def cut_bed_line(bm, sk):
    """An edge loop on the outer faces at the road bed's height: where the
    game's bend (``bridgeDeform.ts``) stands the wall up along the planet's up
    from the bed knot (#891), so the crease that puts in the outer face runs
    along an edge rather than across a face. The far level's outer flank is
    one face from the foot to the coping band, and the crease across it turned
    1 cm slivers of it over on every bridge (``check:bridge-shell``, 11 Dec
    2026: four a bridge, at the ramps' toes and the arch's springing).

    Per face, by the plane through the bed's height at each end of it, at its
    own across: the same height the game's knot is, ``surface − roadBedDrop``,
    from the skeleton the game exported."""
    kind = bm.faces.layers.int.get("kind")
    walls = {KIND_ID["flank"], KIND_ID["abutment"]}
    H = sk.H
    done = 0
    for f in list(bm.faces):
        if not f.is_valid or f[kind] not in walls:
            continue
        pts = [b2g(v.co) for v in f.verts]
        zs = [p[2] for p in pts]
        if max(abs(z - zs[0]) for z in zs) > 1e-4 or abs(abs(zs[0]) - H) > 1e-4:
            continue  # not on an outer face
        across = zs[0]
        a0 = min(p[0] for p in pts)
        a1 = max(p[0] for p in pts)
        b0 = sk.surface_at(a0, across) - sk.bed_drop
        b1 = sk.surface_at(a1, across) - sk.bed_drop
        ys = [p[1] for p in pts]
        if not (min(ys) < max(b0, b1) - SNAP and max(ys) > min(b0, b1) + SNAP):
            continue
        if a1 - a0 < 1e-6:
            no = (0.0, 1.0, 0.0)
        else:
            d = (a1 - a0, b1 - b0, 0.0)
            no = (-d[1], d[0], 0.0)  # (d × across) in the wall's own plane
        n = math.hypot(*no)
        cut(bm, [f], g2b((a0, b0, across)), g2b((no[0] / n, no[1] / n, no[2] / n)))
        done += 1
    print("FAR bed line: faces cut", done)
    return done


def far_level(sk, lay, near_obj, mat_near):
    """The far level, built, unwrapped and baked from the model up close
    (``near_obj``), as the object ``bridge-far``: one closed piece, the bend's
    seams and the coping's steps where the model up close has them."""
    verts, faces, kinds, alongs, steps = build_envelope(sk, C.FAR_CHORD_TOLERANCE, C.FAR_RING_STEP)
    bm = make_bmesh(verts, faces, kinds)
    for a in sk.bend_seams["along"]:
        for along in sorted({a, -a}):
            cut(bm, list(bm.faces), g2b((along, 0.0, 0.0)), g2b((1.0, 0.0, 0.0)))
    cut_bed_line(bm, sk)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=SNAP)
    bm = canonical(bm)
    texels = far_atlas(bm, sk, lay)
    col = bm.loops.layers.float_color.new("Color")
    for f in bm.faces:
        for loop in f.loops:
            loop[col] = (1.0, 1.0, 1.0, 1.0)
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.normal_update()
    smooth_by_angle(bm, math.radians(SHARP_ANGLE))
    report = shell_report(bm)
    print("FAR", json.dumps(report), "rings", len(alongs), "texels per metre", round(texels, 1))
    if report["boundary"] or report["multi"]:
        raise RuntimeError(f"far level: not one closed shell: {report}")
    pos = lambda co: (round(co.x, 6), round(co.y, 6), round(co.z, 6))  # noqa: E731
    for seq, where in (
        (bm.verts, lambda v: pos(v.co)),
        (bm.edges, lambda e: sorted(pos(v.co) for v in e.verts)),
        (bm.faces, lambda f: sorted(pos(v.co) for v in f.verts)),
    ):
        rank = {el: i for i, el in enumerate(sorted(seq, key=where))}
        seq.sort(key=lambda el, rank=rank: rank[el])
    geometry = geometry_sha(bm)
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    mesh = bpy.data.meshes.new("bridge-far")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("bridge-far", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj["skeletonSha256"] = near_obj["skeletonSha256"]
    obj["geometrySha256"] = geometry
    ca = mesh.color_attributes
    ca.active_color = ca["Color"]
    ca.render_color_index = ca.active_color_index
    mat, colour, normal = far_material()
    mesh.materials.append(mat)
    bake_far(near_obj, obj, mat, colour, normal)
    print("BRIDGE-FAR triangles", tris, "geometry", geometry[:12])
    return obj


def far_material():
    """The far level's material: its own baked colour and normal map."""
    TW, TH = C.FAR_TEXTURE_SIZE
    colour = bpy.data.images.new("bridge-far-colour", TW, TH, alpha=False)
    normal = bpy.data.images.new("bridge-far-normal", TW, TH, alpha=False)
    normal.colorspace_settings.name = "Non-Color"
    mat = bpy.data.materials.new("bridge-far")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 1.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = colour
    tex.name = "far-colour"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = normal
    ntex.name = "far-normal"
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.uv_map = "UVMap"
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat, colour, normal


def bake_far(near_obj, far_obj, mat, colour, normal):
    """Bake the model up close onto the far level: the stones' colour (tone,
    mortar and grain) and their relief as a tangent-space normal map, rays cast
    in from just outside the flat surface (``FAR_BAKE_OUT``, ``FAR_BAKE_REACH``)."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = C.FAR_BAKE_SAMPLES
    scene.cycles.use_denoising = False
    scene.cycles.seed = 0
    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.cage_extrusion = C.FAR_BAKE_OUT
    bake.max_ray_distance = C.FAR_BAKE_REACH
    bake.margin = C.FAR_BAKE_MARGIN
    bake.margin_type = "EXTEND"
    bake.target = "IMAGE_TEXTURES"
    bake.use_clear = True
    for o in scene.objects:
        o.select_set(False)
    near_obj.select_set(True)
    far_obj.select_set(True)
    bpy.context.view_layer.objects.active = far_obj
    nodes = mat.node_tree.nodes
    nodes.active = nodes["far-colour"]
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
    nodes.active = nodes["far-normal"]
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
    for img in (colour, normal):
        path = os.path.join(C.OUT_DIR, f"{img.name}.png")
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        img.filepath = path


#: What the triangles are spent on, named as the stonework is described to
#: people: the feature a stone belongs to, or the plain surface a face is.
FEATURE = {
    "field": "coursed flanks",
    "quoin": "quoins",
    "coping": "coping blocks",
    "inner": "inner face",
    "barrel": "barrel courses",
    "abutment": "abutment faces",
}


def feature_report(mesh, lay, names):
    """Triangles and shipped bytes by feature, off the finished mesh.

    Shipped bytes are counted the way ``bridge_shell_export.py`` packs them:
    6 bytes a triangle (three 16-bit indices) and 16 a vertex (position 8,
    texcoord 4, colour 4) — where a vertex is one distinct corner, a point
    with its own texcoord, colour and normal, which is what the exporter
    splits a point into. A corner two features share is split between them."""
    stone = mesh.attributes["stone"].data
    kind = mesh.attributes["kind"].data
    uv = mesh.uv_layers["UVMap"].data
    col = mesh.color_attributes["Color"].data
    cn = mesh.corner_normals
    tris = defaultdict(int)
    owners = defaultdict(set)
    for p in mesh.polygons:
        sid = stone[p.index].value
        if sid < 0:
            feat = "plain " + KINDS[kind[p.index].value]
        else:
            name = names[sid]
            feat = lay.ring_stones[name[1]][3] + "s" if name[0] == "ring" else FEATURE[name[0]]
        tris[feat] += p.loop_total - 2
        for li in p.loop_indices:
            key = (
                mesh.loops[li].vertex_index,
                tuple(round(x, 5) for x in uv[li].uv),
                tuple(round(x, 4) for x in col[li].color),
                tuple(round(x, 3) for x in cn[li].vector),
            )
            owners[key].add(feat)
    verts = defaultdict(float)
    for key, feats in owners.items():
        for feat in feats:
            verts[feat] += 1.0 / len(feats)
    out = {}
    for feat in sorted(tris, key=lambda f: -tris[f]):
        out[feat] = {"tris": tris[feat], "kb": round((tris[feat] * 6 + verts[feat] * 16) / 1024, 1)}
    out["TOTAL"] = {"tris": sum(tris.values()), "verts": len(owners), "kb": round((sum(tris.values()) * 6 + len(owners) * 16) / 1024, 1)}
    return out


# =============================================================================
# Main
# =============================================================================


def main():
    with open(SKELETON, encoding="utf-8") as handle:
        park = json.load(handle)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    mat = stone_material() if STAGE == "all" else None
    for data in park["bridges"]:
        sk = Skeleton(data)
        verts, faces, kinds, alongs, steps = build_envelope(sk)
        bm = make_bmesh(verts, faces, kinds)
        print("ENVELOPE", sk.name, json.dumps(shell_report(bm)), "rings", len(alongs), "coping steps", sorted(steps))
        envelope_bvh = BVHTree.FromBMesh(bm)
        if STAGE != "base":
            lay = Layout(sk, steps)
            print("ENVELOPE-CHORDS", json.dumps(envelope_chords(bm, sk, lay)))
            fr = Frames(bm, sk, lay)
            print("ARRISES", bevel_arrises(bm, fr, steps), json.dumps(shell_report(bm)))
            counts = cut_stonework(bm, sk, lay)
            print("CUT", json.dumps(counts), json.dumps(shell_report(bm)))
            # Two cuts landing within a millimetre of each other (or of a ring)
            # leave hair-thin edges; weld them now, before anything is built on
            # them, so nothing downstream — the check's weld, a loader's — can
            # collapse one later and tear the shell.
            bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=SNAP)
            bm = canonical(bm)
            print("WELDED", json.dumps(shell_report(bm)))
            print("FLIP-CONTROL faces flipped before any relief:", count_flipped(bm, sk, lay, show=FLIP_SHOW))
            names, merged, by_kind = carve(bm, sk, lay, steps)
            print("CARVED", json.dumps(by_kind), "slivers merged", merged, json.dumps(shell_report(bm)))
            if STAGE == "all":
                # The bend's seams (``bridgeDeform.ts``'s ``bendSeams``): an
                # edge loop straight across the whole shell at each, so the
                # game never bends a face across a crease in its bend. A
                # bisect never moves a vertex, so the shape is untouched and
                # the shell stays closed.
                for a in sk.bend_seams["along"]:
                    for along in sorted({a, -a}):
                        cut(bm, list(bm.faces), g2b((along, 0.0, 0.0)), g2b((1.0, 0.0, 0.0)))

                bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=SNAP)
                print("SEAMED", json.dumps(sk.bend_seams), json.dumps(shell_report(bm)))
                bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method="BEAUTY", ngon_method="BEAUTY")
                bm.normal_update()
                print("SHARP", smooth_by_angle(bm, math.radians(SHARP_ANGLE)))
                print("FINAL", json.dumps(shell_report(bm)))
                print("VERIFY", json.dumps(verify(bm, sk, lay, envelope_bvh)))
                kd = KDTree(len(bm.verts))
                bm.verts.index_update()
                for v in bm.verts:
                    kd.insert(v.co, v.index)
                kd.balance()
                bm.verts.ensure_lookup_table()
                for v in bm.verts:
                    for (co, j, dd) in kd.find_range(v.co, 0.0005):
                        if j > v.index:
                            x, y, z = b2g(v.co)
                            a, c = sk.project(x, z)
                            w = bm.verts[j]
                            kl = bm.faces.layers.int["kind"]
                            print("WELDPAIR", round(a, 3), round(c, 3), round(sk.y_to_rise(x, y, z), 3), round(dd * 1000, 3), "mm",
                                  "adjacent" if any(e.other_vert(v).index == j for e in v.link_edges) else "apart",
                                  sorted({KINDS[f[kl]] for f in v.link_faces}), sorted({KINDS[f[kl]] for f in w.link_faces}),
                                  len(v.link_edges), len(w.link_edges))
                for e in bm.edges:
                    if len(e.link_faces) > 2:
                        m = (e.verts[0].co + e.verts[1].co) / 2
                        x, y, z = b2g(m)
                        a, c = sk.project(x, z)
                        print("MULTI", round(a, 3), round(c, 3), round(sk.y_to_rise(x, y, z), 3), round(e.calc_length() * 1000, 2), "mm",
                              [KINDS[f[bm.faces.layers.int["kind"]]] for f in e.link_faces])
        tris = sum(len(f.verts) - 2 for f in bm.faces)
        geometry = geometry_sha(bm)
        # Elements in an order of their own too, by position, so the exported
        # buffers are byte-identical from one build of a skeleton to the next.
        pos = lambda co: (round(co.x, 6), round(co.y, 6), round(co.z, 6))  # noqa: E731
        for seq, where in (
            (bm.verts, lambda v: pos(v.co)),
            (bm.edges, lambda e: sorted(pos(v.co) for v in e.verts)),
            (bm.faces, lambda f: sorted(pos(v.co) for v in f.verts)),
        ):
            rank = {el: i for i, el in enumerate(sorted(seq, key=where))}  # ``sort`` wants a number
            seq.sort(key=lambda el, rank=rank: rank[el])
        mesh = bpy.data.meshes.new(sk.name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(sk.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        # Which skeleton this was built from, as the game hashes it:
        # ``check:bridge-shell`` recomputes it from the game's own canonical
        # bridge and refuses a model built from one the game no longer has
        # (exported as glTF extras).
        obj["skeletonSha256"] = data["sha256"]
        if mat is not None:
            mesh.materials.append(mat)
            ca = mesh.color_attributes
            ca.active_color = ca["Color"]
            ca.render_color_index = ca.active_color_index
        obj["geometrySha256"] = geometry
        if STAGE == "all":
            print("FEATURES", json.dumps(feature_report(mesh, lay, names)))
        print("BRIDGE", sk.name, "triangles", tris, "skeleton", obj["skeletonSha256"][:12], "geometry", geometry[:12])
        if STAGE == "all":
            far_level(sk, lay, obj, mat)
    out = os.path.join(C.OUT_DIR, "bridge.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print("SAVED", out)


main()
