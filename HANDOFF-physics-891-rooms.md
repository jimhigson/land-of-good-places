# HANDOFF — #891 step 2, rooms slice (reptile house, library, arcade)

Branch `feat/physics-891-rooms`, worktree `.claude/worktrees/physics-891-rooms`.
Spec: `HANDOFF-physics-891.md`, "Brief: making every solid from its drawing".
Scope: `src/world/reptileHouse/`, `src/world/library/`, `src/world/arcade/`.
Not `src/art/models/doorFrames.ts` (the castle agent's) nor `src/physics/*`.

**Status: all builders converted, probes run, report sent.** tsc exit 0.

## Instruments (seed 5, headless; `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs <script>`)

- `scripts/physics/marches.mts --owner=X --per-kind=1000` — the brief's.
- `scripts/physics/rooms-marches.mts --owner=X [--kind=] [--list] [--list-from=against] [--control] [--drop=<what>]`
  — the same walks, each `through` split: under / on drawing / against /
  overhead / airborne / clear (prints the gap to the nearest drawn solid).
  Starts from the old engine's floor, not over the old top. Also counts
  'no floor' walks starting on an old platform with no physics surface at
  its height (missing floors). Control: `--drop='<floor what>'`.
- `scripts/physics/rooms-doorways.mts [--only=…] [--control]` — doormat →
  front door band; flood from the arrival (exit / den bands); every
  interact zone's stand spot. Control boxes every spot, blocks every band.
- `scripts/physics/rooms-batching.mts --order=game|flush-first`.
- `rooms-column.mts x z [r step]`, `rooms-walk.mts cx cz bearing`,
  `rooms-inventory.mts [root]`, `rooms-platform-at.mts x z`.

## Numbers (seed 5)

| owner | before (marches.mts) | after (marches.mts) |
|---|---|---|
| reptile | stopped 2, onto 0, through 1265, no floor 2389 | stopped 816, onto 160, through 1802, no floor 164 |
| library | stopped 119, onto 0, through 156, no floor 1392 | stopped 558, onto 138, through 271, no floor 279 |
| arcade | stopped 16, onto 0, through 48, no floor 120 | stopped 105, onto 1, through 12, no floor 52 |

rooms-marches after (through split):
- reptile: under 78, on drawing 1459, against 22, overhead 2, airborne 32,
  **clear 34** (5 tortoise ride = mover; 29 exterior: old 0.40 m discs under
  the head's chin (25.6–26.3, 57.9) and the tail arch / sign (32.3–33.4,
  50.1–51.2): drawn underside 2.15–4.5 m above ground or absent; her capsule
  0.06–0.27 m off the drawing). Control: clear 2720.
- library: under 35, on drawing 179 (all on the drawn roof, from roof-band
  starts), airborne 4, **clear 12** (7 the owl, 5 the secret shelf — movers).
  Control: clear 551.
- arcade: under 8, **overhead 4** (two old 'arcade walls' boxes either side
  of the vestibule stick 0.65–0.70 m past the drawn wall, under the roof
  overhang; drawn wall 0.11–0.15 m off her capsule), clear 0. Control: clear 24.
- Missing floors (no-floor starts on an old platform with no physics surface
  at its height): 0 / 0 / 0; dropping each floor → 735 / 322 / 47.
- 'no floor' left = starts outside room walls over the void, or under roofs.
- park-solids: no `unbuildable` (headless order).
- rooms-doorways: 54 ok, 0 failing (3 front doors × 3 starts, 3 exits, den
  doorway, 20 reptile + 23 library + 2 arcade stand spots incl. cushions,
  dragon, claw machine, Keeb-Kerb). Control: 54 of 54 fail.

## Findings

- **Static batching (for the coordinator, Game.ts):** in `Game`'s order
  (new World → freeze → batch → first physics step) the reptile outside
  loses 4096/16992 triangles, the library 4402/8390, and the library skirt
  is unbuildable. `world.physics.flush()` before `freezeParkStatics` fixes
  it (rooms-batching.mts `--order=flush-first`). Not my file.
- Arcade south and east walls are not drawn (`CAMERA_SIDE_WALLS`): two
  explicit `addStatic` cuboids, named "(…, not drawn)".
- Design changes the drawing makes: reptile beds walkable (0.16 m drawn vs
  3.1 m old); Noodle's island kerb 0.5 m steppable (mound stops her); the
  library den doorway is open in Rapier until the secret shelf (a mover) is
  solid in step 5.
- Enclosures are 'hull' on purpose (1.45 m open walls vs 1.28 m jump).
- Newly solid, never solid before: grotto rock, bed rocks, hall ribs, stall
  awning + posts, stall shelf.
- Skipped movers: tortoise ride, Noodle's head + snout, the reptile tongue,
  the owl, the secret shelf, the claw's moving parts. Cat + dragon: 'hull' at
  rest (they animate in place). Keeper NPC, stock, sconces, rugs: not solid.
- Forecourt lawn only exists on a park without a reptile plot (not seed 5).
