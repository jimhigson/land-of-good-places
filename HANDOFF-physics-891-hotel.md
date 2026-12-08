# HANDOFF — #891 step 2, the hotel's solids from its drawings

Branch `feat/physics-891-hotel`, worktree `.claude/worktrees/physics-891-hotel`,
from `feat/physics-891` (6cb602a8). Spec: `HANDOFF-physics-891.md`, "Brief:
making every solid from its drawing (step 2)". Files: `src/world/hotel/*`
and a probe `scripts/physics/hotel.mts`. No PR, no merge: the coordinator
merges.

## Done (each committed and pushed)

- `interior.ts` `buildRoomShell`: floor slab `'mesh'` ('hotel floor'), every
  wall and lift-alcove wall `'box'` ('hotel wall'), partitions `'box'`
  ('hotel partition'); `fitLiftAlcove`: the car (floor, shell, rail) and the
  architrave + sill as `'mesh'` statics ('hotel lift car', 'hotel lift
  frame'). The car never moves (portal lift, `HotelLift`); its floor is the
  alcove's only floor (the room slab stops at the wall). Doors skipped.

## Findings

- **Baseline march** (`marches.mts --owner=hotel`, before any change): 319
  solids, 10 kinds, every walk `no floor` (416).
- **`marches.mts` cannot see through a thin solid.** `through` needs her
  middle 0.25 m into the old footprint, so anything under 0.5 m thick (a
  partition 0.4, a stair flank 0.44, a balustrade 0.3, a bedside part) can
  only ever come out `stopped`: traced, she walks to the flank's centre line
  (depth 0.16) and stands there, counted `stopped`. Its `--control` keeps
  only `'ground'` enabled, so indoors every control walk is `no floor`.
  Neither is mine to fix (shared instrument): `scripts/physics/hotel.mts`
  measures the hotel with a through test that also counts reaching the
  solid's centre, and a control that keeps the hotel's floors.
- **The tower is `no floor` in `marches.mts` whatever is built**: it looks for
  the floor by casting 14 m down from 3 m over the solid's top, and the tower
  is ~28 m tall. `hotel.mts` marches at it from the ground.
- Shared scratchpad: the agents share one scratchpad directory; keep files in
  `scratchpad/hotel/`.
