# HANDOFF — #891 phase 1, rooms area (castle, hotel, library, arcade, reptile house, spaces, art models, the sampler's files)

Branch `feat/physics-891-rooms` (reset onto `feat/physics-891-step4` bad89ebe;
the old step-2 `feat/physics-891-rooms` was fully merged), worktree
`.claude/worktrees/physics-891-rooms`. Brief: the coordinator's message +
`HANDOFF-physics-891.md` ("8 Dec evening"). Scratch: `scratchpad/rooms2/`.

## Goal (phase 1)
Every old-engine call gone from my files (registrations, queries, play bounds,
the `WalkSurfaces` sampler), proven by the probes with controls. No Collision.ts,
Physics.ts (except a new question at the end), Player/NPC/park files.

## Decisions
- **Play bounds are positional**: `src/world/spaceBounds.ts` `playBoundsAt(x, z)`
  (the space's edge, from `spaceAt`); nothing sets them. Readers outside my area
  still read `collision.playBounds` (stays the garden's once my setters go):
  Game.ts:2584 (camera leash), NavGrid (player's grid, `pinnedBoundary ??`),
  ParkMap, dismount, Parade, ParkTrain, journey, playerLattice → must switch to
  `playBoundsAt(her x, z)`. Until they do, look-around and the player's route
  lattice indoors use the garden's edge.

- **Constructors other areas call keep their shape**; a no-longer-used `surfaces`
  arg is `_surfaces: unknown` (phase 2 drops it).
- **Door frames**: `doorFrameSolid(physics, frame)` (one mesh solid);
  `PlacedDoorFrame.solid`.
- **Check instruments**: `scripts/lib/bodyProbe.mts` — `roomFor` (her column
  clear at floor+0.1), `standsAt`, `Walker` (her CharacterBody, world stepped
  per frame, optional jump-when-grounded). A collider made with `addStatic`
  (or a removal) is invisible to queries until `physics.stepWorld()` —
  `flush()` only steps when solids are pending.

## Baseline (before any deletion; scratchpad/rooms2/base, all exit 0)
castle.mts floods mall 10508/hall 9619/roof 8533; hotel.mts no problems;
rooms-doorways 0 failing (reptile 4908 cells, library 2629/2716, arcade 809);
movers 0 failing; rooms-marches reptile/library/arcade exit 0.

## State
- [x] baseline probes
- [x] spaceBounds + arcade (a0b3507e, eb350557); arcade tests 6/6 + 6/6,
      red run: cabinets unsolid -> 2 fail
- [x] reptile house src (old ring/roof/plinth/plates/walls/props/bay gone)
- [~] check:reptile-house ported; RED on 4 real findings (below). Header
      carries the #891 red runs (lagoon 17 red, open shell, beds 20 red).
- [x] check:doorframes ported (c163ab98, 2c77c7f7): her body through every
      exit, 4 gaits incl. 60 fps; red only on the castle's edge lanes until
      the castle fork's wall beside the door is solid. Red runs: tortoise at
      9.8 -> 6 lanes; narrowed frame control every run.
- [x] tortoise parked keep-out measured off its drawing; bay 9.4 -> 10.1
- [x] rooms-doorways off the sampler; test/arcade + test/lazy 35/35
- [~] scripts/physics/rooms-leash.mts written (walk+jump flood vs old bound,
      --control takes walls out); running per space
- [ ] rooms-marches.mts: delete once forks merge (old forEachSolid; vacuous
      now — no old solids in my owners)
- Forks (own worktrees, branch feat/physics-891-rooms-<b>, report to me):
  library a4a902c84a3a2aaab, castle a2c81b9fe578dd482 (both resumed 18:52
  after the rate limit); hotel a8dc24468bb5c1b3a resumed by the coordinator.
  Merge each into this branch when it reports.

## Findings for the coordinator (not fixable in my files)
1. **Jumps climb walls ~2 m tall** (`src/physics/CharacterBody.ts`): jumping
   whenever grounded against a wall, she is lifted by the step mid-air and
   counts as grounded on its top edge, so jumps again. Ring-wall test
   (.cache/rooms2/hop-diag.mts): 1.45, 1.7 and 1.95 m walls all cleared 8/8;
   with stepHeight 0 the 1.45 m one holds but 1.7 still clears. Breaks every
   "jump cannot clear it" design (reptile enclosures 1.45 m; 38/120 runs in).
2. **Noodle's island is climbable at a sprint** (mesh kerb+rock): 14 marches
   end on the rock 2.1–2.4 m up. Old design: island off-limits (disc to 2.4).
3. **Corner pocket** NW of the snake grove: the hull leaves one clear cell
   (-23, -17) between it and the corner — only reachable from the hull's top
   (finding 1).
4. **Log walk drawn 2.84 m wide** at node (-13, 0) against the 3 m path rule
   (old capsules were wider apart than the drawing).

5. **check:doorframes castle edge lanes**: no castle interior wall in physics
   beside the exit on this branch (castle fork's) — 33/995 lanes.

## Player-noticeable changes
- **The tortoise ride parks 0.7 m further east** (bay x 9.4 -> 10.1): its
  drawn head poked 0.19 m into the doorway's keep-out, and solid as drawn it
  pinned her against the door's right post, 0.2 m short of the exit band, on
  up to 32 of 162 straight walks out.
- Reptile beds are their drawn 0.16 m kerb+soil: she steps onto planting beds
  and walks through the foliage (old engine: walls to 3.1 m).
- Forecourt (no-plot parks only): an undrawn ring at the lawn's edge holds her
  on it (`reptile forecourt edge (not drawn)`), in place of play bounds.

## LEFT — for the successor (written 8 Dec ~20:00, branch head after this commit)

Done on this branch: arcade, reptile house (src + check), door frames
(`doorFrameSolid`, every caller), spaceBounds, check:doorframes,
rooms-doorways, test/arcade + test/lazy (35/35), tortoise bay, collider-fit
baseline for reptile/arcade/door-frame kinds. Physics.ts untouched (no new
question added).

### 1. Merge the three fork branches into `feat/physics-891-rooms`
Each has its own handoff on its branch (read it first):
- `origin/feat/physics-891-rooms-library` — `HANDOFF-physics-891-rooms-library.md` (stopped at c7a2f37a, last code 40926129: library src ported, tsc 0 at 1e962472 but not re-run since; check:library NOT run since its last fixes — its only full run was 395 pass / 98 fail and took 59 min against an 80 s baseline, cause unknown; rooms-doorways library --control now 52 red, plain run 54 ok; reds left are Player/NPC/StoryCamera on the old engine; possible real finding: the reading lamp's solid overhangs the desk)
- `origin/feat/physics-891-rooms-castle`  — `HANDOFF-physics-891-rooms-castle.md` (stopped at f9819095: castle wall beside the exit NOT done and not measured — that is what check:doorframes' 33 castle lanes wait on; check:benches ported, red on one real finding for Jim: from the roof garden's 0.55 m ledge she can jump the 1.60 m battlements and fall 229 m; physics/castle.mts §3 fails its own control; corner-turret check still cannot go red on the walk alone)
- `origin/feat/physics-891-rooms-hotel`   — `HANDOFF-physics-891-rooms-hotel.md` (stopped at 4dcdbf95: hotel src fully ported, tsc 0, physics/hotel.mts §2 green with its control red; check:hotel still exits 1 — its handoff lists which reds are the hotel's own and which are NPC/NavGrid/player ports; note beds are now too high to walk onto, only hop)
Expected conflict: `scripts/physics/rooms-doorways.mts` (library changed the
control boxes; this branch replaced `w.building.surfaces.sample` with
`groundAt` = `physics.groundBelow`) — keep both. After each merge:
`pnpm exec tsc --noEmit -p .` and `pnpm run typecheck:test`, exit codes, no pipes.

### 2. File by file, after the merges
Old-engine uses still counted by
`git grep -c -E 'collision\.(add|remove|restore|resolve|playBounds|kinded|forEachSolid|register|sample|markSolid)|surfaces\.sample|WalkSurfaces|setPlayBounds|forEachSolid|resolveMovement'`
(some hits are comments — read each):
- `scripts/physics/rooms-marches.mts`: **delete**. It compares old-engine
  solids (`collision.forEachSolid`, `building.surfaces.platforms`) with
  physics; my rooms have no old solids left, so it measures nothing.
- `scripts/physics/rooms-walk.mts`: 1 hit — swap the sampler call for
  `physics.groundBelow(x, fromY, z, reach)?.y` as rooms-doorways does.
- castle branch: `check-castle-floors.mts` (4), `scripts/physics/castle.mts`
  (1), `Building.ts` (4), `Shell.ts`, `floors.ts`, `index.ts`, `stepReach.ts`
  (3), `surfaces.ts`, `buildingFrame.ts`, `spaces.ts`, `SpaceManager.ts`.
  The brief says KEEP `Building.surfaces` and the groundSampler wiring (the
  player area reads it) and keep c7ea6e20 (`advanceRide` → `slideBody.drive(dt)`).
- hotel branch: `check-hotel.mts` (19), `Hotel.ts` (3), `interior.ts` (3).
- library branch: `check-library.mts` (1).
- `scripts/check-doorframes.mts`: rerun after the castle merge. Red today
  only on the castle's edge lanes (33/995, offsets ±3.15..3.20): there is no
  castle interior wall in physics beside the exit, so "without the frame"
  she slides past where a wall should stop her. Fix = that wall solid, its
  end at the gap edge (castle fork's area); never loosen the lane compare.
- `scripts/physics/rooms-leash.mts` (new): run once per space,
  `--only=reptile|library|arcade|hotel|castle`, then `--control` (walls out:
  every space must FAIL). Arcade: held (1514 cells, 17 min under load), but
  she stood 4.8 m up — it now prints what she stood on; that is finding 1
  (jump-climb) and should go to the coordinator, not be fixed here.
- `scripts/collider-fit-baseline.mts`: after the merges, drop the entries of
  library/hotel/castle kinds that are no longer registered with
  CollisionWorld (check each kind string with git grep first), as commit
  "collider-fit baseline: drop the entries…" did. Don't run
  check:collider-fit yourself (4 lanes × 0.5 GB); the coordinator's gate does.
- `test/arcade/arcadeRoom.test.ts`: the crowd agent says it "mounts the room
  at the origin". Checked: `buildFurnished` sets `roomRoot.position` to
  ARCADE_ORIGIN before furnishing; solids build at flush after
  `updateMatrixWorld`; it passes, and goes red (2) with the cabinets unsolid.
  If they meant something else, ask them which line.
- Readers outside my area that must switch to `playBoundsAt(x, z)`: see
  Decisions above (Game.ts camera, NavGrid, ParkMap, dismount, Parade,
  ParkTrain, journey, playerLattice).

### 3. Traps
- `addStatic` and any removal are invisible to queries until
  `physics.stepWorld()`; `flush()` steps only when solids are pending.
- Movers are posed only by `physics.step()`. A mover made before its object
  is placed sits at the build pose until the first step (the tortoise sat
  invisibly at the hall centre). Make movers after placing, and step once in
  a check before querying.
- Interiors are floating plates: past the hotel/library/reptile exits there
  is a 0.55 m slab lip, then void. Start marches on the floor and count or
  skip ones that fall (check-doorframes does both).
- Squat bodies (radius > height/2) reach under the floor: use
  `height ≥ 2r` and a column at floor + 0.1 (`bodyProbe.roomFor`).
- Measuring her body against a drawn mesh: raycast a DoubleSide clone,
  or a ray from inside a closed mesh reports nothing (check-doorframes
  `drawnNear`).
- The door frame stays `'mesh'`: boxing its posts made her stick MORE
  (the bevels round the corners off). The doorway snag was the tortoise.
- Pinch pockets: two solids nearer than her 1.24 m width beside a doorway
  hold her. 60 fps gaits find them; 1/12 s gaits alone did not.
- Machine load: at most two heavy headless scripts at a time; each builds a
  park. Kill your own by PID.

### 4. Findings still open (for the coordinator): 1–5 above.
