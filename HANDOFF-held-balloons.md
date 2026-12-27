# Held balloons (feat/held-balloons-physics)

- `src/entities/balloonBunch.ts`: the physics (fixed 1/120 s; two weights and a 16-link string; taut it is pulled as short as it can be round her, slack it hangs).
- `src/entities/kidShape.ts`: her, measured off the model, for strings to lie against. `STEEPEST` matters: without it buns and spikes pump a bunch round for ever.
- `src/entities/HeldBalloon.ts`: what is round them this frame, and which hand. `balloonWalls.ts`: solids. `balloonPose.ts`: her arm. `TiedBalloons.ts`: ones tied to a counter.
- `Player.keepNameInView`: her name whole on the screen. `Game.tick` says where balloons are put away.
- Models: `pnpm run sculpt:toy-balloons`, sizes in `src/art/models/balloonShape.ts`.
- Proof: `pnpm run check:held-balloons` (MUTATE=hand|walls|lift|her go red), `test/entities/balloonBunch.test.ts`.
- See it: `/spawn?pos=14,24&facing=45&balloons=3` (0 to 6).
