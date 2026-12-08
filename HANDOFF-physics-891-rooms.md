# HANDOFF — #891 step 2, rooms slice (reptile house, library, arcade)

Branch `feat/physics-891-rooms`, worktree `.claude/worktrees/physics-891-rooms`.
Spec: `HANDOFF-physics-891.md`, "Brief: making every solid from its drawing".
Scope: `src/world/reptileHouse/`, `src/world/library/`, `src/world/arcade/`.
Not `src/art/models/doorFrames.ts` (the castle agent's) nor `src/physics/*`.

## Instruments (all seed 5, headless; `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs <script>`)

- `scripts/physics/marches.mts --owner=X --per-kind=1000` — the brief's.
- `scripts/physics/rooms-marches.mts --owner=X [--kind=] [--list] [--list-from=against] [--control]`
  — the same walks, each `through` split: under (banded solid overhead),
  on drawing (standing on the drawn thing, lower than the old top), against
  (stopped by the drawing inside the old footprint), overhead, airborne,
  clear (nothing drawn there: the ones that matter; prints the gap to the
  nearest drawn solid). Floors = names ending 'floor'/'lawn'.
- `scripts/physics/rooms-doorways.mts [--only=reptile|library|arcade] [--control]`
  — doormat→front door band; flood from arrival (exit / den bands);
  every interact zone's stand spot. Control boxes every spot and blocks
  every band: everything must FAIL.
- `rooms-column.mts x z [radius step]`, `rooms-walk.mts cx cz bearing`, `rooms-inventory.mts [root]`.

## Before (seed 5, `marches.mts --per-kind=1000`)

- reptile: 457 solids, 290 kinds; stopped 2, onto 0, through 1265, no floor 2389
- library: 209 solids, 9 kinds; stopped 119, onto 0, through 156, no floor 1392, no clear start 5
- arcade: 23 solids, 7 kinds; stopped 16, onto 0, through 48, no floor 120

## Reptile after (all builders converted)

- marches.mts: stopped 841, onto 158, through 1753, no floor 164, no clear start 740
- rooms-marches: stopped 817, onto 160, under 78, on drawing 1480, against 35,
  overhead 2, airborne 170, **clear 36**, no floor 164. Control: clear 2695, under 753.
- clear 36 = 5 tortoise ride (moving, skipped) + 31 exterior: old 0.40 m
  discs at the head (25.6–26.3, 57.9) and under the tail/sign (31.6–33.4,
  48.7–51.2). Drawn chin/tail is 2.2–4.5 m above the ground there or absent
  from the column (`rooms-column`); she stands 0.06–0.26 m off the drawing.
- no floor 164: starts outside the hall walls, in the void (expected).
- rooms-doorways reptile: 0 failing (front door 3/3, exit, 20 stand spots);
  control 23/23 fail.

## Findings

- **Static batching detaches drawn meshes before the first flush** (for the
  coordinator): `Game` runs `batchParkStatics` right after `new World`, and
  it takes merged source meshes off their parents (`staticBatch.ts`
  `detached`). Pending solids are built at the first `physics.step()`, after
  that, so `drawnPieces` would read a detached mesh's local matrix as its
  world one. The library, arcade and reptile-house *outsides* are batched
  areas (`parkStatics.ts`), as are stalls, scenery, entrance, train. Fix
  belongs in `Game.ts`: `world.physics.flush()` before `freezeParkStatics`.
  The headless park does not batch, so marches cannot see it.
- The arcade room's south and east walls are **not drawn at all** (camera
  side): they can only be explicit invisible blockers (`physics.addStatic`).
- **Design changes the drawing makes (report, not bent):** reptile beds are
  drawn 0.16 m (kerb+soil), old solid a wall to 3.1 m — she now walks into
  the jungle beds (1480 "on drawing"). Noodle's island kerb 0.5 m: she steps
  onto the kerb, the mound stops her.
- **Enclosures are 'hull' on purpose**: open walls 1.45 m, jump 1.28 m
  (JUMP_SPEED 6.6, GRAVITY 17) — a 'mesh' ring is a pit she could not
  leave. Glass cases and frog jar 'hull' too.
- Drawn but never solid before: grotto rock, decorative bed rocks
  (rp-rock-b/c), hall ribs, stall awning/posts, stall shelf. Now solid.
- Skipped (moving): tortoise ride, Noodle's head (+ snout disc), the
  exterior's tongue (doormat). Keeper NPC + stock not solid.

## Progress

- [x] reptile hall shell (floor, walls, ribs)
- [x] reptile exterior, forecourt
- [x] reptile props (cases, enclosures, beds, planting, stall)
- [x] reptile doorway probe
- [ ] library room shell + den
- [ ] library furniture
- [ ] library exterior
- [ ] arcade room, cabinets, claw machine
- [ ] arcade exterior
- [ ] park-solids unbuildable check
