"""Keeb-Kerb's face atlas: every eye frame and every mouth frame, one texture.

Used by the review render and the export. It is not a script of its own. The
face is painted in metres in the front view, with x across and z up, and laid
into the atlas that ``keeb_kerb_constants`` describes (``ATLAS_*``,
``EYE_FRAMES``, ``MOUTH_FRAMES``). Every cell maps the same square of the face,
so a frame is only a UV offset.

Each cell paints the cream and the blush under its feature. Wherever the curve
between the two islands happens to run, the two sides then meet seamlessly.
Feature colours come from the game's look.ts.
"""

import math

import numpy as np

import keeb_kerb_constants as K


def hex_rgb(value: int):
    return ((value >> 16) & 255) / 255.0, ((value >> 8) & 255) / 255.0, (value & 255) / 255.0


def uv_of(x: float, z: float, kind: str):
    """Blender UV (v up) of face point (x, z) in frame 0 of ``kind`` ("eyes" or "mouth")."""
    r = K.FACE_ATLAS_HALF
    row = 0 if kind == "eyes" else 2
    u = ((x + r) / (2 * r)) / K.ATLAS_COLS
    v = (K.ATLAS_ROWS - 1 - row + (z - K.FACE_CENTRE_Z + r) / (2 * r)) / K.ATLAS_ROWS
    return (u, v)


def frame_offset(kind: str, name: str):
    """The UV offset that moves frame 0 of ``kind`` onto frame ``name``: (glTF, v down) and (Blender, v up)."""
    k = (K.EYE_FRAMES if kind == "eyes" else K.MOUTH_FRAMES).index(name)
    col, row = k % K.ATLAS_COLS, k // K.ATLAS_COLS
    return (col / K.ATLAS_COLS, row / K.ATLAS_ROWS), (col / K.ATLAS_COLS, -row / K.ATLAS_ROWS)


class Cell:
    """One frame's canvas: an image over a grid of face-space points."""

    def __init__(self, look: dict):
        n = K.ATLAS_CELL
        r = K.FACE_ATLAS_HALF
        px = (np.arange(n) + 0.5) / n
        self.x, self.z = np.meshgrid(-r + px * 2 * r, K.FACE_CENTRE_Z - r + px * 2 * r)  # row 0 at the bottom
        self.aa = 1.3 * 2 * r / n
        self.look = look
        self.img = np.ones((n, n, 3))

    def fill(self, sdf, colour, soft=None):
        width = soft if soft is not None else self.aa
        alpha = np.clip(0.5 - sdf / width, 0.0, 1.0)[..., None]
        self.img[:] = self.img * (1 - alpha) + np.array(hex_rgb(colour)) * alpha

    # --- shapes, as signed distances in metres ------------------------------
    def ellipse(self, cx, cz, rx, rz):
        return (np.sqrt(((self.x - cx) / rx) ** 2 + ((self.z - cz) / rz) ** 2) - 1.0) * min(rx, rz)

    def segment(self, a, b, half):
        ax, az = a
        bx, bz = b
        dx, dz = bx - ax, bz - az
        t = np.clip(((self.x - ax) * dx + (self.z - az) * dz) / (dx * dx + dz * dz), 0.0, 1.0)
        return np.hypot(self.x - (ax + t * dx), self.z - (az + t * dz)) - half

    def arc(self, cx, cz, radius, a0, a1, half):
        """A stroke along a circle from angle a0 to a1 (radians, counter-clockwise), round ends."""
        d = np.hypot(self.x - cx, self.z - cz)
        ang = np.arctan2(self.z - cz, self.x - cx)
        mid, span = (a0 + a1) / 2, (a1 - a0) / 2
        rel = np.abs(np.angle(np.exp(1j * (ang - mid))))
        body = np.where(rel <= span, np.abs(d - radius), np.inf)
        ends = [np.hypot(self.x - (cx + radius * math.cos(t)), self.z - (cz + radius * math.sin(t))) for t in (a0, a1)]
        return np.minimum(body, np.minimum(*ends)) - half

    def star(self, cx, cz, radius, inner=0.38):
        """A soft four-point sparkle."""
        dx, dz = np.abs(self.x - cx), np.abs(self.z - cz)
        # an astroid-ish star: |x|^p + |z|^p with p < 1
        p = 0.55
        return ((dx / radius) ** p + (dz / radius) ** p) ** (1 / p) * radius * inner - radius * inner

    # --- the shared ground ---------------------------------------------------
    def ground(self):
        a, b, cz = K.FACE_HALF_WIDTH, K.FACE_HALF_HEIGHT, K.FACE_CENTRE_Z
        fx, fz = self.x / a, (self.z - cz) / b
        oval = (np.abs(fx) ** K.FACE_ROUNDNESS + np.abs(fz) ** K.FACE_ROUNDNESS) ** (1 / K.FACE_ROUNDNESS) - 1.10
        self.img[:] = 1.0
        self.fill(oval * min(a, b), self.look["face"])
        for side in (-1, 1):
            self.fill(self.ellipse(side * K.CHEEK_X * a, cz + K.CHEEK_Y * b, 0.048, 0.027), self.look["cheek"], soft=0.022)


