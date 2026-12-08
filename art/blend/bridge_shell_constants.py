"""The one-shell railway bridge's own numbers — the single owner of them.

``bridge_shell_build.py`` and ``bridge_shell_export.py`` both import from here;
neither types a dimension of its own (CLAUDE.md: never hand-copy a constant
between scripts — the bridge stone kit's render script once drifted from its
build script exactly that way).

Two kinds of number live in this file, and only two:

* **Numbers the game owns**, read out of the TypeScript that owns them with
  ``blendkit.ts_const``: the coping band and the foundation's depth
  (``bridgeShape.ts``; the parapet's collider stands on the coping's top). Every other number the game owns reaches this script
  through the canonical skeleton (``pnpm run export:bridge-canonical``).
* **Numbers only this art owns**: the stones' proportions, how deep a joint is
  cut, how far the field is set back behind the ring and the coping, the
  tiling texture's scale. None of them can move anything a child stands on or
  bumps into, because **every bit of relief is cut inward** of the envelope
  the game's colliders stop at (the parapet tops, the outer faces at
  ``halfAcross``, the soffit the train clears). They used to be the game's,
  in the stone kit (``bridgeStones.ts``) the game assembled the bridge from;
  that kit is gone, and the proportions Jim approved on 29 August are kept
  here, where the only stones now are.

Everything is metres.
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blendkit import REPO, ts_const  # noqa: E402

SHAPE = "src/world/train/bridgeShape.ts"
PALETTE = "src/core/palette.ts"


def palette_rgb(name):
    """``PALETTE.<name>`` out of ``src/core/palette.ts``, as sRGB floats.

    Read, never typed: the park's masonry pink is the game's to change, and a
    bridge baked with a copied hex would be the one pink thing in the park that
    did not follow."""
    with open(os.path.join(REPO, PALETTE), encoding="utf-8") as handle:
        found = re.findall(rf"^\s*{name}: 0x([0-9a-fA-F]{{6}}),", handle.read(), flags=re.MULTILINE)
    if len(found) != 1:
        raise RuntimeError(f"palette_rgb: expected one PALETTE.{name} in {PALETTE}, found {len(found)}")
    h = int(found[0], 16)
    return ((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0


# --- read from the game -------------------------------------------------------
#: How tall the coping band is on each face of the parapet, and how far the
#: coping's top stands over the parapet line where there is one: the game's
#: own ``COPING_LIFT``, because the parapet's collider stands there.
COPING_BAND = ts_const(SHAPE, "COPING_LIFT")
#: How far the masonry's foundation runs below the ground. Never seen; it only
#: has to be under the grass everywhere — and the game bends it there.
FOUNDATION = ts_const(SHAPE, "BRIDGE_FOUNDATION")
#: The longest stretch the game draws the parapet line straight across (its
#: colliders are pieces at most this long). The model's sections are never
#: further apart than this, so the drawn top is never coarser than the
#: collider it meets.
PARAPET_RING_STEP = ts_const(SHAPE, "PARAPET_RING_STEP")

# --- this art's own -----------------------------------------------------------
#: Height of one masonry course.
COURSE_HEIGHT = 0.7
#: Radial depth of a ring stone, and its pitch round the intrados.
VOUSSOIR_DEPTH = 0.45
VOUSSOIR_PITCH = 0.42
#: The keystone: wider and deeper than the rest of the ring.
KEYSTONE_PITCH = 0.8
KEYSTONE_DEPTH = 0.95
#: One coping block's length along the wall.
COPING_LENGTH = 0.86

#: Length of an ordinary course stone along the wall: 1.7× the course height,
#: the proportion ``pinkStoneTexture`` paints its cobbles at. Chunky on purpose
#: (ART_DIRECTION §1: a painted wooden toy, not a survey drawing).
STONE_LENGTH = 1.7 * COURSE_HEIGHT

#: Where a course meets the tunnel's edge it ends in a quoin, alternately long
#: and short course by course, the way a real pier's corner is bonded.
QUOIN_LONG = 0.95
QUOIN_SHORT = 0.55

#: How far a barrel stone at the tunnel mouth reaches into the vault, long and
#: short alternately, like the quoins.
BARREL_MOUTH_LONG = 0.85
BARREL_MOUTH_SHORT = 0.5

#: The joint: a V-groove this deep below the deeper of the two stones it
#: separates, and this wide either side of the joint line. 7 cm across is
#: chunky enough to read from the game's camera at 30 m.
JOINT_DEPTH = 0.035
JOINT_HALF = 0.035

#: How far each kind of stone stands back from the envelope (the outer faces at
#: ``halfAcross``, the coping top, the soffit). Positive is *into* the masonry.
#: The ring and the coping are flush with the envelope; the field is set back
#: so they stand proud of it — relief without ever going outside the footprint
#: the bridge search proved clear (``bridgeFootprint.ts``).
RECESS = {
    "keystone": 0.0,
    "voussoir": 0.0,
    "coping": 0.0,
    "quoin": 0.015,
    "field": 0.045,
    "inner": 0.03,
    "barrel": 0.0,
    "abutment": 0.03,
}

#: The arrises that are rounded off: the coping's two top edges and the tunnel
#: mouth's edge. A chamfer, not a fillet — one segment — to keep the silhouette
#: square and toy-like.
ARRIS_CHAMFER = 0.045

#: How far a straight run of the sweep may stand off the curve it replaces.
#: The skeleton carries a ring every 5 cm of the arch and every 30 cm of the
#: ramps; the build keeps only the rings it needs for every point of the
#: section to stay within this of the skeleton's own — under two steps of the
#: packed position (0.56 mm), so nothing a quantised vertex could show is lost.
CHORD_TOLERANCE = 0.001

#: The tiling texture: one repeat per this many metres, at this many pixels.
#: 512² is ART_DIRECTION §7's budget for a tiling map.
TEXTURE_METRES = 2.0
TEXTURE_SIZE = 512

# --- the far level -------------------------------------------------------------
#: The bridge seen small — from a ride, or the camera pulled right out — is
#: drawn as its envelope: flat faces, the same stones baked into a colour map
#: and a normal map from the model up close (``bridge_shell_build.py``, part 6),
#: so the stones line up exactly at the switch. Its silhouette is still
#: geometry: the arch, the coping line and the ramps, each within this of the
#: skeleton's own (a quarter of a pixel where the game switches to it,
#: ``bridgeLod.ts``)...
FAR_CHORD_TOLERANCE = 0.01
#: ...and no straight run of it longer than the model up close has (a course
#: stone), so the game bends it onto a curving crossing at least as finely.
FAR_RING_STEP = STONE_LENGTH
#: Its atlas: width × height in texels, and the gap kept between islands (the
#: bake fills half of it outward, so a mip level or two never bleeds).
FAR_TEXTURE_SIZE = (1024, 512)
FAR_PAD_TEXELS = 8
#: Surfaces nobody sees get a sliver of the atlas: the masonry below the
#: ground (more than ``FAR_BURIED_MARGIN`` under it) squashed to this share of
#: its height; the road bed under the paving and the buried foundation to this
#: share of their size; the ramp ends' caps to this.
FAR_BURIED_MARGIN = 0.05
FAR_BURIED_SCALE = 0.1
FAR_HIDDEN_SCALE = 0.05
FAR_CAP_SCALE = 0.5
#: The bake: rays start this far outside the flat surface and look this far in
#: — past the deepest groove (8 cm, ``off_envelope_mm``), never as far as the
#: other face of the thinnest wall — at this many samples a texel. Each island
#: is extended outward by ``FAR_BAKE_MARGIN`` texels, well past the gap between
#: islands, so the smaller mip levels a far bridge is drawn with never fetch
#: the empty atlas.
FAR_BAKE_OUT = 0.02
FAR_BAKE_REACH = 0.15
FAR_BAKE_SAMPLES = 4
FAR_BAKE_MARGIN = 64
#: Its texture coordinates span one atlas, so its 16-bit steps can be finer.
FAR_TEXCOORD_STEPS = 16384

# --- how the .glb is packed (bridge_shell_export.py) ---------------------------
#: The model ships inside the game's boot set (``check:boot-chunk``, 5 MiB for
#: everything before she can play), so the file is packed tight:
#: ``TEXCOORD_0`` is stored as 16-bit integers of ``1 / TEXCOORD_STEPS`` of a
#: texture repeat each — a quarter of a texel at 512², and room for ±16
#: repeats either way where the model uses ±9.2.
TEXCOORD_STEPS = 2048
#: The two maps are lossy WebP at this quality: a soft grain and soft swells,
#: with nothing sharp in either for the compression to smear.
IMAGE_QUALITY = 90

#: The masonry's colours: the park's own stone pinks. Each stone takes a tone
#: between ``STONE_PINK`` and the light or the dark one — per kind, a bias
#: (+ toward light, − toward dark) and a random spread either side of it — and
#: the joints are mortar, a step darker than the darkest stone.
STONE_PINK = palette_rgb("stonePink")
STONE_PINK_DARK = palette_rgb("stonePinkDark")
STONE_PINK_LIGHT = palette_rgb("stonePinkLight")
TONE = {
    "keystone": (0.55, 0.1),
    "voussoir": (0.3, 0.25),
    "coping": (0.45, 0.15),
    "quoin": (0.2, 0.2),
    "field": (0.0, 0.65),
    "inner": (0.1, 0.45),
    "barrel": (-0.3, 0.35),
    "abutment": (-0.15, 0.35),
}
MORTAR_SHADE = 0.86  # × STONE_PINK_DARK

#: The tiling grain: albedo is near-white (the vertex colour carries the hue)
#: and varies only this much, in soft blotches; the normal map's steepest
#: slope, at its 99th percentile, and the band of wavelengths its height field
#: is made of, in metres. Both soft and chunky — ART_DIRECTION asks for no
#: surface micro-detail.
#:
#: The normal map is drawn through the game's **hard four-band toon ramp**,
#: which turns any normal detail into a hard-edged band boundary wherever a
#: face's N·L sits near a band edge — and the sun moves, so every face sits on
#: one at some hour. Fine, steep detail (the first cut: 4–40 cm, 18°) broke up
#: into camouflage blotches there. So the detail is a few broad, gentle swells
#: per stone, and a band edge crossing a stone becomes one soft wavy line: a
#: dressed stone face catching the light, not speckle.
GRAIN_ALBEDO_SPREAD = 0.07
GRAIN_NORMAL_SLOPE = 0.12
GRAIN_NORMAL_WAVELENGTH = (0.4, 1.3)

#: Seed for every random choice (per-stone tone, texture noise). Fixed: the
#: bridge must be identical on every build (ART_DIRECTION §7, Randomness).
SEED = 0xB1D6E5

#: Where the build writes: the one canonical bridge.
OUT_DIR = os.path.join(REPO, "art", "blend", "bridge_shell")
