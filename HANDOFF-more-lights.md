# More lights (feat/more-lights)

Jim, 26 Dec 2026: platform lamps, arcade strings, headlights, some trees, statue spotlights.

- Platform lamps: `LampPosts` takes `raised` feet from the rides (`lampFeet`). The Rail Race's go when its platform does.
- One owner of fairy bulbs: `world/FairyBulbs.ts` (one mesh, one flare). Fed by `FairyLights`, `TreeLights`, `woundTrees.ts`, `arcade/lights.ts`.
- Headlights: `fastCoaster/headlights.ts`, per train (`ThrillRide.frontCars`); the beam is a cone in `core/bulbLightShader.ts`, for the 2 trains nearest her. feat/coaster-trains builds on it.
- Statue: `world/StatueLights.ts`; light only on materials defined `STATUE_SPOTS`; a shadow map a lamp, drawn while somebody is in its beam. The lamp is `art/sculta/statue_light.sculta` (`pnpm run sculpt:statue-light`).
- Invariants (`test/procgen/invariants.ts`): platformLampsAreInNobodysWay, theStatueHasItsSpotlights, woundLightsLieOnTheirTrees.
