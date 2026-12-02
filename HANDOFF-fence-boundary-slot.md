# Handoff: fence-to-boundary-wall slot, and train-to-wall slot (#821)

**PAUSED 2 Dec by the Overseer** (fleet back on the morning's tickets). Resume from here.

Branch `fix/fence-boundary-slot`, worktree `.claude/worktrees/fence-boundary-slot` (off origin/main 97853385).
Scratch: `/private/tmp/claude-501/-Users-jim-dev-landOfGoodPlaces/63860b08-4a9b-4597-b7cf-7b1677887a9f/scratchpad/fence-boundary-slot/`
(`census.mts`, `gap.mts`, `census-main.log`, `census-main-m0.log`, `issue.md`).
Dev server port 5899 (--strictPort), headless playwright-core only. Nothing is running, and no code is changed yet.

## Geometry (one owner each)
- Rail centre >= `CORRIDOR_RADIUS` 1.8 m inside the edge (`procgen/world/train/route.ts`; `briefForLength` sets no
  `boundaryMargin`, so `rail/generate.ts` defaults it to corridorRadius). The comment on `boundaryMargin` in
  `src/world/rail/generate.ts` says "the train sets it much wider (`TRACK_BOUNDARY_CLEARANCE`)". It never has; that
  constant never existed outside the comment (added in #286). It is stale, so correct it.
- Outer fence: `FENCE_OFFSET` 2.0, half-thickness 0.18, rail top 0.67. Wall collision half 0.45 about the edge line,
  drawn blocks 0.35 half, pillars drawn 0.75 half (collision 0.45). Wall top ~1.24 nominal, 1.30-1.37 measured over
  the ground by a029698ced061c369. She cannot hop it, and she cannot stand on it: the soft boundary keeps her middle
  >= PLAYER_RADIUS inside the edge, which is off the wall's footprint.
- Measured fence-to-wall gap = distanceToEdge(fence line) - 0.63, to +-1.4 cm (wall chord bow).
- Train: static widest half 0.92 m (`widestHalf` of the drawn pieces). Swept round curves it is ~1.1 m
  (a029698ced061c369, sweeping `placeCars`). Use the swept figure.

## Measurements on main's 16 parks (built colliders, every 0.25 m of line, wall face distance w from rail centre)
`census.mts`: per route sample, march out along the normal both sides to the first boundary wall/pillar solid.
A = train-to-wall slot (w < trainHalf + T), B = fence-to-wall slot (A <= w < 2.18 + T).
- T = 1.24 (body only), trainHalf 0.92: A on 13 parks (all but 3, 6, 7), 7-26 m of line each; B on all 16, 9-52 m.
- T = 1.54 (body + 0.3): A on 14 (seed 6 too), 5-34 m; B on all 16, 11-44 m.
- Min w per seed: 0:1.58 1:1.82 2:1.58 3:2.82 4:1.66 5:1.62 6:2.38 7:2.90 8:1.48 9:1.46 10:1.66 11:1.98
  12:1.38 13:2.08 14:1.42 15:1.68.
- a029698ced061c369's independent sweep agrees: train-to-wall slots of 0.36-1.2 m on the same 13 seeds. The worst is
  seed 14, a wall at (-14.16, 65.07), 0.356 m from the engine. Its invariant ships with the boundary wall excluded and
  linked to #821. Tell it when the exclusion can go.

## Analysis: the route margin has to grow (only the route can fix A)
- No fence change fixes A: the wall itself is too close to the train.
- Needed: rail centre >= trainHalf + T + 0.45 inside the edge. That is 0.92 + 1.54 + 0.45 = **2.91 m** with the static
  half, or 1.1 + 1.54 + 0.45 = **3.09 m** with the swept half (prefer this). Take every term from its owner.
- That leaves B, fixed locally (below) with no further route move. Keeping the fence everywhere instead would need
  2.18 + 1.54 + 0.45 = 4.17 m and move the line on all 16 parks.
- Cost: 14 seeds rejected and re-solved, at 12-30 min each on this Mac. Layout and cruiser are solved before the
  train, so they stay unless the train fails to close and the driver backtracks. Bridges, paths and the slide can
  change on those parks.
- Overseer: moving the line is visible, so it is **Jim's call**. A trial solve of seed 12 was approved, then paused
  before it started; it was never run. When resumed, it wants: before/after top-down screenshots (railway, bridges,
  paths, slide), the solve time, and whether the layout or cruiser backtracked. Run it in a throwaway worktree with
  `LGP_SEEDS=12 nice -n 15 pnpm run build:parks -- --force`, commit nothing, and use `/view` for the screenshots.
  **Do not start the 14-seed re-solve until the Overseer says so.** It will be sequenced with #792, #804, #820 and
  train physics.

## Fence fix design (B), not yet written
In `buildRailFence`, where the fence-to-wall clear gap < SLOT_MIN (2*PLAYER_RADIUS + margin), leave the outer fence
out (the wall stands in) and turn the fence to meet the wall with a return along the normal.
- Measure the gap from the boundary solids already in the collision world (kinds 'boundary wall'/'boundary pillar';
  Garden builds them first). The gate opening then has no wall, so it is never "walled".
- Decide per side in route-distance intervals, so box sides and station far runs agree.
- Then smooth the intervals. Merge kept stretches too short to be a pen she fits in. Lengthen walled stretches so the
  notch between two returns, or between a return and a cap, is >= SLOT_MIN wide.
- Caps along the normal reach the wall when that side is walled. Rewrite the cap stubs relative to the rail centre,
  not the span's midpoint: identical where nothing changes.
- Returns run 12 cm past the collision face, so the rail visibly enters the drawn stone. Draw no post inside masonry.
- Extending a walled stretch is always safe for slots; shrinking one never is.

## Invariant (both slots), to write
Model it on #820's `aChildNeverWedgesBetweenTheFenceAndABridgeAbutment` + `ParkFacts.bridgeSlots`
(`git diff origin/main...origin/fix/bridge-abutment-slot -- test/procgen`).
- Census of the fence-to-wall clear gap and the swept-train-to-wall gap on built colliders.
- `dropWedges` at slot points, and a SimPlayer walk/jump out.
- Control on every run: a lab fence + wall 1.0 m apart must wedge, 1.6 m must not. Coverage on stderr.
- Prove it red on main first, quoting numbers.

## Coordination
- To sweep the train for the train-to-wall slot, take `ParkTrain.sweepRound(step, visit)` from commit 70ce9a0e on
  `wip/train-pinch-placement` (it places the train round its loop with `placeCars`, visits, then restores). Don't write
  a second copy. a029698ced061c369's measuring script is `scripts/trp-envelope.mts` in
  `.claude/worktrees/train-ride-physics-cov`. Its pinch work (#818) is parked too, so its boundary exclusion has not landed.
- Told a029698ced061c369 and a44b39a2ce66c340a that I'm changing `buildRailFence` (caps, box loops, `stationRun`) and
  maybe the train brief in `briefForLength`.
- #820 moves the RAIL_* constants into clearance.ts; whichever of us lands second rebases.
