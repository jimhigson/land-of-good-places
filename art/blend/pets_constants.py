"""Every shape number of the pets' authored meshes — the one owner.

``pets_build.py`` builds from these and ``pets_render.py`` (and any later
script) reads them; nothing is typed twice. The game owns nothing here except
the face canvas's guard band (``FACE_FILL_INSET``), which is read from
``faces.ts`` so the face window this file unwraps matches the canvas the game
paints into.

## Units and axes

All figures are in the pet's **own metres, before the sizer** — the units the
old primitive pets were written in (`src/art/models/pets.ts` before the
remodel). The game then scales each built pet to ``PET_RENDER_HEIGHT`` by
measuring it (`sizeToStandard`), so these numbers set *proportions*, and the
remodel kept the old ones: a critter's torso is the old 0.16 m ball's size, its
head the old 0.155 m skull's.

Written in **game axes** — x right, y up, z forward (the pet faces +Z). The
build converts to Blender's (x, −z, y) in one place (``pets_build.g2b``).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import ts_const  # noqa: E402

# The face canvas's plain guard band: the face is painted inset by this on every
# side, and everything outside the window clamps to it (faces.ts).
FACE_FILL_INSET = ts_const("src/art/style/faces.ts", "FACE_FILL_INSET")

# =============================================================================
# The critter body — bunny, kitten and mouse share it
# =============================================================================
#
# One body and one head for all three, so one set of clothes fits all three.
# They differ in ears, tail and colour.

# Metaball resolution for the fused body, in metres. Fine enough that the belly
# boundary snaps to a smooth curve; coarse enough for the boot chunk.
CRITTER_BODY_RESOLUTION = 0.0085
# …then collapsed to about this many triangles (the boot chunk carries it).
CRITTER_BODY_TRIANGLES = 1800

# Each lobe of the body: (name, centre, semi-axes, yaw, stiffness). Centre and
# semi-axes are the **surface** the lobe would have on its own; the build turns
# them into Blender's metaball radius. Stiffer lobes keep their own shape and
# blend in a tighter crease — the paws want that, the tummy does not.
CRITTER_BODY_LOBES = [
    # The tummy — the old 0.16 m ball, squashed (1, 0.86, 1.02): still the
    # body's whole shape, widest at its middle, so she reads as a round toy.
    ("torso", (0.0, 0.148, 0.0), (0.158, 0.140, 0.155), 0.0, 2.0),
    # Two little arms, held at the sides of the tummy.
    ("arm.L", (-0.112, 0.104, 0.088), (0.040, 0.050, 0.044), 0.0, 3.0),
    ("arm.R", (0.112, 0.104, 0.088), (0.040, 0.050, 0.044), 0.0, 3.0),
    # Two big hind feet, poking out forward from under her, toes turned out.
    ("foot.L", (-0.084, 0.027, 0.108), (0.050, 0.029, 0.070), -0.30, 3.0),
    ("foot.R", (0.084, 0.027, 0.108), (0.050, 0.029, 0.070), 0.30, 3.0),
]
# Lobes the belly never spreads onto, however far forward they face.
CRITTER_NOT_BELLY = ("arm.L", "arm.R", "foot.L", "foot.R")

# Smoothing passes over the decimated surface, to even out its triangles; every
# vertex is then pulled back onto the true fused surface (pets_build.Implicit).
CRITTER_BODY_RELAX = (6, 0.4)


# The cream belly: an ellipse on the front of the torso, seen square on.
# Centre (x, y) and semi-axes (x, y) — the old tummy patch's.
CRITTER_BELLY_CENTRE = (0.0, 0.142)
CRITTER_BELLY_SEMI = (0.094, 0.082)
# Only faces that look this far forward can be belly (the cosine of the angle).
CRITTER_BELLY_FACING = 0.25

# The head's pivot, in body space: the old `head.position.y`.
CRITTER_HEAD_PIVOT = (0.0, 0.30, 0.0)

# The skull: the old 0.155 m ball squashed (1, 0.94, 0.96).
CRITTER_SKULL_SEMI = (0.155, 0.1457, 0.1488)
# Baby-fat cheeks: how much wider the lower half of the skull is, at most.
CRITTER_CHEEK_BULGE = 0.07
CRITTER_SKULL_SEGMENTS = (28, 18)  # around, top to bottom

# The face window: the part of the skull the face canvas covers, in radians
# round (X) and down (Y) from dead ahead, and how far below the equator it is
# centred. The old patch's numbers, so the eyes land where they always did.
CRITTER_FACE_SPREAD = (1.8, 1.8)
CRITTER_FACE_TILT = 0.06

# =============================================================================
# Ears — head space (origin at the head pivot)
# =============================================================================

# The kitten's pointed ears, **exactly** as Jim approved them on 20 Dec 2026
# (#988): a flat-faced triangular pyramid in fur with a pink triangle recessed
# into its front face. These were `RECIPES.kitten.ears` in pets.ts; the build
# reproduces `pointedEars()` vertex for vertex.
KITTEN_EAR = {
    "width": 0.13,
    "height": 0.17,
    "depth": 0.06,
    "around": 0.65,  # radians from the top of the skull, towards the side
    "tilt": 0.35,  # lean out from upright
    "sink": 0.045,  # base buried under the skull surface
    "back": 0.015,  # set back from the skull's middle (the old z −0.015)
    "inner_toward": 0.4,  # how far the pink's corners move toward its centre
    "inner_centre": 0.32,  # where up the face the pink is centred
    "inner_recess": 0.005,
}
# The skull squash the kitten's ears were grown from (the old SKULL_SQUASH).
KITTEN_EAR_SKULL_SQUASH = (1.0, 0.94, 0.96)
KITTEN_EAR_SKULL_R = 0.155

# A bunny's long ears and a mouse's round ones: a cupped, rounded leaf. Each is
# a 2-D outline (half-width along its length) with thickness, its front face
# dished, and a pink panel cut into the dish — the same surface, edge to edge,
# like the belly: a recessed panel's step showed its ink hull through as a
# hairline wherever the step turned away from the camera.
#   length     base to tip
#   width      widest, across
#   widest     where along the length it is widest (0 base … 1 tip)
#   base_w     width at the base, as a fraction of `width`
#   thick      front to back at the middle
#   cup        how deep the front is dished
#   around     where on the skull it grows (radians from the top, sideways)
#   tilt       lean out from upright; `lean_back` tips it back
#   sink       base buried under the skull
#   inner      the pink panel's share of the width, and its end stops along t
#   droop      the right ear's tip folds forward by this (radians) — the one
#              asymmetric feature every head gets (ART_DIRECTION §4)
BUNNY_EAR = {
    "length": 0.30,
    "width": 0.085,
    "widest": 0.55,
    "base_w": 0.62,
    "thick": 0.034,
    "cup": 0.006,
    "around": 0.40,
    "tilt": 0.20,
    "lean_back": 0.16,
    "sink": 0.04,
    "inner": (0.62, 0.10, 0.86),
    "droop": 0.55,
    "droop_from": 0.62,
    "segments": (6, 12),  # across, along
}
MOUSE_EAR = {
    "length": 0.18,
    "width": 0.18,
    "widest": 0.55,
    "base_w": 0.55,
    "thick": 0.028,
    "cup": 0.006,
    "around": 0.78,
    "tilt": 0.42,
    "lean_back": 0.10,
    "sink": 0.05,
    "inner": (0.70, 0.12, 0.84),
    "droop": 0.0,
    "droop_from": 1.0,
    "segments": (8, 12),
}

# =============================================================================
# Tails — body space
# =============================================================================

# The bunny's cotton tail: a lumpy puff, partly buried in her back.
BUNNY_TAIL_CENTRE = (0.0, 0.11, -0.150)
BUNNY_TAIL_RADIUS = 0.066
BUNNY_TAIL_LUMPS = 0.32  # how lumpy, as a fraction of the radius

# The kitten's tail: up behind her like a question mark, the tip curled to one side. A tapering tube on a spline.
KITTEN_TAIL_PATH = [
    (0.0, 0.060, -0.120),
    (0.018, 0.075, -0.215),
    (0.036, 0.150, -0.262),
    (0.052, 0.240, -0.262),
    (0.082, 0.300, -0.232),
    (0.118, 0.312, -0.196),
]
KITTEN_TAIL_RADIUS = (0.032, 0.020)  # base, tip

# The mouse's tail: long and thin, along the ground, with a curl at the end.
MOUSE_TAIL_PATH = [
    (0.0, 0.050, -0.120),
    (0.030, 0.022, -0.215),
    (0.100, 0.016, -0.262),
    (0.168, 0.026, -0.240),
    (0.190, 0.060, -0.190),
    (0.166, 0.082, -0.164),
]
MOUSE_TAIL_RADIUS = (0.017, 0.008)
TAIL_SIDES = 8
TAIL_STEPS = 14

# =============================================================================
# The singing puff (Trilla) — one ball, a curl of hair on top, two little feet
# =============================================================================
#
# The ball **is** the critter's head mesh, scaled: a squashed sphere with
# baby-fat cheeks whose UVs are the face window, so her face is baked into the
# ball like theirs and costs the boot set no new bytes. The old ball was 0.2 m
# squashed (1, 0.92, 1.04); these are its semi-axes. The build writes the
# scale into the `puff-ball` empty, so the game reads it rather than typing it.
PUFF_BALL_SEMI = (0.2, 0.184, 0.208)
# The ball's centre above the ground, in body space: the old PUFF_CENTRE_Y.
PUFF_HEAD_PIVOT = (0.0, 0.225, 0.0)

# The curl: a lock of hair from the crown, up and over forwards into a hook,
# leaning off-centre — the one asymmetric feature (ART_DIRECTION §4). Head
# space (origin at the ball's centre). A tapering tube, like the tails.
# Its top stands where the old curl's did (0.267 m over the ball's centre, ink
# and all), so she is as tall for her width as she was and the sizer gives her
# the same ball: a taller curl would shrink everything under it.
PUFF_CURL_PATH = [
    (0.024, 0.150, -0.030),
    (0.038, 0.192, -0.030),
    (0.054, 0.226, -0.014),
    (0.066, 0.238, 0.014),
    (0.068, 0.226, 0.040),
    (0.060, 0.204, 0.046),
    (0.054, 0.196, 0.030),
]
PUFF_CURL_RADIUS = (0.034, 0.012)

# Two little feet under the front of the ball (the pet only; the hat and the
# backpack puff have none). Fused metaball lobes, as the critter's body, in
# body space: (name, centre, semi-axes, yaw, stiffness).
PUFF_FEET_LOBES = [
    ("foot.L", (-0.072, 0.030, 0.100), (0.058, 0.034, 0.070), -0.25, 3.0),
    ("foot.R", (0.072, 0.030, 0.100), (0.058, 0.034, 0.070), 0.25, 3.0),
]
PUFF_FEET_RESOLUTION = 0.008
PUFF_FEET_TRIANGLES = 360

# =============================================================================
# Where clothes go — the wardrobe's attach points (feat/pet-wardrobe's
# `measurePetFit`, `src/art/models/petClothes.ts`)
# =============================================================================
#
# Body space, before the sizer: the frame every garment is modelled in. The
# game hangs each on the part named in its comment, as an empty called
# `attach.<slot>` (`pets.ts`), which `measurePetFit` prefers to measuring.
#   hat    the crown, where a hat's band sits (on the head)
#   torso  under the chin at the collar, where a jacket or dress hangs from
#   foot   on the floor under the middle of each foot (L is −x)
CRITTER_ATTACH = {
    # The skull's top is at 0.30 + 0.1457; a band sits a little down into it.
    "hat": (0.0, 0.432, -0.006),
    # Where the head's underside meets the tummy, seen from the side.
    "torso": (0.0, 0.215, 0.0),
    "foot.L": (-0.084, 0.0, 0.108),
    "foot.R": (0.084, 0.0, 0.108),
}
PUFF_ATTACH = {
    "hat": (0.0, 0.396, -0.006),
    "foot.L": (-0.072, 0.0, 0.100),
    "foot.R": (0.072, 0.0, 0.100),
}
