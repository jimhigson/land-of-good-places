"""Builds one park's railway bridges as single closed masonry shells.

    blender --background --factory-startup --python-exit-code 1 \\
      --python art/blend/bridge_shell_build.py -- [skeleton.json] [--stage base]

Reads the crossing skeleton ``scripts/export-bridge-skeleton.mts`` wrote for a
park (default: seed 5's) and writes ``art/blend/bridge_shell/seed-<n>.blend``
holding one object per bridge, named as the game names its group
(``bridge-146.0``). ``bridge_shell_export.py`` writes the ``.glb``;
``bridge_shell_check.py`` proves each is one closed shell.

## What it builds, in order

1. **The envelope, as one closed solid.** A cross-section — foundation or
   soffit, outer face, coping band, coping top, inner face, road bed, and the
   same mirrored — is swept along the crossing's own spine through every ring
   the skeleton carries. Inside the tunnel the section's floor *is* the soffit;
   at each abutment the floor steps from the springing down to the foundation
   on a vertical face, and the two flank faces there are pentagons carrying the
   springing vertex, so no edge is ever shared by more or fewer than two faces.
   The result is closed and of genus one: a block with a tunnel through it.
   Every height in it is the game's — the road bed is ``heightAt`` less the bed
   drop, the parapet top is the drawn wall top the colliders are cut from plus
   the coping where the game lays one, the soffit is ``soffitYAt``.
2. **The stonework, cut into that one surface.** Plane cuts lay out the
   courses (level in the crossing's own tangent frame, so a joint lands exactly
   on the springing on both faces), the voussoir ring and keystone, the
   quoins, the coping blocks, the barrel's courses and the abutments' — all on
   the closed mesh, so every cut splits the faces on both sides of an edge and
   the shell stays closed. Every face is then assigned to one stone.
3. **Relief.** Each stone is inset, and its joint line pushed into the
   masonry, so every joint is a V-groove; each kind of stone is set back from
   the envelope by its own ``RECESS``. Relief only ever goes inward, so the
   envelope — what the colliders and the train's clearance were measured
   against — is never exceeded.
4. **Surface.** Metric UVs that run continuously along the bridge (the coping
   unrolls over its top so the grain wraps it), a per-stone tone in vertex
   colour, a tiling grain texture and a tiling normal map over everything.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_shell_constants as C  # noqa: E402
from blendkit import REPO  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
STAGE = "all"
if "--stage" in argv:
    STAGE = argv[argv.index("--stage") + 1]
    del argv[argv.index("--stage") : argv.index("--stage") + 2]
SKELETON = argv[0] if argv else os.path.join(C.OUT_DIR, "seed-5.skeleton.json")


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


def mesh_alongs(sk):
    """Every ring the sweep is built through: the skeleton's, with a ring where
    the coping starts or stops split in two either side of it, so the coping's
    end is a face of its own and not a crease."""
    steps = set()
    for k in range(1, len(sk.pline) - 1):
        for side in (0, 1):
            if sk.coped[side][k - 1] != sk.coped[side][k]:
                steps.add(round(sk.pline[k]["along"], 6))
    out = []
    for a in sk.alongs:
        if round(a, 6) in steps:
            out.extend([a - STEP_SPLIT, a + STEP_SPLIT])
        else:
            out.append(a)
    return sorted(out), steps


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


def build_envelope(sk):
    alongs, steps = mesh_alongs(sk)
    span = sk.span
    verts = []
    kinds = []  # per face: (kind, side)

    def add(p):
        verts.append(p)
        return len(verts) - 1

    rings = []
    for a in alongs:
        abut = abs(abs(a) - span) < 1e-6
        inside = abs(a) < span - 1e-6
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
        for k in range(SLOTS):
            k1 = (k + 1) % SLOTS
            face = [v0[k], v1[k], v1[k1], v0[k1]]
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
    return verts, faces, kinds, alongs, steps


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


def shell_report(bm):
    boundary = sum(1 for e in bm.edges if len(e.link_faces) == 1)
    multi = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    vol = bm.calc_volume(signed=True)
    return {"verts": len(bm.verts), "faces": len(bm.faces), "boundary": boundary, "multi": multi, "volume": round(vol, 3)}



# =============================================================================
# 2. The stonework: where every joint goes.
# =============================================================================

import numpy as np  # noqa: E402  (Blender ships numpy)


#: The along/rise sample step for measuring the field a course really has, and
#: the smallest piece of a course, as a fraction of a whole stone, that is left
#: as a stone of its own rather than merged into its neighbour.
FIELD_STEP = 0.035
MIN_PIECE = 0.3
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
        s = self.s_arr[i]
        d = -(da[i] * self.na_arr[i] + dr[i] * self.nr_arr[i])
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
    """Bisect ``faces`` by a plane; return the faces that region now consists of."""
    if not faces:
        return faces
    edges = {e for f in faces for e in f.edges}
    verts = {v for f in faces for v in f.verts}
    res = bmesh.ops.bisect_plane(bm, geom=list(faces) + list(edges) + list(verts), dist=1e-5, plane_co=co, plane_no=no)
    return [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]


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


def bevel_arrises(bm, fr, steps):
    """Chamfers the coping's top edges and the tunnel mouth's edge.

    Not across a coping step: the step face is ``2 · STEP_SPLIT`` wide, far
    narrower than the chamfer, so its edges stay sharp — the end of a coping
    run is a square stone end anyway. Unclamped, because Blender's overlap
    clamp is global and those 4 mm faces would shrink every chamfer on the
    bridge to nothing."""
    relief = {KIND_ID[k] for k in ("flank", "band_o", "top", "band_i", "inner", "soffit", "abutment")}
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
        f0, f1 = e.link_faces
        if f0[fr.kind] not in relief or f1[fr.kind] not in relief:
            continue
        if f0.normal.angle(f1.normal) > math.radians(40):
            edges.append(e)
    verts = {v for e in edges for v in e.verts}
    bmesh.ops.bevel(
        bm, geom=list(edges) + list(verts), offset=C.ARRIS_CHAMFER, offset_type="OFFSET", segments=1,
        profile=0.5, affect="EDGES", clamp_overlap=False,
    )
    return len(edges)


def cut_stonework(bm, sk, lay):
    fr = Frames(bm, sk, lay)
    H = sk.H
    counts = {}

    # 1. Course lines, level in the tangent frame, over both flanks and the
    #    abutments' faces. One joint lands exactly on the springing.
    family = faces_of(bm, fr, ("flank", "abutment"), lambda f: above_ground(fr, f))
    rises = [fr.of(f)[2] for f in family]
    k_lo, k_hi = lay.course_of(min(rises)) - 1, lay.course_of(max(rises)) + 1
    for k in range(k_lo, k_hi + 1):
        co, no = plane_rise(sk, lay.spring + k * C.COURSE_HEIGHT)
        family = cut(bm, family, co, no)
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
        fam = faces_of(bm, fr, ("flank", "soffit"), lambda f: straddles(f, co, no) and in_zone(f, s, zone + 0.5, zone))
        cut(bm, fam, co, no)
    for s0, s1, depth, kind in lay.ring_stones:
        e0, e1 = lay.ring_point(s0, depth), lay.ring_point(s1, depth)
        p1 = sk.world_at(e0[0], H, e0[1])
        p2 = sk.world_at(e1[0], H, e1[1])
        p3 = sk.world_at(e0[0], -H, e0[1])
        co, no = plane_points(p1, p2, p3)
        co, no = Vector(co), Vector(no)

        def in_wedge(f, s0=s0, s1=s1, depth=depth, co=co, no=no):
            if not straddles(f, co, no):
                return False
            along, across, rise, y = fr.of(f)
            if rise < lay.spring - 1e-6:
                return False
            sc, dc = lay.arch_param(along, rise)
            return s0 <= sc <= s1 and -0.05 < dc < depth + RING_MARGIN

        cut(bm, faces_of(bm, fr, ("flank",), in_wedge), co, no)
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
                    fam = cut(bm, fam, co, no)

    # 4. The inner faces: one course, its own joints.
    for side in (0, 1):
        fam = faces_of(bm, fr, ("inner",), lambda f, side=side: f[fr.side] == side)
        for j in lay.inner_joints:
            if -sk.d["lengthNeg"] < j < sk.d["lengthPos"]:
                co, no = plane_along(sk, j)
                fam = cut(bm, fam, co, no)

    # 5. The coping blocks: across the band, over the top, down the inner band.
    for side in (0, 1):
        fam = faces_of(bm, fr, ("band_o", "top", "band_i"), lambda f, side=side: f[fr.side] == side)
        for j in lay.coping_breaks[side][1]:
            co, no = plane_along(sk, j)
            fam = cut(bm, fam, co, no)

    # 6. The barrel: each ring course's stones, across the tunnel.
    for i, (s0, s1, depth, kind) in enumerate(lay.ring_stones):

        def in_barrel(f, s0=s0, s1=s1):
            along, across, rise, y = fr.of(f)
            s, d = lay.arch_param(along, rise)
            return s0 <= s <= s1

        fam = faces_of(bm, fr, ("soffit",), in_barrel)
        for c in lay.barrel[i]["cuts"]:
            co, no = plane_across(sk, c, 0.0)
            fam = cut(bm, fam, co, no)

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
                fam = cut(bm, fam, co, no)
    return counts


# =============================================================================
# 3. Relief: every face to a stone, every stone inset, every joint a groove.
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
        cuts = sorted(breaks + joints)
        for b in steps:
            if abs(along - b) < 3 * STEP_SPLIT:
                # A coping step's own face belongs to the end of the lifted run.
                i = bisect_left([p["along"] for p in sk.pline], b - 1e-6) - 1
                along = b - 2 * STEP_SPLIT if sk.coped[side][max(i, 0)] else b + 2 * STEP_SPLIT
        return ("coping", side, bisect_left(cuts, along))
    if kind == "inner":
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
        into = max(shared, key=shared.get)
        for f in fs:
            f[stone] = into
        groups[into].extend(fs)
        del groups[sid]
        merged += 1

    if STAGE == "classify":
        col = bm.loops.layers.float_color.new("stone_dbg")
        rnd = random.Random(1)
        palette = {sid: (rnd.random(), rnd.random(), rnd.random(), 1.0) for sid in names}
        for f in bm.faces:
            c = palette.get(f[stone], (0.2, 0.2, 0.2, 1.0))
            for loop in f.loops:
                loop[col] = c
        return names, merged, {}

    # An inset ring round every stone, so there are vertices one joint's
    # half-width in from each edge for the groove's shoulder to sit on. Where
    # those vertices land is not critical: each vertex's depth below is taken
    # from its true distance to its stone's edge, not from which ring it is on.
    shoulder = set()
    for sid, fs in groups.items():
        res = bmesh.ops.inset_region(
            bm, faces=fs, thickness=min(C.JOINT_HALF, 0.3 * width_of(fs)), depth=0.0,
            use_even_offset=True, use_interpolate=True, use_boundary=True,
        )
        for nf in res["faces"]:
            nf[stone] = sid
        # The ring's inner vertices are the groove's shoulder: the stone's own
        # face starts there, wherever the inset happened to put them.
        for nf in res["faces"]:
            for v in nf.verts:
                if all(g[stone] == sid for g in v.link_faces):
                    shoulder.add(v)
    bm.normal_update()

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
    # edge: straight up the V to the stone's own recess. Next to a face with no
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
            u = 1.0 if v in shoulder else min(1.0, float(dv) / h)
            other = segs[k][2]
            if other < 0:
                depth = r_a * u
            else:
                top = max(r_a, recess(other)) + C.JOINT_DEPTH
                depth = top + (r_a - top) * u
            moves.append((v, depth))
    shifts = [(v, area_normal(v) * -d) for v, d in moves if d > 0]
    for v, delta in shifts:
        v.co += delta
    bm.normal_update()
    by_kind = defaultdict(int)
    for sid in groups:
        by_kind[names[sid][0]] += 1
    return names, merged, dict(by_kind)

# =============================================================================
# Main
# =============================================================================


def main():
    with open(SKELETON, encoding="utf-8") as handle:
        park = json.load(handle)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    for data in park["bridges"]:
        sk = Skeleton(data)
        verts, faces, kinds, alongs, steps = build_envelope(sk)
        bm = make_bmesh(verts, faces, kinds)
        print("ENVELOPE", sk.name, json.dumps(shell_report(bm)), "rings", len(alongs), "coping steps", sorted(steps))
        if STAGE != "base":
            lay = Layout(sk, steps)
            fr = Frames(bm, sk, lay)
            print("ARRISES", bevel_arrises(bm, fr, steps), json.dumps(shell_report(bm)))
            counts = cut_stonework(bm, sk, lay)
            print("CUT", json.dumps(counts), json.dumps(shell_report(bm)))
            names, merged, by_kind = carve(bm, sk, lay, steps)
            print("CARVED", json.dumps(by_kind), "slivers merged", merged, json.dumps(shell_report(bm)))
        mesh = bpy.data.meshes.new(sk.name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(sk.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
    out = os.path.join(C.OUT_DIR, f"seed-{park['seed']}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print("SAVED", out)


main()