# =============================================================================
# Eyes
# =============================================================================


def eye_geometry():
    a, b = K.FACE_HALF_WIDTH, K.FACE_HALF_HEIGHT
    return K.EYE_X * a, K.FACE_CENTRE_Z + K.EYE_Y * b, K.EYE_W * a, K.EYE_H * b


def paint_eyes(c: Cell, name: str):
    look = c.look
    ex, ey, ew, eh = eye_geometry()
    ink, shine = look["eye"], look["eyeShine"]
    stroke = 0.0068

    for side in (-1, 1):
        cx = side * ex
        inner = -side  # towards the middle of the face

        def button(scale=1.0, lid=None, lid_slant=0.0, lower=None, shines=2, star=False):
            w, h = ew * scale, eh * scale
            sdf = c.ellipse(cx, ey, w, h)
            if lid is not None:
                # upper lid: keep below a line through (cx, lid), dropping towards the inner end by lid_slant
                line = c.z - (lid + (c.x - cx) * inner * -lid_slant)
                sdf = np.maximum(sdf, line)
            if lower is not None:
                # happy squint: the bottom pushed up by a circle under the eye
                rad = h * 1.25
                sdf = np.maximum(sdf, -(np.hypot(c.x - cx, c.z - (ey - h * lower)) - rad))
            c.fill(sdf, ink)
            if lid is not None:
                # the lid's edge, a little proud of the cut
                y0 = lid + (-w * 1.02) * inner * -lid_slant
                y1 = lid + (w * 1.02) * inner * -lid_slant
                c.fill(c.segment((cx - w * 1.02, y0), (cx + w * 1.02, y1), stroke * 0.9), ink)
            if shines:
                big = w * (0.36 if not star else 0.40)
                sx, sz = cx + side * w * 0.36, ey + h * 0.40
                if lid is not None:
                    sz = min(sz, lid - big * 1.25)
                if star:
                    c.fill(c.star(sx, sz, big * 1.9), shine)
                else:
                    c.fill(c.ellipse(sx, sz, big, big), shine)
                if shines > 1:
                    c.fill(c.ellipse(cx - side * w * 0.40, ey - h * 0.42, w * 0.17, w * 0.17), shine)

        def brow(angle, lift=1.32, length=1.65, half=0.0085):
            bx, bz = cx, ey + eh * lift
            hl = ew * length / 2
            # inner end lower: the brow falls towards the middle
            dx, dz = math.cos(angle) * hl, math.sin(angle) * hl
            c.fill(c.segment((bx + inner * dx, bz - dz), (bx - inner * dx, bz + dz), half), ink)

        if name == "open":
            button()
        elif name == "halfLid":
            button(lid=ey + eh * 0.16, shines=1)
        elif name == "shut":
            r = ew * 1.15
            c.fill(c.arc(cx, ey + r * 0.35, r, -math.pi + 0.75, -0.75, stroke), ink)
        elif name == "wide":
            button(scale=1.14)
        elif name == "happy":
            r = ew * 1.05
            c.fill(c.arc(cx, ey - r * 0.55, r, 0.55, math.pi - 0.55, stroke * 1.15), ink)
        elif name == "ouch":
            apex = (cx + inner * ew * 0.62, ey)
            for up in (1, -1):
                c.fill(c.segment(apex, (cx - inner * ew * 0.72, ey + up * eh * 0.62), stroke * 1.1), ink)
        elif name == "determined":
            # Keen, and still cheerful: bright eyes lifted a little from below (a
            # smiling squint) under a short brow arched up. Nothing slants, so
            # nothing reads as the frown of `cross` or `fierce`.
            button(lower=1.9, shines=1)
            r = ew * 1.15
            top = ey + eh * 1.40
            c.fill(c.arc(cx, top - r, r, math.pi / 2 - 0.62, math.pi / 2 + 0.62, 0.0072), ink)
        elif name == "fierce":
            button(lid=ey + eh * 0.38, lid_slant=0.55)
            brow(0.62, lift=1.18, half=0.0095)
        elif name == "dreamy":
            # Unmistakably happy: soft, wide upward arcs (closed, smiling eyes),
            # each with a little lash flick out and a sparkle floating above.
            r = ew * 1.12
            ccz = ey - r * 0.62
            c.fill(c.arc(cx, ccz, r, 0.62, math.pi - 0.62, stroke * 1.2), ink)
            out_end = (cx + side * r * math.cos(0.62), ccz + r * math.sin(0.62))
            c.fill(c.segment(out_end, (out_end[0] + side * 0.012, out_end[1] + 0.006), stroke * 0.7), ink)
            c.fill(c.star(cx + side * ew * 0.95, ey + eh * 0.95, ew * 0.42), look["eye"])
            c.fill(c.star(cx + side * ew * 0.95, ey + eh * 0.95, ew * 0.26), shine)
        elif name == "cross":
            button(scale=0.96, lid=ey + eh * 0.42, lid_slant=0.50, shines=1)
            brow(0.55, lift=1.12, length=1.75, half=0.0105)
        elif name == "crossShut":
            r = ew * 1.15
            c.fill(c.arc(cx, ey + r * 0.55, r, -math.pi + 0.95, -0.95, stroke), ink)
            brow(0.55, lift=1.12, length=1.75, half=0.0105)
        elif name == "sparkly":
            button(scale=1.18, star=True)
        elif name == "shy":
            r = ew * 1.0
            c.fill(c.arc(cx, ey + r * 0.25, r, -math.pi + 0.85, -0.85, stroke), ink)
            # three little blush strokes on each cheek
            a, b = K.FACE_HALF_WIDTH, K.FACE_HALF_HEIGHT
            hx, hz = side * K.CHEEK_X * a, K.FACE_CENTRE_Z + K.CHEEK_Y * b + 0.004
            for k in (-1, 0, 1):
                x0 = hx + k * 0.014
                c.fill(c.segment((x0 - 0.004, hz - 0.008), (x0 + 0.004, hz + 0.008), 0.0026), look["mouth"])
        else:
            raise ValueError(f"no eye frame {name!r}")


