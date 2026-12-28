# Space wheel handoff

Branch `feat/space-wheel`. Cars: `carPlan.ts` (numbers), `spaceCars.ts` (shapes), `carSwing.ts` (physics), `carRiders.ts` (children, pets).
`spaceWheel.ts` is what turns; `wheelProp.ts` stands it in the park, `gondola.ts` stands it round her in the ride.
Links: `/ferris-wheel`, `/ferris?car=rocket|saucer|planet|moon`. Check: `check:ferris-cars` (shard 1).

Before: ride interior 56,366 triangles in 213 draws; wheel in the park 9,394 triangles in 30 meshes.
After: ride 45,386 in 27; park 23,632 in 36, now with a child in every car and windows all round.
The axle went from 9.9 to 11.45 m so that no car passes through a child's head.
