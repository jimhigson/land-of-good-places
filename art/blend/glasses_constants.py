"""Every shape number of her glasses — the one owner.

``glasses_build.py`` builds from these and ``glasses_render.py`` lights and
paints from them; neither types a number of its own.

## Frame and units

Everything is in **the glasses anchor's frame**, in metres: the kid's
``glassesAnchor`` (``src/art/models/kid.ts``) — her crown's frame moved to the
midpoint of her painted eyes. Game axes: +x her own left (the camera's right),
y up, z forward (she faces +Z). The game hangs the pair on that anchor with no
offset and no scale.

## The head is measured, not typed

The skull, the eyes and the ears come from ``glasses_fit.json``, which
``pnpm run export:glasses-fit`` measures off a built kid. ``check:glasses-fit``
fails if the file and the kid ever disagree, so a retuned face or head scale
cannot leave the glasses fitted to a head that is gone. The palettes the render
script paints with come from the same file, from the game's own swatches.

## What a pair is made of

Each kind is two nodes the game paints: ``<kind>.frame`` — the two rims, the
bridge over her nose, two hinged end pieces and the arms that run back along
her head and hook over her ears — and ``<kind>.lens``, both lenses as one
see-through surface whose edge is buried in the middle of the rim. Each lens
faces straight out of the eye it covers, so the front wraps round her face the
way real glasses do rather than standing off it like a visor.
"""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from blendkit import ts_const  # noqa: E402

with open(os.path.join(HERE, "glasses_fit.json"), encoding="utf-8") as _handle:
    FIT = json.load(_handle)

KINDS = ("sunglasses", "star", "heart")

# =============================================================================
# The head (measured — see the module docstring)
# =============================================================================

SKULL_CENTRE = tuple(FIT["skull"]["centre"])
SKULL_RADII = tuple(FIT["skull"]["radii"])
EYE_CENTRES = [tuple(c) for c in FIT["eyes"]["centres"]]
EYE_OUTLINES = [[tuple(p) for p in outline] for outline in FIT["eyes"]["outlines"]]
EARS = [(tuple(e["min"]), tuple(e["max"])) for e in FIT["ears"]]
# From her face up to the game's camera, when she faces it: the camera's pitch
# less her head's own tilt back.
GAME_VIEW = tuple(FIT["gameView"])

# =============================================================================
# Where the front sits
# =============================================================================

# How far in front of the eye the lens plane stands, along the eye's own
# outward normal. Close enough to read as worn, far enough that the rim's back
# never meets the skin round the lens (the build measures the gap).
STANDOFF = 0.05

# How much of each eye's own sideways turn the lens takes. 1 would face each
# lens straight out of its eye; less flattens the front, which reads as one
# pair of glasses rather than two goggles.
WRAP = 0.78

# The rim's cross-section: how wide it is across the face (``width``) and how
# deep front to back (``depth``), in metres. Chunky, so a frame reads from the
# game camera; rounded (``squareness`` is the section's superellipse power).
SECTION_SIDES = 12
SECTION_SQUARENESS = 3.2

# Samples round each rim. The lens shares them, so its edge meets the rim's
# middle all the way round.
RIM_SAMPLES = 72

# The lens: rings from its middle to its edge, and how far its middle bulges
# forward of its edge (a real lens is gently domed — a flat one reads as film).
LENS_RINGS = 4
LENS_DOME = 0.012

# =============================================================================
# Each kind's shape (2-D, in the lens plane: u out towards her ear, v up)
# =============================================================================
#
# ``centre``: the lens's centre in the plane, from the eye's (a star has more
# room above its middle than below, so it sits a little low).
# ``rim``: (width, depth), or for sunglasses the width at the top (the brow
# bar) and at the bottom.

