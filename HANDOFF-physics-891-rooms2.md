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
