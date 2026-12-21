"""The balloon basket's game-owned numbers, read by every ``balloon_basket_*`` script.

**This module declares no number of its own.** Every value is read out of
``src/art/models/hotAirBalloonDimensions.ts`` (the one owner) with
:func:`blendkit.ts_const`. The game reads the same numbers to stand her on
the floor, lift her eye over the rail, size the launch deck and measure the
view through the weave. The one derived figure, the weave's half width, is
computed here exactly as that file computes it.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import ts_const  # noqa: E402

DIMENSIONS = "src/art/models/hotAirBalloonDimensions.ts"


def _dim(name: str) -> float:
    return ts_const(DIMENSIONS, name)


BALLOON_BASKET_HALF_WIDTH = _dim("BALLOON_BASKET_HALF_WIDTH")
BALLOON_FLOOR_TOP = _dim("BALLOON_FLOOR_TOP")
BALLOON_RIM_TOP = _dim("BALLOON_RIM_TOP")
BALLOON_FLOOR_FRAME_WIDTH = _dim("BALLOON_FLOOR_FRAME_WIDTH")

# --- derived, as hotAirBalloonDimensions.ts derives it -------------------------
BALLOON_WEAVE_HALF_WIDTH = BALLOON_BASKET_HALF_WIDTH - BALLOON_FLOOR_FRAME_WIDTH
