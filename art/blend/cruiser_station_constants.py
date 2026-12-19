"""The Sky Cruiser station's game-owned numbers, read for every ``cruiser_station_*`` script.

**This module declares no number.** Every value is read out of
``src/world/coaster/cruiserStationDimensions.ts`` (the one owner) with
:func:`blendkit.ts_const`. Derived figures (one riser, a flight's run) are
computed here from those, exactly as ``src/world/coaster/cruiserStation.ts``
computes them, and the build asserts its steps against them.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import ts_const  # noqa: E402

DIMENSIONS = "src/world/coaster/cruiserStationDimensions.ts"


def _dim(name: str) -> float:
    return ts_const(DIMENSIONS, name)


STATION_HEIGHT = _dim("STATION_HEIGHT")
STATION_DECK_THICKNESS = _dim("STATION_DECK_THICKNESS")
STATION_PLATFORM_INNER_X = _dim("STATION_PLATFORM_INNER_X")
STATION_PLATFORM_OUTER_X = _dim("STATION_PLATFORM_OUTER_X")
STATION_PLATFORM_HALF_LENGTH = _dim("STATION_PLATFORM_HALF_LENGTH")
STATION_STAIR_RISERS = int(_dim("STATION_STAIR_RISERS"))
STATION_STAIR_TREAD = _dim("STATION_STAIR_TREAD")
STATION_FLIGHT_WIDTH = _dim("STATION_FLIGHT_WIDTH")
STATION_LANDING_DEPTH = _dim("STATION_LANDING_DEPTH")
STATION_RAIL_HEIGHT = _dim("STATION_RAIL_HEIGHT")
STATION_POST_INSET = _dim("STATION_POST_INSET")
STATION_POST_RADIUS = _dim("STATION_POST_RADIUS")
STATION_ARRIVAL_POST_Z = _dim("STATION_ARRIVAL_POST_Z")
STATION_SOFFIT_RISERS = int(_dim("STATION_SOFFIT_RISERS"))
STATION_SIGN_BEAM_Y = _dim("STATION_SIGN_BEAM_Y")
STATION_SIGN_BEAM_HEIGHT = _dim("STATION_SIGN_BEAM_HEIGHT")
STATION_SIGN_BOARD_Y = _dim("STATION_SIGN_BOARD_Y")
STATION_SIGN_BOARD_HEIGHT = _dim("STATION_SIGN_BOARD_HEIGHT")
STATION_SIGN_BOARD_WIDTH = _dim("STATION_SIGN_BOARD_WIDTH")
STATION_SIGN_POST_IN = _dim("STATION_SIGN_POST_IN")
STATION_SIGN_Z_IN = _dim("STATION_SIGN_Z_IN")
STATION_GATE_HINGE_IN = _dim("STATION_GATE_HINGE_IN")
STATION_GATE_GAP = _dim("STATION_GATE_GAP")
STATION_GATE_HEIGHT = _dim("STATION_GATE_HEIGHT")
STATION_LIFT_X = _dim("STATION_LIFT_X")
# The ride lift's doorway, half across: the far railing's gap is cut round it
# (`src/world/lift/rideLiftDimensions.ts`, the lift's own owner).
RIDE_LIFT_DOOR_HALF_WIDTH = ts_const("src/world/lift/rideLiftDimensions.ts", "RIDE_LIFT_DOOR_HALF_WIDTH")

# --- derived, as cruiserStation.ts derives them -------------------------------
RISER = STATION_HEIGHT / STATION_STAIR_RISERS
FLIGHT_RISERS = STATION_STAIR_RISERS // 2
FLIGHT_RUN = (FLIGHT_RISERS - 1) * STATION_STAIR_TREAD
UPPER_FLIGHT_X0 = STATION_PLATFORM_OUTER_X - STATION_FLIGHT_WIDTH
LOWER_FLIGHT_X1 = STATION_PLATFORM_OUTER_X + STATION_FLIGHT_WIDTH
FLIGHTS_Z0 = STATION_PLATFORM_HALF_LENGTH
FLIGHTS_Z1 = FLIGHTS_Z0 + FLIGHT_RUN
LANDING_Z1 = FLIGHTS_Z1 + STATION_LANDING_DEPTH
LANDING_Y = FLIGHT_RISERS * RISER
# How far under the line of the treads' noses a flight's smooth underside runs.
SOFFIT_DROP = STATION_SOFFIT_RISERS * RISER
# A gate leaf, hinge to tip: two across the upper flight, inside its railings.
STATION_GATE_LEAF = (STATION_FLIGHT_WIDTH - 2 * STATION_GATE_HINGE_IN - STATION_GATE_GAP) / 2

assert RISER <= 0.3, f"a riser of {RISER:.3f} m is too tall for a six-year-old's stair"
assert STATION_FLIGHT_WIDTH >= 1.24, "a flight narrower than a child (1.24 m across)"
