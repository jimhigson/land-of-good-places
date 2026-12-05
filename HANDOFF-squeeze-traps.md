# HANDOFF — squeeze traps in the collision engine (#843, #849, #741, #838)

Branch `fix/squeeze-traps`, worktree `.claude/worktrees/squeeze-traps`, off
main c5fffc36. Engineer, Opus. Jim asked directly: fix the class in the engine,
not the park layout. Visible change, so Jim signs off the preview.

Node: this machine's default is 25.6.1; use
`export PATH=/opt/homebrew/opt/node@26/bin:$PATH` (26.13.1) for scripts/checks.

## Measured root cause (main c5fffc36)

Scratch repros live in `scratch/` (untracked, never committed):
`seed5.mts`, `trace5.mts`, `real5.mts`, `train.mts`, `train2.mts`. Run with
`LGP_SEED=<n> node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scratch/<f>.mts`.

### Seed 5, wall and bush (#843)

The sprint from (-23.89, 59.81), steered at (-27.35, 61.81) on every frame
(holding the stick on the starting bearing does *not* reproduce it), wedges
her 0.244 m in both SimPlayer and the real Player.

- **Entry.** Frames 27–31 she walks along the knee-high wall's top. At frame
  32 she steps off its north edge into the slot. The step-down hold asks
  `dropWedges`, whose oracle `settlesWedged` runs 30 frames of `resolve` with
  no stick held. Those frame-by-frame two-pass pushes walk the probe out
  sideways along the wall face, so it answers "fits" (`false`). She falls
  and lands 0.251 m deep at frame 43.
- **Trap.** `resolveAmong`'s two passes (circles first, walls last) have a
  fixed point with overlap left over. The bushes push her south, the wall
  pushes her north, and she stays 0.244 m into bush #1396 on every frame.
  The pinch guard only refuses deeper steps.
- In the real Player the wedge rescue fires after 0.58 s, and with the stick
  held she walks back in. The second time she stands 0.44 m inside the
  wall's body at ground level, which is not counted as a wedge because the
  top is within a step.

### Seed 0, carriage and fence (#849)

The train is stopped at 272.8; she drops from (-75.41, -12.5, -16.90).

- She falls into the 0.9 m gap. `liftOutOfSqueeze` lifts her 0.95 m onto the
  carriage top with only her body's edge touching it: overlap 0.000, and her
  centre is 0.69 m off the roof.
- From that perch every step is a 1 m drop into the crack. `dropWedges`
  correctly says yes, the hold puts her back, and she is frozen 8/8 with a
  wedge depth of 0. The wedge rescue never fires.
- On #820's branch the lift does not happen; she lands in the gap and is
  held by the same two-pass fixed point.
- Seed 7 at 10.9 from (41.21, -2.79, -10.30) on main: she lands 0.103 deep
  and is frozen 1 of 8 ways. #820's slot fill changes that geometry.

### Common cause

The resolve and every standing.ts oracle (`settlesWedged`, which feeds
`dropWedges`, `crackFloor`, `liftOutOfSqueeze` and `nearestFit`) answer
"does she fit here?" with per-solid pushes taken in turn. Between two solids
closer together than she is wide, those pushes reach a fixed point or drift,
so the answer is wrong.

## Plan

1. `CollisionWorld`: one exact least-distance solver ("fit").
   - Candidates: the projection out of each single solid, plus the pairwise
     points where solid outlines cross.
   - A candidate must be clear of everything, and must be a **proper
     escape**: no solid she is in gets deeper along the way (depth is
     concave along a line, so checking the start of the segment suffices),
     and the segment never crosses a solid she is not in.
2. `resolveMovement`: when the pushes leave residual overlap, use the
   solver. From a clear start, never resolve forward of the stepped point,
   so she stops at the mouth of a slot.
3. `settlesWedged`: the solver, not 30 frames of pushes.
4. Perch: a top that holds her only by her body's edge becomes a stand on
   it (moved there by the solver), or is not taken at all.

## Coordination

- #842 (`eng/sphere-locomotion-2`) adds `carry` inside `resolveMovement`'s
  sub-step loop.
- #820 (`fix/bridge-abutment-slot`) adds a carry guard to the same
  pinch-guard block, threads a meet point through `contactWith`, and adds
  `perchFloor` and a `previousPosition` cap on `nearestFit`.
- #840 only adds `addMovingDrawn`/`moveDrawn`.
- Add new stages; do not rewrite their lines. Do not merge their branches.

## Status

- [x] root cause measured, Overseer told
- [ ] solver + unit test (red on main first, geometry pasted)
- [ ] invariant in test/procgen/invariants.ts
- [ ] check-solids exemptions and census run-up bug (#843 part 2)
- [ ] frame cost
- [ ] check / test:procgen / build, PR, preview
