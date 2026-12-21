"""Builds her three pairs of glasses and saves ``art/blend/glasses.blend``.

    blender --background --factory-startup --python-exit-code 1 \\
        --python art/blend/glasses_build.py

Jim, 21 December 2026: *"we also need better sunglasses - the star glasses
aren't even transparent or even novelty glasses-shaped - model them in
modelling software pls. The sunglasses should be like normal sunglasses with
their frame colour choosable. In fact, all should have frame and lens colour
choosable, and have transparent lenses."*

Three kinds — wayfarer-ish sunglasses, five-point star party glasses and heart
party glasses — each a ``frame`` node and a ``lens`` node, shape only: the
game paints both (``src/art/models/glasses.ts``). Every number is in
``glasses_constants.py``; the head they are fitted to is measured off the
game's own kid (``glasses_fit.json``).

How a pair is made, all in the glasses anchor's frame (game axes):

* **Each lens faces out of its own eye.** The lens plane stands off the eye
  along the skull's normal there, turned most of the way to face the same way
  (``WRAP``), so the front follows the face round.
* **A rim is a rounded section swept round a smooth outline** — the lens's own
  outline, which is star-shaped about the lens's middle. Corners are filleted
  wider than half the rim, so neither edge of the rim can fold over itself.
* **The lens is one surface** filling that outline, gently domed, its edge
  buried in the middle of the rim. UVs run across each lens for the game's
  painted glint, the same way round on both.
* **The arms hug her head.** Each runs back from a hinge on the rim's outer
  edge along the skull at a small stand-off — inside every hair style's shell,
  so the hair covers it rather than being pierced by it — rests over the top
  of the ear, and hooks down behind it.

The right-hand half is built and mirrored, so the pair is symmetric to the bit.
The build then measures what it built, against the measured head: nothing
inside the skin, each painted eye covered by its lens from the front and from
the game camera, each arm over its ear. ``check:glasses-fit`` measures the
shipped file again, in the game, against every hair style and hat.

``--background --factory-startup`` deliberately: this must never touch a
running interactive Blender.
"""

import json
import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import glasses_constants as K  # noqa: E402
from blendkit import REPO, collection, reset_scene, summarise, total_triangles  # noqa: E402

BLEND = os.path.join(REPO, "art", "blend", "glasses.blend")
# Where each pair's arm starts — the hinge, at the back of the end piece — for
# `check:glasses-fit`, which judges everything behind it as arm. The +x hinge
# (her left, the camera's right), in the glasses' frame; the -x one mirrors it.
ARMS = os.path.join(REPO, "art", "blend", "glasses_arms.json")
ARMS_NOTE = (
    "by art/blend/glasses_build.py — do not edit. Each pair's +x hinge (the -x one mirrors it) "
    "in kid.glassesAnchor's frame, and its frame's vertex count, which check:glasses-fit matches against the shipped GLB"
)

EXPECTED = {f"{kind}.{piece}" for kind in K.KINDS for piece in ("frame", "lens")}

UP = Vector((0.0, 1.0, 0.0))
C = Vector(K.SKULL_CENTRE)
R = Vector(K.SKULL_RADII)


def g2b(v) -> Vector:
    """Game (x, y up, z forward) → Blender (x, −z, y)."""
    return Vector((v[0], -v[2], v[1]))


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


# =============================================================================
# The skull
# =============================================================================


def skull_level(p: Vector) -> float:
    """1 on the skin, more outside it — the ellipsoid's own measure."""
    q = p - C
    return math.sqrt((q.x / R.x) ** 2 + (q.y / R.y) ** 2 + (q.z / R.z) ** 2)


def skull_gap(p: Vector) -> float:
    """How far ``p`` stands off the skin, along the ray from the skull's middle (negative inside)."""
    level = skull_level(p)
    return (p - C).length * (1.0 - 1.0 / level)


def skull_normal(p: Vector) -> Vector:
    q = p - C
    return Vector((q.x / R.x**2, q.y / R.y**2, q.z / R.z**2)).normalized()


def skull_point(azimuth: float, y: float) -> Vector:
    """The skin at a height, at an ellipse angle round the vertical (0 dead ahead, + to her left)."""
    k = math.sqrt(max(1e-6, 1.0 - ((y - C.y) / R.y) ** 2))
    return Vector((C.x + R.x * k * math.sin(azimuth), y, C.z + R.z * k * math.cos(azimuth)))


