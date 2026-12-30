# HANDOFF: gentle hills on the ball (feat/gentle-hills, PR #1297)

Jim, 29 Dec 2026: "the ground is currently totally flat, on a ball, I'd like it to have
gentle hills too, again on the same ball, with the larger features built on landscaped
flattened areas realistically built up with banks if necessary. Train tracks etc can follow
the gentle hills. Generate fractal hills on top of the ball earth." And, having seen them: "The
hills look ok to me. Let's get them finished including updated procgen but with parameters that
I can tune later for height and width of the hill terrain."

## Tuning
`HILL_HEIGHT` and `HILL_WIDTH`, top of `src/world/hills.ts`. Change one, run `pnpm run solve:parks`: it turns down a park laid out for
other hills and lays out a new one, 18 minutes at today's numbers. Parks have been found at 6 and 10.3 m high, 90 m wide.
None at 13 / 90 or 10.3 / 140 in 18 layouts each; 16 / 90 is too steep for the railway. See #1322. If the hills are too steep
to build on it stops after three goes and says which limit was met (`scripts/lib/beatenByTheHills.mts`).

## Who owns the ground's height
- `src/world/hills.ts`: fractal noise read by direction on the ball, seeded by the park; then level
  pads; then graded beds. Baked into a 2 m lattice whose triangles are the drawn ground, the
  physics and `terrainHeight`: one number for all three.
- `src/world/groundPads.ts`: the one list of what gets a pad or a bed.
- `parkPlan.ts` `shapeForDecisions`: shapes the ground as the plan search decides. Levels settle in
  turns (plots; stations and railway; paths): what is settled stays, so nothing chosen earlier moves.
- `gentleGround.ts`: the limits (path 14%, railway 8.5%, lawn or bank 36%) and the one measure,
  used by generator and invariants.
- Far ground: the same noise, joined at the round rim's own points; the far road is laid on what is drawn.

## The generator (`procgen/world/planSolver.ts`)
- Layout, railway and path graph are each judged on the ground as they would shape it, and
  refused naming the place if too steep. After the paths: the Rail Race's rings are laid again over the
  finished ground, and the race platform and the Sky Cruiser's height asked again.
- **No path for nothing**: the network's needless paths are taken up and stubs cut off
  (`withoutNeedlessPaths`, `needlessRibbons.ts`), so the three rules that were only reported while solving
  (#1259, #1269) now refuse a park. Slits of grass between paths are paved (`lawnScraps.ts`).
- A park file records the hills it was made for (`measures.hills`).

## Measures proved red (on a solved park)
Pads at 0.6 of size and a railway bed of 12%: all three hill invariants fail (paths 23%, railway
9.5%, plots 2.0 m off level).

## Where it stands (30 Dec, afternoon)
- Ready to release. Park 5 is solved and saved at 10.3 m / 90 m with the castle's doors on main 659b44cfe.
- If main moves the park's sources: `pnpm run save:park-answers`, then `pnpm run build:parks`; only if that refuses the park, solve again
  (`LGP_SEEDS=5 pnpm run solve:parks -- --from-recorded --force`, about 18 minutes, no source edits meanwhile).
- Red on main too, not from here: the great hall diners' seam (coplanar) and "shoe sparkle 10" (wardrobe).
- Other heights and widths are later work: issue #1322 and branch `feat/hills-tuning-generator`.
