# HANDOFF: gentle hills on the ball (feat/gentle-hills)

Jim, 29 Dec 2026: "the ground is currently totally flat, on a ball, I'd like it to have
gentle hills too, again on the same ball, with the larger features built on landscaped
flattened areas realistically built up with banks if necessary. Train tracks etc can follow
the gentle hills. Generate fractal hills on top of the ball earth."

## Who owns the ground's height
- `src/world/hills.ts`: height above the bare ball. Three octaves of gradient noise read in 3-D
  on the ball by direction, seeded by the park's seed (integer hash, no trig: same bits
  everywhere); then level pads; then graded beds (railway, paths). `HILL_MAX` bounds it.
- Baked once (`shapeGround`, called by `parkPlan.setLayout`) into a 2 m lattice. The drawn
  terrain IS that lattice's triangles (`Garden.buildTerrain`), physics is the drawn terrain,
  and `terrain.ts`'s `terrainHeight` reads the same triangle: one number for all three.
- `src/world/groundPads.ts`: the one list of what gets a pad or a bed.
- Far ground: same noise by direction, whole planet, joined at the disc's rim vertices.

## What asks for the ground, and what hills do to it
- Nearly all of `src` already asks `terrainHeight` / `groundRadiusAt` / `placeOnSphere`
  (some 200 places) and follows by itself: walls, fences, lamps, trees, bushes, paths, fairy
  poles, stalls, station platforms, doormats, routes, cameras, crowd, pets, weather feet.
- `capHeight` users: the Rail Race's ring (`railRace/route.ts`: one height over the ball all
  round, set by the HIGHEST ground under it, so it stands up to 4-5 m over the dips);
  `procgen/world/parkLayout.ts` (its probe world is the bare ball; plots are placed in plan).
- Buildings are bent onto the ball about their own middle, so ground level *in the ball's
  frame* fits them exactly: hence pads.
- Heights kept in `parks/5.json` as plain world y: cruiser rails, slide chute, cruiser posts,
  slide legs. Lifted on reading by `prebuilt/ontoTheHills.ts` (TEMPORARY, goes with the solve).
- Saved answers that depend on the ground: lattices, waypoints, buried kerb, rail fence,
  tree line, far trees, slide shots, ball pile, balloon and picnic sites. `save:park-answers`
  works them out afresh; no solve.
- `GROUND_WAVE_MAX_DIP` (horizon culling, fog, far trees) is now `HILL_MAX`: the horizon test
  is that much more careful, so slightly more is drawn far off.

## Done
- Hills, pads, banks, beds; far ground; Rail Race ring eased over the hills; train bed smoothed.
- `easeSteepPlaces`: no lattice side over 8.5% on paving or 24% on lawn, pads and rail held.
- Paving split only where the ground folds by over 1.5 cm (`GeometryBuilder.buildOnGround`).
- `gentleGround.ts`: the limits and the one measure, used by generator and invariants.
- Solver: ground reshaped at layout, train and paths; a path graph on steep ground is refused
  naming the place; a desire street that climbs is nudged like any refused street.
- Three invariants written (`theHillsAreGentle`, `theRailwayIsGentle`,
  `bigThingsStandOnLevelGround`): NOT YET RUN, NOT YET PROVED RED.

## Left, in order
1. Look at it in a browser; fix the worst; links to main (port 6990, `vite preview`).
2. Run the three invariants, break each once; check:far-ground, check:park, test:geo.
3. Balloon and picnic: sited in the world build, padded only on reading the file back. Should be
   padded where they are decided.
4. Kerb dips under the grass at a few dozen spots (not cut to the folds as the paving is).
5. Costs before and after: triangles, draws, frame time (park, hotel, rail race); check:boot-chunk.
6. One solve of seed 5 (tell the Overseer first), then delete `prebuilt/ontoTheHills.ts`.

## Risks
- Pads take a third of the park, so banks meet: neighbours' levels are settled together.
- Paths squeezed between two pads can be steep (fixed at both ends).
- #1269 changes `parks/5.json` too; not committed here until the solve.
- A solve is 25-60 min or more; the checks about 16 min.