def skull_azimuth(p: Vector) -> float:
    return math.atan2((p.x - C.x) / R.x, (p.z - C.z) / R.z)


# =============================================================================
# 2-D outlines (a out towards her ear, b up), counter-clockwise
# =============================================================================


def resample(points, count):
    """A closed polyline, ``count`` points evenly spaced along it."""
    pts = [Vector((p[0], p[1])) for p in points]
    lengths = [0.0]
    for i in range(len(pts)):
        lengths.append(lengths[-1] + (pts[(i + 1) % len(pts)] - pts[i]).length)
    total = lengths[-1]
    out = []
    seg = 0
    for k in range(count):
        target = total * k / count
        while lengths[seg + 1] < target:
            seg += 1
        a, b = pts[seg], pts[(seg + 1) % len(pts)]
        span = lengths[seg + 1] - lengths[seg]
        t = 0.0 if span < 1e-12 else (target - lengths[seg]) / span
        out.append(a.lerp(b, t))
    return out


def arc(centre, radius, a0, a1, steps):
    return [Vector((centre[0] + radius * math.cos(a0 + (a1 - a0) * i / steps), centre[1] + radius * math.sin(a0 + (a1 - a0) * i / steps))) for i in range(steps + 1)]


def rounded_polygon(corners, radii, steps=12):
    """A closed polygon with each corner filleted by its own radius."""
    out = []
    n = len(corners)
    for i in range(n):
        v = Vector(corners[i])
        e1 = (Vector(corners[i - 1]) - v).normalized()
        e2 = (Vector(corners[(i + 1) % n]) - v).normalized()
        half = e1.angle(e2) / 2.0
        r = radii[i]
        t = r / math.tan(half)
        centre = v + (e1 + e2).normalized() * (r / math.sin(half))
        p1, p2 = v + e1 * t, v + e2 * t
        a1 = math.atan2(p1.y - centre.y, p1.x - centre.x)
        a2 = math.atan2(p2.y - centre.y, p2.x - centre.x)
        sweep = a2 - a1
        while sweep > math.pi:
            sweep -= 2 * math.pi
        while sweep < -math.pi:
            sweep += 2 * math.pi
        out += arc(centre, r, a1, a1 + sweep, steps)
    return out


def sunglasses_outline():
    s = K.SUNGLASSES
    pts = []
    for i in range(400):
        t = 2 * math.pi * i / 400
        c, sn = math.cos(t), math.sin(t)
        power = s["square_top"] if sn >= 0 else s["square_bottom"]
        a = s["half_width"] * math.copysign(abs(c) ** (2 / power), c)
        b = s["half_height"] * math.copysign(abs(sn) ** (2 / power), sn)
        a *= 1.0 - s["taper"] * (0.5 - 0.5 * b / s["half_height"])
        b += s["lift"] * (a / s["half_width"]) * max(0.0, b / s["half_height"])
        pts.append((a, b))
    return pts


def star_outline():
    s = K.STAR
    corners, radii = [], []
    for i in range(2 * s["points"]):
        angle = math.pi / 2 + math.pi * i / s["points"]
        tip = i % 2 == 0
        r = s["outer"] if tip else s["inner"]
        corners.append((r * math.cos(angle), r * math.sin(angle)))
        radii.append(s["tip_radius"] if tip else s["notch_radius"])
    return rounded_polygon(corners, radii)


