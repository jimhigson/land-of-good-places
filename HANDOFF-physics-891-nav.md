# HANDOFF — physics-891-nav (route map on the physics world)

Branch `feat/physics-891-nav`, worktree `.claude/worktrees/physics-891-nav`.

## Findings so far
- Today's `playerNavGrid(...).layNow()` on seed 5, quiet machine: **50 / 48 / 47 ms**
  (`scripts/physics/nav-lab2.mts`). The crowd agent's 3.9 s was under load.
- Per-cell Rapier queries (~5-7 us x 92k cells) are ~4x too slow -> rejected.
- Park space: 3861 still colliders, 46,842 mesh triangles.

## Formulation (chosen)
- `src/physics/shapes.ts` `RouteShapes`: reads every still collider's own shape once
  (floors = faces within maxClimbDeg of up; pieces = solids/sheets/closures in their
  own frame), 4 m tile index, synced off `Physics.revision` / `forEachChangeSince`.
- NavGrid cell: levels = floors under the cell centre (merged within a step, higher
  speaks); a level is free when no piece cut between feet+step and crown comes within
  radius (closures: feet+0.05 up). Neighbours join when rise along up <= stepHeight.
- No hop band, no bridgeCovers, no sampler parameter. Connectors kept.
- Movers (kinematic/dynamic) and people excluded.

## Formulation additions (since)
- Lift phase: a level's solid band starts a step above the highest neighbouring level
  within a step (so a kerb or stair riser beside her is not a wall). Closures not lifted.
- Patch lays widen by one cell and keep inner cells. Connector ends: nearest node within
  1 m and MAX_LEVEL_GAP (`connectorEnd`). `nearestStandable` skips levels > MAX_LEVEL_GAP off.
- `World.spaceBounds` = `playBoundsAt(her feet)` (nothing calls setPlayBounds any more).
- `PoiGraph` stands a seed on the highest level the flood reaches in its cell (the old
  sampler has no bridge decks: seed 5 had 6 stranded + 1 nospot waypoints on bridges).

## Done
- Physics.revision + change log; shapes.ts; NavGrid rewrite; plumbing (NpcSystem, journey,
  Parade, petRoute); parkLayout on a throwaway Physics (`plotsWorld`); parkFacts.
- Every chain script ported to the new API (no sampler arg; Parade/NpcCharacter/
  JourneyPlanner take world/physics): parkFindings, tap-dash, exits, solids, petSlide,
  npc-hop, npc-sim-lod, hotel, library, pathPreference, stallAccommodate, nav-*.
- check:park seed 5 GREEN (rail 0/156 centre-line points standable; crossesRail 0).
- nav-warm, nav-routes red runs proved earlier (see commits).

## Fixed on the way (found by the seed-5 suite)
- Import cycle Physics -> shapes -> CharacterBody -> Physics left DEFAULT_RULES.skin
  undefined when Physics loaded first (invariants.ts does): Rapier trapped in the
  fountain hop. Fix: `src/physics/colliderOutline.ts` leaf module.
- Trestle clause compared instance origin with hull box middle (3.6-4.5 cm off): now
  drawn box middle vs solid box middle (0.0000 m). Red run: race legs solid -> red.
- Seed 5 suite now: 3 fail (slide cameras, bridge standable 16.2 m along, way-out
  put-down 0.017 m) — all three identical on upstream head 44f6b757 (which fails 5).

## Known not-mine
- nav-frame: 2 fails, she is wedged between the solid Little Kitten and the mall planter
  near the castle door (body/pets). Base commit failed it worse.
- validate:parks (first run on the physics port): all 16 fail. Not re-solvable until
  fixed upstream: way-out put-down 0.017-0.019 m (8/8 measured seeds), bridge standable
  (8/8), castle-towers control march unmeasurable (seeds 2 3 9 11 15, body march).
  Also slide cameras (7), chute (4), paving-to-door (4), bridge width (3).

## Measured (seed 5 r20 unless said; interleaved A/B against fc575120)
- Whole lay: today 46-48 ms; route map 43 ms (cuts kept, `RouteShapes.cutOf`), first lay
  57 ms; shapes first read 176-210 ms at boot; park headless build 10.2 s -> 10.6 s.
- Trains: 4 moving solids, kept OUT of the map. Rail corridor already shut by the static
  fence: rail.walkable 0/156 (s5), 0/265 (s0); crossesRail 0. In the map they would cost a
  4.0-4.4 ms patch per frame the train moves and change reach by 9 of 66139 cells.
- Fountain: water ring 0/24 bearings reached by routes (plaza control 24/24); the body's
  fountain-hop measure 4/4. Behaviour change: a tap on the water stops her at the rim.
- check:park green s5/s0/s12 (red runs: s5 poi.stranded 6 + nospot 1 before PoiGraph used
  reached levels; s0 nospot 1 before nearestStandable measured along up).
- nav-routes green s5/s0/s12; nav-spaces green s5/s0/s12 (red: NAV_SPACES_MUTATE=whole);
  nav-warm green s5/s0/s12. nav-frame (chained in check:nav-spaces): green s5, s12; red s0
  (4: castle-mall / doorway taps, late taps, its control taps cost 0.1 ms on s0).

## Post-merge smoke (17293574 merged), seed 5
- check:exits 9 (control fixed: physics pocket): 4 put-downs her body cannot walk away
  from (put-down rule), 1/3088 router-vs-put-down disagreement, pets not following next
  day (2), body inside something 71 walks, one 1.97 m frame. check:tap-dash (own seeds):
  16 — dashes 4.4-5.2 s vs 4.35, pets 73-159 m behind at dt 1/12-1/30, stride-path span.
  check:solids core: roofs/climb-back clauses (rooms). nav-frame flips on timing (kitten wedge).

## Left
- Parks NOT re-solved: blocked upstream (see Known not-mine). Re-run validate once fixed.

## Task 2 (coordinator, 9 Dec): parks re-solvable + re-solve
- way-out 1.7-1.9 cm: CAUSE = planet's leaning up, not the spot and not the body.
  groundUnder looked down along up from 3 m (lands 0.8 m aside) and putDown lifted along world y
  then dropped along up. Both fixed (ground.ts, dismount.ts) 998f022b. Red: 0.013/0.015 with old putDown.
- bridge "not standable 16.2 m along" (seed 5): NOT the floorUnderfoot trap (clause already asks
  bridge.heightAt first). Rapier yes/no capsule-vs-mesh overlap is noisy at 1 mm: body let down 10.0 mm
  off the bridge overlapped at 9.0 mm, not at 9.5. fitsAt now measures contact distance (a8fe75a8).
  standsClear unchanged: test/collision hop tests bracket on its edge (went red when changed).
- castle-towers: open control now takes the whole castle out (was one stone; walls/plinth meet
  inside a turret); facade control tries +/-7 m (seed 9 slide over +7). Seeds 2,3,5,9,11,15 exit 0.
- Player.ts comments fixed (396fed92).
- NEXT: validate:parks all 16 (LGP_LANES=2), then build:parks on rejected; parks/ own commit.
- e6d54b6a: facts.putDownPlayer asks past the crowd (seed 1: crowd child Rumi 0.56 m from Library doormat moved her 0.48 m).
- validate:parks --fresh (all 16): 16 REJECTED, none by way-out or towers; seed 5 only by slide cameras.
- STILL REJECTING, systematic (not layout):
  * bridge deck-edge probe "90% across its own 2.0 m width", one side at both ends, seeds 0,1,2,3,4,6,8,9,12 (+7,10):
    bridgeDeform carries model heights along world y, so the parapets are plumb, and she leans 15 deg with up. On the
    downhill side her body meets the parapet at ~0.82 m across (seed 1: 0.07 m overlap at 0.9, standable out to 0.6).
  * slide cameras (15 seeds): slide/cameras.ts (47b25859, c2828522) now frames with a behind-head factor and
    trough-wide riders; parkFacts' worstExtent still uses the old metric (two definitions).
  * slide chute lamp posts/fairy lights (8 seeds), ballPit doormat paving (5 seeds): not looked at.
- seed 14 build:parks started, then stopped by PID at handback. parks/ unchanged.

