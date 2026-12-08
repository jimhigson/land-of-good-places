# HANDOFF — #891 phase 1, the crowd area (NPCs, pets, parade, route lattice, park map)

Branch `feat/physics-891-crowd` (from `feat/physics-891-step4`), worktree
`.claude/worktrees/physics-891-crowd`. Read `HANDOFF-physics-891.md` first.

## Scope (mine)
`src/entities/npc/**`, `src/entities/parade/**`, `src/world/NavGrid.ts`,
`playerLattice.ts`, `pickWalkable.ts`, `src/ui/ParkMap.ts`,
`library/LibraryKids.ts`, `library/libraryKidDriver.ts`,
`arcade/wildKeebKerb.ts`, `railRace/exitCrowd.ts`, and their checks.
`CharacterBody.ts` is NOT mine (an edit to it was refused): new physics
questions go at the end of the "questions" section of `Physics.ts`.

## Findings (seed 5, Node, M-series)
- **A controller move per crowd body is far over budget.** 30 bodies
  walking the park on `CharacterBody.move` (`crowd-lab2.mts`): median
  89 µs, mean 154 µs a body a frame; pressed against the fountain 804 µs,
  open ground next to another body ~300 µs. Budget (Jim): all character
  collision ≤ 10% of 8.3 ms ≈ 0.83 ms.
- **The cheap questions are cheap** (`crowd-lab3.mts`, 400 spots on the
  ground): a ray down 2.0 µs, a body-sized `standsClear` 5.0 µs (1.2 µs
  with the ground left out), a capsule cast down (`floorBelow`) ~40 µs.
  `ground-cost.mts`: the ground is one 18,394-triangle mesh (−127..127 m,
  y −40.8..0.2); against it a capsule touch is 6.8 µs, a capsule cast down
  15.9 µs, a ray 2.4 µs; tiling it does not help.
- **Design chosen: a controller each, with a quick path.** A crowd body
  walking open ground asks "the floor under where this step ends, and does
  my body fit there?" (a ray + `standsClear`, ~7 µs); only when it does not
  (a kerb, a wall, someone in the way, a hop, a drop) does it run the full
  controller. Same rules as hers: the controller decides every move that
  meets anything.

