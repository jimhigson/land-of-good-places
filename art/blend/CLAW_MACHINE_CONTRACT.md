# The claw machine asset contract (#825)

This is the seam between the 3D Artist (branch `art/claw-machine`) and the
Engineer (branch `feat/claw-machine-825`). The Artist owns the shape. The
Engineer owns placement, the collider, materials, the round, the camera and
the stand spot.

**Every number the game needs is in `src/world/arcade/clawMachineDimensions.ts`**,
a leaf of plain literals. The Blender scripts read it through
`art/blend/claw_machine_constants.py`, and the game imports it, so nobody types
a figure twice. `claw_machine_build.py` asserts every figure against the
vertices it builds. To change one, edit the leaf and run
`pnpm run blend:claw-machine`.

## Files

| File | What |
| --- | --- |
| `src/world/arcade/clawMachineDimensions.ts` | the shared numbers (leaf) |
| `src/art/models/clawMachineStyles.ts` | `CLAW_MACHINE_STYLES`: node → palette colour, outline, glow, painted, opacity |
| `src/art/assets/clawMachine.glb` → `clawMachineGlb.ts` (`CLAW_MACHINE_GLB_BASE64`) | the machine, shape only |
| `art/blend/claw_machine_{constants,build,export,render}.py`, `scripts/pack-claw-machine-asset.mts` | the authoring source |

Use `pnpm run blend:claw-machine` to build, export and pack. Use
`pnpm run render:claw-machine` for the review renders in `art/renders/claw-machine/`,
and `render:claw-machine -- <dir> testcard` to paint the marquee with a test card.
On a loaded Mac, run Blender under `nice -n 15`.

## Frame, footprint, collider

- **Machine-local.** The origin is on the floor at the centre of the footprint.
  **+Z points out through the front glass towards her** (the controls are on
  that side). +X is her right as she faces it, and +Y is up. Units are metres.
- **Collide one filled box**: x ±`CLAW_MACHINE_HALF_X` (0.8), z
  ±`CLAW_MACHINE_HALF_Z` (0.8), and y from 0 to `CLAW_MACHINE_TOP_Y` (2.8). Every
  vertex is inside it; the build asserts this, and the topper's tip is at
  2.774. The control ledge's front edge is exactly at z +0.8. The ledge
  (`CLAW_MACHINE_PANEL_Y` 0.96) is within jumping reach, so the box has to be
  filled over the whole footprint and not stop at the cabinet.
- **The stand spot is not in this asset.** The arcade's `layout.ts` owns it,
  by the same room rule as every other cabinet.
- **It is four-sided.** It is finished all round: the back and sides carry
  stars, glass and marquee panels.

## Nodes

There are 39 mesh nodes, with no parents, one mesh each, no materials and no
vertex colours. **Each node is one colour role**, and its row in
`clawMachineStyles.ts` has the same name. The export asserts that the two sets
are equal.

**Static, at the identity transform:**

- cabinet: `body`, `trim`, `art`, `panel`, `hollow`, `pit-floor`, `chute`, `lamp`, `rails-z`;
- glass: `glass-front|back|left|right`, `shine`;
- marquee: `marquee`, `marquee-panel`, `marquee-stars`, `bulbs-a|b`, `topper`;
- the pile: `prize-pile-top-0..3`, `prize-pile-bottom`.

**Moving.** A moving node's origin is its pivot. The values below are its rest
translation in the glb; read them from the glb, not from this table.

