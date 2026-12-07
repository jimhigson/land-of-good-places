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
        mesh = bpy.data.meshes.new(sk.name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(sk.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
    out = os.path.join(C.OUT_DIR, f"seed-{park['seed']}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print("SAVED", out)


main()