## Task 3 (coordinator, 9 Dec): bridge parapets follow the planet's up
- bridgeDeform.ts (f17f2810, a7d891c8): above the road-bed knot, points rise along upAt() from the bed under
  them; below it nothing changed (arch, train clearance untouched). Lean from the BED knot, not the road surface:
  a crease off an edge loop folded a 4 mm sliver per bridge (nav-fold: 0 folds now).
- Colliders are the drawn shell (ParkTrain.ts physics.solid(shell,'mesh')), so drawing and collider stay one.
- noBridgeParapetCanBeSeenThrough probes in the wall's own frame (a7d891c8), uses coping-step tops (c727d655),
  and stops at each wall's foot (7bea1cd9). Nine seeds 0-4,6,8,9,12: 36 bridge clauses green, judged 12248-12296.
- Deck-edge clause green on seeds 0-4,6,8,9,12. Red run (world-y deform restored): seeds 1 and 3 RED, 2 points each, 90% across 2.0 m at both ends.
- Do NOT run build:parks: coordinator will say when.

## Task 4 (coordinator, 9 Dec): slide cameras, knife-edge, re-solve (merged 60e223bd first)
- (2) knife-edge DONE 16bd2180: fitsAt asks clearAt FIT_PLAY (half a skin) up from the let-down floor.
  Probe scripts/physics/nav-knife2.mts (untracked): seed 2 before 1 refused-by-own-floor + 2 flips, after 0 + 1
  (0.618 m ledge at the 0.62 step limit: real boundary); seed 5 before 1 + 2, after 0 + 0. Unit tests 90 pass.
- (1) cameras: instrument scripts/lib/nav-slidepix.mts (untracked copy of slideRider): live eye every 5 frames
  + 6 random grid eyes every 20, JSONL to scratchpad/pix/s<seed>.jsonl. Near-sight-line chute subset raster
  == full raster on 28/28 control pairs. Collection running (two lanes).
- (1) FINDINGS (dense data, parks 0,1,2,3,5,9; nav-pixan.mts analysis, untracked):
  * body share x d^2 is ~one function G(along) of how far along her feet->head line the eye looks
    (1.2 broadside, 1.35 feet side, head side falls: -0.5 0.89, -0.8 0.39, -1 0). Old extent (1/d, head 1+along)
    did not track: pixels/score spread 0.09..0.47.
  * her feet->head line rises 26 deg out of the floor (p5 21, p95 34), NOT RIDE_RECLINE's 12.7: scored on 12.7
    the share admits 24 frames reading <0.40%; on 26 it admits none (turns +/-30, 3 spots across).
  * she turns +/-39 (p5/p95), rides the OUTSIDE of bends (245 of 283), up to 0.73 m across.
  * requiring all 3 spots clear with no cap is infeasible: seed 1 beat 1 winner rank 1099, 0.05%; plan 13-19 s.
  * DESIGN now (cameras.ts): score = worstBodyShare (measured G / d^2, line at 26 deg), floor = gate's 0.40%
    (TRACKSIDE_BODY_FLOOR, slideRider imports it). Search: tier 1 = top 200 clear at 3 spots (coarse) + middle
    every frame; tier 2 = first in whole ranking with middle clear every frame. Invariant clause 2 = middle every
    frame vs chute+castle. Gate (in acceptance + parks.yml CI per seed) judges where she really rides.
- (1) COMMITTED 3040ce83 + doc 49d68af2. camplan2 (all 16, new placer, scratchpad/camplan2.txt): middle hidden 0
  frames on every beat of every park; plan 0.42-1.19 s. Rule rejects (a beat < 0.40% by score) seeds 1 (b3 .10),
  4 (b3 .18), 5 (b3 .19), 6 (b3 .17), 12 (b3 .14, b5 .15), 13 (b3 .29); others min >= .40.
  Frame level, 1576 frames parks 0-5,9: 14 read under the score, none across 0.40%; highest-scoring failing
  frame 0.364%; refuses 18% of passing frames. Old placer, gate fails seeds 1 b1 (.39%) and 9 b1 (.36%): rule .30/.14.
- NEXT: dense gate (SLIDE_RIDER_EVERY=5) seeds 15 (rule admits) and 12 (rule rejects) -> scratchpad/gate-dense-*.log;
  then (3) LGP_LANES=2 pnpm run build:parks (two heavy max), commit parks/ alone, validate:parks --fresh, test:procgen.
- (3) RUNNING 09:39: run A `LGP_LANES=1 LGP_SEEDS=0,1,2,4,5,6,7 pnpm run build:parks -- --force` -> scratchpad/buildA.log.
  Plan: run B = 8,9,10,11,12,13,15 (one lane) once the dense gate frees its slot; then validate 3 and 14.
  Old accepted restarts (canonical = lowest accepted): 0:r3 1:r5 2:r3 3:r0 4:r3 5:r20 6:r1 7:r1 8:r1 9:r8 10:r4
  11:r44 12:r5 13:r16 14:r4 15:r0. seed 0 r0/r2 "rejected by build" were rejected the same way before (normal).
- (3) run A (first) stopped: seed 0 r3 (the old accepted restart) rejected by two #891 MEASURE bugs, both fixed:
  * 367c593a rail.walkable: walkReachable compared the route end with park.sample (bridge deck at the edge) while
    isStandable stood her on floorUnderfoot (track bed). s0 1 -> 0; control (fence + corridor closures lifted) 227 -> 228.
  * ef8f34d5 path-preference: park.sample(x,z,0) = highest solid within a step of y=0; seed 0 station 1's ground is
    -5.13, so it answered the canopy roof (-1.24). New standingLevel() in floorUnderfoot.mts. s0: 18 never-arrived -> green;
    control (4 walls round station 1) -> 18 never-arrived.
  * NOT fixed (green today): parkFindings still asks park.sample(...,0) for destination routes (lines ~236/382/385/512),
    stallAccommodate 117. Same trap; switch to standingLevel if one goes red.
- run A2 started 10:22 (same seeds), log scratchpad/buildA2.log. Dense gate seed 1 running (gate-dense-1.log).
- Seed 15 dense gate (rule admits): b1 min 0.79%, b3 min 0.59%; she got STUCK 60.3 m down (lamp in chute, layout), so b5 unmeasured.
- (1b) SIGHT FIX ffe8ee16: the tiered search's middle-only fallback let park 1's b1 eye lose her for 50/569 frames
  (dense gate). RiderMoment.seen = torso (floor+0.20) over middle + outside of bends in last 3 m; search whole ranking
  until clear (thinned frames first). nav-sightpred.mts (untracked) scored models vs the ride's torso ray: 22/22 caught,
  10% FA. camplan3: all 16 parks 0 hidden; floor passes on all beats only for 0,3,7,11,14,15 (others restart).
- Dense gate seed 1 (tiered eyes, before ffe8ee16): pixels b1 .43 b3 .52 b5 .50 (rule said b3 .10: conservative),
  but 50 frames blocked -> that is what ffe8ee16 fixes.
- run C 10:58: `LGP_LANES=2 LGP_SEEDS=11,5,13,9,0,1,2,4,6,7,8,10,12,15 build:parks --force` -> scratchpad/buildC.log.
  Then validate 3 and 14 (validate:parks --fresh all 16), test:procgen all seeds.
- run C DIED 12:10 after 50 attempts, nothing accepted: check:castle-towers' doorway control voided on seed 11 r23
  (pylon on the 7 m start, no floor at -7 m) -> broken measure stops the whole run. Fixed 17cd1967 (tries 6, 8 m too).
  Seen in C (old source): seed 5 r0-24 and seed 11 r0-22 all rejected; seed 5 r20 (old accepted) only by the camera clause.
  Camera clause sole reason in 1 of 37 attempts; build give-ups 21 of 37.
