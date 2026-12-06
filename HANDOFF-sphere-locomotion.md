# Handoff: locomotion on the sphere, re-ported (supersedes #621)

**Model: Opus 5.5.** A replacement runs the same model.
**Branch** `eng/sphere-locomotion-2`, from `origin/main` b4b8b4be.
**Worktree** `.claude/worktrees/sphere-locomotion-2`. Node 26:
`export PATH=$HOME/.local/share/fnm/node-versions/v26.14.0/installation/bin:$PATH`.
Baselines run in a detached worktree `.claude/worktrees/sphere-base` (main
b4b8b4be); copy a check script in, run it, delete it. Remove that worktree at the end.

Jim approved re-porting #621 on 4 Dec 2026, for #832 (leaning colliders need
her airborne motion to follow the local up). #621's branch is
`eng/sphere-locomotion`. This is a re-port, not a merge.

## Coordination

- #832 engineer `a949256f305b678e5`. Slice 3 (collider kinds) is theirs, not mine.
- #820 (`fix/bridge-abutment-slot`, `a44b39a2ce66c340a`): carry guard in
  `resolveMovement` (one resolve per frame), `riseUnder` gains `radius` and uses
  `ceilingOver`. Rebase when it merges; keep the pre-rise feet as the ceiling section.
- #826 MERGED to main (6c92ac0d) — `Player.resolveMove`. REBASED onto it: resolveMove
  takes `from` (in flight: previousPosition.y) and sets resolvedFeet post-resolve.
- PR **#842** (draft). Mutation worktree `.claude/worktrees/sphere-mut` (detached; remove at end).

## Design (final)

One owner: `src/entities/movement/gravity.ts` (altitudeAbove, riseInColumn,
flightSideways, radialTravel, chartStep, realStep; `UpField`, `FLAT_UP`).
Used by Player, NpcCharacter, SimPlayer.

