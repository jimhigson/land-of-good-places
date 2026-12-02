"""The claw machine's numbers (#825), for every ``claw_machine_*`` script.

Two kinds, kept apart:

* **Game-owned numbers** come from ``src/world/arcade/clawMachineDimensions.ts``
  (the one owner) through :func:`blendkit.ts_const`. The game-wide figures
  are each read from their own owner (``kidHeight.ts``, ``kid.ts``,
  ``core/constants.ts``). Nothing here types one of them.
* **Shape-only numbers** (a bevel, a prong's curl, a bulb's spacing) are
  declared below. The game never needs them: the build measures everything
  the game does need and asserts it against the leaf.

The promises at the bottom fail the Blender run at import, before any
geometry is built.
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import REPO, ts_const  # noqa: E402

DIMENSIONS = "src/world/arcade/clawMachineDimensions.ts"
STYLES = "src/art/models/clawMachineStyles.ts"
CONSTANTS = "src/core/constants.ts"


def _dim(name: str) -> float:
    return ts_const(DIMENSIONS, name)


# --- game-owned (clawMachineDimensions.ts) -----------------------------------
HALF_X = _dim("CLAW_MACHINE_HALF_X")
HALF_Z = _dim("CLAW_MACHINE_HALF_Z")
TOP_Y = _dim("CLAW_MACHINE_TOP_Y")
PANEL_Y = _dim("CLAW_MACHINE_PANEL_Y")
GLASS_MIN_X = _dim("CLAW_GLASS_MIN_X")
GLASS_MAX_X = _dim("CLAW_GLASS_MAX_X")
GLASS_MIN_Z = _dim("CLAW_GLASS_MIN_Z")
GLASS_MAX_Z = _dim("CLAW_GLASS_MAX_Z")
GLASS_TOP_Y = _dim("CLAW_GLASS_TOP_Y")
PIT_FLOOR_Y = _dim("CLAW_PIT_FLOOR_Y")
PLAY_MIN_X = _dim("CLAW_PLAY_MIN_X")
PLAY_MAX_X = _dim("CLAW_PLAY_MAX_X")
PLAY_MIN_Z = _dim("CLAW_PLAY_MIN_Z")
PLAY_MAX_Z = _dim("CLAW_PLAY_MAX_Z")
REST_X = _dim("CLAW_REST_X")
REST_Z = _dim("CLAW_REST_Z")
GANTRY_Y = _dim("CLAW_GANTRY_Y")
CABLE_REST = _dim("CLAW_CABLE_REST")
REST_Y = _dim("CLAW_REST_Y")
LOWEST_Y = _dim("CLAW_LOWEST_Y")
PRONG_CLOSED = _dim("CLAW_PRONG_CLOSED")
PRONG_GRIP = _dim("CLAW_PRONG_GRIP")
PRIZE_RADIUS = _dim("CLAW_PRIZE_RADIUS")
PRIZE_ROOM = _dim("CLAW_PRIZE_ROOM")
LID_OPEN = _dim("CLAW_CAPSULE_LID_OPEN")
CHUTE_X = _dim("CLAW_CHUTE_X")
CHUTE_Z = _dim("CLAW_CHUTE_Z")
CHUTE_RADIUS = _dim("CLAW_CHUTE_RADIUS")
CHUTE_TOP_Y = _dim("CLAW_CHUTE_TOP_Y")
DOOR_X = _dim("CLAW_DOOR_X")
DOOR_HALF_WIDTH = _dim("CLAW_DOOR_HALF_WIDTH")
DOOR_BOTTOM_Y = _dim("CLAW_DOOR_BOTTOM_Y")
DOOR_TOP_Y = _dim("CLAW_DOOR_TOP_Y")
DOOR_OPEN = _dim("CLAW_DOOR_OPEN")

# --- game-wide, each from its own owner ----------------------------------------
KID_HEIGHT = ts_const("src/art/models/kidHeight.ts", "KID_HEIGHT")
KID_EYE_HEIGHT = ts_const("src/art/models/kid.ts", "KID_EYE_HEIGHT")
PLAYER_RADIUS = ts_const(CONSTANTS, "PLAYER_RADIUS")
JUMP_APEX_HEIGHT = ts_const(CONSTANTS, "JUMP_SPEED") ** 2 / (2 * ts_const(CONSTANTS, "GRAVITY"))

# =============================================================================
# Shape-only numbers (metres, machine-local game axes: x right, y up, z front)
# =============================================================================

GLASS_THICK = 0.02
#: The glass case's middle in z: it sits back from the control ledge.
CASE_Z = (GLASS_MIN_Z + GLASS_MAX_Z) / 2

# The cabinet: base box and roof housing share a footprint.
BASE_X = 0.74                       # x ±
BASE_Z = (-0.74, 0.52)              # back, front
BASE_TOP_Y = 0.98                   # just under the pit floor's top
BASE_RADIUS = 0.06
PIT_THICK = 0.04
ROOF_TOP_Y = 2.30
POST = 0.14                         # the corner posts, square, glass planes through their middles
POST_Y = (0.90, 2.18)
POST_RADIUS = 0.045
LIP_DEPTH = 0.08                    # the lemon bars round the glass's foot and head
LIP_FOOT_Y = (0.96, 1.05)
LIP_HEAD_Y = (2.06, 2.15)

# The control ledge.
LEDGE_X = 0.70
LEDGE_BACK_Z = 0.44
LEDGE_BOTTOM_Y = 0.86
LEDGE_RADIUS = 0.04
STICK_AT = (-0.28, 0.62)            # (x, z) on the ledge
STICK = dict(washer=(0.05, 0.012), shaft=(0.014, 0.13), ball=0.045)
BUTTON_AT = (0.24, 0.62)
BUTTON = dict(rim=(0.075, 0.016), dome=(0.06, 0.036))
COIN_AT = (0.54, 0.70)
COIN = (0.09, 0.035)                # the slot's lamp: width, depth

# The prize door under the chute, in the base's front face.
DOOR_FRAME = 0.035                  # the lemon frame's bar width
DOOR_FRAME_PROUD = 0.035
DOOR_THICK = 0.014

# The chute well.
CHUTE_WALL = 0.022
CHUTE_LIP = 0.016                   # the rolled rim's tube radius
CHUTE_SIDES = 24

# The gantry.
RAIL_X = 0.66                       # the two z-rails run at x = ±this
RAIL_Y = (2.04, 2.075)
RAIL_THICK = 0.035
RAIL_X_BAR_Y = (1.99, 2.035)        # the x-rail hangs below the z-rails
TRUCK = (0.07, 0.10)                # the x-rail's end trucks: length in z, height
CARRIAGE = (0.16, 0.10, 0.16)       # x, y, z; its underside is GANTRY_Y
CABLE_RADIUS = 0.009

# The claw.
HUB_RADIUS = 0.066
HUB_HEIGHT = 0.075                  # the head's body, below its collar
COLLAR = (0.028, 0.024)             # radius, height: where the cable meets the head
HINGE_RADIUS = 0.05                 # prong hinges on a circle this far from the axis
HINGE_DROP = 0.085                  # ... this far below the head's top (the claw's pivot)
PRONG_TUBE = 0.0135
#: One prong's spine in its own plane, open as built: (out from the hinge, down from the hinge).
PRONG_PATH = [(0.0, 0.0), (0.045, -0.025), (0.095, -0.065), (0.13, -0.12), (0.14, -0.17), (0.13, -0.205), (0.11, -0.225)]
PRONG_PAD = (0.032, 0.026, 0.011)   # the spoon at each tip: across, along, half-thick
PRONG_AZIMUTHS = (0.0, 120.0, 240.0)   # degrees from +Z towards +X; prong 0 faces her

# The marquee.
MARQUEE_X = 0.70
MARQUEE_Z = (-0.74, 0.52)
MARQUEE_Y = (2.29, 2.58)
MARQUEE_RADIUS = 0.06
PANEL_INSET = 0.07                  # the painted panels stop this far from each marquee edge
PANEL_PROUD = 0.012
BULB_RADIUS = 0.024
BULB_SPACING = 0.13
TOPPER = dict(outer=0.125, inner=0.06, depth=0.07, sink=0.02)

# The prizes.
PRIZE_SEED = 825
PILE_COUNT = 36
PILE_TOP_Y = 1.40                   # no capsule reaches higher, so the open claw at rest clears the pile
PRIZE_GAP = 0.004                   # between capsules, and to the glass and the chute
CAPSULE_SEAM = 0.003                # half the gap between a capsule's two halves
CAPSULE_LIP = (0.006, 0.01)         # the top half's lip band: proud, tall
CAPSULE_WALL = PRIZE_RADIUS - PRIZE_ROOM   # the grabbable capsule's shell: it opens, so its halves are cups
TEMPLATE_SEGMENTS = (28, 8)         # the grabbable capsule: round, rings per half
PILE_SEGMENTS = (16, 4)             # the pile's capsules: many, but the zoom comes in close on them too


# =============================================================================
# The style table, parsed (not copied)
# =============================================================================


def style_rows() -> dict:
    """``{node: {"colour": key, "outline": float, "glow": bool, "painted": bool, "opacity": float | None}}``."""
    source = open(os.path.join(REPO, STYLES), encoding="utf-8").read()
    rows = {}
    for name, body in re.findall(r"^\s*'?([a-z][\w-]*)'?:\s*\{([^}]*)\}", source, re.MULTILINE):
        colour = re.search(r"colour:\s*((?:PALETTE|ART)\.\w+)", body)
        outline = re.search(r"outline:\s*(\d+(?:\.\d+)?)", body)
        opacity = re.search(r"opacity:\s*(\d+(?:\.\d+)?)", body)
        assert colour, f"{STYLES}: {name} has no colour"
        rows[name] = {
            "colour": colour.group(1),
            "outline": float(outline.group(1)) if outline else 0.0,
            "glow": "glow: true" in body,
            "painted": "painted: true" in body,
            "opacity": float(opacity.group(1)) if opacity else None,
        }
    assert rows, f"{STYLES} has no style rows"
    return rows


# --- the promises, checked before any mesh is built --------------------------
assert abs(REST_Y - (GANTRY_Y - CABLE_REST)) < 1e-9, "CLAW_REST_Y is not the gantry less the cable"
assert PLAY_MIN_X <= CHUTE_X <= PLAY_MAX_X and PLAY_MIN_Z <= CHUTE_Z <= PLAY_MAX_Z, "the claw cannot reach the chute"
assert PLAY_MIN_X <= REST_X <= PLAY_MAX_X and PLAY_MIN_Z <= REST_Z <= PLAY_MAX_Z, "the claw rests outside its play area"
assert GLASS_MIN_X < CHUTE_X - CHUTE_RADIUS and CHUTE_Z + CHUTE_RADIUS < GLASS_MAX_Z, "the chute is outside the glass"
assert BASE_Z[1] < HALF_Z and BASE_X < HALF_X and LEDGE_X <= HALF_X, "the cabinet is wider than its footprint"
assert ROOF_TOP_Y > JUMP_APEX_HEIGHT + 0.5, "the roof is in jumping reach, so the collider would need a top"
#: The ledge is NOT out of reach (feet rise to JUMP_APEX_HEIGHT), which is why the
#: contract asks for one filled box over the whole footprint, ledge included.
assert PANEL_Y < JUMP_APEX_HEIGHT
assert DOOR_TOP_Y < LEDGE_BOTTOM_Y, "the prize door runs up into the ledge"
