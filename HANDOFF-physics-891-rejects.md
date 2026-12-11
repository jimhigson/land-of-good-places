# HANDOFF - #891 rejects (branch feat/physics-891-rejects)

Worktree `.claude/worktrees/physics-891-rejects`, from `feat/physics-891` at a85d565e.
Brief: the 16 checked-in parks all REJECT under `validate:parks --fresh`. Fix the
rejects that are measurements; report the ones that are layout. Never edit
`parks/`, never `build:parks`. Bridge deck-edge, CharacterBody.ts, Player.ts are
other agents'.

## How I looked (80 s a seed, not 2 minutes, and it shows EVERY complaint)

Scratch only, not committed (`/private/tmp/claude-501/s/721454580087/scratchpad/`):
`probe.sh <seed> [only]` hydrates `parks/<seed>.json` (LGP_PARK_FILE, UNSOLVED=1),
builds `ParkFacts`, runs every `PARK_ACCEPTANCE` invariant + `check:park` and prints
every complaint in full. `validate:parks` stops at the first rejecting *stage* and
shows one clause, so it hides later ones; the probe does not (it does not run the
sim checks: cat-bus, slide-rider, pet-slide, npc-dispersal, stall-accommodate, rail-race).

## Done (committed, pushed)

- `890362d2` validate:parks "[and 2 more: check, check]": the names were cut from the
  sentence at the first ':' and `check:park rail.walkable` is a measure name. Now read
  from `v.failures`. Red run: synthetic verdict (every entrance has standable ground x1,
  check:park rail.walkable x121, check:park route.crossesRail x1) printed
  `[and 2 more: check, check]` before, `[and 2 more: check:park rail.walkable x121,
  check:park route.crossesRail x1]` after. So the unnamed "check" is ours and is
  `check:park` regressions. Real ones: seed 9 only (route.unreachable 1, poi.stranded 1),
  from the probe; seeds 1 and 8 show none in the probe (see below).
