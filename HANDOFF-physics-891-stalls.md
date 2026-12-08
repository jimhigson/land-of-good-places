# HANDOFF — #891 step 2, the stalls and shops

Branch `feat/physics-891-stalls` (from `feat/physics-891`), worktree
`.claude/worktrees/physics-891-stalls`. Spec: `HANDOFF-physics-891.md`,
"Brief: making every solid from its drawing (step 2)".

## Files and state

- [x] `minigames/stallProp.ts` + `stalls.ts` — six mini-game booths
      (`StallProp.solids`; removed/remade on `boothPlacement`).
- [ ] `world/FacePaintStall.ts`
- [ ] `world/KeychainShop.ts`
- [ ] `minigames/dodgems/plot.ts` (+ `car.ts` for the parked car's parts)
- [ ] `minigames/waterFight/plot.ts`
- [ ] `minigames/ferrisWheel/wheelProp.ts` (via `world/AnchorPlots.ts`)
- [ ] probe `scripts/physics/stalls.mts`: stand spots, doorways, thin kinds

## Measuring

`/private/tmp/.../scratchpad/stalls/march-mine.sh <out> [--control]` runs the
march for `dodgems`, `ferris`, `pool`, `water`, and `stall` owned by `booth`.

Before (seed 5, stopped/onto/through/no floor):
dodgems barrier 0/0/192/0, car 0/0/16/0, post 56/0/0/0, tree 0/0/14/0;
ferris deck 0/0/6/0, deck rail 16/0/0/0, wheel leg 0/0/32/0;
paddling pool rim 452/0/0/0; water fight hedge 0/0/16/0, sprinkler 8/0/0/0,
water gun rack 0/0/8/0; stall awning 0/0/56/0, stall booth 39/0/287/0,
stall parasol 0/0/8/0.

**The march is blind to thin solids**: `through` needs her middle 0.25 m
inside the old footprint, so a footprint thinner than 0.5 m can never be
`through`. The control (everything but the ground removed) gives the same
`stopped` for pool rim (452), dodgems post (56), deck rail (16), sprinkler
(8), and 39 of the booth walls. Those need the stalls probe.

## Findings

- **Static batching empties groups in the live game.** `Game` runs
  `batchParkStatics` before the first `physics.step()` (the first flush), and
  a batched source mesh is taken off its parent (dodgems, water fight, ferris
  legs) — its `matrixWorld` stays as baked, so a *mesh* passed to
  `physics.solid` still builds right, but a *group* traversed at flush finds
  nothing. So every solid here is given meshes, never a group. The headless
  park never batches, so the march cannot see this. For the coordinator: a
  `world.physics.flush()` straight after `new World(...)` in `Game` would
  close it for everyone.
