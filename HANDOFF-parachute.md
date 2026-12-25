# HANDOFF: parachute (issue #1046)

Branch `feat/parachute-landing` = part 1, she can land. Part 2 (cloth canopy, pack, higher balloon, hint) goes on `feat/parachute-canopy`, stacked on it.

- **Cause:** `ParachuteJump.update` held her up (`wanted >= 0`) in the last 0.55 m whenever `guideTo` was set, and `commit` always sets it. She hovered for ever. Second cause: the landing needed `floorUnder === 0`, but anything drawn, even ankle-high, counted.
- **check:parachute** was never in package.json and crashed on its first ray (no `raycaster.camera`). Old code: 0 of 10 land.