SUNGLASSES = {
    # Wayfarer-ish: a flat brow, the outer top corner a little higher than the
    # inner, tapering to a rounded bottom.
    "half_width": 0.172,
    "half_height": 0.148,
    "taper": 0.22,  # how much narrower the bottom is than the top, as a fraction
    "lift": 0.034,  # how much higher the outer top corner sits than the inner
    "square_top": 4.0,  # superellipse power of the lens shape, top half
    "square_bottom": 2.6,  # … and bottom half, rounder
    "centre": (0.004, 0.014),
    "rim_top": 0.062,
    "rim_bottom": 0.038,
    "depth": 0.044,
    # Where on the rim the hinge is: the angle round the lens outline from
    # dead outboard, upwards (0 is level with the lens's middle). Low enough
    # that the arm starts under every hairline, ponytails' caps included.
    "hinge_up": 0.35,
}

STAR = {
    "points": 5,
    "outer": 0.232,  # centre to tip, before the tips are rounded off
    "inner": 0.152,  # centre to the notch between two tips
    # Corner radii: a tip rounded like a toy's, a notch rounded so the rim's
    # outer edge has room to turn it (it must be over half the rim's width).
    "tip_radius": 0.045,
    "notch_radius": 0.034,
    "centre": (0.0, 0.006),
    "rim": 0.04,
    "depth": 0.04,
    "hinge_up": 0.35,
}

HEART = {
    "half_width": 0.215,
    "height": 0.39,  # from the bottom point to the top of the lobes
    "cleft": 0.06,  # how far the dip between the lobes comes down
    # Corner radii: the bottom point, and the dip (over half the rim's width).
    "point_radius": 0.05,
    "cleft_radius": 0.03,
    # Where the lens's middle sits, as a fraction of the height up from the
    # bottom point — a heart's widest part is high, so its middle is too.
    "middle": 0.56,
    "centre": (0.0, 0.02),
    "rim": 0.042,
    "depth": 0.04,
    # A heart is widest high up, so its hinge comes from lower on the rim.
    "hinge_up": 0.05,
}

# =============================================================================
# Bridge, end pieces and arms
# =============================================================================

BRIDGE = {
    # Section of the bar over her nose: (height, depth).
    "section": (0.034, 0.034),
    # How far above the eyes' line the bar's middle arches.
    "arch": 0.03,
    "samples": 16,
}

# The arm (temple): a blade taller than it is thick, like a real one.
ARM = {
    "section": (0.034, 0.02),  # (height, thickness)
    # How far its middle stands off the skull: close enough that every hair
    # style's shell covers it, which is what keeps it from poking through.
    "standoff": 0.028,
    # Where it rests on the ear, above the ear's own top, and how far behind
    # the ear's back it hooks down.
    "over_ear": 0.026,
    "hook_back": 0.03,
    "hook_drop": 0.1,
    "samples": 28,
}

# The end piece: a short chunky block from the rim's outer edge back to the
# hinge, where the arm starts.
END_PIECE = {"length": 0.07, "section": (0.05, 0.03), "samples": 8}

SECTION_SIDES_ARM = 8

# The most triangles the whole file may have — three pairs. Glasses are a few
# centimetres on screen; this keeps the lazy chunk small.
TRIANGLE_BUDGET = 24000

# The least clearance, in metres, between anything of the pair and the skin.
SKIN_CLEARANCE = 0.006

# The frame's ink line, as the game draws it (``glasses.ts``): it eats into the
# lens's opening, so the eye has to clear it too.
FRAME_INK = ts_const("src/art/models/glasses.ts", "GLASSES_FRAME_INK")

# How much clear glass a lens edge must leave round a painted eye, beyond the
# ink line round the rim.
EYE_MARGIN = FRAME_INK + 0.006

# =============================================================================
# Renders (glasses_render.py)
# =============================================================================

FRAME_COLOURS = FIT["frameColours"]
LENS_COLOURS = FIT["lensColours"]
DEFAULTS = FIT["defaults"]

# Three colour combinations per kind: its own (the game's default for it), and
# two more.
RENDER_EXTRA_COMBOS = {
    "sunglasses": [("midnight", "clear"), ("mint", "amber")],
    "star": [("lilac", "rose"), ("sky", "mint")],
    "heart": [("cherry", "lilac"), ("sunshine", "sky")],
}
RENDER_COMBOS = {
    kind: [(DEFAULTS[kind]["frame"], DEFAULTS[kind]["lens"])] + RENDER_EXTRA_COMBOS[kind] for kind in KINDS
}
