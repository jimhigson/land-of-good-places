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
- [ ] crowd body (quick path + controller), NpcCharacter on it
- [ ] NpcSystem: separation as steering, no nudging her, pets
- [ ] parade members on bodies
- [ ] NavGrid from physics questions; build time before/after
- [ ] ParkMap, pickWalkable, wildKeebKerb, journey/poiGraph/attractions
- [ ] checks

## Behaviour changes (game terms)

## Left for other areas / phase 2
