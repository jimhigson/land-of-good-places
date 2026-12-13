# HANDOFF — procgen-local (rules at placement; acceptance only global)

Branch `feat/procgen-local-rules` off `origin/feat/physics-891`, worktree `.claude/worktrees/procgen-local`.
Task (coordinator, 11 Dec): every local acceptance rule asked at placement with nudges; acceptance keeps
only global rules; game-behaviour checks leave acceptance. One control per moved rule. Re-solve all 16
at the end (2 lanes, detached), commit parks/ alone, validate --fresh, test:procgen --maxWorkers=2.

Before (build J, 10 seeds): 46 tries, ~9 min each (accepted tries 9-14 min, rejected 3-7 min, 2 lanes).

## Done
- park-attempt: sims (cat-bus, npc-dispersal, slide-rider, pet-slide, stall-accommodate), check:rail-race
  script and check:hotel dropped from acceptance. Two stages: placement (invariants + park checks), whole
  park (check:park). Doc: STRUCTURAL-BACKTRACKING.md.

- de90885dc pylons: whole-gap fill (longest first, round the seam), column up to the rail (chute);
  CRUISER_MAX_UNSUPPORTED_SPAN owned by src/world/coaster/pylons.ts. Control: scratchpad/local/pylon-control-s7.txt.