| node | pivot (rest) | how to drive it |
| --- | --- | --- |
| `joystick` | stick base on the ledge (−0.28, 0.96, 0.62) | tilt about X and Z |
| `joystick-ball` | **the same pivot as `joystick`** | give it the same rotation as `joystick` |
| `drop-button` | its base on the ledge (0.24, 0.96, 0.62) | press by scaling Y to about 0.6; it stays seated |
| `chute-flap` | its hinge, top edge (−0.48, 0.615, 0.535) | turn about local X by **−0 to −`CLAW_DOOR_OPEN`** (0.85) to swing it out to her; it stays inside the footprint (asserted) |
| `rail-x` | (0, 2.0125, `CLAW_REST_Z`) | z follows the claw's z |
| `carriage` | (`CLAW_REST_X`, `CLAW_GANTRY_Y`, `CLAW_REST_Z`) | x and z follow the claw |
| `claw-cable` | (`CLAW_REST_X`, `CLAW_GANTRY_Y`, `CLAW_REST_Z`) | x and z follow the claw; scale Y by `(CLAW_GANTRY_Y − clawY) / CLAW_CABLE_REST` |
| `claw` | the top of the head (0, `CLAW_REST_Y` 1.8, −0.11) | x and z within `CLAW_PLAY_*`; y from `CLAW_REST_Y` down to `CLAW_LOWEST_Y` (1.331) |
| `claw-prong-0..2` | each hinge (see below) | rest yaw about Y, then close about local X |
| `prize-capsule-bottom` | the capsule's centre | carry the capsule by this node |
| `prize-capsule-top` | the lid's hinge: the centre + (0, 0, −`CLAW_PRIZE_RADIUS`) | follows the bottom; to open, turn about local X by −0 to −`CLAW_CAPSULE_LID_OPEN` |

### The claw

- **The cable** is built `CLAW_CABLE_REST` long, hanging −Y from its pivot. It
  runs 4 mm past each end, so it stays buried in the carriage and the claw's
  collar at any scale.
- **The prongs** carry a rest yaw about Y: 0°, 120° and 240° (`claw-prong-0`
  faces her, at +Z). Their rest translations are hinges on a circle round the
  claw's axis, 0.085 m below the claw's pivot. While the claw moves, keep each
  prong at `claw.position + (prongRest − clawRest)`. Take both rest translations
  from the glb.
- **To close the prongs**, turn them about their own local X, after the yaw.
  In three.js that is `prong.rotation.set(close, yaw, 0, 'YXZ')`. `close = 0` is
  open, as built. At `CLAW_PRONG_GRIP` (0.19) the prongs hold a capsule whose
  centre is level with their tips. At `CLAW_PRONG_CLOSED` (0.53) the tips meet.
  Both figures are measured by the build.
- **Measured anywhere in the play area:** the open claw stays 0.017 m off the
  glass. At rest it hangs 0.132 m above the pile and the chute rim
  (`CLAW_CHUTE_TOP_Y` 1.28).

### Prizes

- **The grabbable capsule is generic, because the prize is not chosen yet.**
  It is two cups.
  - `prize-capsule-bottom` holds the prize. Any prize fits if it stays within
    `CLAW_PRIZE_ROOM` (0.083) of this node's origin.
  - `prize-capsule-top` is the lid, hinged on the seam at the back (−Z), so it
    swings up and away from her. The build measures that the lid swings clear
    to 140°, and the leaf allows 2.4 rad (138°).
  - See `capsule-open.png`.
  - It rests on top of the pile near the claw's rest spot: the bottom cup's
    origin is at (−0.087, 1.2015, −0.158). The pile does not include it, so
    hide or move it freely.
- **The pile** is 36 capsules (radius `CLAW_PRIZE_RADIUS` 0.09), each dropped
  until it rested, with seed 825. They sit on the pit floor (`CLAW_PIT_FLOOR_Y`
  1.0), off the glass and the chute, with no capsule above y 1.32. The pile is
  static: four colours of tops and one node for all the white bottoms.

### Painted, glass, outline

- **`marquee-panel`** is the only node with UVs. It is painted with the
  arcade's convention: one canvas per side, with u running left to right as
  she faces that side, and v from the top. Draw it with `planarUvCanvasTexture`
  (flipY = true). The test card shows that all four sides come out upright
  and unmirrored. It ships blank (`signBoard`, glow), and the game paints the
  words.
- **The glass** (`glass-*`, opacity 0.12) and `shine` (glow, opacity 0.35) are
  see-through. Draw them after everything else, transparent, with
  `depthWrite: false`, and give them no outline. Each pane is its own node, so
  the zoom camera can fade or hide the front one.
- **Outline** thickness is per row, in metres, for the inverted-hull ink. Glow
  rows and glass rows have none.

## Budget (at 3dc32c3a)

| part | triangles | cap (asserted) |
| --- | --- | --- |
| machine | 8 772 | 9 000 |
| pile | 9 216 | 10 000 |
| capsule | 2 016 | 2 800 |

The glb is 484.3 KB (219 KB gzipped). As a module it is 645.7 KB
(242 KB gzipped), against the packer's 560 KB budget for the glb.
