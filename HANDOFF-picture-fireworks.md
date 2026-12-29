# Picture fireworks
- "End show": `FireworksShow.endLabel`, read by `ScreenControls.setRideEnd` through `Game.endableRide`.
- Drawings: `src/world/fireworks/pictures.ts` (points). Sparks: `sparks.ts` `pictureOf`; the hang, drift and wheel turn are `aHang` in `art/effects/flyingSparks.ts`. Shots: `picture(...)` in `programme.ts`, takes 3 and 4 in `shots.ts`.
- `/fireworks?show=keeb|ripika|train` starts 1.5 s before that shot.
- `check:fireworks` (shard 14): the button and the three pictures, headless.
