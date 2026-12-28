# Space wheel handoff

Branch `feat/space-wheel`. Cars: `carPlan.ts` (numbers), `spaceCars.ts` (shapes), `carSwing.ts` (physics), `carRiders.ts` (children, pets).
`spaceWheel.ts` is what turns; `wheelProp.ts` stands it in the park, `gondola.ts` stands it round her in the ride, at the same size.
Links: `/ferris-wheel`, `/ferris?car=rocket|saucer|planet|moon`. Check: `check:ferris-cars` (shard 1).

Second pass (Jim: chunkier, bigger cars): six cars 35% bigger, rims 2.7 times as thick, rims further apart, axle at 11.95 m, top still under 18.9 m.
Triangles: live ride 56,366 in 213 draws, now 36,465 in 27; live park wheel 9,394 in 30, now 20,578 in 36 with a child in every car.
The ride's camera now takes the shape of the window (`FerrisWheelRide.resize`; `check:ride-camera` holds it).
