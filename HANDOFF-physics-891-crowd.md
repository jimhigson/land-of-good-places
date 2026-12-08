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
- [ ] NavGrid from physics questions; build time before/after
- [ ] ParkMap, pickWalkable, wildKeebKerb, journey/poiGraph/attractions
- [ ] nav checks, park-map, pet-slide

## Red runs (this branch)
- npc-separation: `--mutate` (no stepAside) red: 0 of 900 frames stepped
  aside; `--mutate=ghost` red: bodies 0.927 m apart (floor 1.00).
- npc-hop: `--mutate=lean-hop` red (drift 0.63 m, across 0.64 vs 0.12);
  `--mutate=slow-walk` red (0.90 of asked). Also red for real before fixes:
  landing left her 3.6 cm up (drift 0.0194 m at 120 m) and outward walk
  covered 0.70 at 120 m.
- npc-jitter: red for real before fixes: Hugo 13.25 m/s off a kerb (f586),
  Hugo 1.004 m own step off the train at Sunny Side (f7013).

## Behaviour changes (game terms)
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
- `railRace/exitCrowd.ts` passes `collision` to `resolveDismountGroup`
  (player's dismountGroup.ts) — the player area's to port.
- `Player.nudge` no longer called by the crowd (check-solids still uses it).
- `CharacterBody` (shared): the frame a hop lands leaves the body 3.6 cm up
  (the next move settles it). Fine for her (moves every frame); the crowd
  handles it (`CrowdBody.resting`).
- NpcSystem's `groundSampler` constructor param still feeds route planning
  (NavGrid) until the lattice is physics-built.