# =============================================================================
# Mouths
# =============================================================================


def paint_mouth(c: Cell, name: str):
    look = c.look
    ink, tongue = look["mouth"], look["tongue"]
    mz = K.FACE_CENTRE_Z + K.MOUTH_Y * K.FACE_HALF_HEIGHT
    stroke = 0.0062

    def d_shape(width, height, with_tongue):
        # flat-ish top, round bottom: the top edge smiles a little
        top = mz + height * 0.35
        hw = width / 2
        bowl = c.ellipse(0.0, top, hw, height)
        lid = (top + 0.18 * height * ((c.x / hw) ** 2)) - c.z  # >0 above the top edge
        sdf = np.maximum(bowl, -lid)
        c.fill(sdf, ink)
        if with_tongue:
            t = c.ellipse(0.0, top - height * 0.86, hw * 0.52, height * 0.42)
            c.fill(np.maximum(t, sdf), tongue)

    if name == "smile":
        r = 0.030
        c.fill(c.arc(0.0, mz + r * 0.55, r, -math.pi + 0.45, -0.45, stroke), ink)
    elif name == "smallSmile":
        r = 0.021
        c.fill(c.arc(0.0, mz + r * 0.6, r, -math.pi + 0.55, -0.55, stroke), ink)
    elif name == "wideGrin":
        r = 0.050
        c.fill(c.arc(0.0, mz + r * 0.62, r, -math.pi + 0.62, -0.62, stroke * 1.05), ink)
    elif name == "openGrin":
        d_shape(0.078, 0.042, True)
    elif name == "wideOpenGrin":
        d_shape(0.104, 0.034, False)
    elif name == "flat":
        c.fill(c.segment((-0.024, mz), (0.024, mz), stroke), ink)
    elif name == "smallO":
        c.fill(c.ellipse(0.0, mz, 0.0135, 0.0155), ink)
    elif name == "bigO":
        o = c.ellipse(0.0, mz, 0.025, 0.029)
        c.fill(o, ink)
        c.fill(np.maximum(c.ellipse(0.0, mz - 0.019, 0.015, 0.011), o), tongue)
    elif name == "pout":
        r = 0.020
        c.fill(c.arc(0.0, mz - r * 1.05, r, 0.62, math.pi - 0.62, stroke), ink)
    elif name == "teeth":
        hw, hh = 0.034, 0.013
        box = np.maximum(np.abs(c.x) - hw, np.abs(c.z - mz) - hh)
        rounded = box - 0.0
        c.fill(rounded - 0.004, ink)
        c.fill(rounded + 0.0015, look["eyeShine"])
        c.fill(c.segment((-hw, mz), (hw, mz), 0.0022), ink)
        for k in (-1, 0, 1):
            c.fill(c.segment((k * 0.017, mz - hh), (k * 0.017, mz + hh), 0.0018), ink)
    elif name == "hugeGrin":
        d_shape(0.118, 0.060, True)
    else:
        raise ValueError(f"no mouth frame {name!r}")