- Repro at ee7c54e43 (scratchpad/local/repro/*.out, repro.sh): 6r1, 15r2 lattice and 2r5 door reproduce;
  a rejected try now ~170-190 s wall (build ~90-110 s CPU, invariants ~40 s, checks ~40 s).
- Coordinator 11 Dec: 6 lanes (4 if memory pressure); after re-solving all 16 at one commit, NO validate --fresh.

- 8a50bb108 pathGraph screens: (a) street lattice on expectedBridgeFootprints (unobstructed real bridge;
  padded reservation excused 6r1 via stone, 15r2 via onBridge); diagonals keep padded. Survey of the 16
  shipped parks (scratchpad/local/survey2.txt, survey3.txt): screen refuses none. 6r1 plan now refuses 3x
  and unwinds to train; its built park passes the lattice. (b) cruiser posts: plannedSpotRefusal (height,
  paving, unspanned plots) one owner for tryPlace and longestRunWithoutASupportSpot; refuse > 90 m,
  consumed cruiser. 7r2 cause: loop flies 75 m along a street (pylon-7-2.txt, LGP_DEBUG_PYLONS=1).
- 4accc8f4d pathGraph screen: race-ring rainbow legs >= WALKABLE_GAP from drawn paving, consumed
  railRaceBars. 13r3 cause: gate-approach 0.05 m from the legs (arch2-13-3.txt).
- Scratch probes (untracked, scripts/physics/): plan-only.mts (LGP_SOLVE=1 to force a shipped seed),
  lattice-probe.mts, lattice-survey.mts; exp worktree procgen-local-exp has fold-probe.mts.

- Controls (plan-only, scratchpad/local/plan-*.txt): 7r2 cruiser screen fires (97.5/109.5 m, unwinds
  to cruiser; that restart then gives up, no bad park); 13r3 rainbow screen fires (0.05 m), next arch
  station, plan solves in 226 s; 7r3 shipped forced solve: no new refusal.
- b9c6f528b plan budget 24 M pieces (was 40 M): J spent 15/46 tries giving up at 40 M.
- Rebased onto origin/main (physics-891 squash-merged as #894; trees identical), force-pushed.

## Build K (the final re-solve) — DONE, parks committed 0882aa9ce
At 5fa835567 (source 5ca4dd4014dc), 6 lanes: 60 tries for 16 parks (3.75/park), 198 s a try (accepted
241, rejected 182), 2985 s wall. 30 plan give-ups (24 M), 14 measure rejections (0.9/park). None of the
moved rules fired. Before (J): 46 tries for 10 parks (4.6/park), 340 s a try, 15 give-ups, 21 measure
rejections (2.1/park), 2 lanes, 9185 s wall. K's measure rejections: under-solid 4 (castle entrance steps
0.18 m, arcade 0.14 m: plan footprints in distanceToBuiltSolids miss the steps / a corner), lawn 3,
coplanar 3, paving over bridge 2, door 2, stranded 2, fold 1, others 1 each. Log: scratchpad/local/buildK.

## PR #895 (open, against main)
test:procgen: 71/72 files green first run; scatterDecoupling-seed12 red (desire streets moved a wall 44 m
away) fixed in ae63dbd58 and re-run green with the canonical file. tsc, typecheck:test, procgen-boundary 0.

## Left global / not moved
- bridge fold (13r0, 7r0, both bridge-0.0): fold at the ramp toe's outer foundation corner (model along
  -18.36 = lengthNeg, y -0.6, across -2.03), terrain-dependent. Lever when moved: measureBentShell in
  planReal pass 2, shorten that ramp. Not done.
- paving gate->door: plan nodes all reach paving (door.txt: 16 shipped and 13r1 within 0.18 m), so 13r1's
  1.21 m and 2r5's unjoined paving arise in the built raster: stays at acceptance.
- poi.stranded, built-the-park-asked-for: global by nature.
- coplanar, lawn holes, castle-towers, paving under solid: not investigated.

## Follow-up: check:exits red on #895 (11 Dec)
Reproduced locally (5 problems, 7 min). Two causes, neither from placement:
- **Train let go between platforms, pets on the railway** — the parade, not the train or the plan. Six
  companions out of her backpack onto a 3.6 m run formed up on seed 5's platform 0 (-37.94, -20.08);
  the four whose place was past its end were all aimed at its end and `placeAt`'s room search (up to 3 m,
  blind to the railway) put two of them on the line. Fix (commit after 7955c248c): `ParadeMember.placeAt`
  and its pop-out refuse a room-search spot the parade's `keepOff` (railway) refuses; it waits in her
  backpack at its place instead. Red before (2 pets on the railway), green after; check:exits now has only
  the 3 off-lattice reds. (A first try holding past-the-end members at the trail end put 18 companions
  inside things on degenerate runs — library cushion, Rail Race, hotel café: reverted.)
- **3 off-lattice put-downs** (hotel tower, a mini-game booth, reptile house): inherent pockets — the rule
  finds a fit inside a booth's hollow / a building trimesh's crevice. Same on main: main's own park with
  the park sweep at stride 3 (scratch `EXITS_STRIDE`) fails 6 (4 hotel, 2 reptile house). No placement
  nudge removes them; nudging only moves the building off the sweep's sample grid. Jim's 11 Dec rule says
  no game change for these: reported back for a decision (options: put-down rejects a spot she cannot
  step 1.5 m from, in dismount.ts; or fill the hollows).

## Decision (b), fill the pockets — parked on feat/fill-closed-solids (ccb688337), reverted here (7539ad64a)
What it does: every 'mesh' solid also gets a compound of boxes filling each closed piece's inside
(`solids.ts` fillFor: vertical lines on a 0.25 m grid, signed skin crossings, boxes inside at all four
corners, hollows under 0.44 m skipped); the mini-game booth gets the hull of its back wall + side panels.
Measured: put-down pockets near booths 0 (was 40 over 5 booths), hotel 5 (was 34). check:exits with the
park sweep at stride 3 (scratch `EXITS_STRIDE`): main's park + fill 0 problems (was 6); this park 1 — a
well between tower-main, spire-b and the crystals at (3.31, -50.79), inside no piece, so no per-piece fill
reaches it. Plain check:exits on this park: the 3 off-lattice reds go, 2 new: a walk-out inside the reptile
hall wall's fill (1 frame), Little Kitten on the railway after tree-27. check:park, check:reptile-house green;
check:collider-fit's `top|stall booth` 1.86 -> 2.34 m is likely the booth hull (the rest of its reds are main's).
Not finished: the well (needs a union/closure fill, not per piece), the two new reds, collider-fit.

## Decision (a), done on this branch
- 4716f0357: `putDown` refuses a spot she cannot walk `WALK_AWAY` (1.5 m, now owned by dismount.ts)
  from — `walksAway`, her body stepped on the ring-step lattice, up a step or down a drop (6 m), farthest
  first. `Physics.standingSpot` takes an optional `accepts`.
- 25d2426ca: check:exits' instrument controls stood her in each bench case through the rule; the rule now
  moves her out of the sealed cases, so all six read "walks out". They now stand her on the case's own spot.
- First run (before the control fix): the park sweeps green on both parks at stride 6 and 3; only the six
  instrument controls red. pet-slide and backpack-peek green.

## Ball pit paving (12 Dec) — rule in db471a26a, all 16 parks re-solving
Ask: paving keeps out of the pit's footprint + a small margin, nudged at placement; re-solve affected parks.
- Measured (scripts/measure-pit-paving.mts, built paving triangles vs the pit's middle; rim reaches 6.70 m):
  before, park 0..15 nearest paving = 5.86 6.19 3.87 3.08 5.85 3.44 2.66 5.74 6.00 3.78 5.48 1.29 5.14 4.17
  5.48 6.20 — **all 16 affected**. Owner: slide exit's spur on 13 (exit stood at BALL_PIT_RADIUS + 1.2 =
  7.2 m, spur along the rim laid kerb under it), junction aprons at the exit on 10/14, desire-2 through
  the middle on 11.
- Rule: `BALL_PIT_REACH` (layout.ts, rim ring + tube; BallPit draws the rim from it).
  `distanceToBuiltSolids` (src/world/paths.ts) counts the pit, so `routeClearsSolids` (every spur/connector/
  desire candidate), the plan's `drawnSampleUnderASolid` and `clearOfBooths` (aprons) keep paving
  `BUILT_SOLID_MARGIN` off the rim. Slide exit (`planExit`) now searched from BALL_PIT_REACH + margin +
  EXIT_SPUR_WIDTH/2 + kerb (8.475 m) so its spur can arrive from any side. `EXIT_SPUR_WIDTH` = 2.2 in constants.
- Invariant `pavingKeepsOutOfTheBallPit` (in INVARIANTS, so acceptance too). Red on old parks: park 1 6.19 m,
  park 11 1.29 m (run-park-invariants, LGP_ONLY='ball pit').
- PR #897 conflict to expect: it makes the rim RIM_RING/RIM_TUBE locals in BallPit.ts (tube 0.15); whoever
  merges second moves them to layout.ts's BALL_PIT_RIM_*.
- Running: `LGP_SOLVE_ALL=1 LGP_LANES=6 pnpm run build:parks -- --force` (log in scratch pit/solve-all.log).
- First run died after 39 min: seed 2 restart 0's probe ran past the 30 min probe timeout under 6-lane load
  (a ProbeFailed `hung` aborts the whole build:parks). Seed 4 restart 0 used its 24M budget in 1358 s (slide
  16.0M) — the same give-up its old restart 0 had. Relaunched with `LGP_PARK_TIMEOUT_MS=3600000` (harmless
  switch), log pit/solve-all-2.log. Old parks needed up to 9 restarts (4, 13), so expect hours.
- Run 2 also died (seed 5 r3 probe > 60 min, `hung` aborts all). Run 3: the 14 left, `LGP_PARK_TIMEOUT_MS=14400000`,
  log pit/solve-all-3.log. Committed as accepted (before -> after, m from pit middle; rim 6.70, keep-out 6.95):
  0 5.86->7.34 (r0), 3 3.08->7.04 (r0), 1 6.19->7.48 (r2), 5 3.44->7.13 (r3), 6 2.66->7.04 (r1),
  7 5.74->6.95 (r3), 2 3.87->6.94 (r3), 8 6.00->7.20 (r1), 11 1.29->7.50 (r0), 10 5.48->7.85 (r4, pit moved),
  13 4.17->6.96 (r1, pit moved). Still solving: 4, 9, 12, 14, 15.
- Proof the screen fires (instrumented copy in scratch worktree procgen-pit-probe, not committed): park 2 r3,
  4 candidates for the slide exit's spur refused at 6.94 m; park 5 r3, a 2.6 m route refused twice at 6.75 m.
  The deep old intrusions (2.7-4.2 m) were spurs to the exit at 7.2 m: the exit move removes them by construction.
- Seen, not fixed: seed 1 r1 (accepted before) now refused — exit-ginormousSlide's doormat paving does not join
  the gate's network (5.06 m). Accept loop took r2. New park 11 needs no desire streets (80.7% paved, aim 80%).
- DONE 13 Dec: all 16 re-solved and committed (head 55a333091). Also 4 5.85->7.19 (r12, pit moved), 9 3.78->6.96
  (r7), 12 5.14->7.63 (r5, pit moved), 14 5.48->7.10 (r4), 15 6.20->7.40 (r3). Every accepted park passed all 134
  acceptance measures incl. pavingKeepsOutOfTheBallPit. check:exits and check:pet-slide green locally. CI pending.

## Merge of main (13 Dec, second engineer)
- db7e5a45f merges origin/main (#896 #897 #900 #901 #904). One conflict, BallPit.ts's rim: layout.ts owns
  BALL_PIT_RIM_RING (6.4) / BALL_PIT_RIM_TUBE (now #897's 0.15); BallPit's rim mesh, RIM_TOP and bowlRadiusAt
  read them. BALL_PIT_REACH = max(rim outer edge, wall foot radius) = 6.70 -> 6.55 m (keep-out 6.95 -> 6.80).
- package.json identical to main's (21 check steps, same set). tsc, typecheck:test 0.
- Next: validate:parks --fresh (log scratch pit/validate.log), measure-pit-paving x16, check:exits,
  check:pet-slide, test:procgen; CI; preview link with /spawn beside park 11's pit.
- Local on the merge: validate:parks --fresh exit 0 (16/16 accepted, every placement digest as recorded);
  measure-pit-paving all 16 clear (6.81-7.85 m vs reach 6.55, keep-out 6.80; park 13's apron follows the
  keep-out: 6.96 at 6.95 before, 6.81 at 6.80 now — measured on e8144bbe3); check:exits 0; check:pet-slide 0.
- CI reds on the merge and their causes:
  - Procgen shard 3, scatterDecoupling-seed12: control pinned seed 10 r0, no longer shipped (park 10 is r4
    now) -> solved live -> budget. Fixed 43ccd236c (asks the manifest). Local vitest 6/6.
  - Checks shard 1, check:flat-primitives: pylons.ts plannedSpotRefusal's second `point.y - terrainHeight`.
    Fixed a642a9418 (postUnder, one owner, same arithmetic). Local exit 0.
  - Checks shard 19, check:tap-dash: #901's PINNED_JOURNEYS sit on main's parks 0/5/9/13. On ours 3 of 6 no
    longer route (seed 0 kerb pin, seed 13 fence pin, seed 9 fence+bridge pin); with those skipped the check
    is all clear (scratch copy scripts/tap-dash.scratch.mts, untracked). Re-finding them: control worktree
    procgen-local-dashctl (#901's two TapNavigator fixes reverted).
  - Checks shard 20, check:collider-fit: 18 kinds NEW/WORSE + 13 loose — all from the re-solved parks (no
    collider code differs from main). #896's precedent: verify the big ones by rays, re-take the baseline.
- Done locally (not yet pushed while CI run 49152900053 finishes):
  - cfb097b32 tap-dash pins re-found (seed 0 207.8 m, seed 13 217.1 m, seed 9 263.2 m), each red under a
    control worktree (procgen-local-dashctl{,-a,-b}: both fixes / hop fix / clear-ahead fix reverted). Real
    check: fixed exit 0; hop-fix control exit 1 on exactly the seed 0 and 13 pins.
  - 8c951ce4e collider-fit baseline re-taken (#896's precedent); local exit 0.
  - Side-found, not fixed: seed 13 (-98.50, 4.24) -> (49.27, 54.00), 193.2 m off-map start, 4.48/4.50 s on
    the fixed code (not a drawn journey, so CI does not walk it).
- Still red: Checks shard 2 check:slide-rider (park 5, beat 5 trackside frame 720 body 0 px, head 12001 px)
  — #897's faster slide on our park 5; reproduced locally. Checks shard 11 check:cull-audit (park 5's rail
  race 8 draws/183,512 tris vs 5/72,698; slide 215,980 vs 214,076) — #792's precedent: re-measure, no headroom.
- e3f53002d cull-audit re-measured (rail race 8/183,512, slide 19/215,980, mesh-by-mesh note); local exit 0. Pushed
  with cfb097b32/8c951ce4e (CI run on e3f5300 in flight).
- CI run on 43ccd23 also red: Checks shard 3 (check:solids core: shop counter (606.4, 594.2) 'stopped / up' at a
  sprint) and shard 18 (check:solids-park clause 9: 8 coping faces 'stopped her dead', 1 coping unsteady). Both
  reproduced locally; main passes core locally (same interior; the park changes Rapier's world, so a borderline
  walk flips). Root causes (scratch trace scripts/check-solids.scratch.mts, untracked):
  - she slid along the face and ROUND THE END at a 120 fps sprint (counter: ended x 605.36 past its end 606.10;
    coping (85.7, 31.1) onto the end finial) and that counted as climbing it.
  - 'stopped' coping faces are not steps from where she is held: rise from her feet 0.645-0.650 (wall at
    (-26.25,-12.53): the contact body rested on the coping edge 9.4 cm up, standsOn's slimmer body said ground),
    1.03 (-9.1, 9.7: contact rested 0.50 m up), ~0.69 (wall at (85.65,33.29) on the park rim, up leans 25°:
    onTopAt's drop came down the far side and rested on the far edge, topAlt 0.435/0.546).
  Fix in scripts/check-solids.mts clause 9: past the wall's end = held ('stopped'); a refused step is re-measured
  from where she is held (heldRise: ray down her up onto the wall, radius+0.1 inside the face) and only counts if
  under BUILDING_STEP_UP-0.05; a note lists the re-measured faces. Controls running: SOLIDS_PROVE=low-step and
  tall-step on --part=park (logs scratch pit/sp-*.log).
- Still to root-cause: check:slide-rider (beat 5 trackside frame 720, body 0 px, head 12001 px).
- 85510ec82 (pushed) check:solids clause 9 fix. Controls: low-step exit 1 ("19 stopped her dead"), tall-step exit 1
  ("6 walked her up"); fixed park exit 0, core exit 0.
- check:slide-rider root cause (13 Dec): SHE TUMBLES ROUND ON THE SLIDE. At speed (#897) on a tight bend she rides up
  the chute's vertical side wall (across ~0.7, lift 0.4-0.6) and pitches over; her back's normal ends up along the
  chute (back.tangent ~0.8) and she rides the rest head first, so the trackside eye sees head, no body.
  Chaotic, not a frame-rate bug: park 5 spins at 60, 110, 119, 121 fps; holds at 50, 90, 100, 120, 130, 144, 240.
  Pre-existing on main: main's parks 6 and 14 spin at 60 fps (main's park 5 happens not to). Stiffer yaw steering
  (STEER 60/12) does not fix it; 1/120 s substeps do not fix it. TUMBLE_DAMPING 4 -> 10 held all six failing
  cases (worst 52 deg). Sweep of 16 parks x {60,120} + jittered rates running with XT=10 (scratch
  scripts/physics/slide-turn.scratch.mts; SlideBody.ts constants temporarily env-overridable XS/XD/XT — REVERT).
- be6a82f68 (pushed) slide fix: TUMBLE_DAMPING 4 -> 10, now SLIDE_TUNING.tumble; scripts/physics/slide-ride.mts measures
  feet-first (fails when head first > 0.25 s at a stretch; control --tumble=4 --fps=60 park 5 = 3.07 s, exit 1).
  check:slide-rider exit 0 with 8/10/12. Sweep (44 rides, damping 10): no ride over 55 deg.
  Side-found, NOT fixed: park 5 at 60 fps (damping 10) left the mouth, came back within the chute's line, the
  'thrown out' path ended the ride and put her down in the pile: balls thrown 815 m (SlideBody.out is not latched).
  Old damping also flings balls (133 m, park 5 at 60). Main's parks 4 and 9 at 60 fps overshoot the pit (11.0, 8.9 m).
- CI on 85510ec: only Checks shards 2 (slide-rider, fixed in be6a82f) and 20 red; Procgen invariants green.
- Shard 20 = check:solids --part=line on park 5 (never reached before: collider-fit ahead of it in the chain was red).
  Main passes it locally; ours exit 1 on 3 clauses:
  - 'her line on the line: none of her 0 companions': standOnLine teleports her to the line's middle; formUpBehind's
    first 0.15 m step is on the line (offLimits) on every bearing, so all three companions wait in her backpack, and a
    waiting companion never pops out onto the railway (ParadeMember offLimitsAt). On main's start they were out.
  - 'standing on it: carriage 2 (top 1.06) at Sunny Side NOT on it': put at (-39.11,-3.29,-18.64), 0.5 s later
    ungrounded at (-39.06,-3.36,-18.58), ground none, and still there 20 s on (wedged? Kiko rides carriage 2 there).
  - 'jumping on it': the train moved 0.65 m while she jumped on the engine (top 2.40); the two carriage spots after
    it were then stale -> 'NOT on it'. Hypothesis being traced: ParkTrain.nearLine measures lateral/height in world
    xz/y, so mid-jump under a leaning up she reads as off the line (scratch scripts/check-solids-line.scratch.mts).
- Shard 20 root causes (13 Dec, agent 2):
  - 'jumping on it' (GAME bug, fixed 0e6e548e8): ParkTrain.nearLine asked height in world y; on the cab roof 42 m out
    (up leans 11 deg) she read 2.449 over the rails vs trainTop 2.380, so "off the line" and the train crept 0.65 m.
    Radial down her up gave 2.412 (cars lean but do not pitch); the car's own frame gives 2.380 exactly. nearLine now
    measures along-line/lateral down the planet radius and height in the spanning car's frame (heightOnCar); the
    lookout uses Player.feetSurfaceAt (the point she stands on, not mid-jump x/z with standing y).
  - 'standing on it' (CHECK bug, fixed): spotsAt let her down from top + 0.3 in WORLD y, so floorBelow (which sweeps
    along up) came down 6 cm to the side; on carriage 2's 0.16 m rim that was off the edge and she perched on the
    bench back's corner, middle over ballast 1.07 m down. trainUnder now casts from 8 m over along up; spotsAt lets
    her down along up and keeps a spot only if her feet end within 3 cm of the sampled top along up.
  - Side finding, NOT fixed: a capsule put on a carriage's end-wall rim corner can stay "supported but not grounded"
    (held in the air) indefinitely: scratch perch sweep, 1-5 hangs per 1099 put-downs at lean 11; she can still jump.
  - 'her line on the line': standing her on the line by hand leaves her line in the backpack (#895's keep-off rule
    refuses a railway pop-out, correctly). Clause reworked: she starts on a platform the train is not at, her line
    out, and walks off its end along the line to a clear stretch, then hops out. Testing.
  - 'her line on the line' rework passes (trace8): from Bluebell Halt's platform, 3 of her line out, 6 m along the
    line; 3 companions left on the track; train stops 1.56 m short (1.24 asked). Controls still to run.
  - New after the above: the slot-drop clause now runs at Sunny Side (timing moved) and the carriage-2 far-side slot
    drop left her unable to walk 1 m in 2 s. GAME bug, fixed 506047b14: the far-side slot (carriage side 0.82 m out,
    fence rail inner face 1.955 m) is 1.135 m, narrower than her 1.24; she rests on the rail's inner edge 0.41 m up,
    pressed into the carriage; stepUp measured her step from the ballast (rail 0.67 > step 0.62), so 0 m every way
    (she could hop out). stepUp now steps from her feet when held by an edge up her side. edge-landing.mts case:
    old engine exit 1 (2 wrong), new exit 0; --control exit 0. Main's check never dropped her in the slot: the world-y
    drop at the other stations' lean put her on the carriage top (trace8: rested on 'train carriage').
  - Pre-existing, NOT in any chain: scripts/physics/stairs-slopes.mts exits 1 on HEAD and with the fix, identically
    (0.5 m risers down: 30/78/158/46 frames in the air).
  - Targeted repro: TRACE_SLOT="Sunny Side" in the linetrace worktree's check-solids (43 s).
- 14 Dec 00:xx state (agent 2):
  - With 506047b14: check:solids 0, check:solids-park 0, check:exits 0, check:hotel 0, vitest test/collision 0,
    physics instruments 0 except stairs-slopes (pre-existing, identical). Main's park 5 check:solids-line exit 0
    (procgen-local-linectl = head + main's parks/5.json + manifest).
  - edb6b96be: her-line walks in from any platform not by the train (main park needed a 42 m walk back from
    Bluebell Halt); standing spots on the platform's side of the car (far-rim step-off crossed a seated rider, Kiko).
  - CI on 00a0857b2: shard 1 red on check:flat-primitives (feet-top offset dotted with up, now flat-ok) + shard 20.
  - Head still red locally on 'standing on it' carriage 2 near rim at Sunny Side: stopped at side 1.01 (platform edge)
    during the step-off in the full run, fine in the targeted TRACE_STAND run. Tracing with pet positions (trace10).
- ba5fc57f0 (14 Dec): local check:solids-line exit 0 (26 pass, 0 fail) and on main's park 5 exit 0. Last cause:
  a child of the crowd boarding beside carriage 2 stood on the platform edge below her for ~1 s as she stepped off;
  the step-off now waits and retries (up to 3, a second apart) and names whom she waited for.
  Controls on the final check: train-ignores-pets exit 1 (her line: stops -19.48 m short), train-blind-mid-jump
  exit 1 (jumping: moved 3.13 m), train-ignores-on-top exit 1 (standing, jumping, drops). shard-1 exit 0, build 0.
  Side findings NOT fixed: perch hang (held in air on an edge, supported, no slide); a drop into the engine/carriage-1
  gap can hang in the air for 7+ s on the old engine too (TRACE_SLOT, TRACE_BACK=4.01, TRACE_LATERAL=0);
  stairs-slopes.mts red on HEAD (0.5 m risers down).
