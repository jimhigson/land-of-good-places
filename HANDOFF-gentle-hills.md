# HANDOFF: gentle hills on the ball (feat/gentle-hills, PR #1297)

Jim, 29 Dec 2026: "the ground is currently totally flat, on a ball, I'd like it to have
gentle hills too, again on the same ball, with the larger features built on landscaped
flattened areas realistically built up with banks if necessary. Train tracks etc can follow
the gentle hills. Generate fractal hills on top of the ball earth." And, having seen them: "The
hills look ok to me. Let's get them finished including updated procgen but with parameters that
I can tune later for height and width of the hill terrain."

## Tuning
`HILL_HEIGHT` and `HILL_WIDTH`, top of `src/world/hills.ts`. Change one, run `LGP_SEEDS=5 pnpm run solve:parks` (about 20 minutes with today's numbers, up to a few hours if the first layouts are refused):
it turns down a park laid out for other hills and lays out a new one. If the hills are too steep
to build on it stops after three goes and says which limit was met (`scripts/lib/beatenByTheHills.mts`).
TIME AND RANGE: see beside the numbers.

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

## Where it stands (30 Dec, 10:00)
- Render budgets are under main's limits (park 195k, race 935k). Cuts: `core/detail.ts`, `inkPass.ts`, `itemCull.ts`,
  `InstancedCrowd.ts`, ferris `spaceWheel.ts`, dodgems pads, lamps, cart wheels.
- Held for the castle PRs (#1306, #1307, #1311). A trial merge of #1307 was clean. Its `check:castle-show` fails only on
  one Skyride post in a door's swing. Posts are in the park's `built` section, which `save:park-answers` does not redo:
  it needs `LGP_SEEDS=5 pnpm run solve:parks -- --from-recorded --force`. The car no longer went more than 0.17 m into her.
- The red picnic table in `check:solids-park` was the check: she ran over its end and was called stopped. Corrected in the check (`overAnEnd`).
  `check:served-cull-audit` and `check:served-shadows-darken` are to be run.
- Tuning range: runs for 13/90, 10.3/72 and 10.3/140 are going in `gentle-hills-solve`.