# =============================================================================


def paint_atlas(look: dict) -> np.ndarray:
    """The whole atlas, (H, W, 4) floats in sRGB 0..1, row 0 at the **bottom** (Blender's order)."""
    n = K.ATLAS_CELL
    atlas = np.ones((K.ATLAS_ROWS * n, K.ATLAS_COLS * n, 4))
    cell = Cell(look)

    def place(index, row_offset):
        col, row = index % K.ATLAS_COLS, row_offset + index // K.ATLAS_COLS
        r0 = (K.ATLAS_ROWS - 1 - row) * n
        atlas[r0:r0 + n, col * n:(col + 1) * n, :3] = cell.img

    for k, name in enumerate(K.EYE_FRAMES):
        cell.ground()
        paint_eyes(cell, name)
        place(k, 0)
    for k, name in enumerate(K.MOUTH_FRAMES):
        cell.ground()
        paint_mouth(cell, name)
        place(k, 2)
    # Unused eye cells stay plain ground; the white cell is white.
    used = len(K.EYE_FRAMES)
    for k in range(used, K.ATLAS_COLS * 2):
        cell.ground()
        place(k, 0)
    for k in range(len(K.MOUTH_FRAMES), K.ATLAS_COLS * 2):
        cell.ground()
        if k == K.WHITE_FRAME:
            cell.img[:] = 1.0
        place(k, 2)
    assert len(K.EYE_FRAMES) <= K.ATLAS_COLS * 2 and len(K.MOUTH_FRAMES) < K.WHITE_FRAME + 1
    return atlas
