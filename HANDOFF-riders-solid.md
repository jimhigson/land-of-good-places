# Handoff: #826 review round (riders solid, one resolve owner, rider-push guard)

Branch `fix/riders-walled-off`, PR #826. Halted by Jim on 3 Dec to save tokens. Nothing heavy has been run on this round yet.

## Review asks (coordinator, comment 7368772329)
1. **Riders solid like furniture.** She can't walk into a riding child. If she lands inside one she is put out the least way, never further than touching, and never left inside.
2. **One resolve owner.** The walk and `Player.nudge` share one function.
3. **Rider-push guard.** Nothing asserted "a rider never pushes her" while she moves. Add it, and prove it red by reverting `walledOff`.
4. **Merge main** (b0bb1b8a or later) before the next push for CI. **NOT DONE YET.**

## Done (typechecks: `pnpm exec tsc --noEmit` and the `tsconfig.test.json` project, both exit 0)
- **8c191725, `Player.resolveMove` + `moveStart`.** This is the single ask of the world. The walk calls it with `(dt, stepping, followSample)` and `nudge` calls it with `(Infinity, walkStepping && !fromASeat)`. CI has not run on it.
- **WIP commit (unproven), `ParkTrain.riderBodies`.**
  - One moving disc per seat: `addMovingBox` with rounding `RIDER_RADIUS` (= `NPC_RADIUS`, 0.5), `toppedNarrow(0)`, top `CAR_FLOOR_Y + KID_HEIGHT`, kind `RIDER_KIND` ('train rider').
  - Each disc is registered once and removed, the way `LibraryOwl.body` is.
  - `seatRiders()` (called at the end of `carryPassengers`) restores or removes each disc so it is in the world exactly while a child is carried in that seat.
  - `moveRiderBody` places it every frame from `moveBodies`.
  - `walledOff` stays: riders are still out of the push-apart, and the world body now does the solidity.
  - In `NpcSystem`, `childSeated` is now just `character.seated` (its `onTheTrain` half was dead).
- **check-solids clause 13 (unrun).**
  - `pieces` now excludes `RIDER_KIND`.
  - "Standing on it" skips a spot whose car got a rider after the list was taken (`takenSince`), because a rider's car has no room for her.
  - New "riders are solid" clause:
    - She walks at the rider from the platform, then along the car pressed into its side.
    - She is put down in the car's middle, inside the rider, and let go for 3 s. The clause asserts she gets out within `(touching - startGap) / MAX_DEPENETRATION_SPEED + 0.1` s and never goes further than touching + 0.02.
    - She then walks at the rider.
    - Every frame, the gap must be at least `RIDER_RADIUS + PLAYER_RADIUS - 0.02`.
  - New "a child riding never pushes her" clause: `player.nudge` is wrapped, and any nudge with no on-foot child within `PLAYER_SEPARATION + 0.05` counts as a shove from a rider.
  - Prove modes:
    - `riders-ghosts` (new): `seatRiders` becomes a no-op, which is the 80b05844 behaviour.
    - `riders-push-her`: now reverts `walledOff` only, so riders act as walking children (the reviewer's case A).
    - The docs for both are updated.

## Next
1. Run under `nice -n 15`, one job at a time: `SOLIDS_SKIP_CENSUS=1 pnpm run check:solids-park` (ignore the two census-artifact ✗ lines). Read the two new say lines. If the put-down leaves her pinched between the rider disc and the backrest (car-local seats at z=±0.5, backrests at ±0.78), decide what "least way out" means there.
2. Prove red:
   - `SOLIDS_PROVE=riders-ghosts` should fail on the gap.
   - `SOLIDS_PROVE=riders-push-her` should fail on shoves.
   - Also run the new clause against 80b05844's src, as the coordinator asked, shimming the `RIDER_*` imports to `NPC_RADIUS` / 'train rider'.
3. Run `check:library` (fromASeat is unchanged) and `check:solids` core.
4. Merge origin/main, push, and wait for CI to go green. Send the head sha to the coordinator ("main"), and tell #807 (a949256f305b678e5) that check-solids changed again: its conflict now also covers the `takenSince` and riders-are-solid hunks.
5. Update the PR body (`scratchpad/train-ride-physics/pr-body.md`, then `gh pr edit 826 --body-file`).
