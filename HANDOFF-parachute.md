# HANDOFF: parachute (issue #1046)

Branch `feat/parachute-landing` = part 1, she can land. Part 2 (cloth canopy, pack, higher balloon, hint) goes on `feat/parachute-canopy`, stacked on it.

- **Cause:** `ParachuteJump.update` held her up (`wanted >= 0`) in the last 0.55 m whenever `guideTo` was set, and `commit` always sets it. She hovered for ever. Second cause: the landing needed `floorUnder === 0`, but anything drawn, even ankle-high, counted.
- **check:parachute** was never in package.json and crashed on its first ray (no `raycaster.camera`). Old code: 0 of 10 land.

Part 2, on `feat/parachute-canopy`:
- `chuteCloth.ts` is the cloth (fixed 1/120 s step), `Chute.ts` draws it, its strings and the pixel vanish; `herPack.ts` is her pack and the balls the cloth lies on. Chutes are owned by `BalloonRide` once she is down.
- `CRUISE_HEIGHT` 14 to 36. It rises straight to `SETS_OFF_AT` (still 14, so the deck's placement does not change) and climbs along the loop.
- "Use parachute" is an ordinary chip, offered only while `canJumpOut`.
- `Game.aloft` pushes the haze out while she floats down from high up.