def heart_outline():
    """Two round lobes and a point, the dip and the point filleted."""
    s = K.HEART
    hw, depth = s["half_width"], s["cleft"]
    # Lobe radius ρ and centre offset c from c + ρ = half width and
    # ρ − √(ρ² − c²) = cleft depth, solved by bisection.
    lo, hi = hw * 0.5, hw
    for _ in range(80):
        rho = (lo + hi) / 2
        c = hw - rho
        if rho - math.sqrt(max(0.0, rho * rho - c * c)) > depth:
            lo = rho
        else:
            hi = rho
    rho = (lo + hi) / 2
    c = hw - rho
    top = s["height"] * (1.0 - s["middle"])
    yc = top - rho
    bottom = Vector((0.0, top - s["height"]))
    right = Vector((c, yc))
    # The point's fillet: a circle tangent to both straight sides.
    d = (right - bottom).length
    alpha = math.acos(rho / d)
    base = math.atan2(bottom.y - right.y, bottom.x - right.x)
    tangent_r = right + Vector((math.cos(base + alpha), math.sin(base + alpha))) * rho
    if tangent_r.x < right.x:
        tangent_r = right + Vector((math.cos(base - alpha), math.sin(base - alpha))) * rho
    side = (tangent_r - bottom).normalized()
    half = math.acos(max(-1.0, min(1.0, side.dot(Vector((0.0, 1.0))))))
    rb = s["point_radius"]
    fillet_b = Vector((0.0, bottom.y + rb / math.sin(half)))
    foot_r = bottom + side * (rb / math.tan(half))
    # The dip's fillet: a circle over the dip, tangent to both lobes outside them.
    rc = s["cleft_radius"]
    yf = yc + math.sqrt((rho + rc) ** 2 - c * c)
    fillet_c = Vector((0.0, yf))
    to_f = (fillet_c - right).normalized()
    touch_r = right + to_f * rho
    pts = []
    # Bottom fillet, from straight down round to the right side's foot.
    a_foot = math.atan2(foot_r.y - fillet_b.y, foot_r.x - fillet_b.x)
    pts += arc(fillet_b, rb, -math.pi / 2, a_foot, 8)[:-1]
    # Right straight side.
    pts += [foot_r.lerp(tangent_r, i / 16) for i in range(16)]
    # Right lobe, counter-clockwise, up over the top to the dip's fillet.
    a0 = math.atan2(tangent_r.y - right.y, tangent_r.x - right.x)
    a1 = math.atan2(touch_r.y - right.y, touch_r.x - right.x)
    while a1 < a0:
        a1 += 2 * math.pi
    pts += arc(right, rho, a0, a1, 40)[:-1]
    # Dip fillet, clockwise (a concave corner), right half down to the middle.
    f0 = math.atan2(touch_r.y - fillet_c.y, touch_r.x - fillet_c.x)
    pts += arc(fillet_c, rc, f0, -math.pi / 2, 8)[:-1]
    right_half = pts + [Vector((0.0, fillet_c.y - rc))]
    # Mirror the right half (minus its two points on the axis) for the left.
    left_half = [Vector((-p.x, p.y)) for p in reversed(right_half[1:-1])]
    return right_half + left_half


OUTLINES = {"sunglasses": sunglasses_outline, "star": star_outline, "heart": heart_outline}
SHAPES = {"sunglasses": K.SUNGLASSES, "star": K.STAR, "heart": K.HEART}


def outward_normals(points):
    """Each point's outward 2-D normal on a counter-clockwise closed outline."""
    out = []
    n = len(points)
    for i in range(n):
        t = (points[(i + 1) % n] - points[i - 1]).normalized()
        out.append(Vector((t.y, -t.x)))
    return out


def inset(points, by):
    normals = outward_normals(points)
    return [p - n * by for p, n in zip(points, normals)]


def inside(point, polygon) -> bool:
    hit = False
    n = len(polygon)
    for i in range(n):
        a, b = polygon[i], polygon[i - 1]
        if (a.y > point.y) != (b.y > point.y):
            x = a.x + (point.y - a.y) * (b.x - a.x) / (b.y - a.y)
            if x > point.x:
                hit = not hit
    return hit


def distance_to(point, polygon) -> float:
    best = 1e9
    n = len(polygon)
    for i in range(n):
        a, b = polygon[i], polygon[(i + 1) % n]
        ab = b - a
        t = max(0.0, min(1.0, (point - a).dot(ab) / max(ab.length_squared, 1e-12)))
        best = min(best, (point - (a + ab * t)).length)
    return best


# =============================================================================
# The lens plane of the right-hand eye
# =============================================================================


