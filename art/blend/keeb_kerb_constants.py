"""Keeb-Kerb's shared numbers — **the one owner** for every Keeb-Kerb script.

``keeb_kerb_build.py`` builds from these, ``keeb_kerb_render.py`` frames and
paints from these, and the export checks against these. No other script types
a Keeb-Kerb number (CLAUDE.md, "Every script reads shared constants from one
owner": the bridge's render script hand-copied its numbers and drifted).

Conventions (ART_DIRECTION §7, ``blendkit``):

* 1 Blender unit = 1 metre; the base form stands **1.0 m** tall, sole to the tip
  of the sprout. The game scales the root, never the geometry.
* Origin at the floor, midway between the boots.
* **Blender −Y is the game's +Z** (forward). Everything faces −Y here.

**Colours are not here.** The game owns them (``src/minigames/keebKerb/look.ts``,
``KEEB_KERB_LOOK``). The ``.glb`` carries a *slot key* per vertex, never a
colour, and whoever draws it (the game, or the review render) paints each slot
from ``look.ts``. :func:`look_colours` reads that file for the render.
"""

import os
import re
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))

# =============================================================================
# Slots: what each vertex is, so the game can paint it
# =============================================================================
#
# COLOR_0 on every exported mesh carries one of these keys, exactly. The game
# reads the key back (nearest key wins), and paints the slot from look.ts, or
# from a copy power's palette. Keys are chosen far apart in RGB so a sRGB/linear
# round trip or 8-bit quantisation cannot confuse two of them, and so a stock
# glTF viewer still shows something recognisable.
#
# name -> (key RGB 0..1, the look.ts field the base form paints it with)
SLOTS = {
    "checkA": ((1.0, 1.0, 0.0), "checkA"),      # butter-yellow squares, and the arms
    "checkB": ((1.0, 0.0, 1.0), "checkB"),      # bubblegum-pink squares
    "face": ((1.0, 1.0, 1.0), None),            # white: the face texture shows unmultiplied
    "ear": ((1.0, 0.0, 0.0), "bodyShade"),      # ear outsides
    "earInner": ((1.0, 0.5, 0.0), "earInner"),  # ear insides
    "boot": ((0.0, 1.0, 0.5), "boot"),
    "cuff": ((0.0, 0.5, 1.0), "bootCuff"),
    "stem": ((0.0, 0.5, 0.0), "sproutStem"),
    "leaf": ((0.5, 1.0, 0.0), "sproutLeaf"),
    "paw": ((0.5, 0.5, 1.0), "face"),           # the mitten tips, cream like the face
    # A copy power's own things — what it holds, and its extras. Painted from
    # the power's palette (FORM_ACCENTS below proposes house-palette names).
    "accentA": ((0.0, 0.0, 1.0), None),
    "accentB": ((0.0, 1.0, 1.0), None),
    "accentC": ((0.5, 0.0, 1.0), None),
    "film": ((0.0, 0.0, 0.0), None),            # see-through: a bubble's skin
}

# (WHITE_UV, where every non-face surface points, is set with the atlas below.)

# =============================================================================
# Levels of detail
# =============================================================================
#
# Segments per check square around the body and per check row. The check
# boundaries are edge loops at every multiple of these, so the checks stay
# crisp at any level.
LOD = {
    "hero": {"per_check": 8, "ring": 18, "ear_stations": 28, "arm_stations": 16, "boot_ring": 24, "boot_rows": 14},
    "low": {"per_check": 3, "ring": 8, "ear_stations": 12, "arm_stations": 7, "boot_ring": 12, "boot_rows": 7},
}

# =============================================================================
# The body: one soft pear, sat down on its boots
# =============================================================================

CHECKS_AROUND = 8          # even, so the pattern meets itself (look.ts shape.checksAround)
CHECK_ROWS = 4             # top to bottom: squares come out square at the middle

BODY_BOTTOM = 0.088        # the body sits down over the tops of its boots
BODY_HEIGHT = 0.72
# Half-profile of the body, (radius, height above BODY_BOTTOM), bottom pole to
# top pole. Widest a third of the way up — a pear, sat down soft — and a
# rounder, narrower dome on top.
BODY_PROFILE = [
    (0.000, 0.000),
    (0.215, 0.008),
    (0.335, 0.045),
    (0.400, 0.125),
    (0.418, 0.235),
    (0.404, 0.350),
    (0.362, 0.462),
    (0.292, 0.562),
    (0.182, 0.652),
    (0.000, 0.720),
]
BODY_DEPTH = 0.90          # front-to-back over side-to-side
BELLY = 0.030              # extra forward bulge low on the front
BELLY_HEIGHT = 0.20        # ...centred this high above BODY_BOTTOM
CHEEK = 0.022              # soft bulges either side of the mouth
CHEEK_HEIGHT = 0.235
CHEEK_AZIMUTH = 0.62       # radians either side of straight ahead