- **A frame already in flight does its vertical work before its one resolve**:
  gravity/thrust, then `rise` = `riseInColumn(v·dt)` with `riseUnder` reading
  the ceiling section at the pre-rise feet; its sideways half (`flightSideways`
  = up.xz × radial travel) goes into the frame's single resolve with the walk,
  with `deltaY` = the rise (#834). The carry (#643) keeps her radius over the
  sideways move, so the two land exactly on P + up·d. NOT up.y·d (gains d·cos²θ).
- **Take-off frame** rises after its resolve (jump on the frame pressed); its
  sideways half is held for the next step (`heldSideways`).
- **A fall stops at the surface it began the frame over** (`fallStoppedAt`,
  b80f4806): ground = last frame's `groundHeight` (Player/Sim), NPC's
  `flightGround`; take-off-frame rise uses this frame's `groundY`. Removes the
  landing's column clamp beside a leaning face: 12 fps downhill wedge
  0.1475 -> 0.0000. Asked by the #832 engineer (MAX_FRAME_DELTA = 1/12 is reachable).
- **Landing** onto a surface higher than the one begun over still overshoots
  and gives back the overshoot's sideways part via held.
- **In flight the ground is sampled from the frame-start feet, carried**
  (`previousPosition.y`): with the fall before the step, sampling from post-fall
  y missed a deck she fell past (deck-fallthrough down 0.9 at 15 fps). This is
  main's semantics exactly (main sampled before its rise).
- Walk: `chartStep` before the resolve, `realStep` on the read-back (less the
  carried sideways). Fall test and hop height use `altitudeAbove`.
- Indoors / flat sim / origin: up is +Y, everything collapses to flat arithmetic.

## Measurements (branch vs main b4b8b4be)

- check:radial-hop: apex 1.2267 m everywhere incl. 157 m and the rim, sideways
  err 0.0000, drift ≤0.0005. Main: apex 0.8616 at 157 m, 1.1095 at the 94 m rim, sideways 0.
- check:walk-metric: worst radial 0.0112, tangential 0.0007. Main: 1.5824x outward at 157 m, 1.07–1.09x at rim.
- check:npc-hop (real NpcCharacter): apex 0.5844 everywhere, sideways exact,
  walk worst 0.0111. Main: apex 0.4101 at 157 m, sideways 0, walk 1.4726x at 157 m.
- check:hop-clearance green, apex 1.2812 still matches MEASURED_HOP_APEX.
- check:wall-tunnelling: hoppable old-integration tunnels 344 -> 0 (rise now
  precedes the step, a real zero); control changed to "hop withheld, every wall
  met on foot". Ordinary movement identical at one sub-step.
- check:deck-fallthrough: origin 1.670 (same as main); hole rows equal to main
  (7/76, 21/163, 36/94 main vs 7/75, 21/163, 36/95). Extended to x0 = -157
  (45.5°) and 127; each off-origin prediction now from the pieces she actually
  walked climbing (chartStep shortens steps; an accelerating step can land
  just under one sub-step: 0.409 m x cos 15.8° = 0.394 m in one piece -> lost at 1.6).

## Status

- [x] gravity.ts owner + unit tests (test/entities/gravity.test.ts, shard 6)
- [x] SimPlayer, Player, NpcCharacter
- [x] check:radial-hop, check:walk-metric, check:npc-hop (red on main, green here), in shard 1
- [x] deck-fallthrough rim run green (ceilings -60/60/-157: 1.400, 127: 1.600, each = prediction)
- [x] rebase onto main (#826 resolveMove)
- [x] mutation table (scratchpad mutate.py, on 036eef77; every one red):

| mutation | red in | numbers |
|---|---|---|
| altitudeAbove -> y - groundY | gravity.test | 1.7179 m read for a 1.2 m radial height at 157 m |
| riseInColumn -> metres | radial-hop, npc-hop, gravity.test | apex 1.1424 at 80 m (-0.0842); NPC 0.4097 at 157 m |
| riseInColumn -> up.y*d | radial-hop, npc-hop, gravity.test | apex 1.0640 at 80 m; NPC 0.2872 at 157 m |
| flightSideways -> 0 | radial-hop, npc-hop, lean test | across 0 (wanted 0.2227 at 40 m); lean push 0.5818 |
| radialTravel unclamped | gravity.test | 0.162 m sideways on a landing put up onto a top (wanted 0) |
| landing give-back removed (sim+NPC) | radial-hop, npc-hop, lean test | drift 0.0163 at 80 m; NPC 0.0285 at 157 m |
| realStep dropped | walk-metric, npc-hop, gravity.test | outward at 157 m covers 0.3366; NPC 0.3907 |
| chartStep divides | walk-metric, npc-hop, gravity.test | outward 1.5539 at 120 m; NPC 2.2023 at 157 m |
| chartStep scales whole step | walk-metric, npc-hop, gravity.test | tangential 0.2431 at 157 m |
| indoor branch dropped (radial up indoors) | gravity.test | lobby altitude 0.377 for 1.5; rise 1.194 for 0.3 |
| flight ground sampled post-rise (Player/Sim) | deck-fallthrough | before the fix: ceiling 0.800, "down a 0.900 deck at 15 fps lost the surface at x=1.51: deck 7.450, sampler 0.121" (origin ramp, x0=0) |
- [x] unit-world #832 clause: test/collision/radialFallBesideLean.test.ts. 60 fps: push <1 mm,
  wedge 0 (< 1 mm asserted). world-y 0.5214 m, held-lag 0.0493 m. Since b80f4806 the
  wedge is asserted < 1 mm at 12 (MAX_FRAME_DELTA), 30, 120 fps; mutation (fallStoppedAt ->
  metres) red: 0.0119 at 60, 0.1475 at 12. Push below 60 fps announced, not asserted:
  0.0331 (12), 0.0081 (30), away from the box, on the longest single frames.
- check:solids clause 12 (jumps under the bridge) measured `y` rise vs radial apex: false
  "capped" at (25.3,-30.5). Fixed to measure radius from take-off (14704fb5).
- Main 6c92ac0d is RED in check:solids (core: station bench march) and solids-park (bridge
  wedge 23.6,-3.44,-31.7; station canopy; station bench step-up) since #792. #841 exempts
  them narrowly (seed 5, own spot within 3 cm). Branch (pre-fall-stop) had the same plus a
  SECOND wedge in the same #820 slot: run-and-jump came down at /spawn?pos=21.5,-3.15,-31.3
  — #820 fills that slot; recheck after rebasing on #820.
- After the fall stop (b80f4806) the 21.5 wedge is gone; a different one appears:
  wall-and-bush slot at (-27.5,-10.05,61.6). REAL ON MAIN TOO (sprint from
  (-23.89,59.81) wedges 0.244 on 6c92ac0d) — main's census never tries that run-up.
  Filed #843. Coordinator's ruling: narrow #841-style exemption `wallBushSqueeze` on
  #842, owned by #843, links #741; do NOT fix placement here. Built and proven on
  sphere-mut (my branch + #841 merged; copy in scratchpad check-solids.843.mts).
  With #841 merged, the five #841 exemptions all match on my branch.
- #841 MERGED (main 8ba10e08). Merged main into the branch (218cf74a; step sets: main 111,
  mine 114, none missing, added radial-hop/walk-metric/npc-hop) and added `wallBushSqueeze`
  to KNOWN_FAILURES (3d335ec4, the file proven on sphere-mut, byte-identical apart from the
  entry's hunks).
- check:flat-primitives: FLAT_UP and the horizon guard marked flat-ok; 3 baseline entries removed.
- [x] frame cost (scratchpad zz-bench.mts, 120 NPCs + SimPlayer, 120 Hz, interleaved x2, nice 15,
  machine loaded): main 103.3/104.5 us/frame, branch (6cccfc51) 142.2/140.6 -> +37 us (+36%),
  0.45% of the 8.3 ms budget.
- [x] #843 exemption proven on sphere-mut (#842 + #841): green with it; entry moved 1 m -> 2 red
  (the wedge, and "did not happen").
- [x] test:procgen on the fall-stop code (c744b118; the main merge touched only check-solids and
  collider-fit-baseline, which it does not read): exit 0, 62 files, 2310 tests passed.
- [x] validate:parks, same code: exit 0, 16 of 16 checked-in parks accepted (1243 s).
- [x] On the fall-stop code: radial-hop, walk-metric, npc-hop, hop-clearance, deck-fallthrough,
  wall-tunnelling, jitter all exit 0. check:solids + solids-park green with #841 + #843 entry.

## Resumed 5 Dec (main db6a2536 merged: 7c2ae976)

- CORRECTION: the stopped 4 Dec run had NOT passed shard 3 up to solids-park — I read
  that off the shard-3 command line, which names every step. On 7c2ae976 the full
  `check` FAILED in check:exits: "the wedge rescue fired 4 time(s) on ordinary walks…
  0.000 m deep" — the HOVER rescue. Main passes check:exits; with fallStoppedAt
  removed the branch passes too (probe). Cause: the fall stopped at the ground under
  her as the frame BEGAN; hopping while walking downhill she was held each frame at
  the height of the ground she had just left and glided, never landing.
- FIX: the fall stops at the LOWER of the ground under her and the ground under where
  the step is taking her (`aheadOf` + each mover's own sampler, `groundAhead`).
  New test/collision/hopDownhill.test.ts (shard 6): a hop down a 0.3 ramp lands on the
  exact frame her own flight meets it at 120/60/30/12 fps. Mutation (ahead ignored):
  red, in the air 6.25 s over 46 m against 0.97 s. Lean test unchanged (0.0000 at every
  fps). gravity.test: +aheadOf, +the lower-of-two rule.
- That fix alone left 3 hover misfires (eb0c6410): the fall stops a hair past the surface
  under her column, then the step's carry (constant radius) lifts her over a world-flat top
  as she walks towards the origin, or a push off a wall moves her; `y <= groundY` never
  held, she hung 2 mm over the station platform. FIX (b6781ab7): `landsOn` — at/under the
  surface, or over it by no more than the fall `fallStoppedAt` held back (`unspentFall`).
  Test: zero-speed drop onto a flat top 40 m out, walking to the origin, lands on frame 1
  at 60/30/12 fps; mutated to `y <= groundY`: hangs 0.0257/0.0515/0.1288 m for 2 s.
  Sim repro script: scratchpad zz-hover.mts (FROM=x,y,z,heading LAUNCH=1).
- build exit 0 and test:procgen exit 0 (2310) on 7c2ae976 (pre-fix).

Results on b6781ab7: check:exits exit 0 (1 firing, 0 with no landing). build 0.
test:procgen 0 (2320). Full check exit 1, and only because `known failure
wallBushSqueeze did not happen`: with landsOn the census no longer reaches the #843
slot. Entry deleted (f0de00bc); clause 12's radial rise kept. The slot is still real
(zz-walkin: sprint from (-26.10, 59.64) ends 0.244 deep on f0de00bc); said so on #843.
PR body (scratchpad pr-body2.md) updated: glide, landsOn, two new mutation rows, and
the "No new exemption" paragraph. RESULTS still to fill.

f0de00bc locally: solids-park and shards 4-8 exit 0 (shard 9 broke only because I merged
main into the worktree mid-run: Vite reloaded the page. Never touch the tree during a run.)
CI on f0de00bc: all green except shard 11, #829's check:claw-machine-browser, phone,
"the press itself" 9.1 ms > 8.33 (main's run <3.1; local 0.9-2.1 at 1x, 3.7-4.4 at 4x on
both). Branch touches that path only by heldSideways.set in setRidePose. Flake: filed.
Main 5bbe78e5 (#829) merged clean as 8934b0bd; step sets compared (main 152, branch 155,
none missing, +radial-hop/walk-metric/npc-hop); tsc + typecheck:test 0.
#621 closed with a pointer to #842.
Preview deep link: /spawn?pos=-63.9,57.5&facing=45&seed=5 (open grass 23 deg out, seed 5;
the seed matters: every fresh profile draws its own park). Real game there, hop frozen at
its top: branch 1.2537 m along her up, 0.49 m across in xz; main 1.1544 m, 0 across.
Screenshots: scratchpad apexB-apex.png / apexM-apex.png.

Next steps:
1. CI green on 8934b0bd+; newest preview comment; load it with the deep link.
2. Fill HEADSHA/CISTATUS/FLAKEISSUE in scratchpad pr-body2.md; gh pr edit; mark ready.
3. SendMessage main: sha, preview + deep link, one sentence, <=5 lines of numbers.
4. #820 is NOT on main: do not merge its branch. Remove worktrees sphere-base, sphere-mut.

## Review round 2 (comment 7444455041, 5 Dec) — changes requested
1. Landing on a solid's top heading inward stops her dead at <=30 fps: resolveMovement
   resolves each sub-step at her height BEFORE the carry (followSample carries after), so a
   radial top reads s*tan(theta) higher one column in and the pinch guard refuses the step.
   Fix: carry her height (air: position.y; foot: feetY) into each sub-step's column before
   resolve (opt-in `carry` on resolveMovement; Player + sim pass it; followSample/carryOnly
   stop carrying at.y). Same may fix main's older 12 fps walk-off-the-box stuck at 28.5 deg.
   Repro: scripts/zz-inward.mts (real Player, lead swept 0.1..3 m): before the fix 26 deg 30 fps
   sprint 18/18 top landings stopped dead (worst kept 0.078); 15 deg 12 fps walk 11, sprint 24.
2. fallStoppedAt compares world y across columns: groundAhead must return
   carryReference(ahead.x, ahead.z, ground, x, z) (Player, NpcCharacter, playerSim).
3a. Real-Player rows in radial-hop and walk-metric (scripts/realPlayer.mts rig).
3b. A give-back guard (standing hop onto ground raised under her: ends on her radial line)
    + an outward-hop overshoot row; fix the stale mutation-table row in the PR body.
Prove every new guard red first with its geometry. Then push, CI green, sha to coordinator.
Done (3a665f92 carry, 60cd7396 ground ahead, a8316f92 + a0bd8064 guards). Mutation battery
(scratchpad mutate.py, logs in scratchpad/mut/), every one red:
- M1 carry off (old resolve + followSample y carry): radial-hop inward-landing rows 15 deg 12 fps
  walk 0.077 / sprint 0.045, 26 deg 30 fps sprint 0.078, 28.5 deg 30 fps sprint 0.131; walk-off
  28.5 deg 12 fps NEVER GOT OFF (24/24 blocked), 26 deg blocked 6/24.
- M2 ground ahead in its own column: Player outward sprint 0.0067/0.0416/0.1203, walk
  0.0117/0.0235/0.0278; copy sprint 0.0238/0.0482/0.1324; NPC 12 fps 0.0097 (tol 0.005).
- M3 give-back removed: Player/copy 26 deg 0.0334/0.0766/0.0638 off the line; NPC 26 deg 0.0174.
- P1 no realStep read-back (Player only): walk-metric real outward 120 m 0.5801, 157 m 0.3366.
- P2 rise without riseInColumn: real apex 1.1424 at 80 m, 1.0280 at 120 m.
- P3 take-off sideways not held: real across 0.2035 (wanted 0.2227) at 40 m, drift 0.0190.
Green: radial-hop, walk-metric, npc-hop exit 0; gravity/lean/hopDownhill 36/36.
Full gate on 065cc620: check exit 0 (5742 s), test:procgen exit 0 (2330 passed), build exit 0.
Merged main c5fffc36 (#850, claw press; closes #847) as 721aca44: no overlap, check chain
main 152 / branch 155, nothing missing. tsc + check:served-claw-machine exit 0 on the merge.
PR body updated (Results names 721aca44). Scratch zz-*.mts moved to scratchpad/zz.
Next: CI green on head; load newest preview /spawn?pos=-63.9,57.5&facing=45&seed=5;
SubagentHandback with the sha.

## Re-review (comment 7446995982, 5 Dec): approved, one stale row
The landsOn row was stale: with landsOn -> y <= groundY, hopDownhill and check:exits stayed green.
Only deck-fallthrough went red (ceiling 0.900 at x0 -60, 0.200 at x0 -157).
- Why: the flat top no longer needs landsOn, because round 2's groundAhead in her own column lands it.
  Either fix alone is enough.
- What landsOn still guards: ahead is asked on the whole asked fall. Off the origin, the fall's held-back
  part is inward sideways travel she never makes, so on the stop frame she ends past the place asked.
  Over ground falling away outward, she is over lower ground.
  Gradient-1 ramp 35 m out, 12 fps: 0.350 m held back, she ends 0.048 m past the place asked and
  0.048 m over the ramp.
- 5b22c244: a new hopDownhill case, a radial ramp falling away outward.
  Starts 45/140 m, gradient 1/0.3, walk/sprint, 60/30/12 fps.
  Each spell in the air must end within 2*speed*gradient/g + 2 frames.
- Proved red:
  - landsOn mutated: 12/12 fail, 1.70-1.92 s in the air against bounds of 0.43-1.47 s.
  - Copy's groundAhead left in its own column: 19/19 green.
  - Both together: flat top 3/3 red at 0.0257/0.0515/0.1288 m. Re-described as guarding the pair.
- landsOn doc in gravity.ts rewritten to name the live mechanism (comment only).
- PR body row and bullet corrected; ramp geometry note added.
- test:procgen on 5b22c244: exit 0, 2342 passed.
- Neighbouring row also stale: "fallStoppedAt ignores the ground ahead" is now red alone only in
  gravity.test (-0.300001 vs -0.500001). hopDownhill and check:exits stay green
  (exits 1/2108, 0 without landing). With landsOn also mutated, the downhill hop goes 5.28-5.33 s.
  Docstring and PR row corrected.
- Every other round-1 row was re-run on the head (scratchpad mutate-old.py, logs in mut-old/).
  All still red with the quoted numbers.
- Next: CI green on head, preview load, SubagentHandback.

## Re-review 7462350634 (6 Dec): #840's station/jump clauses on all 16 seeds

Run per seed: `LGP_SEED=N SOLIDS_SKIP_CENSUS=1 nice -n 15 node --no-warnings --import
./scripts/ts-extension-resolver-register.mjs scripts/check-solids.mts --part=park`
(~45 s). The census clauses always fail under the skip; ignore them. Logs live in
scratchpad dirs: `base-main/` (main 4be0c05d), `fix1/` (51551780), `gb2/` (3aba607c).
Summarise a dir with scratchpad `summ.sh <dir>`.

- 51551780: dropWedges follows a push off a ledge (seed 3's Bluebell walk-in).
  test/collision/refusedDrop.test.ts covers it.
- 3aba607c: flight give-back (`Player.flightRefused`, `returnRefused`, `keepRefused`;
  SimPlayer mirrors them, with a `flightRefusal: 'lost'` control).
  - Cause: a radial hop beside a plumb train piece or rider is refused going up and free
    coming down, so each jump drifts her inward (seed 8's carriage 1: 0.3 m a jump).
  - Fixes the jump clause on seeds 8 and 11, and on seed 7's carriages.
  - Test: test/collision/plumbBesideRadialHop.test.ts.
- NOT FIXED: the engine-top "she was NOT on it" on seeds 7, 10 and 15.
  - The clause's spot is the sample nearest the car's middle. On the engine roof that
    sample sits on the edge: 0.4 mm inside on seed 10.
  - A 5 cm drop down her radial up moves her 2 cm sideways, off the roof. On main the
    drop is vertical and she lands on the edge to the micrometre.
  - Fixing it means changing the clause's placement. The auto-mode classifier refused
    that as weakening oversight, so it waits for the coordinator's ruling.
  - Leaning the pieces radially is the engine alternative. Leaning them by the car's
    matrix was tried and reverted: walk-ins got worse on seed 8.
- Seed 2 Bluebell walk-in. A 1.5 cm path difference (walk in chart metres) takes her
  past the end bar's (#25) end, which stops her on main. Then:
  1. She walks across the carriage floor and off its far side into the fence slot.
  2. She is wedged there; the wedge rescue puts her back on the platform.
  3. She walks into the corner of the floor and the bar, and ends 0.11 m inside the
     floor piece, 0.60 m over her feet, not up on it.
  - The end state is the class of seed 11's main failure (held while partly inside a
    step-high piece). Seed 11 is held by the refused-drop rule; seed 2 by the bar.
- Clause 9 step-or-hop on seeds 3 and 8 (stone walls at 0.59 m, the clause's threshold):
  new against main; main fails seed 14 in the same way. Not analysed further.

### 16-seed result on 3aba607c (posted on the PR as comment 7464906097)

| Seed | Sunny Side walk-in | Bluebell Halt walk-in | Jumping on it | Jumping on it, 51551780 (before the give-back) | main 4be0c05d (walk-in SS / BH / jump) |
|---|---|---|---|---|---|
| 0 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 1 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 2 | ✓ | **✗ 0.11 m inside** a 0.60 m piece | ✓ | ✓ | ✓ ✓ ✓ |
| 3 | ✓ | ✓ (406ae569: ✗ 0.56 m) | ✓ | ✓ | ✓ ✓ ✓ |
| 4 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 5 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 6 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 7 | ✓ | ✓ | **✗** engine roofs 1.54 and 2.03 m: not on it | ✗ the same two, plus carriages 2 and 3 | ✓ ✓ ✓ |
| 8 | ✓ | ✓ | ✓ | ✗ the ratchet | ✓ ✓ ✓ |
| 9 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 10 | ✓ | ✓ | **✗** engine roof 1.90 m: not on it | ✗ the same | ✓ ✓ ✓ |
| 11 | ✓ | **✗ 0.46 m inside** a 0.59 m piece (main's own, the same number) | ✓ | ✗ carriage 2 | ✓ **✗ 0.46 m** ✓ |
| 12 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 13 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 14 | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |
| 15 | ✓ | ✓ | **✗** engine roof 1.96 m: not on it | ✗ the same | ✓ ✓ ✓ |

The other red clauses (the census clauses are skipped, and fail as a result, so they are left out):

- **New against main, and mine:** clause 9 step-or-hop. A wall at 0.59 m, walked at outward, is hopped instead of stepped:
  - seed 3: stone wall at (-23.2, 31.9);
  - seed 8: stone wall at (35.8, -61.2);
  - seed 14: wooden wall at (-55.1, -8.9), at 30 fps sprinting. This also fails "every face got one answer on every frame clock".

  51551780 has these too, so the give-back did not cause them. They have not been root-caused.
- **Red on both:** seed 5 "known failure bridgeWedge did not happen"; seed 11 "riders are solid"; seed 14's 0.42 m wall at (22.4, 62.6).
- **Red on main only:** seed 1 "a child of the crowd" (the train stops 0.65 m short); seed 10 "dropped into a slot beside it".

- Next, unless the coordinator rules otherwise: root-cause clause 9 on the 0.59 m walls on seeds 3, 8 and 14. Each wall is walked at outward. Reproduce with `/spawn?pos=-21.0,31.9&seed=3`, walking at -x.
- The engine roof on seeds 7, 10 and 15 waits for a ruling: either (a) the clause asks a place at least 5 cm in from the top's edge (the permission classifier refused that edit), or (b) the train's pieces lean with the planet's up.
- Filed #871: the check:keeb-kerb-pet-browser flake (one catch saved two pets), seen once on 51551780.

## Paused 6 Dec on the coordinator's word (Jim's questions open) — head 830fa77d

Coordinator's order before the pause: (1) clause 9, (2) seed 2's walk-in, in the
engine. Do NOT touch the engine roof (options a/b) until Jim's answer is relayed.

Three fixes since 3aba607c, one root cause between them: a height asked in one column
and compared in another. On the sphere `y` is not height; carry it at constant radius
(`carryReference` / `carryFrom`).

- **1e26d33c — fix A, the step keeps the stick's bearing** (`gravity.ts` `scaleRadial`):
  only the length is converted (divided by sqrt(across² + out²/cos²θ)); the bearing
  used to bend up to ~4° on a diagonal at the rim. Clause 9 seeds 3 and 8.
  Test `test/entities/gravity.test.ts` (red on the old chartStep).
  **Visible**: a diagonal walk at the rim moves up to ~4° differently. Needs Jim's preview.
- **71a60367 — fix C, a step's reach is carried where a push moves her**
  (`Collision.ts` `resolveAmong`'s `stepAt`). Clause 9 seed 14's wall at (-55.1, -8.9)
  and its "every face got one answer". Test `test/collision/stepReachCarried.test.ts`.
- **830fa77d — fix D, a squeeze probe's height goes where the push puts her**
  (`standing.ts`: `settlesWedged`, `dropWedges` stages and ledge follow,
  `liftOutOfSqueeze`, `nearestFit`). Seed 2's Bluebell walk-in: the drop off the
  carriage's far side was judged with feet 0.15 m over the ground she was pushed onto,
  so the 0.70 m fence read as a 0.56 m step and the slot was let her. Test
  `test/collision/dropCarried.test.ts` (red on the old standing.ts; control: a wide slot).

Where things stand:
- **Clause 9:** all 16 seeds match main (on 71a60367). One red left, seed 14's 0.42 m
  wooden wall at (22.4, 62.6). It is main's own (red on main 4be0c05d): she is asked
  with her feet on or near its top, 0.5 m sideways. Different mechanism. The
  coordinator is filing main's non-CI-seed reds.
- **Seed 2:** check:solids --part=park on 830fa77d matches main (both stations ✓, jump ✓;
  only the two census clauses that SOLIDS_SKIP_CENSUS always fails). Log: scratchpad
  `gb4/s2.log`.
- **NOT YET RUN: the 16-seed sweep on 830fa77d.** Fixes A, C and D can move other
  clauses. Next step on resume: scratchpad `sweep.sh gb4` (~35 s a seed, one at a time
  under nice 15), then `summ.sh gb4` against `base-main/`, and rebuild the table below.
  Then check `gh pr checks 842` on the head, post the table and shas on the PR, and
  hand back.
- Seed 11's walk-in (0.46 m) is main's own and #840's engineer's. Not re-checked on
  830fa77d. Fix D may touch it (it is in `dropWedges`), so read it in the sweep.
- Engine roof on seeds 7, 10, 15: waiting on Jim (coordinator relays).

Scratch left in place for resume (all untracked, never commit; delete when done):
`scripts/zz-c9.mts`, `scripts/zz-solids.mts` (ZZ_TRACE walk-in tracer), and the
comparison worktree `.claude/worktrees/sphere-cmp-main2` (detached at origin/main
4be0c05d, with ZZ traces in its Collision.ts and playerSim.mts: `git checkout` them,
then `git worktree remove`). No jobs running at the pause.

Table, 3aba607c → now (seed 2 updated from its own run; the rest still 3aba607c's
until the sweep):

| Seed | SS walk-in | BH walk-in | Jump | Clause 9 | main (SS / BH / jump) |
|---|---|---|---|---|---|
| 2 | ✓ | ✓ (was ✗ 0.11–0.16 m) | ✓ | ✓ | ✓ ✓ ✓ |
| 3 | ✓ | ✓ | ✓ | ✓ (was ✗, fix A) | ✓ ✓ ✓ |
| 7 | ✓ | ✓ | ✗ engine roofs (waiting on Jim) | ✓ | ✓ ✓ ✓ |
| 8 | ✓ | ✓ | ✓ | ✓ (was ✗, fix A) | ✓ ✓ ✓ |
| 10 | ✓ | ✓ | ✗ engine roof (waiting on Jim) | ✓ | ✓ ✓ ✓ |
| 11 | ✓ | ✗ 0.46 m (main's own) | ✓ | ✓ | ✓ ✗ ✓ |
| 14 | ✓ | ✓ | ✓ | ✗ only the 0.42 m wall, main's own (was also ✗ at (-55.1, -8.9), fix C) | ✓ ✓ ✓ |
| 15 | ✓ | ✓ | ✗ engine roof (waiting on Jim) | ✓ | ✓ ✓ ✓ |
| others | ✓ | ✓ | ✓ | ✓ | ✓ ✓ ✓ |

## Resumed 6 Dec eve: engine roof ruled, sweep on e0385e49

- **e117f674 — jump clause asks each top 5 cm in from its edge** (option (a), Jim's
  ruling of 6 Dec relayed by the coordinator; only `spotsAt(null, …, JUMP_TOP_INSET)` for
  the jump clause, standing-on-it unchanged). Seeds 7, 10, 15 jump: ✓.
- **e0385e49 — fix E: a drop between her and a step comes first, taken or refused**
  (`stepBeyondRefusedDrop` now returns 'clear' | 'refused' | 'drop'; tally counts refused
  only). Seed 5's Bluebell walk-in (the CI seed) had gone red after fix A moved her path:
  0.046 m into a 0.60 m floor the frame she stepped down into the platform gap. Test in
  `refusedDrop.test.ts` (0.6 m gap, narrower than her radius; red on the old rule).

Sweep on e0385e49 (scratchpad `gb8/`), against main 4be0c05d (`base-main/`):

| Seed | SS walk-in | BH walk-in | Jump | Other reds | vs main |
|---|---|---|---|---|---|
| 0, 2, 3, 4, 9, 12, 13 | ✓ | ✓ | ✓ | — | same |
| 1 | ✓ | ✓ | ✓ | — | better (main: "a child of the crowd") |
| 5 | ✓ | ✓ | ✓ | bridgeWedge known-failure (both) | same |
| 6 | ✓ | ✓ | ✓ | **riders are solid** (0.62 m from Uma, a hop from the put-down) | **worse** |
| 7 | ✓ | ✓ | ✓ (was ✗ roofs) | — | same |
| 8 | ✓ | ✓ | **✗ carriage 3: train moved 0.19 m** | — | **worse** |
| 10 | ✓ | ✓ | ✓ (was ✗ roof) | — | better (main: "dropped into a slot") |
| 11 | ✓ | ✗ 0.46 m (main's own) | ✓ | riders are solid (main's own) | same |
| 14 | ✓ | ✓ | ✓ | 0.42 m wall clause 9 (main's own) | same |
| 15 | **✗ 0.59 m in a 0.58 m floor** | ✓ | ✓ (was ✗ roof) | **riders are solid** (out after 0.45 s, least 0.25 s) | **worse** |

Bisected (per-seed runs with files reverted): s6 riders and s15 walk-in + riders come
from fix A (bearing kept) alone; s8 jump from fix D. All are paths moved onto existing
fragilities, not new mechanisms:
- s15 SS: a rider in the carriage and its backrest leave a gap 0.8 mm narrower than she
  is; the pinch guard holds her at its mouth (correct) while the step has let her body
  0.59 m into the floor, middle 2.7 cm short of its edge. A predictive "walk her middle
  to the edge" probe in `walkingOntoStep` fixed it but made clause 9 on seed 5 (CI
  seed) give two answers on the wooden wall at (-26.4, 60.7) (the bush-behind-wall
  case); reverted, not committed.
- s8: she drifts off carriage 3's top while jumping (squeeze lift puts her back each
  time, with D and without); with D she ends the 12 s somewhere the train stops
  watching her during the following second. Chaotic, not root-caused.
- s6 riders: hop from the put-down spot ends 0.62 m from the rider. Not traced.

CI on e73c8379: 49 pass, 2 fail. Shard 3 runs `check:solids` clause 4 on seed 5 with the
census. The bridge run-and-jump wedge now lands at (23.0, -3.35, -31.6) instead of
`KNOWN_FAILURES.bridgeWedge`'s (23.57, -3.44, -31.67), which only matches within 3 cm. So
it reads as a new wedge plus "known failure did not happen". It is the same trap, moved
0.57 m, most likely by fix A (not bisected). I have NOT edited `KNOWN_FAILURES`: it needs
a ruling (owner #820). Table and this note were posted as PR comment 7466782218.
Preview (loaded headless, 200, no errors): pr-842-e73c837…/spawn?pos=-63.9,57.5&facing=45&seed=5.
Scratch is cleaned up: the zz scripts are deleted and sphere-cmp-main2 is removed.

## Rulings of 6 Dec late (coordinator): move the bridge wedge spot, file the three seeds

- **Engine work stops here.** Fix A stays. The three seeds are filed, one issue each, with
  exact repros, as existing engine weaknesses that #854 (squeeze traps) must clear in its
  16-seed sweep after #842 lands: **#876** (s6 riders, fix A), **#877** (s8 jump, fix D),
  **#878** (s15 SS walk-in, fix A). They are listed in the PR body.
- **bridgeWedge moved, and it was fix D, NOT fix A** (the coordinator's ruling assumed fix A
  and said to confirm first). Seed 5 census bisect, per commit, with the census on:
  - at 1e26d33c (A), f54c6148 and 71a60367 (C): main's spot, exempt;
  - at 830fa77d (D) and e0385e49 (E): /spawn?pos=23.0,-3.35,-31.6.
  It is the same run-and-jump, from (22.18, -3.34, -31.97) and 2.22 m out. Measured
  exactly at 30e3ea0a: (22.9786, -3.3528, -31.5544). That is 0.60 m across from main's
  (23.5661, -3.4381, -31.6747); the 0.57 quoted earlier was from rounded links.
  `KNOWN_FAILURES.bridgeWedge` now holds the new spot. Its owner #820 and its
  one-landing matcher are unchanged, and a comment cites 830fa77d and the bisect.
  Whichever of #820 and #842 lands second resolves the overlap.
