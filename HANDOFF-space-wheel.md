# Space wheel handoff

Branch `feat/space-wheel`. Cars: `carPlan.ts` (numbers), `spaceCars.ts` (shapes), `carSwing.ts` (physics), `carRiders.ts` (children, pets).
`spaceWheel.ts` is what turns; `wheelProp.ts` stands it in the park and `parkTurn.ts` turns it there; `gondola.ts` stands it round her in the ride, with her own car beside it.
`flight.ts` owns every moment of the ride (about 118 s): round to the top, off, space, hooked on, round to the launch pad.
The choice: `ui/PictureChoice.ts`, `carPictures.ts`, `Game` (`onChoose`), `FerrisWheelRide.requestBoard`.
Links: `/ferris` (asks), `/ferris?car=rocket|saucer|planet|moon` (does not), `/ferris-wheel` (stands by it).
Checks: `check:ferris-cars` (clearance, swing, turning, letting go, hooking on), `check:ferris-sights` (what she sees, the words, her pet, leaving in space), `check:ferris-choice` (browser).

Eight cars, wheel radius 7.75 m, axle at 14.15 m, top under 23 m, inside the plot's 13 m circle.
In space the park is neither drawn nor stepped.
`convoy.ts` owns the other children's flights (on `flight.ts`'s clock), `passes.ts` how the four in space come by, `dust.ts` the dust (quarter size, `weather/screenPass.ts`), `outsideView.ts` the view from outside.
`warm()` in `FerrisWheelRide.ts` makes every shader at boarding: whatever is added to the ride must be in it.
Limits on draws and triangles: `check:render-budget`, scenes `ferris: wheel`, `flight`, `space`.

`feat/space-wheel-ci` is this branch joined with `fix/ci-green-3` and `fix/slide-steps-once`; `feat/space-wheel` is left as it was.
