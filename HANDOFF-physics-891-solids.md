# HANDOFF — check:solids on her real body (#891)

Branch `feat/physics-891-solids` (from `feat/physics-891-player`). Stopped on 8 Dec
by the token rule, at a clean point: both files typecheck. Commits so far:
9ccea349 (solidReach), 0491fca3 (check-solids), 1e3768c9 (fixes after the first runs).

## Done

- `scripts/lib/solidReach.mts` and `scripts/check-solids.mts` no longer import
  `playerSim.mts` or `world/standing.ts`. Parks come from `buildHeadlessPark`,
  bare worlds from `layTerrainGround`, and she is `RealPlayer` or a
  `CharacterBody` with `HER` (`PLAYER_RADIUS`, `KID_HEIGHT`, `DEFAULT_RULES`).
- The census floods by her real moves (walk, run-and-jump, getting back).
  `runAndJump` counts a landing only after 0.05 s on her feet, because a
  one-frame touch mid-jump used to count.
- The clause 3 controls are set at her measured reach: a 1.0 m block is landed
  on and a 2.4 m one is not. The `too-tall` proof is +2 m and the pit walls are 2.8 m.
- A space's start is searched out of door bands, so the hotel rooms flood properly.
- "Off its own floor" excludes the space's own home places (the castle plaza).
- `SOLIDS_NO_AIR_STEP=1` is a diagnostic that turns off autostep mid-air. Never put it in the chain.

## Measured (seed 5)

- **Her running jump lands her on tops up to 2.0 m** (2.2 m no), not 1.28 m.
  The cause is `CharacterBody.move`: it skips its step check when `vUp > 0`, so
  the controller autosteps mid-air (one frame went 0.38 → 0.95 m). With that
  off, the rounded bottom of her capsule still rides edges up to about 1.7 m.
  **This is a judgement call about her body, not mine to make**: it is why roofs
  and enclosures are reached below.
- Her frame cost is 0.08–0.12 ms. The library census took 954 s in run 1 but
  9 s in the profile run (49191 frames), so the 954 s was not her body.
  It was not re-diagnosed.

## Left — clause by clause (logs of the last full runs, against 0491fca3:
`/private/tmp/claude-501/s/721454580087/scratchpad/solids/core1.log`, `park1.log`)

**Mechanical (the check's own fault):**

- **Clause 7, the boundary at height: 192 of 256 got past the edge.** The leash
  collider exists (`Garden.ts parkEdgeLeash`: 30 m high, 0.5 m thick) and rays
  hit it at every lift. So suspect the clause's own frame first, not the park.
  - Her start and push are along world XZ with `+lift` on y; on the sphere at
    r ≈ 97 m, "up" leans about 26°.
  - The verdict is `GARDEN_PLAY_BOUNDARY.distanceToEdge` of her x, z. At 10 m
    up on a leaned planet, her x, z sit well outward of the footprint of the
    edge she is held by.
  - Measure along her own up, as `addBlock` does (`upFor`), before calling it a hole.
- **Clause 2, drawn tops: whole interiors read "nothing drawn under her"**,
  for example every library bookcase.
  - My probe found only `library.floor` under (LIBRARY_ORIGIN + 16.5, −0.5).
  - `furnish.ts` builds the cases with `props.drawn`/`drawnInstance`. Find where
    those meshes live, or whether they are built at all in the headless park:
    they are probably not under `roomRoot`, or are hidden or instanced elsewhere.
  - The old run measured 115 tops with 0 off, so this is new exposure, not
    proven defects. Do not believe any clause 2 line until a known-good top
    (the castle bench) reads as drawn.
- **Clause 9, step faces:**
  - Shop counter and railway fence (≤ step) "stopped her dead".
  - Door frame and fence (> step) "walked her up without a jump".
  - 21 / 203 faces gave different answers on different frame clocks.
  - Check the face's height is measured along her up (the railway fence is
    outdoors and leaned).
  - The cross-clock disagreements may be real autostep behaviour. That is a
    judgement call for the body.
- **Clause 13, train:**
  - "Standing on it": 5 places, but a carriage top 1.02–1.88 m over the rails
    leaves her not on it, or unable to step off to the platform.
  - "Jumping on it" and "hopping under a canopy" asked nothing (NOWHERE ASKED).
  - "Dropped into a slot": she cannot walk 1 m out in 2 s (0.13–0.53 m).
  - "Up onto a bench": 1 of 2 walks.
  - "Shoved onto a bench": no walk got there.
  - Hats under the canopy: 2.73 m clear < 2.97 m, on the station bench at (41.8, −44.5).
  - Clause 13 was **already red on the old baseline** of this branch.
  - The slot result may be people: take `PEOPLE_GROUPS` out, not her collider,
    and say so in the output. It may also be the rail/fence geometry.
- **Clause 11:** one shuttle on the castle banquet bench,
  `/castle?deck=1&at=7.7,-7.3&seed=5` (6 swings in 0.75 s). This is real body
  behaviour; report it, do not loosen it.

**Real findings (outside my files; report them, do not fix):**

- **Roofs reached**, all by the 2.0 m reach:
  - castle roof turret, `/castle?deck=2&at=-21.0,14.5&seed=5`;
  - hotel toilet privacy roof ×76 (lobby) and ×130 (suite);
  - park: reptile house, castle roof deck, castle tower and hotel roofs,
    3816 places, for example `/spawn?pos=31.2,-5.14,45.1&seed=5`.
- **Reptile house: every enclosure reached**: 1401 places across 14 enclosures.
- **Unescaped groups:**
  - hotel suite: 201 places after 160 tries;
  - reptile house: 353 places at `/reptile-house?at=17.5,-19.0&seed=5`, and 1 at (−23, −17);
  - park: 8 single places, for example `/spawn?pos=36.5,-2.86,7.6&seed=5`.
  - These may be door-band artifacts. Re-run after 1e3768c9 before believing them.

**Not done at all:**

- Re-running both parts on 1e3768c9.
- The `SOLIDS_PROVE=` red runs for every changed clause.
- `pnpm run typecheck:test` and the final exit codes.
- Removing this file before merge.

## Traps

- **Axis-aligned probe blocks on the curved planet give false "yes" results.**
  Build test solids along `upFor` (`addBlock` does).
- **A body that starts overlapping a person cannot move even away from them.**
  Disable people (`PEOPLE_GROUPS`) for that clause, restore them after, and
  print that you did.
- **`floorBelow` returns null if the body starts overlapping something.** Use
  `groundBelow` (a ray) to find a deck.
- **Before believing the 954 s library census, profile the run**
  (`--cpu-prof`). Her frame is not the cost.
- **Run times:** core about 40 min, park about 60 min. Use `SOLIDS_SPACES=`,
  `SOLIDS_SKIP_CENSUS=1` and `SOLIDS_FPS=` to iterate on a single clause.
