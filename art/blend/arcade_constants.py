"""The arcade's game-owned numbers (#791), read for every ``arcade_*`` script.

**This module declares no number.** Every value is read out of
``src/world/arcade/dimensions.ts`` — the one owner — with
:func:`blendkit.ts_const`, plus the game-wide figures that live in their own
owners (``kid.ts``, ``kidHeight.ts``, ``core/constants.ts``). A script that
wants a shared dimension imports it from here and never types the figure.

If a number you need is missing, add the ``export const`` to
``dimensions.ts`` first, then the one-line read below.

The sanity assertions at the bottom fail the Blender run at import, before
any geometry is built, so a renamed constant or a broken promise (a doorway
narrower than a child) cannot produce a silently wrong asset.
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blendkit import REPO, ts_const  # noqa: E402

DIMENSIONS = "src/world/arcade/dimensions.ts"
KID = "src/art/models/kid.ts"
KID_HEIGHT_MODULE = "src/art/models/kidHeight.ts"
CONSTANTS = "src/core/constants.ts"
STYLES = "src/art/models/arcadeStyles.ts"


def _dim(name: str) -> float:
    return ts_const(DIMENSIONS, name)


# --- the exterior ------------------------------------------------------------
ARCADE_HALF_X = _dim("ARCADE_HALF_X")
ARCADE_BACK_Z = _dim("ARCADE_BACK_Z")
ARCADE_FRONT_Z = _dim("ARCADE_FRONT_Z")
ARCADE_DOOR_HALF = _dim("ARCADE_DOOR_HALF")
ARCADE_DOOR_HEIGHT = _dim("ARCADE_DOOR_HEIGHT")
ARCADE_DOOR_CORNER_RADIUS = _dim("ARCADE_DOOR_CORNER_RADIUS")
ARCADE_VESTIBULE_DEPTH = _dim("ARCADE_VESTIBULE_DEPTH")
ARCADE_DOOR_FRAME_HALF = _dim("ARCADE_DOOR_FRAME_HALF")
ARCADE_DOOR_FRAME_PROUD = _dim("ARCADE_DOOR_FRAME_PROUD")
ARCADE_DECK_UNDERSIDE_Y = _dim("ARCADE_DECK_UNDERSIDE_Y")
ARCADE_DECK_FRONT_Z = _dim("ARCADE_DECK_FRONT_Z")
ARCADE_DECK_HALF_X = _dim("ARCADE_DECK_HALF_X")
ARCADE_FOOTPRINT_RADIUS = _dim("ARCADE_FOOTPRINT_RADIUS")
ARCADE_BOUNDING_RADIUS = _dim("ARCADE_BOUNDING_RADIUS")
ARCADE_TOP_Y = _dim("ARCADE_TOP_Y")

# --- the room ----------------------------------------------------------------
ARCADE_ROOM_HALF_X = _dim("ARCADE_ROOM_HALF_X")
ARCADE_ROOM_HALF_Z = _dim("ARCADE_ROOM_HALF_Z")
ARCADE_ROOM_WALL_HALF = _dim("ARCADE_ROOM_WALL_HALF")
ARCADE_ROOM_WALL_HEIGHT = _dim("ARCADE_ROOM_WALL_HEIGHT")

# --- the cabinets ------------------------------------------------------------
ARCADE_CABINET_WIDTH = _dim("ARCADE_CABINET_WIDTH")
ARCADE_CABINET_DEPTH = _dim("ARCADE_CABINET_DEPTH")
ARCADE_CABINET_HEIGHT = _dim("ARCADE_CABINET_HEIGHT")
ARCADE_CABINET_PANEL_Y = _dim("ARCADE_CABINET_PANEL_Y")
ARCADE_CABINET_SCREEN_Y = _dim("ARCADE_CABINET_SCREEN_Y")


def _slots():
    """``ARCADE_CABINET_SLOTS``, one dict per line of the TypeScript array.

    A regex for :func:`ts_const`'s reasons. It asserts it read as many slots
    as the array has lines starting ``{ id:``, so a slot reformatted out of
    the shape this reads is a loud failure rather than a missing cabinet.
    """
    source = open(os.path.join(REPO, DIMENSIONS), encoding="utf-8").read()
    block = re.search(r"export const ARCADE_CABINET_SLOTS[^=]*= \[(.*?)\n\];", source, re.DOTALL)
    assert block, f"{DIMENSIONS} has no ARCADE_CABINET_SLOTS array"
    num = r"(-?\d+(?:\.\d+)?)"
    found = re.findall(
        rf"\{{ id: '([\w-]+)', model: '(\w+)', x: {num}, z: {num}, facing: {num} \}}",
        block.group(1),
    )
    lines = len(re.findall(r"^\s*\{ id:", block.group(1), re.MULTILINE))
    assert found and len(found) == lines, (
        f"read {len(found)} of {lines} cabinet slots — a slot is not in the one-line shape "
        "arcade_constants.py reads"
    )
    return [
        {"id": i, "model": m, "x": float(x), "z": float(z), "facing": float(f)}
        for i, m, x, z, f in found
    ]


ARCADE_CABINET_SLOTS = _slots()
ARCADE_KEEB_SLOT_ID = re.search(
    r"export const ARCADE_KEEB_SLOT_ID = '([\w-]+)';",
    open(os.path.join(REPO, DIMENSIONS), encoding="utf-8").read(),
).group(1)

# --- game-wide figures with their own owners ---------------------------------
KID_HEIGHT = ts_const(KID_HEIGHT_MODULE, "KID_HEIGHT")
TALLEST_CHILD_HEIGHT = ts_const(KID, "TALLEST_CHILD_HEIGHT")
KID_EYE_HEIGHT = ts_const(KID, "KID_EYE_HEIGHT")
PLAYER_RADIUS = ts_const(CONSTANTS, "PLAYER_RADIUS")
#: The top of a jump, so "out of her reach" is the engine's answer, not a guess.
#: Derived in `Player.ts` as `JUMP_SPEED² / (2 · GRAVITY)`; the same arithmetic
#: on the same two reads, no number of our own.
JUMP_APEX_HEIGHT = ts_const(CONSTANTS, "JUMP_SPEED") ** 2 / (2 * ts_const(CONSTANTS, "GRAVITY"))
JUMP_CLEARANCE_GRACE = ts_const("src/world/Collision.ts", "JUMP_CLEARANCE_GRACE")

# --- the promises, checked before any mesh is built --------------------------
assert ARCADE_DOOR_HALF * 2 >= PLAYER_RADIUS * 2 + 1.0, "the doorway is not generously wider than a child"
assert ARCADE_DOOR_HEIGHT - ARCADE_DOOR_CORNER_RADIUS >= TALLEST_CHILD_HEIGHT + 0.1, (
    "the tallest hat would clip the doorway's rounded corner at the jamb"
)
assert ARCADE_DECK_UNDERSIDE_Y >= TALLEST_CHILD_HEIGHT + JUMP_APEX_HEIGHT, (
    "the deck canopy is low enough to be reached at the top of a jump, so it would need a collider"
)
assert ARCADE_DOOR_FRAME_HALF > ARCADE_DOOR_HALF, "the door frame has no posts"
assert ARCADE_FRONT_Z - ARCADE_VESTIBULE_DEPTH > ARCADE_BACK_Z, "the vestibule runs out of the back"
assert ARCADE_BOUNDING_RADIUS > ARCADE_FOOTPRINT_RADIUS, "the bounding radius does not hold the footprint"
assert any(s["id"] == ARCADE_KEEB_SLOT_ID and s["model"] == "keeb" for s in ARCADE_CABINET_SLOTS), (
    "the Keeb-Kerb slot does not hold the Keeb-Kerb cabinet"
)
assert ARCADE_CABINET_SCREEN_Y > KID_EYE_HEIGHT, "the cabinet screen is below her eye line"
