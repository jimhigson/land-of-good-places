# HANDOFF: one Skyride release (feat/skyride-all)

Joins #1329 (gentle track), #1324 (castle tunnel, pauses), #1327 (cars leave the station by themselves), #1332 (pets).

- Track: limits and measure in `src/world/coaster/comfort.ts`; the generator's line in `procgen/world/coaster/gentleLine.ts` and
  `gentleProfile.ts`. Park 5 keeps its layout: `scripts/refit-skyride.mts`, then `pnpm run save:park-answers`.
- Castle: `coaster/hallRun.ts`. Station: `world/moveUp.ts`. A train standing at a knight or for its turn at the castle does
  not count as standing behind another at the station (`Car.held`).
- Three trains, not four: the hall takes one per 33 s, a lap is 85 s, and a fourth stood 45 s of every lap.
- OPEN: `check:prebuilt-park` and `check:swept-bus` lay park 5 out afresh at restart 2, which this generator does not finish
  (Library path, railway). Restarts 0 to 13 tried: 4, 11 and 13 made whole parks, none accepted. In 4 the Skyride went into the
  Spooky House's roof (10 m), which `tallObstacles` has never listed.