# The face: an oval window cut into the body's topology (an edge loop), so
# the cream face and its features are painted into the body's own UV space.
# Measured in the front view (x across, z up), metres.
FACE_CENTRE_Z = BODY_BOTTOM + 0.330
FACE_HALF_WIDTH = 0.225
FACE_HALF_HEIGHT = 0.160
FACE_ROUNDNESS = 2.3       # superellipse exponent: 2 is an ellipse, higher is squarer

# The face is two islands, each its own primitive, so the game picks the eyes
# and the mouth independently. They are split by a smooth curve that dips
# between the eyes and runs above the mouth:  z = MOUTH_SPLIT_Z - MOUTH_SPLIT_BEND·x²
# (relative to FACE_CENTRE_Z). Below it is the mouth island; the rest of the
# oval is the eyes island (eyes, brows, blush).
MOUTH_SPLIT_Z = -0.008
MOUTH_SPLIT_BEND = 2.85

# The face atlas: one texture, ATLAS_COLS × ATLAS_ROWS square cells of
# ATLAS_CELL pixels. Rows 0..1 (from the top) are eye frames, rows 2..3 mouth
# frames; frame k of a kind is at column k % ATLAS_COLS, row k // ATLAS_COLS
# of that kind. Every cell maps the same square of the face, FACE_ATLAS_HALF
# either side of the face's centre, so both islands' UVs point at frame 0 and
# a frame is a whole-cell UV offset.
ATLAS_COLS = 8
ATLAS_ROWS = 4
ATLAS_CELL = 256
FACE_ATLAS_HALF = 0.243
EYE_FRAMES = (
    "open",         # calm, curious: round buttons, two shines each
    "halfLid",      # dreamy: lids half down, the shine still showing
    "shut",         # a blink, asleep: closed, no shine
    "wide",         # surprised, inhaling: bigger, two shines
    "happy",        # happy arcs ^ ^
    "ouch",         # > <
    "determined",   # keen: a smiling squint under short arched brows (never a frown)
    "fierce",       # lids cut on a slant, steep brows
    "dreamy",       # Bubble: soft closed smiling arcs with a sparkle
    "cross",        # Spark: narrowed under V brows (cross, never scary)
    "crossShut",    # Spark's blink: shut, the V brows kept
    "sparkly",      # Boing: wide, with a star in each
    "shy",          # Leaf: closed gentle curves, blush lines
)
MOUTH_FRAMES = (
    "smile",        # calm
    "smallSmile",   # determined
    "wideGrin",     # a wide closed smile
    "openGrin",     # open, with the tongue
    "wideOpenGrin", # open and wide, no tongue (fierce)
    "flat",         # full cheeks
    "smallO",       # puffy, ouch, Bubble's little "o"
    "bigO",         # the inhale: the inhale shape key stretches it
    "pout",         # Spark: a cross little frown
    "teeth",        # gritted teeth
    "hugeGrin",     # Boing: huge, open, tongue
)
WHITE_FRAME = ATLAS_COLS * 2 - 1   # the last mouth cell is left white
# Every non-face surface points its UVs at the white cell's middle (Blender UV,
# v up), so a material that does sample the atlas leaves its slot colour alone.
WHITE_UV = ((WHITE_FRAME % ATLAS_COLS + 0.5) / ATLAS_COLS, (ATLAS_ROWS - 1 - (2 + WHITE_FRAME // ATLAS_COLS) + 0.5) / ATLAS_ROWS)

# Shape keys on every body mesh (zero on every ear mesh, so all skinned meshes
# carry the same morph set).
CHEEK_PUFF = 0.030         # metres the cheeks swell, along the surface normal
CHEEK_PUFF_RADIUS = 0.062
INHALE_STRETCH = 1.70      # the mouth's middle grows this much…
INHALE_RADIUS = (0.075, 0.060)   # …fading out over this ellipse (x, z) round the mouth
INHALE_PUSH = 0.010        # and pushes forward, metres

# Features on the face, in face-oval units (-1..1 across, -1..1 up).
EYE_X = 0.47
EYE_Y = 0.20
EYE_W = 0.215              # half-width, face units  (eye ≈ 0.19 of the face: ART §3 wants ≥ 0.10)
EYE_H = 0.325              # half-height: a little taller than wide, a round button
CHEEK_X = 0.74
CHEEK_Y = -0.30
MOUTH_Y = -0.30

# =============================================================================
# Ears: long lop ears that grow from the top of the head
# =============================================================================
#
# The spine of the right ear, in its own plane: (out, up) metres from its root.
# It rises off the head, arches over and hangs down the side, and the tip
# curls out. The left ear is the mirror image.
EAR_ROOT_HEIGHT = 0.655    # above BODY_BOTTOM: high on the head, off the crown
EAR_ROOT_AZIMUTH = 1.15    # radians from straight ahead: forward of the side, so they frame the face
EAR_ROOT_SINK = 0.025      # the root starts this far inside the head
EAR_SPINE = [
    (0.000, 0.000),
    (0.065, -0.004),
    (0.135, -0.016),
    (0.205, -0.046),
    (0.274, -0.100),
    (0.320, -0.172),
    (0.345, -0.240),
    (0.382, -0.290),
    (0.432, -0.300),
]
# The game hinges each ear at its root about the forward axis, 0 (as built) to
# EAR_HINGE_MAX raised. The first stretch of the spine rises only a little, so
# that fully raised it still passes over the crown instead of into it; the
# build proves the clearance on every run.
EAR_HINGE_MAX = 2.4
EAR_CLEARANCE = 0.010      # metres the raised ear must stay off the head
# ... asked of every ear vertex further than this from the hinge pivot. Nearer
# is the ear's own root, buried in the head on purpose (EAR_ROOT_SINK deep).
EAR_CLEARANCE_FROM = EAR_ROOT_SINK + 0.095
# (s along the spine 0..1, full width, thickness, bow, twist°). The last share
# of the length (EAR_TIP_ROUND) is then rounded off to a soft tip. Narrow at
# the root, a broad leaf through the middle, cupped (bow) so the pale inside
# is a dish, and turned (twist) so that dish faces forward as it hangs.
EAR_SECTIONS = [
    (0.00, 0.075, 0.050, 0.000, 0.0),
    (0.15, 0.130, 0.046, 0.014, 0.0),
    (0.40, 0.215, 0.042, 0.032, 34.0),
    (0.62, 0.240, 0.038, 0.036, 58.0),
    (0.80, 0.220, 0.035, 0.032, 64.0),
    (1.00, 0.175, 0.032, 0.024, 68.0),
]
EAR_TIP_ROUND = 0.16       # the last share of the length rounds off to the tip
EAR_INNER_FROM = 0.16      # the pale inside runs from here along the ear…
EAR_INNER_TO = 0.90        # …to here
EAR_INNER_RIM = 0.72       # …and across this share of the width (the rest is a pink rim)

# =============================================================================
# Arms: small, soft, stubby mittens
# =============================================================================
ARM_ROOT_HEIGHT = 0.250
ARM_ROOT_AZIMUTH = 1.22
ARM_ROOT_SINK = 0.050
# (out, down, forward) metres from the shoulder
ARM_SPINE = [
    (0.000, 0.000, 0.000),
    (0.060, 0.012, 0.006),
    (0.115, 0.040, 0.018),
    (0.160, 0.080, 0.036),
    (0.185, 0.118, 0.052),
]
# (s, radius across, radius through); the last ARM_TIP_ROUND rounds off.
ARM_SECTIONS = [
    (0.00, 0.072, 0.072),
    (0.30, 0.062, 0.060),
    (0.58, 0.054, 0.050),
    (0.80, 0.066, 0.056),
    (1.00, 0.066, 0.056),
]
ARM_TIP_ROUND = 0.26
ARM_PAW_FROM = 0.70        # the mitten tip, cream, from here to the end

# =============================================================================
# Boots: mint, with a rolled cream cuff
# =============================================================================
BOOT_X = 0.165             # each boot's centre, either side of the origin
BOOT_Y = -0.020            # a touch forward of the origin (Blender −Y is forward)
# (height, toe reach forward, heel reach back, half-width). Bottom pole to top.
BOOT_PROFILE = [
    (0.000, 0.000, 0.000, 0.000),
    (0.004, 0.150, 0.085, 0.085),
    (0.022, 0.185, 0.100, 0.103),
    (0.055, 0.190, 0.105, 0.108),
    (0.068, 0.135, 0.100, 0.100),
    (0.080, 0.104, 0.104, 0.106),   # the cuff rolls out…
    (0.104, 0.100, 0.104, 0.106),
    (0.128, 0.084, 0.090, 0.090),   # …and back in, under the body
    (0.150, 0.000, 0.000, 0.000),
]
BOOT_TOE_LIFT = 0.018      # the toe turns up a little
BOOT_CUFF_FROM = 0.070     # cream above this height: the band that shows under the body

# =============================================================================
# The sprout on top: a curved stem and two unequal leaves
# =============================================================================
SPROUT_ROOT_SINK = 0.020
SPROUT_STEM = [(0.000, 0.000), (0.006, 0.050), (0.018, 0.100), (0.032, 0.135)]   # (out along +X, up)
SPROUT_STEM_RADIUS = (0.020, 0.014)
# One big leaf, one small — the head's asymmetric feature (ART_DIRECTION §4).
# (length, width, lift°, yaw°, droop, roll°): roll turns the leaf's face forward
SPROUT_LEAVES = [
    (0.155, 0.094, 30.0, 12.0, 0.030, 38.0),
    (0.120, 0.076, 38.0, 192.0, 0.022, 38.0),
]
# A leaf's outline along its length: (s, share of its width). Pointed at both ends.
LEAF_OUTLINE = [(0.00, 0.10), (0.12, 0.55), (0.38, 1.00), (0.66, 0.88), (0.88, 0.48), (1.00, 0.00)]
LEAF_THICKNESS = 0.014
LEAF_FOLD = 0.012          # the midrib crease: the leaf is a shallow V

# =============================================================================
# Copy-ability forms: Keeb-Kerb remodelled, not a hat
# =============================================================================
#
# Each form keeps the body, face and arms, and swaps parts at the same pivots:
# ears (always), and per form the sprout, the boots and a held item. Items are
# authored at rest in the **right hand** (`keebKerb-hand-R`, −X).

FORMS = ("bubble", "spark", "leaf", "boing")

# Every form's ears follow the plain ears' spine (EAR_SPINE) from the same
# hinge, at the same length, so they ride the same bone chain; only the shape
# round the spine changes. Bubble keeps the plain ears.

# -- Bubble: a bubble wand ----------------------------------------------------
BUBBLE_WAND_STICK = 0.240   # the stick, from the grip up to the ring
BUBBLE_WAND_STICK_RADIUS = 0.016
BUBBLE_WAND_RING = 0.115    # ring radius
BUBBLE_WAND_RING_TUBE = 0.024

# -- Spark: chunky lightning-bolt ears ----------------------------------------
# The bolt's outline unrolled along the spine: (share of the ear's length,
# metres across), counter-clockwise; then it is bent onto the spine.
SPARK_EAR_OUTLINE = [
    (0.00, -0.015), (0.00, 0.085), (0.40, 0.025), (0.40, 0.090),
    (1.00, -0.075), (0.55, -0.025), (0.55, -0.090), (0.36, -0.012),
]
SPARK_EAR_THICKNESS = 0.060
SPARK_EAR_BEVEL = 0.020
# A storm cloud on a stick, with a little bolt under it.
SPARK_STICK = 0.200
SPARK_CLOUD_BLOBS = [       # (out, up, forward, radius) about the stick top
    (0.000, 0.060, 0.000, 0.110),
    (-0.110, 0.015, 0.015, 0.085),
    (0.115, 0.012, 0.008, 0.088),
    (0.045, 0.110, -0.015, 0.076),
    (-0.060, 0.095, 0.020, 0.070),
]
SPARK_BOLT_OUTLINE = [(0.045, 0.000), (-0.060, -0.105), (0.000, -0.105), (-0.045, -0.225), (0.075, -0.083), (0.018, -0.083), (0.060, 0.000)]

# -- Leaf: leaf ears (wings when raised); a flower on the sprout; a watering can
LEAF_EAR_WIDTH = 0.250
# The leaf ear's width along its length: a narrow stalk over the arch (so a
# raised or resting ear never meets the head), then the blade where it hangs.
LEAF_EAR_OUTLINE = [(0.00, 0.20), (0.30, 0.20), (0.46, 0.72), (0.64, 1.00), (0.84, 0.78), (1.00, 0.00)]
LEAF_EAR_STAND_OFF = 0.45   # the blade's midrib sits this share of its half-width outboard of the spine
LEAF_EAR_THICKNESS = 0.032
LEAF_EAR_FOLD = 0.022
LEAF_EAR_RIB = 0.20         # |cos φ| under this is the pale midrib
LEAF_FLOWER_PETALS = 5
LEAF_FLOWER_PETAL = (0.075, 0.055)   # length, width
LEAF_FLOWER_TILT = 40.0     # degrees the flower's face tips towards the front
LEAF_FLOWER_CENTRE = 0.032
LEAF_CAN_RADIUS = 0.100
LEAF_CAN_HEIGHT = 0.150
LEAF_CAN_SPOUT = 0.200

# -- Boing: coiled-spring ears with a pom; springs under the boots; a ball ----
BOING_EAR_TURNS = 5.5
BOING_EAR_COIL_RADIUS = 0.052
BOING_EAR_WIRE = 0.019
BOING_EAR_POM = 0.062
BOING_EAR_COIL_OUT = 0.026  # where it hangs, the coil stands this far off the spine, away from the head
BOING_EAR_GROW = (0.28, 0.50)  # the coil stays tight over the arch and winds out to full here, so it never meets the head
BOING_SPRING_HEIGHT = 0.090 # rest height of the coil under each boot: origin at its top (the sole), hanging down
BOING_SPRING_TURNS = 3.0
BOING_SPRING_RADIUS = 0.062
BOING_SPRING_WIRE = 0.016
BOING_BALL = 0.125

# Proposed colours for each power's own things, as names in the house palette
# (src/core/palette.ts). The base slots (checks, ears, boots) are the game's
# outfits.ts palettes; these fill the accents.
FORM_ACCENTS = {
    "bubble": {"accentA": "fairyPink", "accentB": "blossomWhite", "accentC": "fairyPink", "film": "bubbleSkin"},
    "spark": {"accentA": "stoneGreyLight", "accentB": "flowerYellow", "accentC": "woodLight", "film": "bubbleSkin"},
    "leaf": {"accentA": "fairyBlue", "accentB": "markerLemon", "accentC": "blossomPink", "film": "bubbleSkin"},
    "boing": {"accentA": "ballPitA", "accentB": "markerLemon", "accentC": "stoneGreyLight", "film": "bubbleSkin"},
}

# =============================================================================
# Personas: each form's attitude, held by its face and its rest pose
# =============================================================================
#
# Jim, 2 December: "boing should be excitable, spark angry etc, their pose and
# face should represent this". The game holds these as each form's rest and
# animates on top of them. Angles in radians, in the character's own terms:
#
# * nod: the body about its middle, positive leans forward (figure.ts `nod`).
# * tilt: the body about its middle round the forward axis, positive tips the
#   top towards her right (−X).
# * stretch: height scale from the feet (width goes 1/sqrt, so volume holds).
# * lift: metres off the ground (Bubble floats, Boing is mid-bounce); boots too.
#   Boing also stands on her springs, which add their own height on top.
# * ears (L, R): (raise, back). raise is the hinge, about the forward axis,
#   positive lifts the ear out and up; back sweeps it backwards about the side axis.
# * arms (L, R): (raise, forward). raise about the forward axis lifts the paw
#   out and up; forward then swings it forwards about the vertical.
# * item: (pitch, roll) of the held item against the body's upright, radians:
#   pitch tips its top backwards, roll towards her right.
# * expression: the face, a key of EXPRESSIONS below (frame names and shape key weights).


def _face(eyes, mouth, cheekPuff=0.0, inhale=0.0, blink="shut"):
    return dict(eyes=eyes, mouth=mouth, cheekPuff=cheekPuff, inhale=inhale, blink=blink)


# Every face, by figure.ts's expression names (`KeebKerbExpression`), plus
# `inhaling`. The one owner: each persona below names its own, and the export
# writes this table to src/art/assets/keebKerbPersonas.json for the game.
# blink: the eye frame a blink shows. A face whose eyes are already closed
# keeps them, and Spark's cross face blinks with its V brows kept.
EXPRESSIONS = {
    "calm": _face("open", "smile"),
    "cheerful": _face("open", "openGrin"),            # the base look's rest
    "happy": _face("happy", "openGrin", blink="happy"),
    "determined": _face("determined", "smallSmile"),
    "surprised": _face("wide", "smallO"),
    "full": _face("open", "flat", cheekPuff=1.0),
    "ouch": _face("ouch", "smallO", blink="ouch"),
    "puffy": _face("open", "smallO", cheekPuff=0.75),
    "fierce": _face("fierce", "wideOpenGrin"),
    "cross": _face("cross", "pout", cheekPuff=0.75, blink="crossShut"),   # Spark
    "dreamy": _face("dreamy", "smile", cheekPuff=0.20, blink="dreamy"),   # Bubble
    "shy": _face("shy", "smallSmile", blink="shy"),                       # Leaf
    "gleeful": _face("sparkly", "hugeGrin"),                              # Boing
    "inhaling": _face("wide", "bigO", inhale=1.0),
}

PERSONAS = {
    "base": dict(expression="cheerful",
                 nod=0.0, tilt=0.07, stretch=1.0, lift=0.0,
                 ears=((0.18, 0.0), (0.12, 0.0)), arms=((0.30, 0.15), (0.30, 0.15)), item=(0.0, 0.0)),
    "bubble": dict(expression="dreamy",
                   nod=-0.17, tilt=-0.08, stretch=1.0, lift=0.07,
                   ears=((0.62, 0.30), (0.40, 0.38)), arms=((0.35, 0.10), (2.05, 0.45)), item=(0.25, 0.15)),
    "spark": dict(expression="cross",
                  nod=0.20, tilt=0.0, stretch=0.95, lift=0.0,
                  ears=((2.30, 0.22), (2.30, 0.22)), arms=((-0.10, -0.30), (1.95, -0.60)), item=(0.50, 0.0)),
    "leaf": dict(expression="shy",
                 nod=0.10, tilt=0.17, stretch=1.0, lift=0.0,
                 ears=((1.15, 0.12), (1.15, 0.12)), arms=((0.55, 1.20), (0.55, 1.20)), item=(0.0, 0.0)),
    "boing": dict(expression="gleeful",
                  nod=-0.10, tilt=-0.06, stretch=1.12, lift=0.10,
                  ears=((2.20, 0.10), (1.95, 0.0)), arms=((1.70, 0.30), (1.85, 0.30)), item=(0.0, 0.0)),
}
# Each persona wears its expression's face (eyes, mouth, cheekPuff, inhale, blink).
for _p in PERSONAS.values():
    _p.update(EXPRESSIONS[_p["expression"]])
for _name, _f in EXPRESSIONS.items():
    assert _f["eyes"] in EYE_FRAMES and _f["blink"] in EYE_FRAMES, f"expression {_name}: unknown eye frame"
    assert _f["mouth"] in MOUTH_FRAMES, f"expression {_name}: unknown mouth frame"

# Outline thickness for the review render, metres (ART_DIRECTION §2: scale with the object).
OUTLINE = 0.016


# =============================================================================
# Colours, read from the game (for the review render only)
# =============================================================================

LOOK_PATH = "src/minigames/keebKerb/look.ts"
LOOK_BRANCH = "origin/feat/keeb-kerb-791"


def look_source() -> tuple[str, str]:
    """``look.ts``'s text, and where it came from.

    The worktree's own copy if it has one; until #791 merges it lives only on
    the game branch, so fall back to that branch's copy through git, which is
    still the one owner rather than a second definition typed here.
    """
    path = os.path.join(REPO, LOOK_PATH)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as handle:
            return handle.read(), LOOK_PATH
    text = subprocess.run(
        ["git", "-C", REPO, "show", f"{LOOK_BRANCH}:{LOOK_PATH}"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return text, f"{LOOK_BRANCH}:{LOOK_PATH}"


def look_colours() -> tuple[dict[str, int], str]:
    """Every top-level ``name: 0xRRGGBB`` field of ``KEEB_KERB_LOOK``."""
    text, source = look_source()
    found = dict(re.findall(r"^  (\w+): 0x([0-9a-fA-F]{6}),", text, flags=re.MULTILINE))
    assert found, f"no colours found in {source}"
    return {name: int(value, 16) for name, value in found.items()}, source


def ink_tint(colour: int, ink: int, amount: float = 0.62) -> int:
    """``inkTint`` from ``src/art/style/materials.ts``: lerp to ink, then ×0.86 (sRGB bytes)."""
    out = 0
    for shift in (16, 8, 0):
        a = (colour >> shift) & 0xFF
        b = (ink >> shift) & 0xFF
        value = round((a + (b - a) * amount) * 0.86)
        out |= max(0, min(255, value)) << shift
    return out
