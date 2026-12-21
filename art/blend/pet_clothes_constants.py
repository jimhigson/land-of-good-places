"""Every shape number of the pets' clothes — the one owner.

``pet_clothes_build.py`` builds from these. The bodies the clothes fit are the
pets' own (``pets_constants.py``), read from there and never typed again: a
jacket is the critter's body pushed out, a shoe its foot.

## Units, axes and frames

Game axes, as the pets: x right, y up, z forward (the pet faces +Z).

* **Body garments** (jackets, dresses, shoes) are in the body plan's **own
  metres, before the sizer** — the units ``pets_constants.py`` writes the body
  in — about the body plan's attach point (``CRITTER_ATTACH["torso"]``, a
  foot's). The game scales them by the pet's own sizer, which is how one jacket
  fits the bunny, the kitten and the mouse though each is sized differently.
* **Hats** are for a head **one unit wide**, about the hat attach point (the
  band, a little down into the crown). The game scales one by the head it sits
  on (``PetFit.headWidth``), so the same four hats fit every pet — the
  critters, Trilla, RiPika, Keeb-Kerb and the snakes.

Each garment is two nodes, ``main`` and ``trim``, which the game paints from
``PET_GARMENTS`` (``petClothes.ts``): the colours are the game's, the shapes
are here. Styles are ``PET_GARMENTS``' ``style`` names.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pets_constants as P  # noqa: E402

# =============================================================================
# Which garment is built for which body plan
# =============================================================================

HAT_STYLES = ("bobbleHat", "topHat", "sunHat", "partyHat")
JACKET_STYLES = ("raincoat", "puffer", "cardigan")
DRESS_STYLES = ("partyDress", "sunDress")
SHOE_STYLES = ("wellies", "trainers", "slippers")

# The plans with a waist (``petClothes.ts``' SHAPE_SLOTS): the puff and
# Keeb-Kerb are one round body, so a jacket or a dress has nowhere to hang.
WAISTED_PLANS = ("critter", "ripika")
SHOD_PLANS = ("critter", "puff", "ripika")

# =============================================================================
# The bodies, as the clothes see them — read from the pets, never typed
# =============================================================================

# Lobes a jacket or a dress wraps: the critter's tummy and its two front paws
# (fused, so the coat has sleeves for nothing), RiPika's torso (her arms swing,
# so they come out of the coat rather than being in it).
CRITTER_WRAPPED = [lobe for lobe in P.CRITTER_BODY_LOBES if lobe[0] in ("torso", "arm.L", "arm.R")]
RIPIKA_WRAPPED = [("torso", P.RIPIKA_TORSO_CENTRE, P.RIPIKA_TORSO_SEMI, 0.0, 2.0)]

# A foot, as (centre, semi-axes, yaw), on the right-hand side; the left is the
# game's mirror. RiPika's is her leg's foot lobe, in body space at rest.
CRITTER_FOOT = next((c, s, y) for n, c, s, y, _k in P.CRITTER_BODY_LOBES if n == "foot.R")
PUFF_FOOT = next((c, s, y) for n, c, s, y, _k in P.PUFF_FEET_LOBES if n == "foot.R")
_rl = next((c, s) for n, c, s, _y, _k in P.RIPIKA_LEG_LOBES if n == "foot")
RIPIKA_FOOT = (
    tuple(P.RIPIKA_LEG_PIVOT[i] + _rl[0][i] for i in range(3)),
    _rl[1],
    0.0,
)
FEET = {"critter": CRITTER_FOOT, "puff": PUFF_FOOT, "ripika": RIPIKA_FOOT}

# The skull's underside, where a collar tucks in out of sight.
CRITTER_CHIN_Y = P.CRITTER_HEAD_PIVOT[1] - P.CRITTER_SKULL_SEMI[1]
RIPIKA_CHIN_Y = P.RIPIKA_HEAD_PIVOT[1] - P.RIPIKA_SKULL_SEMI[1]

ATTACH = {"critter": P.CRITTER_ATTACH, "puff": P.PUFF_ATTACH, "ripika": P.RIPIKA_ATTACH}

# =============================================================================
# Jackets and dresses: the wrapped lobes pushed out, cut top and bottom
# =============================================================================

# Per plan: how far the cloth stands off the fur, how thick it is, where it is
# cut (y, body space) and how finely it is meshed. The top cut (``neck``) is up
# inside the skull, so the cloth's edge is hidden under the chin from every
# side; the collar's trim starts a little below where the chin meets the tummy
# (``collar_from``), so a band of it shows. The build proves both.
SHELL = {
    "critter": {
        "offset": 0.009,
        "thick": 0.004,
        "neck": P.CRITTER_HEAD_PIVOT[1] - 0.065,
        "collar_from": 0.200,
        "jacket_hem": 0.088,
        "dress_hem": 0.064,
        "resolution": 0.006,
        "triangles": 380,
        # Where a dress starts to flare out from the body, and how far it has
        # flared at the hem (body metres, outward from the middle).
        "flare_from": 0.135,
        "flare": 0.040,
        "axis": (0.0, 0.0),
    },
    "ripika": {
        "offset": 0.014,
        "thick": 0.006,
        "neck": P.RIPIKA_HEAD_PIVOT[1] - 0.28,
        "collar_from": 0.385,
        "jacket_hem": 0.200,
        "dress_hem": 0.140,
        "resolution": 0.010,
        "triangles": 380,
        "flare_from": 0.320,
        "flare": 0.075,
        "axis": (P.RIPIKA_TORSO_CENTRE[0], P.RIPIKA_TORSO_CENTRE[2]),
    },
}

# The puffer's quilting: bands this tall, puffed out this far between seams.
PUFFER_BAND = {"critter": 0.034, "ripika": 0.075}
PUFFER_PUFF = {"critter": 0.005, "ripika": 0.010}
PUFFER_EXTRA = {"critter": 0.004, "ripika": 0.007}
# The band of trim at the hem, as a height in body metres.
HEM_DEPTH = {"critter": 0.016, "ripika": 0.035}
TRIM_RAISE = {"critter": 0.0035, "ripika": 0.007}
# The cardigan's button band, down the front: its half-width.
PLACKET_HALF = {"critter": 0.011, "ripika": 0.024}
# Buttons and toggles: radius, and how many down the front.
BUTTON_RADIUS = {"critter": 0.0085, "ripika": 0.017}
BUTTONS = 3
# The skull a collar tucks under: (centre, semi-axes), with the cheeks' bulge.
SKULL = {
    "critter": (P.CRITTER_HEAD_PIVOT, P.CRITTER_SKULL_SEMI),
    "ripika": (P.RIPIKA_HEAD_PIVOT, P.RIPIKA_SKULL_SEMI),
}
CHEEK_BULGE = P.CRITTER_CHEEK_BULGE
# Dots on the party dress, flowers on the sun dress: radius.
DOT_RADIUS = {"critter": 0.011, "ripika": 0.022}
DOTS_AROUND = 8
# The party dress's frill: how deep its waves are, and how many round the hem.
FRILL_WAVES = 18
FRILL_DEPTH = {"critter": 0.006, "ripika": 0.012}

# =============================================================================
# Shoes: the foot pushed out, its sole flat on the floor, cut at the ankle
# =============================================================================

SHOE_OFFSET = {"critter": 0.007, "puff": 0.008, "ripika": 0.012}
# The cut, as a fraction of the foot's height above the floor.
SHOE_TOP = {"wellies": 0.97, "trainers": 0.80, "slippers": 0.55}
# The ankle: above the foot's widest, a shoe follows the foot in, but never
# closer than this fraction of its width, so it has an opening to step into.
SHOE_ANKLE = 0.45
SHOE_SEGMENTS = (14, 5)  # around, sole to top
# Trainers' white sole, as a fraction of the foot's height.
SOLE_DEPTH = 0.22
# A welly's turned-over top, as a fraction of the foot's height.
WELLY_CUFF = 0.22
# A slipper's pompom, as a fraction of the foot's width.
POMPOM = 0.42

# =============================================================================
# Hats, for a head one unit wide: the band's radius sits on the crown
# =============================================================================

BAND_RADIUS = 0.31
HAT_SIDES = 20
BOBBLE = {"dome": (0.33, 0.30), "turnup": 0.075, "rib": 0.014, "ribs": 10, "bobble": 0.10}
TOP_HAT = {"brim": 0.44, "brim_thick": 0.035, "crown": (0.22, 0.245), "height": 0.42, "band": 0.085}
SUN_HAT = {"brim": 0.62, "brim_droop": 0.07, "brim_thick": 0.03, "crown": (0.29, 0.22), "band": 0.06, "flower": 0.085}
PARTY_HAT = {"base": 0.23, "height": 0.58, "pompom": 0.075, "stripes": (0.18, 0.38), "stripe": 0.035}

# The kit's triangle budget. It is lazy (fetched once a pet has clothes on),
# so this is a sanity bound rather than a boot-set one.
TRIANGLE_BUDGET = 30000