- merged origin/feat/physics-891 (reds: canopy, hotel, Shell.ts...) 64626c4c; tsc 0.
- run D 12:2x: same 14 seeds --force, 2 lanes -> scratchpad/buildD.log.
- run D STOPPED 14:05 after 60 attempts, 0 accepted: camera clause refused 38 of 50 built parks (C+D).
  Cause measured (XDEBUG camplan, all 16 parks): on every failing beat the best-scoring eye is >= 0.44%, but
  search-until-clear refuses it (her torso behind the near lip on some frame) and the first clear eye reads
  0.00-0.38%. A 6-beat trackside shot holds ~2.1 s / 13 m of chute bending both ways.
  Tried: anchors past the beat ends (XREACH) -> no change at all. BEATS=8 -> 12/16 old parks pass; 10 -> 14/16.
  Her real across-trough position (pix data, 697 frames) sloshes -0.5..0.7 even on straights -> no cheap
  sharper sight model; the lip refusals are real.
- 35ec0260: BEATS=8 (visible: 1.0-1.6 s shots, was 1.4-2.1); skip under-floor candidates without rays
  (plan worst 1.05 s, was 3.9 s; it runs in Building's constructor in the browser); check:slide-rider
  samples any unsampled beat 20 frames in (FIRST_LOOK).
  Camplan at 8: pass 0,2,3,5,7,8,9,10,11,13,14,15; fail (hidden) 1,4,6,12. Table: scratchpad/cp-final.txt.
- Gate at 8 beats: seed 7 default stride exit 0 (FIRST_LOOK samples seen at frames 20/142/342), body >= 2.32%;
  seed 9 DENSE (every 5) exit 0: rule worst 0.52% (b3) -> pixels >= 0.83%, 0 of 563 trackside frames blocked;
  seed 12 (rule REFUSES: fallback eye hidden 49/96 by the seen model) -> gate exit 0, >= 1.12%, 0/572 blocked:
  the sight model is conservative there (refuses a park the gate passes; allowed).
  Side finding: seed 12 rode 1200 frames = slideRider MAX_FRAMES (20 s) and the gate passed without saying
  the ride never finished -- the tail is unmeasured. Report only.
- build E 15:2x: `LGP_LANES=2 pnpm run build:parks` (no --force: validate all 16, solve the rejected),
  PID 75058, log scratchpad/buildE.log. Source 71ed6cac7ef6. Do not edit src/scripts/test during it.
- build E: validated 16 -> accepted 0 (r3), 3 (r0), 5 (r20), 14 (r4); rejected the rest (layout: ball-pit doormat
  paving, lamps in chute, slide exits). Solved seed 1 -> r2 accepted. DIED on seed 2 r4: castle-towers door march
  threw (chute 1.3 m over the door's line). Fixed 61762849 (both marches start at the outermost standable point;
  none on the door line = decision, not void). parks 0+1 committed d09c5186.
- build F 15:5x: `LGP_LANES=2 LGP_SEEDS=11,13,9,12,10,2,4,6,7,8,15 build:parks --force`, log scratchpad/buildF.log.
  After: validate:parks --fresh (all 16; 0,1,3,5,14 were validated before 61762849), test:procgen --maxWorkers=2.
- build F KILLED (coordinator, 69 min: 1 accepted = 11 r8, committed). Investigation (a)(b)(c):
  Tally (scratchpad/tally.mjs over acceptance logs): pre-switch 16 parks 114 attempts, 46 build give-ups,
  68 built, 16 accepted (24% of built). F: 35 attempts, 16 build, 19 built, 1 accepted (5%).
  Per built park pre->F: coplanar 22%->47%, detour 7%->21%, paving->door 1%->16%, rainbow 12%->11%,
  cameras (new rule) 26%. Most F rejects are multi-clause (sole: coplanar 1, door 1, built-asked 1, pathpref 1).
  (a) coplanar = name-pair key ratchet; F's were 2-10 mm stand-offs (kerb|surface, bushes, fairy strings,
      terrain|stall, terrain|wooden wall, rail-fence|boundary, cart hair|rail). No switch objects.
  (b) "build" = ParkSolveExhausted (plan budget), real line lost by the probe (took "Node.js v26" trailer).
      11 r2/9 r0: decision zero x16 (cruiser misses castle, train dead-ends, paths under booths); 11 r3: pieces.
      Fixed: e327636c + 4531f1df (kept error line; TypeError anywhere = broken).
  (c) rainbow "0.01 m above": MEASURE bug — fact used turned leg's Box3 (0.385 vs tube 0.295). Fixed accbdf48
      (drawn vertices, 32 bearings): 9 r4 old legs -0.050 (buried), control no-sink +0.226. Generator made
      slope-proof 6339078e. Paving->door: chute's low run-in over pit door (seed 2) / path (seed 6) since the
      chute became solid. Fixed 970eecbe (lowChute.ts; pit mouth off door; exit; routeClearsSolids).
  slide-rider: 60 s cap + "still riding" complaint f4e35211 (seed 12: 1207 frames, red at 20 s cap).
  A/B solve of 2 r3, 6 r1: worktree physics-891-navA @6339078e vs this; scratchpad/ab/. Remove navA after.
- 63092299: pose prune missed seed 2 r3 (chute arrives on a biarc past the door); pit door is now a clause
  of unrideableComplaint on chuteCentreLine. A/B/C re-solve (same layout/cruiser/train, scratchpad/ab/):
  A (before) 2 r3 ballPit doormat 1.99 m from gate paving FAIL, 6 r1 4.24 m FAIL; C (now) both PASS
  (doors, exits, under-solid all pass). navA worktree removed.
- build G 17:5x: `LGP_LANES=2 LGP_SEEDS=15,6,7,8,2,4,10,12,9,13 pnpm run build:parks -- --force`, PID 53348,
  source 2ab559bd328d, log scratchpad/buildG.log. Do not edit src/scripts/test/procgen during it.
  After: commit parks/ alone; validate:parks --fresh (all 16 incl 0,1,3,5,11,14); test:procgen --maxWorkers=2.
- Coordinator: same restarts give the same verdicts pre/post switch (plans byte-identical: 2 r3, 6 r1;
  logs 9/11/13). F's 5% was selection (hardest seeds). Coplanar/detour long-standing -> (2)(3) DROPPED as
  out of scope. Findings for later: coplanar repeat kinds are 2-10 mm stand-offs (kerb|surface, boundary
  blocks|rail fence, terrain|wooden wall/stall/stone wall/plinth); the camera planner occludes against the
  chute only, so the slide judge could ask it at plan time (refusal -> rung-1 re-salt). No code written;
  physics-891-gen worktree removed.
- Remaining: let G finish; commit parks/ alone; validate:parks --fresh all 16; test:procgen --maxWorkers=2;
  merge origin/feat/physics-891; report.