- `16a13724` slide cameras: `cameras.ts` exports `ridersAcross` + `worstBodyExtent`
  (the placer's own score, unchanged arithmetic); `parkFacts.ts` asks them (41 samples).
  NOTE the commit message says "beat 1 of all 16 parks (0.0434-0.0672)": wrong, it is
  15 of 16 (0.0436-0.0672; seed 7 beat 1 is 0.0672). Could not amend (force-push refused).

## Slide cameras: unifying the measure does NOT make the clause green

Placer's own best eye, worst body extent per trackside beat (floor 0.06), all 16 parks:

```
seed  beat1  beat3  beat5      seed  beat1  beat3  beat5
 0    .0534  .0641  .0747       8    .0477  .0526  .0607
 1    .0441  .0182  .0412       9    .0459  .0471  .0547
 2    .0436  .0444  .0535      10    .0512  .0543  .0627
 3    .0470  .0569  .0612      11    .0542  .0483  .0575
 4    .0460  .0501  .0576      12    .0470  .0518  .0358
 5    .0494  .0472  .0610      13    .0446  .0500  .0550
 6    .0487  .0553  .0548      14    .0518  .0561  .0574
 7    .0672  .0545  .0853      15    .0506  .0515  .0565
```
8 of 48 beats clear 0.06; no seed clears it on all three. Under the OLD check (straight
rider, no head) seed 5 read beat 1 0.0494 / beat 3 0.0666 / beat 5 0.0646: beat 1 was
already under the floor, so the "two definitions" were not what rejected it.

Which ingredient of the placer's score is doing it (`diag-extents.mts`, seed 1):
```
              straight/plain  straight+head  turned/plain  unified
beat 1            0.0520         0.0520         0.0441      0.0441
beat 3            0.0623         0.0186 @end    0.0608      0.0182
beat 5            0.0732         0.0417 @end    0.0720      0.0412
```
The "view from behind her head hides her body" factor, at the END of a beat, is what takes
beats 3 and 5 under.

The real gate, `check:slide-rider` (pixels of her BODY on the live trackside camera, floor 0.40%):
- seed 1: beat 1 0.39% (FAILS by 0.01), beat 3 0.77-1.09%, beat 5 0.71-0.98% (60-frame samples)
- seed 5: beat 1 0.62-1.17%, beat 3 0.79-1.30%, beat 5 1.20-1.80%; it FAILS on something else:
  "the chute or the castle stands between a trackside camera and the child on 5 of 527 trackside
  frames", the same defect the invariant sees as "beat 3 cannot see the chute for 3 of 41 samples"
  (also seeds 4, 6, 12).

Experiment (temporary edit, reverted): rank eyes by the straight pose's plain extent only.
Every beat then clears 0.06 comfortably (seed 5: .0725/.0703/.0841; seed 0: .0845/.0918/.1003;
seed 1: .0681/.0645/.0740) with the same blocked/roll constraints, but the head-factored
extent falls to 0.011-0.04. So the clause is a real trade-off written into `cameras.ts`
(47b25859: "a view from behind her head counts as hiding her body"): the eye it picks has
the best head-aware score and a plain extent of ~0.05. The 0.06 floor was calibrated on
the plain extent (0.064 ~ 0.40% of frame). Neither number predicts the pixels well enough
here to set a new floor without a decision: seed 5 reads 0.62% at plain 0.0494 and seed 1
reads 0.39% at plain 0.0520.

Experiment 2 (temporary edits, reverted): `check:slide-rider` on seed 5 with the straight-ranked
eyes (plain extent .0725/.0703/.0841, all over the floor): beat 5 reads 0.36% body at frame 1060,
FAILING the pixel gate, where the head-aware eyes read 1.20%+. So the head factor is real (the plain
extent was blind to her head hiding her body) and the 0.06 floor, calibrated on plain extent, cannot be
read against the head-aware score. Dense run (every 10 frames, 56 samples) on seed 1 with the shipped
eyes: beat 1 min 0.39% (its first frame), beat 3 min 0.67% (its LAST frame, where the head-aware score
says 0.0182), beat 5 min 0.65%. Neither number predicts the pixels tightly, so a new floor is a call
for whoever owns cameras.ts, with Jim.

Blocked sight lines (seeds 4, 5, 6 beat 3: 3 of 41 samples; seed 12 beats 3 and 5): real. The placer
probes at most MAX_PROBED_PLACEMENTS = 200 ranked candidates and settles for the least blocked. With the cap
lifted (temp) seed 5's beat 3 clears but its best clear eye scores 0.0089 and beat 5 falls to 0.0425: there
is no good clear eye in the search space for that beat. `check:slide-rider` on seed 5 sees the same defect
live: "the chute or the castle stands between a trackside camera and the child on 5 of 527 trackside frames".
The blocker is a mesh of the slide itself (`Mesh<ginormous-slide`, 12.8 of 14.3 m out), not the castle.

Options for whoever owns cameras.ts: (1) more beats (BEATS 6 -> 8) shortens each beat, which is what raises the
worst extent; (2) keep the head factor but cap its penalty (it over-penalises the last frames of a beat); (3) a floor
re-derived against dense pixel runs of every park, not one seed. Do not lower 0.06 without one of those.

## Triage

| item | answer | evidence |
| --- | --- | --- |
| lamp posts / fairy poles in the chute (8 seeds) | 7 seeds (b), 1 seed (a, fixed) | seeds 0, 4, 10, 11, 12, 13, 15 have a real lamp or fairy pole in the trough (e.g. seed 0: fairy pole 45.0-45.8 m down, lamp 47.3-47.5 m). They are in `parks/N.json` `features.world.lamps/fairyPoles`, placed before `chuteClear.ts` (1a17f09a); `lampBuilder` and `fairyPoleBuilder` now refuse the chute, so a re-solve clears them. Seed 1 was a sensor: `solidsInChute` counted the railway's closure ('railway corridor (not drawn)', a SENSOR 30 m tall) as a solid; fixed in 79c77b08 (red run: seed 1 1 -> 0 complaints, control seed 0 still 2). |
| ball-pit doormat paving not joining the gate's (5 seeds) | (b), one cause | seeds 2, 6, 10, 13 (+ slide exit doormats on 7, 8, and the ball-pit entrance on 9): the paving is drawn all the way, but the chute, now solid, hangs inside a child's height over the approach. `standingSpot` (r 0.62) at the paving cells the flood needs: NO, body inside 'castle: the ginormous slide' (seed 6 at (-11.2,-44.6) and (-10,-46.5); seed 10 (-35.6,-30.5); seed 13 (7.8,-42.6), (11.5,-40.9); seed 2 (18,-42.9) which IS the doormat); the doormats themselves are standable on 6, 10, 8. Not the nav lattice and not the paving: a solver fault (slide route vs approach headroom), which backtracking fixes. |
| seed 2 Rail Race rival "not clear ground" | (a), a knife-edge in the engine, NOT fixed | rival 1 at (83.590, 40.724): `facts.isStandable` asks `standingSpot` with feet at exactly the plumb-ray floor (-20.6310) and gets null; at floor -0.0002 or +0.0002 .. +0.3 it is OK, and `resolveDismountGroup` (which asks at terrainHeight -20.616, 1.5 cm higher) found it OK. The ground there is ~24 deg. The cause is `Physics.clearAt(measured)`'s 0.9 x SKIN margin on a let-down body (the comment above it already records the same flake on seed 5's bridge ramp). Fix belongs in Physics.ts, not in an instrument that would only move the tie. |
| seed 9 ball-pit entrance | (b), same as the doormat row | (-50.5,-15.0) is standable NO, body inside 'castle: the ginormous slide'; the same park's check:park `route.unreachable 1`, `poi.stranded 1` follow from it. |
| unnamed "check" on seeds 1, 8, 9 | (a), fixed | display bug in `describeValidation` (890362d2). They are `check:park` regressions; the probe finds only seed 9's (above); seeds 1 and 8 no longer show one (e6d54b6a fixed seed 1's Library doormat crowd child). |
| seed 4 paving under a slide leg (0.07 m2 at 27.7,-38.6) | (b), not asked | a leg in `features.built.slideLegs` stands 0.20 m into drawn paving. |
| slide cameras | see above | needs a decision |
| bridge deck-edge, 11 seeds | not mine | other agent |

check:flat-primitives exits 1 on 18 NEW hits, none in a file this branch changed (SlideBody.ts, dismount.ts,
NpcSystem.ts, parkLayout.ts, scripts/physics/*); BASELINE LOOSE for railRace/track.ts. Already on feat/physics-891.