class LensFrame:
    """Where the right-hand lens sits, and its axes: ``u`` out, ``v`` up, ``f`` forward."""

    def __init__(self, kind):
        eye = Vector(K.EYE_CENTRES[1])
        assert eye.x > 0, "glasses_fit.json's second eye is meant to be the right-hand (+x) one"
        normal = skull_normal(eye)
        yaw = math.atan2(normal.x, normal.z) * K.WRAP
        pitch = math.asin(normal.y)
        self.f = Vector((math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
        self.v = (UP - self.f * UP.dot(self.f)).normalized()
        self.u = self.v.cross(self.f).normalized()
        shape = SHAPES[kind]
        centre = shape["centre"]
        self.origin = eye + normal * K.STANDOFF + self.u * centre[0] + self.v * centre[1]
        self.eye = eye

    def at(self, a, b, z=0.0) -> Vector:
        return self.origin + self.u * a + self.v * b + self.f * z

    def flat(self, p: Vector) -> Vector:
        q = p - self.origin
        return Vector((q.dot(self.u), q.dot(self.v)))


# =============================================================================
# Sweeps
# =============================================================================


def superellipse(count, half_w, half_h, power):
    out = []
    for k in range(count):
        t = 2 * math.pi * k / count
        c, s = math.cos(t), math.sin(t)
        out.append((half_w * math.copysign(abs(c) ** (2 / power), c), half_h * math.copysign(abs(s) ** (2 / power), s)))
    return out


def ring_mesh(rings):
    """Quads joining closed rings of equal length, the first and last joined too (a torus)."""
    verts = [p for ring in rings for p in ring]
    m = len(rings[0])
    faces = []
    for i in range(len(rings)):
        j = (i + 1) % len(rings)
        for k in range(m):
            kn = (k + 1) % m
            faces.append((i * m + k, i * m + kn, j * m + kn, j * m + k))
    return verts, faces


def tube(points, frames, section, caps=True):
    """A rounded section swept along an open path. ``frames`` gives each point's (side, up)."""
    verts, faces = [], []
    m = len(section)
    for p, (side, up) in zip(points, frames):
        for x, y in section:
            verts.append(tuple(p + side * x + up * y))
    for i in range(len(points) - 1):
        for k in range(m):
            kn = (k + 1) % m
            faces.append((i * m + k, i * m + kn, (i + 1) * m + kn, (i + 1) * m + k))
    if caps:
        start = len(verts)
        verts.append(tuple(points[0]))
        end = len(verts)
        verts.append(tuple(points[-1]))
        last = (len(points) - 1) * m
        for k in range(m):
            kn = (k + 1) % m
            faces.append((start, kn, k))
            faces.append((end, last + k, last + kn))
    return verts, faces


def frames_along(points, outward_of):
    """Each point's (side, up) for a sweep: ``side`` along ``outward_of(p)`` kept square to the path."""
    out = []
    n = len(points)
    for i, p in enumerate(points):
        t = (points[min(i + 1, n - 1)] - points[max(i - 1, 0)]).normalized()
        side = outward_of(p)
        side = (side - t * side.dot(t)).normalized()
        up = t.cross(side).normalized()
        if up.y < 0:
            up = -up
        out.append((side, up))
    return out


def merged(*meshes):
    verts, faces = [], []
    for v, f in meshes:
        base = len(verts)
        verts += [tuple(p) for p in v]
        faces += [tuple(i + base for i in face) for face in f]
    return verts, faces


def mirrored(verts, faces):
    return [(-x, y, z) for x, y, z in verts], [tuple(reversed(f)) for f in faces]


def bezier(p0, p1, p2, p3, count):
    out = []
    for i in range(count + 1):
        t = i / count
        a = (1 - t) ** 3
        b = 3 * (1 - t) ** 2 * t
        c = 3 * (1 - t) * t * t
        d = t**3
        out.append(p0 * a + p1 * b + p2 * c + p3 * d)
    return out


# =============================================================================
# One kind
# =============================================================================


class Built:
    def __init__(self, kind):
        self.kind = kind
        self.lens_frame = LensFrame(kind)
        shape = SHAPES[kind]
        samples = K.RIM_SAMPLES if kind != "star" else int(K.RIM_SAMPLES * 1.25)
        self.outline = resample(OUTLINES[kind](), samples)
        self.normals = outward_normals(self.outline)
        if kind == "sunglasses":
            # The brow bar grows outwards only: the lens's opening is the same
            # width of rim in from the outline all the way round.
            half_in = shape["rim_bottom"] / 2
            self.rim_out = [
                shape["rim_bottom"] / 2
                + (shape["rim_top"] - shape["rim_bottom"]) * smoothstep(-0.2 * shape["half_height"], 0.7 * shape["half_height"], p.y)
                for p in self.outline
            ]
        else:
            half_in = shape["rim"] / 2
            self.rim_out = [shape["rim"] / 2] * len(self.outline)
        self.rim_in = half_in
        self.depth = shape["depth"]
        self.aperture = inset(self.outline, self.rim_in)

    # --- the rim ---------------------------------------------------------------

    def rim(self):
        lf = self.lens_frame
        rings = []
        for p, n, out in zip(self.outline, self.normals, self.rim_out):
            half = (out + self.rim_in) / 2
            mid = (out - self.rim_in) / 2
            ring = []
            for r, z in superellipse(K.SECTION_SIDES, half, self.depth / 2, K.SECTION_SQUARENESS):
                a = p.x + n.x * (mid + r)
                b = p.y + n.y * (mid + r)
                ring.append(lf.at(a, b, z))
            rings.append(ring)
        return ring_mesh(rings)

    def rim_point(self, index, r, z=0.0):
        p, n = self.outline[index], self.normals[index]
        return self.lens_frame.at(p.x + n.x * r, p.y + n.y * r, z)

    def nearest(self, angle):
        """The outline point closest to a bearing from the lens's middle."""
        want = Vector((math.cos(angle), math.sin(angle)))
        return max(range(len(self.outline)), key=lambda i: self.outline[i].normalized().dot(want))

    # --- the lens ------------------------------------------------------------------

    def lens(self):
        lf = self.lens_frame
        verts, faces, uvs = [], [], []
        flat = []
        count = len(self.outline)
        flat.append(Vector((0.0, 0.0)))
        verts.append(lf.at(0.0, 0.0, K.LENS_DOME))
        for k in range(1, K.LENS_RINGS + 1):
            s = k / K.LENS_RINGS
            for p in self.outline:
                flat.append(p * s)
                verts.append(lf.at(p.x * s, p.y * s, K.LENS_DOME * (1.0 - s * s)))
        for i in range(count):
            j = (i + 1) % count
            faces.append((0, 1 + i, 1 + j))
        for k in range(1, K.LENS_RINGS):
            a0 = 1 + (k - 1) * count
            b0 = 1 + k * count
            for i in range(count):
                j = (i + 1) % count
                faces.append((a0 + i, b0 + i, b0 + j, a0 + j))
        xs = [p.x for p in self.outline]
        ys = [p.y for p in self.outline]
        lo_x, hi_x, lo_y, hi_y = min(xs), max(xs), min(ys), max(ys)
        point_uv = [((q.x - lo_x) / (hi_x - lo_x), (q.y - lo_y) / (hi_y - lo_y)) for q in flat]
        for face in faces:
            uvs.append([point_uv[i] for i in face])
        return [tuple(v) for v in verts], faces, uvs

    # --- bridge, end piece, arm ------------------------------------------------

    def bridge(self):
        """The bar over her nose: from the right rim's inner side to the left's."""
        lf = self.lens_frame
        height, depth = K.BRIDGE["section"]
        # Where it meets the rim: the inner side, a little above the middle.
        index = self.nearest(math.pi - 0.25)
        start = self.rim_point(index, 0.0, 0.0)
        end = Vector((-start.x, start.y, start.z))
        # Its middle stands clear of her nose by the skin clearance and half its depth.
        nose = skull_point(0.0, start.y + K.BRIDGE["arch"])
        middle_z = max(start.z - 0.02, nose.z + K.SKIN_CLEARANCE + depth / 2 + 0.01)
        mid = Vector((0.0, start.y + K.BRIDGE["arch"], middle_z))
        pull = start.x * 0.55
        path = bezier(start, Vector((pull, mid.y, (start.z + mid.z) / 2)), Vector((pull * 0.3, mid.y, mid.z)), mid, K.BRIDGE["samples"] // 2)
        path += [Vector((-p.x, p.y, p.z)) for p in reversed(path[:-1])]
        section = superellipse(K.SECTION_SIDES, depth / 2, height / 2, K.SECTION_SQUARENESS)
        frames = frames_along(path, lambda p: lf.f if p.x >= 0 else Vector((-lf.f.x, lf.f.y, lf.f.z)))
        return tube(path, frames, section)

    def hinge(self):
        """The rim's outer edge where the end piece starts, a little above the lens's middle."""
        index = self.nearest(SHAPES[self.kind]["hinge_up"])
        return index, self.rim_point(index, self.rim_out[index] * 0.6, -self.depth * 0.15)

    def end_piece_and_arm(self):
        lf = self.lens_frame
        index, h0 = self.hinge()
        # The end piece runs back from inside the rim to the hinge.
        start = h0 - lf.u * 0.02
        h1 = h0 - lf.f * K.END_PIECE["length"] + lf.u * 0.012
        steps = K.END_PIECE["samples"]
        piece_path = [start.lerp(h1, i / steps) for i in range(steps + 1)]
        ph, pt = K.END_PIECE["section"]
        piece = tube(piece_path, frames_along(piece_path, lambda p: lf.u), superellipse(K.SECTION_SIDES, pt / 2, ph / 2, K.SECTION_SQUARENESS))

        # The arm: back along the skull from the hinge, over the top of the
        # ear, then on past its back and hooked down behind it.
        ear_min, ear_max = Vector(K.EARS[1][0]), Vector(K.EARS[1][1])
        arm_h, arm_t = K.ARM["section"]
        over_y = ear_max.y + K.ARM["over_ear"] + arm_h / 2
        az0 = skull_azimuth(h1)
        az_ear_back = skull_azimuth(Vector((ear_max.x, over_y, ear_min.z)))
        az_end = skull_azimuth(Vector((ear_max.x, over_y, ear_min.z - K.ARM["hook_back"])))
        gap0 = skull_gap(h1)
        n = K.ARM["samples"]
        n_back = n // 3
        path = [h1]
        for i in range(1, n - n_back + 1):
            s = i / (n - n_back)
            az = az0 + (az_ear_back - az0) * s
            y = h1.y + (over_y - h1.y) * smoothstep(0.0, 0.6, s)
            gap = gap0 + (K.ARM["standoff"] - gap0) * smoothstep(0.0, 0.35, s)
            skin = skull_point(az, y)
            path.append(skin + skull_normal(skin) * gap)
        for i in range(1, n_back + 1):
            s = i / n_back
            az = az_ear_back + (az_end - az_ear_back) * s
            y = over_y - K.ARM["hook_drop"] * smoothstep(0.3, 1.0, s)
            skin = skull_point(az, y)
            path.append(skin + skull_normal(skin) * K.ARM["standoff"])
        section = superellipse(K.SECTION_SIDES_ARM, arm_t / 2, arm_h / 2, K.SECTION_SQUARENESS)
        arm = tube(path, frames_along(path, skull_normal), section)
        return merged(piece, arm), path

    def build(self):
        rim = self.rim()
        extra, arm_path = self.end_piece_and_arm()
        right = merged(rim, extra)
        left = mirrored(*right)
        frame = merged(right, left, self.bridge())
        lens_v, lens_f, lens_uv = self.lens()
        lens_lv, lens_lf = mirrored(lens_v, lens_f)
        lens_luv = [[(1.0 - u, v) for u, v in reversed(face)] for face in lens_uv]
        base = len(lens_v)
        lens = (lens_v + lens_lv, lens_f + [tuple(i + base for i in f) for f in lens_lf], lens_uv + lens_luv)
        self.arm_path = arm_path
        return frame, lens


# =============================================================================
# Measured on what was built
# =============================================================================


def prove(built, frame, lens):
    """Nothing in the skin, each painted eye covered, each arm over its ear. Returns (report line, failures)."""
    failures = []
    kind = built.kind
    lf = built.lens_frame
    worst_frame = min(skull_gap(Vector(v)) for v in frame[0])
    worst_lens = min(skull_gap(Vector(v)) for v in lens[0])
    if not (worst_frame >= K.SKIN_CLEARANCE):
        failures.append(f"{kind}: the frame comes {worst_frame:.4f} m off the skin (needs {K.SKIN_CLEARANCE})")
    if worst_lens < K.SKIN_CLEARANCE:
        failures.append(f"{kind}: a lens comes {worst_lens:.4f} m off the skin (needs {K.SKIN_CLEARANCE})")

    # Every point of the right-hand painted eye, seen along a view, must land
    # inside the lens's opening with room to spare. Straight at her face, and
    # from the game's camera (`K.GAME_VIEW`, measured: its pitch less her
    # head's tilt). Both in the glasses' (game-axis) frame, as everything here.
    views = {"front": Vector((0.0, 0.0, -1.0)), "game": -Vector(K.GAME_VIEW).normalized()}
    margins = {}
    for name, view in views.items():
        worst = 1e9
        for p in K.EYE_OUTLINES[1]:
            p = Vector(p)
            # Where the ray from the camera to this eye point crosses the lens plane.
            t = (lf.origin - p).dot(lf.f) / view.dot(lf.f) if abs(view.dot(lf.f)) > 1e-9 else 0.0
            hit = lf.flat(p + view * t)
            margin = distance_to(hit, built.aperture) * (1 if inside(hit, built.aperture) else -1)
            worst = min(worst, margin)
        margins[name] = worst
        if not (worst >= K.EYE_MARGIN):
            failures.append(f"{kind}: seen {name}, the eye comes {worst:.4f} m from the lens's edge (needs {K.EYE_MARGIN})")

    # The arm reaches back past the ear, over its top, and hooks behind it.
    ear_min, ear_max = Vector(K.EARS[1][0]), Vector(K.EARS[1][1])
    over = [p for p in built.arm_path if ear_min.z <= p.z <= ear_max.z] or [built.arm_path[-1]]
    lowest_over = min(p.y for p in over) - K.ARM["section"][0] / 2
    if not (lowest_over > ear_max.y):
        failures.append(f"{kind}: the arm runs {ear_max.y - lowest_over:.3f} m into the top of the ear")
    tip = built.arm_path[-1]
    if not (tip.z < ear_min.z):
        failures.append(f"{kind}: the arm stops at z {tip.z:.3f}, short of the back of the ear ({ear_min.z:.3f})")
    # Nowhere in the ear: its blob, grown by half the arm's section.
    ear_c = (ear_min + ear_max) / 2
    grow = max(K.ARM["section"]) / 2
    ear_r = (ear_max - ear_min) / 2 + Vector((grow, grow, grow))
    worst_ear = min(
        math.sqrt(((p.x - ear_c.x) / ear_r.x) ** 2 + ((p.y - ear_c.y) / ear_r.y) ** 2 + ((p.z - ear_c.z) / ear_r.z) ** 2)
        for p in built.arm_path
    )
    if not (worst_ear >= 1.0):
        failures.append(f"{kind}: the arm runs into the ear (ellipsoid level {worst_ear:.3f})")
    span = max(v[0] for v in frame[0]) - min(v[0] for v in frame[0])
    front = [v for v in frame[0] if v[2] > -0.1]
    front_span = max(v[0] for v in front) - min(v[0] for v in front)
    return (
        f"{kind:<11} clear of the skin by {min(worst_frame, worst_lens) * 1000:5.1f} mm; eye cover front {margins['front'] * 1000:5.1f} mm, "
        f"game {margins['game'] * 1000:5.1f} mm; arm {(lowest_over - ear_max.y) * 1000:4.1f} mm over the ear; front {front_span:.3f} m across, {span:.3f} m with the arms"
    ), failures


# =============================================================================
# Blender
# =============================================================================


def emit(coll, name, verts_g, faces, uvs=None, recalc=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(g2b(v)) for v in verts_g], [], [tuple(f) for f in faces])
    mesh.validate(verbose=False)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for poly, corners in zip(mesh.polygons, uvs):
            for loop_index, uv in zip(poly.loop_indices, corners):
                layer.data[loop_index].uv = uv
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)
    return obj


def main() -> None:
    reset_scene()
    coll = collection("glasses")
    report = []
    failures = []
    arms = {}
    for kind in K.KINDS:
        built = Built(kind)
        frame, lens = built.build()
        line, failed = prove(built, frame, lens)
        report.append(line)
        failures += failed
        arms[kind] = {
            "hinge": [round(c, 5) for c in built.arm_path[0]],
            "frameVertices": len(frame[0]),
        }
        emit(coll, f"{kind}.frame", frame[0], frame[1])
        # The lens is open, so its winding is set rather than recalculated:
        # every face looks forward, out of the eye.
        emit(coll, f"{kind}.lens", lens[0], lens[1], uvs=lens[2], recalc=False)

    names = {obj.name for obj in bpy.data.objects if obj.type == "MESH"}
    assert names == EXPECTED, f"built {sorted(names - EXPECTED)} unexpected, {sorted(EXPECTED - names)} missing"
    print()
    for line in report:
        print("  " + line)
    for failure in failures:
        print("  FAIL " + failure)
    assert not failures, f"{len(failures)} fit failure(s) — see above"
    print(summarise())
    tris = total_triangles()
    print(f"\n  {tris} triangles (budget {K.TRIANGLE_BUDGET})")
    assert tris <= K.TRIANGLE_BUDGET, f"{tris} triangles is over the {K.TRIANGLE_BUDGET} budget"
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print("  wrote", BLEND)
    with open(ARMS, "w", encoding="utf-8") as handle:
        json.dump({"_generated": ARMS_NOTE, **arms}, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    print("  wrote", ARMS)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
