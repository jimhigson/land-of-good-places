# Handoff: Skyride first step onto its stairs, asked at placement

Branch `fix/cruiser-first-step`, off `origin/feat/combined-layout` 5446bf48d.

## Cause (seed 5 restart 0, combined passes 7 and 8)
`stairFootRefusal` bounded the ground at the toe against the drawn base there (`STATION_FOOT_BELOW`).
That bound models the first tread as flat, 1.5 risers over the toe. The station leans with the planet,
about 12° this far out, so the real step reads more:
- the drawn base rises 0.06 m from the toe to the tread's middle;
- the invariant's ray (down the local up, from 0.5 m over the tread in world y) lands about 0.1 m up
  the 0.6 slope.

The pose passed the bound with the ground 0.17 m under the base and measured 0.667 m.

## Fix (pushed)
- `stationFrame.ts` `firstStepOnto`: the one owner of the first-step question (toe, treads where drawn,
  a surface down the local up).
  - `skyCruiserBoardsFromItsStation` passes the physics world. Its messages are unchanged.
  - `stairFootRefusal` passes `drawnRampBelow`, the ramp's top face drawn before it is built. It
    refuses a step over `BUILDING_STEP_UP`, so the planner and the start-pose search try the next pose.
- `cruiserStation.ts` `LOWER_FLIGHT_RAMP` / `lowerRampAt`: the lower ramp's slope. `stationBuild.ts`
  now builds the ramp from it.

## Proof (scratch/first-step-proof.mts, on attempts8/5-r0.json)
- Control on the refactor: the old inline invariant code, `firstStepOnto` on the built ramp, and the
  planner's model all give entry 0.667 / exit 0.359. Model minus built is ≤ 0.2 mm.
- The old pose is now refused: "her first step onto the entry stairs would be 0.67 m".
- The real planner, re-run against the placement-time world:
  - that world is the colliders registered before the Sky Cruiser's first, in `Physics.info` build
    order, plus the plan's own path graph;
  - it picks (-53.92, 12.26) yaw -108.8 mirrored;
  - built into the world and measured on its own colliders: entry 0.399 m, exit 0.094 m (model within
    0.9 mm).

## Start-pose search (scratchpad start-poses.sh, seeds 0-3 x 2 layouts, base 5446bf48d against this branch)
It drops the stops whose first step would fail, on 4 of 8 layouts. Stops offered, before → after:
- 650 → 600;
- 1104 → 876;
- 1152 → 950;
- 1150 → 948.

No layout lost all its stops. The time is about the same: 0.4–2.3 s against 0.8–2.6 s.
