# Handoff: Skyride approach paving under the slide's legs

Branch `fix/cruiser-approach-clear`, off `origin/feat/combined-layout` 9e5c779e4.

## Cause
The castle and its slide legs are built (World.ts ~258) before the Skyride's station. Each leg keeps
2.8 m off the paving drawn by then. The station's two approaches (3.4 m wide) are laid later
(~395), so nothing kept them off a leg. Seed 5 restarts 3 and 5 failed `noDrawnPavingUnderASolid`
this way.

## Fix (done, pushed)
- `stationWalks.ts` owns the paved walk: `pavedWalk`, `STATION_APPROACH_WIDTH`.
  `Coaster.stationApproaches` lays exactly that.
- `stationWalks(..., paved)` adds a paving screen. A way whose paving is refused is passed over;
  with no way left, the pose is refused and the planner tries the next one.
- `station.ts` `approachPavingRefusal` screens the drawn ribbon (`drawnSamplesFor`) every 0.5 m. It
  uses a column the ribbon's half-width plus `PATH_KERB_OVERHANG` round, `kidHeight` tall, against
  solids only (`StationWorld.solidUnder`, new). The height is child-tall, as the desire streets'
  screen is.

## Proof (scratch/replan.mts; copies in scratchpad/approach-clear/)
The instrument runs the real `planCruiserStation` on a hydrated attempt, against the world less the
Skyride's own colliders. The proof was rerun at the 0.5 m ask step.

Instrument control: with the screen off (`NOSCREEN=1`) it re-picks the stored pose on both files.

| file | old paving (control) | new paving | new pose |
|---|---|---|---|
| 5-r3 | exit approach: foot of leg (-23.03,-15.20) 0.19 m under paving+kerb; 4 up-ray cells under the leg | 0.66 m clear; 0 cells | a different pose, (-31.34,-2.66) |
| 5-r5 | entry approach: foot of leg (35.82,-8.58) 0.60 m under; 26 cells | 0.28 m clear; 0 cells | the same pose, another entry way |

Planner time, screen on against screen off: 5-r3 2.4 s against 0.6 s (it tries more poses);
5-r5 1.3 s against 0.9 s.
