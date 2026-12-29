# Balloons sway (PR #1286)

- The snake balloon is modelled in `art/sculta/toy_balloons.sculta` (`pnpm run sculpt:toy-balloons`), one skin; `scripts/build-toy-balloons.mts` splits its colours into parts. `balloons.ts` treats it as any other kind.
- Its old faults: the body hung 9.8 cm over its knot, and at the fireworks any string was drawn 13 cm thick (a floor in dots of the screen with no ceiling).
- `world/wind.ts` owns the wind and the indoor draught. `balloonBunch.ts` `SAIL` is how much of it a balloon catches; `EDDIES` keep a bunch from moving as one; `TAUT` leaves the string enough to bow.
- Proof: `check:balloon-strings`, `test/wind.test.ts`, `check:held-balloons`.
- To look: `/spawn?pos=14,24&balloons=snake`, `/reptile-house?at=3.04,15.24&facing=225&balloons=snake`, `/fireworks?balloons=snake`.