- G STOPPED (by me, 10 min in): 15 r0 (accepted pre-switch, plan identical but pathGraph) refused for paving
  under a booth -- my first low-chute rule (centre line < KID_HEIGHT+0.56, any paving within margin) rerouted
  its spur-building/spur-hotel. 49eae579: SlideRide.chuteUndersides (drawn profile's low point), low = under
  KID_HEIGHT, route refused only where the chute cuts its whole cross-section (pavingCutByLowChute). Plan-only
  check (scripts/physics/nav-cut.mts): 15 r0 pre 0 cut; 6 r1 A spur-ballPit cut; 2 r3 A ballPit+exit cut; C 0.
- build H: `LGP_LANES=2 LGP_SEEDS=15,6,7,8,2,4,10,12,9,13 nohup pnpm run build:parks -- --force`, PID 29127,
  source 0b049a7b8760 (head 49eae579), log scratchpad/buildH.log. Expect ~pre-switch restarts (15 r0, 6 r1,
  7 r1, 8 r1, 2 r3, 4 r3, 10 r4, 12 r5, 9 r8, 13 r16) minus camera-rule refusals (6 r1 fails cameras).
- H STOPPED (by me, 22 min, 0 accepted): 6 r0 multi, r1 cameras, r2 coplanar, r3 cameras+bridge, r4 build,
  r5 multi; 15 r0/r2/r3 build (reason lost: verdict line said only "build"), r1 multi, r4 poi.stranded.
  Coordinator: camera rule is #891's own, so its cost is in scope; ask it at plan time.
- b6eee44c (via feat/physics-891-cam, FF'd here): procgen/world/slide/cameraJudge.ts slideCamerasComplaint --
  slideRouteSearch asks it of every chute that passes the rest; failing -> next decision. Stands the eyes
  exactly as Building (planSlideShots, ginormousSlideRide = one recipe, castle centre), reads each with
  cameras.ts readTracksideEye (the one reading; parkFacts uses it too) against the chute alone. ~0.8 s/chute.
  Red/green (scripts/physics/nav-camjudge.mts, scratch): H 6-r1 refused "beat 3 21 of 89 frames", 6-r3
  "beat 5 22 of 78" (= the fact's split: chute 21/22, castle 0); 6-r0, 6-r2 pass. Pre-switch 16: refuses
  exactly 1, 4, 6, 12 (= earlier camplan); checked-in 0,1,3,5,11,14 all pass. tsc + typecheck:test exit 0.
  Also: a build give-up now logs its reason on the verdict line ("build: ...").
- build I: `LGP_LANES=2 LGP_SEEDS=15,6,7,8,2,4,10,12,9,13 nohup pnpm run build:parks -- --force`, log
  scratchpad/buildI.log. Same after-steps as before.
- 15 r0 "build" = ParkSolveExhausted pieces (40M, train searching, layout attempt 13). Traces
  (scratchpad/diag15/): identical to G's through layout 10; pre/G accepted layout 10 at train attempt 1.
  At layout 10 train 0, the low-chute cut refuses route (7.7,-9.9)->(40.7,-27.6) under the chute's low
  run-in at (21.9,-18.0) (pre-switch ran paving there); the spur then falls back raw, and the raw route's
  paving under a booth at (61.1,-59.8) consumes the layout. G's wider rule refused more and its lattice
  went another way. The cut is right (solid chute below her height), so it's a different solver path, not
  a bug. Build I restarted: one lane, seeds 6,7,8,2,4,10,12,9,13 (PID 41434, scratchpad/buildI.log),
  plus seed 15 alone (PID 46144, scratchpad/buildI15.log). Source 088bd4cd3705 for both.
- Build I so far (no acceptances yet): seed 6 r0 multi, r1 pet-slide alone (the judge's next chute:
  74.5 m route, 13.6 m drop -- long and shallow; not yet reproduced), r2 coplanar, r3 bridge masonry alone
  (H: cameras+bridge), r4/r6/r8/r9/r10 pieces budget, r5 multi, r7 detour, r11 cruiser supports+lawn.
  Seed 15 r0-r5 = H's verdicts exactly; r6 pieces, r7 decision zero (cruiser). 6 r9 traced (scratchpad/
  diag15/6-r9.solve.log, I15 paused by SIGSTOP for it): judge refused 0 chutes; train 44, cruiser 28 refusals
  and one 16M-piece slide budget spend (cruiser air) -- pre-existing solver load, not the judge.

## NEW TASK (coordinator, from Jim): backtrack locally, nudge first; restart-from-zero only as last resort
Build I STOPPED by PID (41434 41441 41447 99170 46144 46146 46152 98959). Seed 6 reached r20 and seed 15 r13,
neither accepted. Jim: "reposition one building etc and try again", "small adjustments can fix it as it goes".
Design doc: docs/design/STRUCTURAL-BACKTRACKING.md (rung 2 = move owned measures into owners; never finished).

### Ranked: what forces a restart (data: pre-switch acceptance logs, 16 parks, 114 tries, 68 built;
### post-switch verdict lines F/G/H/I, 88 tries, 54 built; scratchpad/tally.mjs, tally-logs.mjs)
Counts are restarts where the measure complained (pre + post), sole = the only complaint. Some (seed,
restart) pairs ran in more than one build, so post counts include repeats.
 0. PLAN-TIME GIVE-UPS: 46 + 34 = 80 of 202 tries (40%). The solve runs out of decision-zero redraws or
    pieces. Traced causes (diag15/): cruiser misses the castle, train dead-ends, railRaceBars has no lane
    rotation, paths fall back under a booth -> whole-layout redraw. Fix: a nudge rung before decision
    zero (move the one blocking plot or pose by dm, re-ask).
 1. check:coplanar 15+17=32 (sole 11). 2-10 mm stand-offs: terrain|wooden walls, plinth|terrain, boundary
    blocks|rail fence, bush|bush, kerb|surface. Ask at world time: the placer refuses a face inside the
    coplanar seam band of an existing face and nudges off (one owner of the band = check:coplanar's).
 2. furnished floor ("built the park it was asked for") 9+12=21 (sole 4): "almost nothing a child can
    climb: 18-24, needs > 24". World time: the climbables placer keeps placing or nudging until the floor
    is met, instead of ending `done` low.
 3. check:path-preference 10+7=17 (sole 5): "81-84% of routes mostly paved, bar 85%". Plan time at
    pathGraph's finish, repaired by adding connectors where the probes are worst served.
 4. finish rainbow legs 8+4=12, plus rainbow.inPath 2+2 (sole 0): leg within 1.3 m of the rail corridor
    or 1.24 m of a path. Plan time: the arch nudges along its ring off the corridor; paths keep
    WALKABLE_GAP off the feet (routeClearsArchFeet must use the invariant's own gap).
 5. detour 5+6=11 (sole 2): a ride and its stall or exit 5-10 m apart in a line, 96-180 m by paving.
    Plan time: pathGraph adds the direct connector.
 6. paving under a building, booth or boundary wall 2+7=9 (sole 2): raw-fallback spurs and boundary
    slivers. Plan time: one owner of the drawn-triangle measure, shared by the screen and the invariant.
 7. gate-arch clear span 3+6=9 (sole 1): always one 0.35 m circle collider at (2.7, ~61). World time:
    that placer refuses the span and nudges.
 8. spur on the drawn centre line 3+5=8 (sole 1): starts 0.27-0.51 m off. Plan time: snap the join to
    the drawn curve.
 9. lawn through paving 4+4=8 (sole 1): notches and holes at path ends and junctions. Mesher, draw time.
10. poi.stranded / poi.nospot 1+6=7 (sole 3). World time: the POI placer asks the physics world for a
    reachable spot and nudges.
11. slide cameras 0+8 (sole 2): DONE at plan time (b6eee44c, cameraJudge.ts).
12. paving reaches every door 1+5=6 (sole 1). Plan time: pathGraph floods the drawn paving and extends
    the spur.
13. paving over bridges / no tunnel 4+2=6; Sky Cruiser span over 90 m 4+2=6 (pylons are planned in the
    World constructor; move to the cruiser's plan); street lattice 3+2=5; bridge masonry 0+3;
    slide-rider 3; pet-slide 1. Ride simulations (slide-rider, pet-slide) stay end-only.

### Plan
A. Mechanism first: rung 0 "nudge" in procgen/boot/parkSolve.ts, before retry. A builder offers
   `nudge(refusal, k)`, the same candidate moved by cm, then dm, in a fixed seeded order; the driver
   re-asks up to N times, then retry/new spot, accommodate, unwind, decision zero. Opt in per builder:
   layout plots (the blocker named by the refusal), cruiser and train start poses, slide target,
   railRaceBars arch station, and world placers (walls, plinths, bushes, lamps, POIs, climbables).
B. Baseline before any move: tries per accepted park on a sample (accept:parks on about 4 seeds, cheap
   and hard), plus the pre-switch 114/16.
C. Move the measures in the ranked order (1, 2, 3, ...), each as the same measure with one owner, a red
   run, and the acceptance check kept as the safety net.
D. Measure again (same sample), then re-solve the 10, validate --fresh all 16, test:procgen.

### Progress (10 Dec)
- A DONE: rung 0 nudge, 198b36bd (featureBuilder NUDGE_LADDER 7 rings x 8 bearings, parkSolve ledger
  (attempt, nudge), unwind target nudged before decision zero). test/parkSolveNudge.test.ts 6 tests, red 6/6
  on a3aa8a09. No builder offers nudges yet (`nudges?(cause)`), so behaviour unchanged until they opt in.
- Jim 10 Dec: path-preference bar 85% -> 75% (ced69f52, pavedRoutes.ts PAVED_SHARE quotes him). Mutation-2
  red run at 75% NOT yet re-run (check-path-preference.mts header still has the 85% transcript).
- Jim 10 Dec: "fix that by just adding more paving if it fails, where the character walked most often".
  9afe5a6d: the measure's probes/walks/servability/population/bar moved to procgen/world/pavedRoutes.ts
  (floor owner procgen/world/floorUnderfoot.ts; scripts/lib/floorUnderfoot.mts is a World-taking shim).
  db0b5d28: procgen/world/desirePaths.ts layDesirePaths(view) -- census, grass stretches of under-floor
  routes, most-walked first, laid by paths.ts layDesireStreet (= chooseConnector, lifted unchanged out of
  addInterconnects, + no rail crossing, 20 m off the gate), NUDGE_LADDER on both ends, aim bar+5%.
  Called from World before decideWorldPhase via solver port desirePaths(view); hydrated parks skip it
  (the park file's pathGraph carries the streets). Garden.redrawPaths, pathGraph.forgetDrawnNetwork.
  LGP_NO_DESIRE_PATHS=1 = red run. UNMEASURED: scratch probe scripts/physics/nav-desire.mts (not
  committed) on seed 11 hydrated, output scratchpad/nudge/desire-11.txt.
- Baseline: 2-lane run on 3,0,1,14 stopped after 25 min (log baseline-2lane-stopped.log: seed 0 r0-r3 and
  seed 3 r0-r3 all rejected). Restarted 1 lane on 0,3 in the physics-891-base worktree (PID 14927, log
  scratchpad/nudge/baseline.log) to free a lane for desire-paving measurement.
- d3fa3cc3: desire streets are now a BUILT decision `built.desirePaths` {edges, lattice} (LATER_BUILT_DECISIONS:
  optional, a file without it = none, as accepted). Not in the plan's pathGraph: pathGraph.ts layers them
  (layDesireStreets; PATH_GRAPH/ROUTES include them for the plan graph they were laid on). Laid by
  worldPhase.ts decideDesirePaths at the same point of the World build in solved AND hydrated parks (parity by
  construction). Edges are 'ring'->'ring'; ends snapped to the nearest drawn centre line (desireJunction);
  router must hold the ends. 97854fb1: skip a line whose ends both lie within 3 m of a laid street's ends.
  LGP_NO_DESIRE_PATHS registered in PARK_CHANGING_SWITCHES (test/parkChangingSwitches.test.ts passes).
- Measured seed 11 hydrated (scripts/physics/nav-desire.mts, scratch): measure identical before/after the
  pavedRoutes move (90.2%, 147/163; mean 76.3%); census 7 s; at a forced 97% aim 9 streets laid, every
  junction 0.000 m from another drawn centre line, but share 90.2 -> 89.2% (population 163 -> 167: new paving
  makes more probes servable) and 591/600 asks refused (lattice/legibility screens refuse most diagonals).
  At the 75% bar no current park needs it; it is a safety step. Red-run pair (seed 11 r8 fresh solve,
  LGP_DISABLE_INTERCONNECTS=1 with/without LGP_NO_DESIRE_PATHS=1): scratchpad/nudge/red.sh -> red-off.txt,
  red-on.txt (scratch scripts/physics/nav-desire-red.mts).

### Coplanar: first pair of every coplanar rejection recorded in parks/*.json history (16)
  4 boundary-blocks | park-train/rail-fence Box (0.004-0.086 m2, 4-7 mm)   -> fence (train) owner
  3 path-kerb | path-surface (0.000-0.002 m2, 6-9 mm)                      -> paving mesher (pathGraph.ts)
  3 terrain | wooden-walls / stone-walls Box (0.008-0.316 m2, 5-9 mm)      -> wall placer: ground climbs to
    the box top (wooden boards: base = min of END ground, Scenery.ts ~1140; terrain between/at uphill end
    reaches base+height). Rule: max terrain under the footprint < top - 1 cm; nudge the whole piece.
  1 each: bushes|bushes, fairy-string|fairy-string, fountain|reptile-adults, terrain|stall:waterFight,
    plinth|terrain, path-kerb|stone-walls.
  wallBuilder (procgen/world/sceneryBuilders.ts ~606) places a fixed wallPlan() run by run; maze arms share
  corners, so a nudge must move the whole piece.

### 10 Dec, later (coordinator: plan-time nudges first, then walls; desire paving done)
- Desire paving DONE: full fresh solve seed 11 r8 with the step on (LGP_DISABLE_INTERCONNECTS=1): step ran in
  the build, 87.7% of 114 before scenery, 0 streets; finished park 93.5% (same as with it off). Removing the
  connectors does NOT push a park under 75% (population shrinks). Measure red run at 75% = mutation 2,
  recorded in check-path-preference.mts (7590556f): seed 11 58.3%, seed 5 56.6%, exit 1.
- BASELINE SAMPLE (a3aa8a09, from the stopped 2-lane accept run, deterministic on repeat): seeds 0,3 x
  restarts 0-3 = 8 tries, 0 accepted, 5 plan give-ups ("build": 0r0 0r2 3r1 3r2 3r3), 0r1 bridges measure,
  0r3 + 3r0 check:pet-slide. Coordinator: before/after just need the same sample.
- 7590556f + 27d6b314: layout nudge. parkLayout.ts LayoutNudge {entry,dx,dz} threaded through
  layoutRestartSearch/buildOnce (re-validated; 'nudge-illegal' refused). planSolver.ts coarse() gains
  nudges?/solve(attempt, nudge); layout offers 16 nudges (NUDGE_LADDER from the 0.5 m ring,
  LAYOUT_NUDGE_FROM) when the cause has `at`; plot = nearest layout entry to `at` (not the fountain),
  from lastLayout. `at` now set on: paths under a booth (sample), railRaceBars no lane rotation
  (stall.railRacer), cruiser dead-end/castle miss (stall.skyCruiser). NOT on train "kept no crossing" or
  crossings "no bridge site" (no location) -- the biggest remaining plan class (diag15 tallies).
- Measuring: scratchpad/nudge/plan.sh runs scripts/physics/nav-plan.mts (scratch; also copied into the base
  worktree) -> plan-{before,after}-S-R.txt for 3:1 0:0 3:2 0:2 3:3.
- 8e6577e5 + next: WALL SEAM RULE. COPLANAR_SEAM_BAND (constants.ts) = sweep's near. Scenery.ts placeWoodBoards /
  placeCoping / wallTopFace (one owner of the poses). sceneryBuilders.ts groundClearsTop (drawn ground via
  setWallGround(physics) ray on 'ground' colliders, called in worldPhaseSolver before the builders),
  settleOnTheGround (NUDGE_LADDER moves of the whole piece, every generator rule re-asked), post-trim
  filter; stderr "walls: on the drawn ground — N nudged, M refused, K trimmed run(s) dropped" each solve.
  Unproven on a solve yet. Instrument for after the re-solve: scripts/physics/nav-wallseam.mts (scratch)
  counts runs whose ground reaches within 1 cm of the top in parks/*.json (12/638 today, analytic ground).
- Plan pair 3:1: before and after both gave up on pieces (train searching, 209 s / 238 s); after tried one
  layout nudge (stall.skyCruiser, illegal). nav-plan.mts now prints the whole trace (runs from 3:2 on).
- 5c11cc9c: cruiser refusals take NO layout nudge (3r3: 16 booth nudges, each a full cruiser search, castle
  missed every time, budget gone). PLAN-ONLY before/after on the 5 baseline give-ups (plan.sh, LGP_SOLVE=1):
  before 0/5 solved; after 4/5 (0r0 43 s, 0r2 87 s, 3r2 155 s, 3r3 55 s; 1-2 layout nudges placed each);
  3r1 still gives up (pieces, slide searching). Next: accept:parks 0,3 on the nav worktree for the full
  same-sample comparison (before: 8 tries r0-r3, 0 accepted).
- After-sample acceptance: accept:parks 0,3 --fresh on nav, LGP_LANES=1 (log scratchpad/nudge/after.log,
  JSON after.json at the end). Coordinator wants each check:pet-slide rejection's exact complaint (Trilla
  31.9 deg off the chase axis vs 30 deg half-fov earlier) -> routed to the body agent. Baseline ones being
  re-run at a3aa8a09: scratchpad/nudge/petslide.sh -> petslide-base-3-0.txt, petslide-base-0-3.txt.
- Not started: boundary-blocks|rail-fence (src/world/train/fence.ts vs Garden.ts buildBoundaryWall) and
  path-kerb|path-surface (PATH_SURFACE_LIFT 0.055, PATH_KERB_LIFT 0.03; stand-offs 6-9 mm, areas <0.002 m2,
  so drape differences between overlapping ribbons, not the lifts themselves).
- Pet-slide complaints sent to the coordinator (baseline 3r0: 13 failures; 0r3: 18): chase-lens jerk on one
  frame for every pet (17.8-19.1 / 12.7 mm/frame2 vs 10), Trilla 32.9 deg off axis (3r0), and for
  Trilla/Keeb-Kerb/Noodle Plush/Minty Snake "not drawn on ridden frame 1" + "0% in shot". Not layout faults.
  After-run first verdict: 0r0 now plans, then rejected by check:slide-rider | check:pet-slide (638 s).
- test:procgen (maxWorkers=1) running on nav against the shipped parks: scratchpad/nudge/procgen.txt.
- Lead, boundary-blocks | rail-fence: the coplanar pair is rail-fence rail BOXES (InstancedMesh, fence.ts
  ~418) inside/against boundary blocks (Garden.ts buildBoundaryWall, 0.7 m deep, 2 courses x 0.62 m) -- i.e.
  the outer fence run (FENCE_OFFSET 2.0 + FENCE_HALF_THICKNESS 0.18 from the rail, clearance.ts) reaches the
  wall. Owner: the train route's boundary keep-off (train obstacles / route search) should include
  FENCE_OFFSET + FENCE_HALF_THICKNESS + block depth + COPLANAR_SEAM_BAND; or the fence drops outer panels the
  wall already stands behind. Not started.

### 10 Dec, midday
- test:procgen on nav vs shipped parks (scratchpad/nudge/procgen.txt): 20 fail / 2372 pass, ALL on the 10 stale
  parks (2,4,6,7,8,9,10,12,13,15); strict subset of the 21 at the ceilings base (ceil/procgen-base.log; seed 11's
  chute fixed since). My src changes add none.
- 211ea39f FENCE: boundary|fence root cause = the outer rail fence ran THROUGH the wall wherever the line hugs the
  rim (CORRIDOR_RADIUS 1.8 < FENCE_OFFSET 2.0; seed 14: 14 drawn posts/rails inside blocks/pillars). fence.ts
  clearOfTheMasonry asks the physics world (wall built first by Garden) per post/rail grown by COPLANAR_SEAM_BAND:
  post in stone not drawn; rail cut back (2 cm slices) to parts clear of stone AND hanging on a standing post;
  posts holding no rail dropped. group.userData.clearOfTheMasonry tally (seed 14: 6 posts, 4 rails dropped, 4 cut).
  Masonry names: one owner boundary.ts (BOUNDARY_WALL_OWNER, BOUNDARY_MASONRY_SOLIDS, isBoundaryMasonry), used by
  Garden, fence, check:gateway. Independent drawn-mesh measure (scratch nav-fencestone.mts): 0 pieces within 1 cm
  after on 14/5/0/1; 14 before on 14 (base worktree).
- baefd910 INVARIANT theRailwayFenceStandsClearOfTheWall (drawn instance OBBs, SAT gap < COPLANAR_SEAM_BAND).
  Red run seed 14 with the rule bypassed: 45 pairs, worst 0.516 m in; green with it.
- 5957fa1b CLIMBABLE FLOOR: CLIMBABLE_TREE_FLOOR=24 in constants.ts (one owner; invariant reads it). Tree builder
  floor phase after cover: plants climbable lollipops (CLIMB_FLOOR_SALT, scatter-style draw, up to the scatter's
  candidate count again) while climbable <= floor; accommodate keeps any climbable canopy climbable. Recorded
  floor rejections: 1r0 (21), 10r2 (18), 12r2 (24), 13r3/r8/r11 (23/24/23), 7r0 (24). Proof run: scratchpad/
  nudge/climb.sh (fresh solves 12:2 10:2 13:8 -> climb-S-R.txt, ledger floorPlanted = what the floor added).
- Gate-arch span: recorded complaints are the OLD engine's format (circle r 0.35 at 2.7, 61.3); no post-switch
  named offender found in logs. Skipped unless it recurs.
- kerb|surface: KerbCover (pathGraph.ts ~1106) already buries kerb under other routes' paving; residue areas
  0.000-0.002 m2 on seeds 4 and 13 only (both being re-solved). Deferred.
- cec29531 RAINBOW: railRaceBars builder refuses a station whose archFeet (both rings) come within TRACK_CLEARANCE
  of distanceToRailCorridor (the invariant's measure); next clear station, then the train is re-chosen.
  Proof pending: plan-only 11:0 (recorded 0.82 m) once a lane is free.
- AFTER-RUN CONTAMINATED: after.log seed 0 r0 (slide-rider|pet-slide), r1 (bridges), r2 (pet-slide, 1157 s), then
  r3 broke on my mid-edit (constants.ts export missing) -> NO PARK. Lesson: never edit the worktree an accept
  run is reading. Re-run on a FIXED COMMIT worktree: .claude/worktrees/physics-891-measure (detached 2284e04a,
  pnpm installed) -> scratchpad/nudge/after2.log/.json, seeds 3,0, 1 lane. Remove that worktree at the end.
  Note seed 0's r3 is its shipped restart: the attempt hydrates parks/0.json (and was pet-slide red at base).
- RE-SOLVE BLOCKER: check:pet-slide rejects 0r0/0r2/0r3/3r0 (switch fault, body agent). If it rejects every
  attempt, build:parks for the 10 cannot accept any; re-solve waits for that fix.
- PROOFS: rainbow plan-only 11:0 (scratchpad/nudge/plan-rainbow-11-0.txt): stations 3-5 refused "finish rainbow foot
  1.22/1.18/1.29 m from the railway corridor (needs 1.3)", station 6 placed, plan solved 35 s. Climbable floor: the
  recorded short parks no longer reproduce at this code (12r2 28, 13r8 34 climbable; 10r2 gave up on pieces, train);
  CONTROL with CLIMBABLE_TREE_FLOOR temporarily 40 on 13r8: floor phase planted 6 (34 -> 40) before its candidate
  budget (scatter's 1985 again) ran out -- the lawn was full; restored (diff clean).
- a0b40d5d DETOUR: measure moved unchanged to src/world/pathDetour.ts (disproportionateDetours, describeDetour,
  buildPathDistanceGraph, medianDestinationSpacing, DETOUR_* constants, drawnPathPolyline, sideOfRailway,
  straightLinePassesRide). Invariant + parkFacts use it; pathGraph builder asks it before `return graph` and refuses
  the worst pair, consumed ['layout'], at = pair midpoint (layout nudge). Proofs running: scratchpad/nudge/detour.sh
  -> plan-detour-11-0.txt (recorded 11r0 pair) and plan-detour-11-8-nointer.txt (LGP_DISABLE_INTERCONNECTS=1 red).
- after2 (measure worktree): 3r0 rejected check:pet-slide (593 s), same as baseline.
- DETOUR PROOFS: 11r0 plan solved (36 s; pathGraph 862 ms vs 788 before = the check's cost); recorded pair no longer
  arises. LGP_DISABLE_INTERCONNECTS=1 on 11r8: solved 256 s, no detour refusal (other path refusals did the
  unwinding; the Aug "reliably red everywhere" no longer holds at this code). CONTROL (DETOUR_RATIO_LIMIT
  temporarily 1.5, LGP_TRACE_LIVE=1, 11r0): "refused pathGraph ... paths: 'ballPit' and 'exit-ginormousSlide' are
  14.1 m apart ... 125.5 m by paving (8.93x)" then layout nudges placed; restored (diff clean). Live trace:
  LGP_TRACE_LIVE=1 prints park-solve~ lines as they happen (else only at the end).
- Coordinator 10 Dec: pet-slide is owned by a Sonnet agent (feat/physics-891-petslide); it tells me when that is
  merged into feat/physics-891. Until then keep moving measures (paving under a solid, spur, paving->door); then
  merge feat/physics-891 and start the re-solve of the 10.
- 393d61ee SPUR: measure moved unchanged to src/world/spurJoins.ts (JUNCTION_ON_CENTRELINE, junctionReach,
  spursOffTheDrawnCentreLine, describeStrayJoin). Invariant + parkFacts use it; pathGraph builder asks it (before
  the detour ask, same drawn polylines) and refuses the first stray, consumed ['layout'], at = junction.
  12r0 plan: GAVE UP on train pieces (276 s), no spur/detour refusals. Control on 12r0 inconclusive (pathGraph
  never got past the under-a-solid screen in 120 s); re-run on 11r0 -> plan-spur-control-11.txt.
- 0ec690c5 PAVING UNDER A SOLID (world-time half): desire streets are laid after the castle's slide legs (World
  256 vs 506), and the router only knows plan-time shapes, so a street could run under a leg. layDesireStreet
  takes standsClear; desirePaths.streetUnderASolid asks physics.groundBlockers (r 0.05, KID_HEIGHT, non-sensor)
  at every firstDrawnFootprint point (pathGraph.ts, one owner, now also behind planSolver's
  drawnSampleUnderASolid, same behaviour). Proof: nav-desire on hydrated 11 at aim 0.97 -> desire-11-97.txt;
  control with a 60 m column -> desire-11-97-control.txt (must refuse more, naming overhead bodies).
  Seed 4's current failure (paving 0.20 m inside a slide leg at 27.7,-38.6) is the stale park file: legs from
  the file, aprons/exits from code changed since (970eecbe); the re-solve replaces it.
- Paving->door on the stale parks (2,6,9,10,13 ballPit; 7,8 slide exit) is the chute-solid fault already moved
  to plan time (970eecbe/63092299: A/B showed 2r3 and 6r1 pass after); nothing new to move there.
- c288db4e MERGED origin/feat/physics-891 (pet-slide fix e33530a7): clean, scripts/steps compared by parsing
  (257 keys, no step lost), tsc both green. after2 STOPPED (pre-fix code; seed 3 complete).
- PROOFS: spur control (JUNCTION 0.01, 11r0): "refused pathGraph ... spur-dodgems's start at 57.2, 6.9 is 0.08 m
  ... never built" x7, then layout nudges; at 0.25 11r0 plans clean in 36 s. Street screen on hydrated 11 at aim
  0.97 (desire-11-97.txt): 417 of 1353 candidates refused under a solid (bush, fairy light pole, stone garden wall
  coping, lamp post, ferris deck, ferris wheel leg; scenery is planted in a hydrated probe, not in a real build).
  Control, 60 m column: also names "the ginormous slide" (overhead), which KID_HEIGHT rightly ignores. Restored.
- BUILD J (the re-solve): physics-891-measure detached at c288db4e, `LGP_LANES=2
  LGP_SEEDS=15,6,7,8,2,4,10,12,9,13 nohup pnpm run build:parks -- --force`, PID 51289, started 12:20,
  log scratchpad/nudge/buildJ.log. Do not edit that worktree. After: copy its parks/*.json for the 10 into nav,
  commit parks/ alone; validate:parks --fresh all 16; test:procgen --maxWorkers=2.
- AFTER-SAMPLE seeds 0,3 r0-r3 (before = baseline at a3aa8a09, 8 tries): before 5 plan give-ups, 3 built
  (0r1 bridges, 0r3 + 3r0 pet-slide), 0 accepted. After (7 known; 0r3 lost to the contaminated run): 1 give-up
  (3r1, pieces), 6 built: 0r0 slide-rider+pet-slide, 0r1 bridges, 0r2 pet-slide, 3r0 pet-slide, 3r2 pet-slide,
  3r3 poi.nospot; 0 accepted. Three of those (0r2, 3r0, 3r2) failed on pet-slide alone, the fault since fixed.
- BUILD J so far (12:51): 6 ACCEPTED r2 (3 tries; build I ran 6 to r20 with nothing), 15 ACCEPTED r4 (5 tries;
  build I ran 15 to r13 with nothing). Full complaints of rejected tries (from the accepted files):
  6r0 paving 0.25 m inside a slide leg + welcome sign post in the gate arch span + coplanar fountain|reptile 5.4 mm;
  6r1 spur-ferrisWheel 5.71 m off the 12 m lattice; 15r0 plan give-up (cruiser pieces); 15r1 climbable 22 (> 24);
  15r2 spur-exit-railRace 0.96 m off the lattice; 15r3 check:hotel void (30 of 64 marches reached the shell).
  FINDING 6r0: the slide legs are built world-vertical (supports.ts sets position only) while up leans ~9 deg at
  63 m on the 400 m sphere; the invariant's up-ray from paving at (60.3,-4.5) meets the leg at (63.59,-4.68)
  ~18 m up. The leg planner keeps 2.8 m off paving at the foot only. Slide owner's question (tilt the legs, or
  keep the leg's whole lean off paving). Not changed: it would move legs in parks being solved.
  FINDING 15r1: only 40 trees in that park (others ~60), so the floor phase ran out of lawn; a further move would
  be upgrading planted non-climbable trees to climbable kinds where the canopy fits.
- Coordinator 13:35: find seed 4's "rejected by build"; fix if one repeating refusal; make the log say why.
  d08d7b4b: ParkSolve's give-up first line now carries "pieces: <top 3 features>; most refused: <top 2 kinds>"
  (refusalKinds map, numbers stripped, 90 chars); giveUpReasons() in acceptedPark.mts prints it under 'build'
  in both build:parks and accept:parks (accept:parks printed nothing before); park-attempt quotes the
  ParkSolveExhausted cause, not its wrapper. parkSolveBounded asserts it; red with the summary removed.
  Seed 4 plan-only (nav worktree, plan-4-{0,1,3}.txt): NOT one class. r0: slide 2 x 16M full searches
  ("spent its 16000000 search pieces at a 55/62 m target ... (the last: cannot be filmed / fouls ...)") + cruiser
  "missed the castle" x7; r1: train x16 (12 "kept no crossing: ... 1 closed loop(s) refused on its rung", 4
  dead-ends); r3 (new line, live): "pieces: cruiser 16.9M, slide 15.9M, train 7.2M; most refused: 12x train dead-
  ended | 6x pathGraph paving under a booth". Common thread: whole searches that fail with no location (slide
  16M each, cruiser, train), so no nudge, and three of them spend the 40M. Seed 4 accepted at r8 in build J.
- BUILD J 14:0x: accepted 6 r2, 15 r4, 7 r3, 8 r1, 2 r6, 4 r8. Left: 10, 12, 9, 13.
- Coordinator 14:0x: after J -> commit parks/ alone, validate --fresh all 16, test:procgen, REPORT; then the move
  (train no-crossing + cruiser missed-castle get `at`; cap the slide's spend per refusal), measured plan-only on
  seed 4 r0-r7 before/after. Re-solve nothing already accepted.
- SEED 4 BEFORE (plan-only at bfd87f36 = plan-identical to J's c288db4e; scratchpad/nudge/seed4/before-*.txt):
  2 of 8 solved (r2 59 s, r7 34 s; both then rejected by world measures in J). Give-ups (pieces; most refused):
  r0 slide 32.0M cruiser 5.4M train 2.6M; 7x cruiser missed castle, 6x train dead-ended
  r1 cruiser 19.8M slide 11.5M train 8.7M; 12x train KEPT NO CROSSING, 4x train dead-ended
  r3 cruiser 16.9M slide 15.9M train 7.2M; 12x train dead-ended, 6x paving under a booth
  r4 cruiser 20.4M train 18.1M slide 1.5M; 32x railRaceBars no lane rotation, 24x train dead-ended
  r5 slide 17.2M train 13.2M cruiser 9.5M; 343x railRaceBars no lane rotation, 18x train dead-ended
  r6 cruiser 19.8M train 19.7M slide 446k; 22x train dead-ended, 17x cruiser missed castle
  => the train's commonest is "did not solve: every attempt dead-ended", not "kept no crossing" (r1 only).
- BUILD J 14:06: + 10 r0 accepted (7 of 10). 12: r0 build, r1 rail-race. 9: r0, r1 build. 13 not started.
- 14:10 THE MOVE, on its own branch feat/physics-891-move (worktree .claude/worktrees/physics-891-move, off nav
  15fe80308) so nav stays plan-identical to J until J's parks are validated:
  6d3a0f7c8 train/route.ts crossingMiss(route) -> {clause gate|bridge|stations|destinations, x,z}; TrainRouteUnsolvable.miss;
            coaster/route.ts CruiserMissedTheCastle.nearest (loop's nearest approach to BUILDING_CENTRE); both refusals
            carry `at` + Refusal.nudgeLimit=4 -> layout offers WHOLE_SEARCH_LAYOUT_NUDGES (1 m ring, opposite pairs).
  52307200a LGP_TRACE_LIVE prints `park-solve~ spent <feature>#n attempt= pieces=N placed|refused` (live only; the
            stored trace is hashed into the park digest, so never there).
  Slide cap NOT yet changed: choosing it from per-search placing costs (afterA runs + shipped totals).
- Runs: shipped.sh = every accepted park's shipped restart plan-only at nav (before the move) -> scratchpad/nudge/shipped/.
  6 r2: its solve hits 2 castle misses (unwinding to layout) + 1 lost crossing (train retried) -> the move WOULD change
  6 r2 if re-solved (it will not be; parks are validated, not re-solved). after4.sh afterA = seed 4 r0-r7 at 52307200a.
- afterA (locations + nudgeLimit 4), r0-r3 so far vs before: r0 GAVE UP 98 s (102), r1 GAVE UP 177 s (243), r2 SOLVED 158 s (59),
  r3 ? . Nudge yield (scratchpad/nudge/nudgeyield.py): 2 of 29 whole-search nudges let the asking feature place.
  Train lost-crossing clause on seed 4: GATE 22 of 36 (rail within GATE_WALK_RAIL_CLEARANCE of the fixed gate at 0,62.6;
  no plot move answers that), bridge 9, destinations 5. Cruiser misses come nearest the castle 40-70 m out.
  Slide placings (per-turn print): 20 of 22 under 1.5M; two at 9.07M (r1) and 15.02M (r3); one 16M refusal (r0),
  after which the cruiser re-drew and the next slide search on the SAME layout ran 15M+ into the 40M budget.
  => a lower per-search cap alone halves r0's sink but each cruiser re-draw pays it again (6 cruiser attempts).
- SHIPPED (scratchpad/nudge/shipped/, nav before the move): all 15 accepted parks' shipped restarts SOLVE plan-only
  (6-316 s). 11 of 15 (1 3 5 6 7 8 9 11 12 14 15) pass through a castle-miss or lost-crossing unwind to the layout,
  so the move changes them IF re-solved (they are not). Slide totals per solve <= 8.17M (seed 1 r2).
- J: 13 r0 coplanar, r1 paving-to-door, r2 build = 40M pieces, train searching.
- afterA DONE (seed 4 r0-r7, locations + nudgeLimit 4): solved r2, r7 = 2 of 8, same as before; total 1295 s vs 1326 s.
  Whole-search nudges answered 6 of 39. => giving these refusals a place does not, by itself, change seed 4.
- 63954abc4 slide-decision~ live print (per decision: pieces, placed|no-route|complaint|unfilmed|budget).
  Running now, both on the move worktree, DO NOT EDIT it: after4.sh diagA (seed 4 r0-r7) and shippeddiag.sh
  (the 15 shipped restarts, slide decision cost sample) -> scratchpad/nudge/seed4/diagA-*, scratchpad/nudge/shippeddiag/.
  Then choose the slide cap (per search or per decision) from those, pass B.
- J seed 13: r4 rainbow+paving+..., r5 build 40M (cruiser searching), r6 poi.stranded, r7 build "decision zero redrawn 16
  times and cruiser still refuses — castle miss (rescue tier)". Still running.
- Slide decisions, partial sample (diagA r0-r2 + 7 shipped): 55 placed, max 3.9M, 3 in 1-4M, none above 4M; every
  decision above 4M ended refused (4 complaint, 2 unfilmed, 1 budget). The 9.07M / 15.0M PLACED searches were cumulative
  over several decisions, not one dear decision.
- BUILD J DONE 9185 s: all ten accepted. Tries 15:5 6:3 7:4 8:2 2:7 4:9 10:1 12:3 9:3 13:9.
  eab630a0a = parks/ (10 + manifest) alone, on nav. measure worktree now detached at eab630a0a:
  validate:parks --fresh (LGP_LANES=2) running -> scratchpad/nudge/validate-fresh.log. test:procgen --maxWorkers=2 next,
  once the two diag runs end. REPORT to coordinator after both, before the slide cap.
- LOCATION MOVE MEASURED, DOES NOT PAY (scratchpad/nudge/redrawyield.py, nudgeyield.py): nudges answered 17 of 86
  (seed 4 diagA + shippeddiag), redraws 25 of 37, same cost each. Seed 4 2/8 both. Under the move 3 of 15 shipped
  restarts (6 r2, 9 r2, 12 r2) stop solving. -> 68e4c375b on feat/physics-891-move: no `at` for castle miss / lost
  crossing (nudgeLimit machinery removed), clause+place kept in the messages; SLIDE_PIECE_BUDGET 16M -> 8M
  (188 searches: 185 placed, 173 < 1.1M, 2 above 8M both on seed 4 give-ups; 129 placing decisions max 3.9M).
  Pass B (seed 4 r0-r7 at 68e4c375b) waits for test:procgen to finish (two heavy max).
- test:procgen --maxWorkers=2 at eab630a0a: 72 files, 2408 passed | 1 expected fail, exit 0 (285 s).
- PASS B (68e4c375b: no nudge for these two, slide 8M), seed 4 r0-r7 plan-only: SOLVED r0 (110 s, new), r2 (59), r7 (33)
  = 3 of 8 vs before 2 of 8; total 1352 s vs 1326 s. r1/r3/r5 slide share 11.1/10.9/9.6M (before 11.5/15.9/17.2M).
  r4, r6 unchanged (cruiser ~20M + train ~19M: "train did not solve: dead-ended" and railRaceBars dominate).
- validate --fresh running (seed 0 accepted 513 s; ~70 min total). Then report, then merge move -> nav.
- 15:4x validate --fresh at eab630a0a: 16 of 16 accepted, exit 0 (4214 s). Reported to coordinator.
- Coordinator merged 8aacc04bc into integration (14407aae8) — that does NOT contain the move. So: worktree
  .claude/worktrees/physics-891-validate detached at fc92aaf25 = merge(origin/feat/physics-891, nav dfd3b91aa),
  pushed as feat/physics-891-nav (ff). Diff vs integration: the move's 5 procgen files only; parks + package.json identical.
  tsc 0, typecheck:test 0 there. Running there (DO NOT EDIT): validate:parks --fresh -> scratchpad/nudge/validate-fc92.log;
  capcheck.sh (all 16 shipped restarts plan-only, grep "spent its 8000000") -> scratchpad/nudge/capcheck/. test:procgen after.
  Then report, remove physics-891-validate, stop (coordinator: my part of #891 is done after that).
- Removed worktrees: physics-891-base, physics-891-measure, physics-891-move.
- capcheck at fc92aaf25: all 16 shipped restarts SOLVE plan-only; 0 hits of "spent its 8000000" (control: the same grep
  finds 4-8 per run in passB seed 4 r0/r1/r3/r5); largest slide search 4.98M (seed 1 r2). So the 8M cap changes no
  shipped restart's search path (a search under 8M runs identically under 16M). validate --fresh: 4/16 accepted so far,
  placements equal to eab630a0a's. test:procgen running.
- test:procgen at fc92aaf25: 5 FAILED = timeouts only ("no bridge parapet can be seen through", seeds 0 1 3 14 15,
  476-655 s vs 240 s), run 1224 s vs 285 s at eab630a0a; load avg ~70 on 14 cores (my 2 validate lanes + someone's
  check-solids + photolibraryd). Re-run those five alone after validate ends; if still red, same at 14407aae8 to attribute.