## State
- [x] cost measured, design chosen
- [x] `CrowdBody` (src/entities/npc/crowdBody.ts) + `Physics.restsAt` (new
      question, end of Physics.ts's questions); NpcCharacter on it
- [x] NpcSystem: stepping aside (a walk) replaces push-apart; nobody nudges
      her; blob pets are bodies; pinned pets + parade members embodied
      (`ParadeMember.embody`); Parade's solids/resolve/closedAt gone
- [x] crowd-frame.mts: seed 5, 24 kids + residents + 2 blob pets + 3 named
      pets + 8 companions following her: ~595 µs/frame all told, every child
      stepped every frame (budget 830). Walks ~475, afterStep ~108.
- [x] checks: npc-separation (rewritten), npc-hop (rewritten, real park),
      npc-sim-lod, npc-jitter, presence, dispersal, crowd-cull,
      speech-bubbles step physics; all green
- [x] ParkMap: floor under a tap = `physics.groundBelow`; "can she walk
      there?" = `physics.restsAt` (her body, people aside); park edge is its
      own solids. Probe `scripts/physics/park-map-reach.mts` (seed 5: 5727
      points, 4348 yes, every yes is somewhere her body let go stays within
      0.35 m — worst 0.29 m off a bush top; 237 trees/lamp posts, 0 yes).
- [x] wildKeebKerb habitat: `physics.standsClear` 4 cm over the floor (the
      room's confetti is baked 2 cm proud into the shell's body). Its test
      now mounts the room where `Arcade` does (its solids were 900 m off) and
      has a physics control (body in the claw machine: 30 cm deep).
- [x] `Physics.restsAt` asks "touches nothing" (plain capsule), not "clear
      by 0.9 skin": terrain rises mm across her width and refused 1 in 40
      open-ground points. A shape cast is exact but cost +160 µs/frame for
      the crowd (A/B, crowd-frame) — rejected.
- [ ] **NavGrid from physics — NOT DONE, blocked** (see below)
- [ ] pickWalkable, journey/poiGraph/attractions/petRoute, Parade.routeTo:
      still on the walk sampler; they feed / follow NavGrid, move with it.
- [ ] nav checks (nav-routes, nav-spaces, nav-warm, nav-frame), pet-slide:
      unchanged (they measure NavGrid, which is unchanged).

## NavGrid: why it is not on physics yet
1. **procgen lays NavGrid over its generation-time CollisionWorld**
   (`procgen/world/parkLayout.ts:424, 530`; `test/procgen/parkFacts.ts:3089`)
   — the park area's files, and the checked-in parks were decided by it.
   Moving the lattice to physics needs the generator on a physics world
   first, or the parks change. Park area's call.
2. **Physics has no change counter.** NavGrid patches itself when the
   world changes (`CollisionWorld.revision` / `forEachChangeSince`): rooms
   furnish lazily (the arcade). A `revision` on `Physics` touches
   addStatic/remove (shared code, not the questions section).
3. **Cost.** `scripts/physics/nav-lab.mts` (seed 5, load average 14–93 —
   numbers relative only): today's `playerNavGrid.layNow` 3.9 s; per cell
   "rays down for every up-facing floor + restsAt" 16.3 s; with a 4 m tile
   pre-pass 15.4 s (the pre-pass box meets a bush or lamp almost everywhere).
   ~4x today. Cheaper design wanted: rays from a step over a known level,
   not from 30 m (tree canopies are up-facing "floors"); pre-pass leaving out
   scenery that stamps no more than its own footprint.
   Free cells agree on 64,464; only-today 5,408 (bush foliage now solid,
   etc.); only-physics 8,085 (old keep-outs beyond drawn walls).
4. **Movers: chosen** — left out of the lattice (a train's pose at build
   time is wrong a second later); bodies meet movers when they walk.


## Red runs (this branch)
- npc-separation: `--mutate` (no stepAside) red: 0 of 900 frames stepped
  aside; `--mutate=ghost` red: bodies 0.927 m apart (floor 1.00).
- npc-hop: `--mutate=lean-hop` red (drift 0.63 m, across 0.64 vs 0.12);
  `--mutate=slow-walk` red (0.90 of asked). Also red for real before fixes:
  landing left her 3.6 cm up (drift 0.0194 m at 120 m) and outward walk
  covered 0.70 at 120 m.
- npc-jitter: red for real before fixes: Hugo 13.25 m/s off a kerb (f586),
  Hugo 1.004 m own step off the train at Sunny Side (f7013).
- After the restsAt change (8 Dec), all green: jitter (worst step 0.454 m,
  speed 4.462 m/s), separation, hop, sim-lod, presence, dispersal, perch,
  speech-bubbles, crowd-cull, trace-npc-driver. Red, one each:
  sim-lod `--mutate=drop-banked` (212.5 cm off, 38.3 allowed); presence
  `--mutate` (nobody marked); dispersal `--mutate` (all to one attraction);
  perch `--mutate 0.5` (head 0.54 m over tree 5); speech-bubbles
  `--mutate-anchor` (35.30 m adrift; `--mutate-text-gate` asserts nothing at
  390x844 — needs the wide view); crowd-cull `--mutate=uncull` (18).
- test/arcade/wildKeebKerb.test.ts: the new physics control went red with
  the physics measure blinded (0.0 cm in the claw machine, needs > 25).
- park-map-reach: `--mutate=blind` red (510 failures: 237 posts said yes,
  bodies moved up to 3.83 m).

## Behaviour changes (game terms)
- The map says "Can't walk there!" to a tap in a bush's leaves, a building's
  drawn walls, anything drawn solid — and no longer to the invisible
  margins round buildings the old engine kept (seed 5, 2 m grid: 268 points
  newly refused, mostly bushes; 182 newly allowed, mostly beside buildings).
  A tap on a low bush top is a yes: she steps up onto it.
- Children, their pets and her companions are solid bodies: she bumps into
  them, they bump into each other and walk round things, step up kerbs.
- Children keep their personal space by stepping aside (walking), not by
  being shoved; they never push HER any more — she bumps into them and they
  step aside (they used to nudge her half the overlap).
- A child let go somewhere she doesn't fit (off the train, out of a tree,
  off the bus, off a story cushion) walks out to the nearest spot she fits
  at 3 m/s.
- Blob pets and named pets left > 8 m behind (owner got off a ride) are put
  down beside her.
- Companions following her no longer have their target pushed out of
  solids: their bodies walk round corners the spring cuts.

## Left for other areas / phase 2
- **Shared `Physics.floorBelow`/`standingSpot` (fitsAt)**: the capsule cast
  down from a step up catches on the top edge of a knee-high fence beside the
  spot and calls that a floor (seen at (11.9, −29.2) and (47.9, −47.2), seed
  5: "rests" 0.59 m up on the railway fence). Needs a contact-slope check
  (`normal1` is the touched collider's, world frame). Affects every
  put-down. Not mine to edit.
- `test/arcade/arcadeRoom.test.ts` (rooms area) furnishes the arcade into a
  room root at the origin, so its physics solids are 900 m from where it
  asks; harmless today (it asks CollisionWorld), wrong once it asks physics.
- The arcade shell's body includes the confetti, 2 cm proud of the floor.
- `railRace/exitCrowd.ts` passes `collision` to `resolveDismountGroup`
  (player's dismountGroup.ts) — the player area's to port.
- `Player.nudge` no longer called by the crowd (check-solids still uses it).
- `CharacterBody` (shared): the frame a hop lands leaves the body 3.6 cm up
  (the next move settles it). Fine for her (moves every frame); the crowd
  handles it (`CrowdBody.resting`).
- NpcSystem's `groundSampler` constructor param still feeds route planning
  (NavGrid) until the lattice is physics-built.
