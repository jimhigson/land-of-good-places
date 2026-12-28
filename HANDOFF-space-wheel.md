# Space wheel handoff

Branch `feat/space-wheel`. Cars: `carPlan.ts` (numbers), `spaceCars.ts` (shapes), `carSwing.ts` (physics), `carRiders.ts` (children, pets).
`spaceWheel.ts` is what turns; `wheelProp.ts` stands it in the park, `gondola.ts` stands it round her in the ride, at the same size.
Links: `/ferris-wheel`, `/ferris?car=rocket|saucer|planet|moon`. Check: `check:ferris-cars` (shard 1).

Third pass (Jim: larger, two more cars): eight big cars, wheel radius 7.75 m, axle at 14.15 m, top under 23 m. It stands
where it did: nothing in park 5 gives way, and it stays inside the plot's 13 m circle that every rail and plot keeps out of.
`check:ferris-cars` measures that too, and everything the park stands near the wheel.
Triangles: live ride 56,366 in 213 draws, now about 43,400 in 27; live park wheel 9,394 in 30, now about 23,700 in 36 with a child in every car.
The ride's camera takes the shape of the window (`FerrisWheelRide.resize`; `check:ride-camera` holds it).
