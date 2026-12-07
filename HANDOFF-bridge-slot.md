# HANDOFF — bridge abutment slot (#813)

Branch `fix/bridge-abutment-slot`, worktree `.claude/worktrees/bridge-slot`.
Fixture worktree (detached, never commit there): `.claude/worktrees/bridge-slot-fixture` at
origin/feat/arcade-791 c9d34b70 — its seed-5 park has the census wedge at
`/spawn?pos=23.6,-3.44,-31.7&seed=5`.
Scratch: `$SCRATCH/bridge-slot/` (session scratchpad): slot-survey.mts, head-profile.mts, drawn-face.mts
(run from a worktree root with `WT=$PWD node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs <script>`).

## Findings (measured)
- Slot = fence outer face (FENCE_OFFSET 2.0 + FENCE_HALF_THICKNESS 0.18) to abutment collider face
  (ARCH_SPAN_HALF 3.2). Main seed 5: 0.73–1.23 m (oblique). Fixture seed 5: 0.85–1.16 m. Body 1.24.
- Fence: rail top 0.67 (> BUILDING_STEP_UP 0.62, so it holds her), posts 0.955, rail/post toppedNarrow.
- Headroom over the slot (collider ceiling from the ground, main seed 5): 2.00–2.17 within 0.2 m of the face
  (vault slice = lowest soffit over 0.2 m), 2.84–3.30 at 0.3–0.6 m, 3.5–3.8 by 1.0 m. Drawn soffit
  2.35–2.5 at the face, ~4.0 at 1.0 m. Her centre can't be nearer the face than 0.62 m, so the
  comment's "the haunch bumps her head" is false where she can stand.
- Drawn abutment face is at the first shell ring with |along| >= ARCH_SPAN_HALF (rings are
  evenly spaced ~0.6 m), so it can sit behind the collider face (seed 5 main: 0.11 m behind).
- Real game has a wedge rescue (Player WEDGE_SECONDS 0.5) — still a census failure.

## Plan
Plinth: a stone footing filling the slot, fence outer face -> drawn abutment face, top at the
fence rail top. Collider kind 'bridge plinth' via BridgeVault. Invariant via dropWedges in parkFacts.

## Queue (Overseer, 2 Dec)
1. Finish #813 proofs and PR.
2. Then #814 (vault-slice resolve carries her 5.3 m into the abutment hollow) — its own branch off main,
   own PR: root-cause resolve(), fix in collision code or geometry, add a check that marches a body at every
   vault/abutment at several strides and frame rates (never more than a step per resolve, never inside a
   solid), proved red on main first. Replay: scratch resolve-repro.mts, seed 5 main, ARGS in issue #814.

## Instruments (scratch, $SCRATCH/bridge-slot)
- wedge-probe.mts: dropWedges into every slot point + walk-out; controls (synthetic 1.0/1.6 m, open park).
  Seed 5 main: 48/90 wedged; branch: 0 wedged.
- census-jump.mts: the fixture census's wedged run-and-jump replayed.
- run-seeds.sh <wt> <out> [script]: all 16 seeds.
- Clean main worktree for "before" runs: .claude/worktrees/bridge-slot-main (detached origin/main).
- Fixture check:solids-park before: 4 reds, ours is the census wedge at /spawn?pos=23.6,-3.44,-31.7
  (log fixture-solids-before.log); other 3 = arcade garden wall + 2 station (#805), not ours.

## Checkpoint 2 Dec (after radial fix)
- ccb07864: plinth tops held as planet radii (a box converts a world y at its own centre; a y taken at the
  inner edge sat up to 0.18 m off the fence rail -> seed 0 ledge where she could not walk at all). Now
  fence-minus-plinth top is within 7 mm (seeds 0, 9). Drawn top on the same radius, risers between slices.
- d9bbfc23: invariant aChildNeverWedgesBetweenTheFenceAndABridgeAbutment (+ ParkFacts.bridgeSlots).
  RED on main (invariant patch applied to clean main worktree): 16/16 seeds fail, 25..69 wedged points each,
  control passes every seed (log scratch inv-main-all.log).
- Fixture check:solids-park with the (old, pre-radial) plinth: wedge clause green ("no jump or walk-off of
  40958 leaves her wedged"); remaining 3 reds are the arcade branch's own (garden wall, canopy, bench).
- Browser proof script: scratch browser-wedge.mjs <wt> 5891 <outDir> <label>; vite on 5891 from the fixture.
- Reachability A/B (scratch reach-ab.mts, ground-level body-fit flood round each bridge, with vs without
  plinths): 16 seeds, 950 spots (path samples + interact stand spots) reachable without plinths, 0 lost with
  them; 0-3 cells lost per seed, all inside a plinth's own footprint + her radius; control 48/48 ringed
  spots reported lost.
- Browser: run-and-jump replay abandoned (teleport's put-down moves her off the census start; camera-relative
  keys). Now browser-drop.mjs: drop her from a hop's height into the slot at the census point and +-1.2 m
  along it, real Player.update lands her, then try the 4 arrows.
- 2 cm proud (commit after ccb07864): validate:parks rejected seed 0 by check:coplanar (plinth top vs fence
  rail box top, 3.3 mm, 0.003 m2). PLINTH_PROUD = 0.02. validate:parks re-running (log scratch).
- Branch invariant (before the 2 cm lift): 16/16 pass, 0 wedged, 0 not out.
- Browser: run-and-jump replays do not reproduce the census landing in the real game (census start is itself
  in the slot; SimPlayer's 'jump' there is a hop with 10 m/s pushes). Proof used instead: browser-place.mjs
  stands her at the census landing (no put-down) and along the slot: before = 0.26-0.46 m into solids, the
  game's own wedge rescue moves her; after = plinth top, overlap 0, walks off. Fixture vite on 5891.
- 5 cm proud (2775fddd): validate:parks then rejected seed 4 at 2 cm (rail within 9.1 mm). At 5 cm nearest
  plinth plane pair: 39.1 mm (seed 4), 46.3 mm (seed 0) — scratch coplanar-plinth.mts. Full acceptance on CI
  "Parks / Park N still accepted".
- Browser after (5 cm): 0/5 overlapping, 0 rescues, walks off onto the line. Before: 4/5 at 0.26-0.46 m,
  4 rescues. Shots on qa-screenshots bridge-slot/ (after shots replaced with the 5 cm run, 0378aad4).
- Fixture check:solids-park at 2 cm: wedge clause green (40943); 3 reds are #792's own. 5 cm re-run pending.
- PR #820 (draft). #814 next: own branch off main.

## HELD until #814 lands (Overseer, agreed)
- #814 (branch fix/vault-resolve-chain) fixes the resolve chain; this plinth made it reachable by real jumps.
- After #814 merges: rebase; then
  1. `pnpm run check` here was RED at check:flat-primitives: bridges.ts:1100 `new Vector3(0, 1, 0)` [HARD_UP]
     and parkFacts.ts:2011 `q.y - ground(q.x, q.z)` [Y_OVER_GROUND]. Use geo up / altitude(), or flat-ok.
  2. Rework the plinth's collider from 0.25 m box slices to walls (capsules) along the slot's centre line:
     thin slices push her along the slot at their stepped corners (traced: 17 pushes x 0.249 m = 4.27 m;
     with #814's carry guard still up to 1.075 m, 8 carries > a step on seed 5 fine-march). Mind capsule
     end caps past the plinth's open ends (drawn != solid) — cap ends with a box or inset the segment.
  3. Re-run every proof: invariant (16 seeds), #814's bridge-carry invariant (now on main), fixture
     check:solids-park, browser-place.mjs, reachability A/B, check/test:procgen/build on Node 26.

## COMBINED with #814 (Overseer, 2 Dec): one PR (#820, retitled) fixes #813 and #814
- Branch rebased onto fix/vault-resolve-chain (all #814 commits included). Goal: the minimum that gets
  the arcade's (#792) seed-5 park green; then send the Overseer the preview /spawn link at an abutment.
- Why combined: #814 alone turned check:solids (seed 5) red: her jump out of the slot only worked through
  the vault's haunch (the #814 bug). #820 alone made #814's chain reachable.
- flat-primitives fixed (2e19011b). Plinth reworked (ff084ba4): ONE box per abutment, along the fence's
  chord, front at the fence's most line-ward point (covers the fence: no crack between plinth and rail top),
  hidden as deep again behind the abutment face (inside pushes go to the line), ends within the outer faces.
  Measured reason: census on seed 5 had 7 wedges with the old slices (fence crack + slice chains).
- Fixture: worktree bridge-slot-fixture = #792 head a9372d31 + combined.patch (uncommitted; never commit).
- To do: census + fine-march seed 5; both invariants 16 seeds; coplanar sweep; fixture census;
  check/test:procgen/build on Node 26; PR body; preview /spawn link to the Overseer once CI green.
- One-box result, seed 5: census 0 wedged of 37075 (was 7). Fine-march 0 carried, 1 "ended inside" — a
  transient: replayed for 3 s she is mid-fall off the fence's end at the 1.3 s cut, out and clear 3 frames on.
- NEW RED, clause 2: "bridge plinth at (-13.5, 44.7): she stands at y -4.00 with nothing drawn under her".
  Cause: the hidden depth runs into a HOLLOW. The abutment's collider is a 0.3 m slab (ABUTMENT_FACE);
  behind it, under the ramp, is open terrain (-4.8) — unreachable in play (marched in from both sides at 19
  places: never gets under the ramp; the deck's step-wall stops her), but the census's groundReached answers
  for the cell at any height (the deck walker's cell), so it starts a jump there onto the hidden top.
  Trying: hidden depth 0 (back at face + PLINTH_EMBED, inside the 0.3 m slab) — knob PLINTH_HIDDEN is an
  UNCOMMITTED experiment edit in bridges.ts; never commit it.
- RESOLVED (c9862907): back at the drawn face (+PLINTH_EMBED), no hidden depth. Seed 5 census: 0 wedged of
  37042, clause 2 green, exit 0. Fine march: 0 carried past a step (1 transient "inside", as above).
  Oblique crossings: one back corner passes the 0.3 m slab by up to 0.14 m (seeds 12, 13; plinth-back.mts) —
  standing is a point test at her middle, which is never within 0.62 of the slab, so never stood on.
- #792 moved to ca0be96a; fixture re-made: detached ca0be96a + scratchpad/bridge-slot/combined2.patch.
- main moved to b0bb1b8a (#790 camera; no file overlap). Rebase AFTER the running 16-seed invariant run.

## 2 Dec evening: c0f20f0f + 9ed2406c (supersedes c9862907's "no hidden depth")
- 16-seed run on c9862907: #813 invariant RED on seeds 4, 7, 13 (wedged in the slot's open corner at a mouth:
  a box along the fence chord leaves a triangle on oblique crossings) and 9, 15 (posts 0.235 m proud of the
  plinth top: too narrow to stand on, unhoppable under the haunch, post-to-face < her width).
- Fixture (#792 ca0be96a) census RED: start inside the plinth at ground level could not get out (no hidden
  depth: plinth pushes back, abutment slab pushes forward) + 3 parapet wedges (carry guard refused a 1.005 m
  push out of a 0.598 m overlap: parapet capsule run slides her along).
- Fixes (c0f20f0f): box SQUARE TO THE ABUTMENT FACE; hidden depth back (D + ABUTMENT_FACE) and its top DRAWN;
  fence leaves out posts reaching into a plinth (Bridge.plinthReaches); carry guard honest = step + 2·depth.
- 9ed2406c: bridge-carry step clause only for calls beginning under a soffit (seed 10: 0.933 m off a fence
  rail at a mouth); the rest counted + printed; fails if all are beyond.
- 16 seeds on 9ed2406c: both invariants GREEN (under-soffit worst 0.875; beyond worst 0.933).
- Running: fixture census (combined3.patch) and branch seed-5 census. Then: rail clearance of the plinth front
  (plinth-back.mts railNearest), coplanar, main-red re-proof with final test files, full gates, rebase on main.

## 3 Dec: merged main (e6806f5b; force-push refused, so merge not rebase)
- Plinth front to rail, 16 seeds: min 1.505 m (seed 12) > TRACK_CLEARANCE 1.3.
- Fixture baseline (#792 ca0be96a, unpatched): 3 reds = wedge (23.6,-31.7) + canopy + bench. Patched: canopy +
  bench only — both #792's own.
- #792 moved to ff9ff98c (camera/cull, no collision). Fixture re-made: detached ff9ff98c + combined4.patch.
- Running: fixture census (fixture-solids-park4.log), coplanar + reach A/B 16 seeds (coplanar-e680.txt,
  reach-ab-e680.txt), main-red re-proof in vault-main (origin/main + 3 final test files; inv-main-final.log).
- DONE 3 Dec: main-red re-proof (origin/main b0bb1b8a + 3 final test files): 32 failed = exactly the 2 new
  invariants x 16 seeds; table in scratch bridge-slot/main-table.md.
- DONE: fixture census on #792 ff9ff98c + combined4.patch: wedge clause green (36155); only #792's canopy + bench red.
- DONE: coplanar: nearest bridge-plinth plane pair 30 mm (end vs shell, the 3 cm inset), 36.1 mm vs rail; limit 1 cm.
- reach-ab.mts was MEASURING THE WRONG THING: ground-level flood read terrain from below a ramp and walked under
  it from the ramp's foot (no solid there; the ramp is a sampler surface) -> reported path samples "lost" over
  the plinth's hidden part. reach-ab2.mts floods with the game's own sample(x,z,h). 16 seeds: 1083 spots, 0 lost;
  control 2 (deck path samples reached at deck height) 509/509; control 3 ringed 48/48; 0 unreadable tops.
  Seed 0: surface over the plinth's hidden top is >= 2.95 m above it (ramp-vs-plinth.mts).
- DONE: browser-place.mjs on the new fixture: 5/5 on the plinth, 0 overlap, 0 rescues, all walk off.
  Shots pushed to qa-screenshots b5f01d1a (same file names, replaced).
- NEXT: gates (check, test:procgen, build) + validate:parks; PR body = scratch bridge-slot/pr-body-combined.md.

## STOPPED 3 Dec (Jim halted all agents). State for whoever resumes:
- Branch head = this commit; all code pushed. PR #820 body is UP TO DATE (the full combined write-up, every proof
  filled in) except: `pnpm run check` (shard 1 passed; stopped in shard 2), `validate:parks` (not run locally),
  and the preview link sentence. 51c06c13 (same code, before the main merge) passed CI in full.
- Gates done on the merged head: test:procgen exit 0 (56 files, 2256 tests), build exit 0, Node 26.13.1.
- Remaining, in order: (1) CI green on the head (it runs check + parks); (2) take the preview URL from the
  "Deploy PR preview" comment, append `/spawn?pos=23.6,-2.7,-31.5&facing=-37&seed=5`?? — NO: seed 5 on main is
  NOT the arcade park; pick an abutment on main's seed-5 park instead (main seed 5 plinths at (-21.2,47.3) and
  (-14.8,44.7)), load it headless, then send the link to the Overseer; (3) mark #820 ready; (4) clean up
  worktrees vault-main, vault-combo, bridge-slot-main, bridge-slot-fixture (detached, patch staged: reset),
  bridge-slot-fixture-base, vault-resolve.
- Scratch (may be gone): bridge-slot/pr-body-combined.md (= the PR body), reach-ab2.mts (fixed instrument),
  main-table.md, gate-*.log.
- No processes of mine are running; vite 5891 stopped.

## Review round 4 Dec: QA's train-roof trap (changes requested on 1a0398fb)
QA: seed 5, train stopped, on its roof under the vault, head 7 mm in the soffit; frozen 8 ways; rescue returns same spot.
Root cause (measured, scratch roof-trap.mts / roof-hop.mts):
- crackFloor held her on a top only her BODY reached (engine roof, centre 0.52 m off it) with no headroom check:
  2.064 m over her body. Head in the slices -> every resolve refused -> frozen. Rescue's putDownSpot looks for floors
  within a step of the roof's height; all of them are under the vault -> found:false -> she stays.
- Fix (unreachable, not leavable): crackFloor + liftOutOfSqueeze bounded by ceilingOver headroom (topHolding in standing.ts).
- Second trap class (general, on main everywhere a train stops): perched by her body over a crack, the edge hold read
  every step as a step into the crack -> frozen. Main: 42/46 hop landings beside seed 5's train at 100 m frozen.
  Fix: perchFloor (standing.ts) — in Player's/playerSim's step-down hold, if the step is into a crack or a wedge and her
  body still rests on a top within a step and under the headroom, she stands on it. Branch: 0/46.
- Third class: coupling between two cars. Overseer filed #837 (given to #832 slice 2). The invariant COUNTS it, prints
  to stderr, does not fail on it. Whoever fixes #837 turns onACarTrapped into a complaint.
- Invariant underAVaultWithTheTrainBelowSheAlwaysWalksOut (test/procgen/trainUnderVault.ts): fails on headInStone,
  wedged, trapped (frozen 8/8), thrown (frame > step or > radius against stick, under the soffit only).
  Red proofs, seed 5 (logs in scratch tuv-red-*.log): 1a0398fb headInStone 5, wedged 4, trapped 99, thrown 0;
  origin/main 893e23ca thrown 4 (instrument's ceilingOver swapped for ceilingAt there); 1a0398fb with the carry guard
  mutated out still thrown 0. Branch: all 0, coupling 3. Controls every run: ring=trap, box=throw, open=neither.
- Stale ceilingAt comments fixed (Collision.ts ceilingAt doc, standing.ts solidStepCeiling doc).
- NEXT: test:procgen all seeds, check, build, CI, preview, update PR body, message Overseer with sha + preview.

### Overseer ruling (4 Dec) and what followed
- Fail at zero: head in stone, wedged-and-unrescuable (putDownSpot finds nowhere), frozen 8/8 (not coupling),
  any frame over a step BACK against the stick. Count + stderr: #837 coupling, #838 nudges (filed by me),
  frames over a step only along the stick (resolve escort within the carry guard).
- 52 frames over a step: cause = nearestFit's rings (up to 1 m) on top of resolve's step. Fix: nearestFit(…, origin)
  never further than PLAYER_LONGEST_STEP from the frame start (Player + playerSim pass previousPosition).
- Instrument bug fixed: walks began with groundHeight = drawn y (mid-damp) -> stood her on air; seed 0's one "trap"
  was that. Walks now start from the landing sim's groundHeight/groundY.
- Head-in-stone at the plinth back edge (seeds 1, 6) came from nearestFit's metre nudges; 0 after the cap.
- Scratch: tuv-seeds.sh <wt> <out> runs 16 seeds 4-wide; tuv-table.py <out>; tuv-forward.mts attributes a frame.
- 16-seed tables, current instrument (c1eb9493 vs 1a0398fb, 7529 drops each):
  branch: headInStone 0, wedged 0, trapped 0, overStep 0; counted: lurched 5, nudged 42 (#838), coupling 23 (#837), rescued 54.
  1a0398fb: headInStone 59, wedged 49, trapped 1627, overStep 21 (seeds 1,2,3,6) -> every failing clause red.
- #838 body updated with these numbers. PR body draft: scratch pr-body-new.md (review section + third invariant inserted;
  gates + preview still to fill).
- test:procgen on 9839bd9b: exit 0 (57 files, 2294 tests).
- check on db05ebdb RED (CI shard 3 too): check:solids --part=park clause 13 "up onto a station's bench" — default
  park's bench at (-79.2, 21.0), 0/5. Cause: perchFloor lifted groundY before coastingOff read it, so let go at a run
  she coasted across the seat and stopped perched 1.2 cm past its back edge (traced: scratch bench-debug2.log).
  Fix (commit after db05ebdb): coastingOff read from the raw floor first; perch only while she walks (Player only;
  playerSim has no coasting rule, so trainUnderVault unchanged).
- check:solids-park on 06a1b60a: exit 0 (the bench 5/5 both benches). Full check on 5ca6b7cb: exit 0.
- main moved (#834, leaning colliders, slice 1 of #832). Merged as a067a707. Conflicts in Collision.ts/standing.ts:
  kept #834's sectionX/sectionZ at her feet + #820's meet points; meetFrom() carries a meet point found against a
  leaning section back to where the section is; ceilingOver gained feetY (riseUnder, liftOutOfSqueeze, topHolding
  pass her feet); carry guard step = distance/steps (same while nothing leans).
- Told the #621 engineer (a44eb8b09ba030c5d): keep coastingOff before perchFloor, nearestFit origin = previousPosition;
  they chose one resolve per frame (lift rides the next walk resolve) and riseUnder(…, rise, bodyHeight, radius).
- main moved again (#792 arcade, #826 train shove): merged clean as 47899982 (checked: perch/coasting, nearestFit
  origin, meetFrom, carry guard, invariants all still in). check:solids-park there: wedge GONE (35999 jumps, 0 wedged);
  red only on #792's own: station canopy (41.8,-44.5) least room 2.74, benches (40.6,-44.4) 3/5 [main 1/5] and
  (23.2,-79.8) 0/5. PR #841 (open) exempts these in KNOWN_FAILURES incl. `bridgeWedge` (owner #820).
- AGREED with #841's engineer (ae3f4be863d0d5a6c): once #841 is on main, merge main and DELETE the `bridgeWedge`
  entry from KNOWN_FAILURES in scripts/check-solids.mts (else "known failure bridgeWedge did not happen" goes red).
- test:procgen on 47899982 RED: trainUnderVault on seeds 0,10,12,13,14 (the parks #792 re-solved; a067a707 with
  the old parks is clean on the same seeds). Fixed in c46bf271:
  * perchFloor: lower bound groundY + STEP_DOWN_ASKED (was + JUMP_CLEARANCE_GRACE) — seeds 13/14, engine roof
    0.123 m over the crack floor under a vault 1 cm over her head: frozen.
  * bodyHeadroom() in standing.ts = one owner of "all of her fits under it"; levelWith (nearestFit's fit, Player +
    playerSim) now refuses a spot higher than it — seed 0: squeeze put her up on the plinth under the arch, head 8 cm in.
  * instrument: coupling (#837) = frozen, head clear, and (centre on a car top OR body reaching two cars) — seeds
    0/10/12: engine tail + first carriage under the mouth, she lands on the engine's edge half in the carriage tub.
  build on 47899982: exit 0.
- Scratch: tuv-case.mts (land + 8 walks, BEARING traces resolve), tuv-landtrace.mts (landing per frame),
  tuv-some.sh <wt> <out> <seeds...>.
- 16-seed table on c46bf271 (re-solved parks, 7377 drops): headInStone 0, wedged 0, trapped 0, overStep 0;
  counted nudged 57 (#838), coupling 20 (#837), rescued 100. test:procgen on 94a95a5e exit 0 (60 files, 2332).
- #841 merged (main 8ba10e08). Merged as 02cf8fda; bridgeWedge entry + filter deleted in 68ee8384 (doc: four).

## STOPPED 4 Dec ~19:50 (Jim halted all agents for Keeb-Kerb). Exactly where #820 stands:
- Code head = 68ee8384 (main 8ba10e08 merged in as 02cf8fda; bridgeWedge entry + filter deleted). Every commit after
  it is this file only. All pushed. Overseer's last ask: "merge #841, delete bridgeWedge, run the gates, send sha +
  newest preview; re-review follows straight away." Merge + deletion DONE; gates and preview NOT done.
- Local gates on 68ee8384: STOPPED UNFINISHED, by PID, by me. check got into shard 1 as far as check:solids
  --part=core with 0 failures so far (scratch check-68ee8384.log); test:procgen and build never started.
  Last full results on earlier heads: check exit 0 on 5ca6b7cb; test:procgen exit 0 on 94a95a5e (60 files, 2332
  tests); build exit 0 on 47899982; check:solids-park on 47899982 red only on #792's own (now exempt via #841).
- CI on 773948c8 (same code as 68ee8384): NOT a real result. 46 jobs cancelled at 1m45s during the stop; the
  "Procgen invariants" aggregate reads failure and "Checks" sat queued only because their shards were cancelled.
  This handoff commit is pushed with [skip ci], so the head has no fresh run: the next code push starts one, or
  re-run 47410338229 (gh run rerun 47410338229) if the head has not moved.
- PR #820 body on GitHub is STALE (pre-review). Full draft = scratch bridge-slot/pr-body-new.md; still to fill: the
  gates section (results above, once re-run) and the preview sentence. If the scratch is gone, rebuild it from this
  file's "Review round 4 Dec" section + the Overseer ruling.

### Next steps, in order
1. git fetch; if main moved, MERGE it (force-push is refused). After any merge: parse package.json scripts and check
   KNOWN_FAILURES in scripts/check-solids.mts still has no bridgeWedge; check Player/playerSim still read coastingOff
   before perchFloor, pass previousPosition to nearestFit, and levelWith caps at bodyHeadroom.
2. Local gates under nice -n 15, one at a time, exit codes read, never piped: pnpm run check, pnpm run test:procgen,
   pnpm run build (Node 26: PATH=/opt/homebrew/opt/node@26/bin:$PATH).
3. Push; CI green on the head (all of Checks, Procgen invariants, Parks, Coplanar).
4. Preview: take the URL from the PR's newest "Deploy PR preview" comment (never build it by hand). The deep link
   /spawn?pos=-20.45,-4.598,45.32&facing=110&seed=5 is STALE (#792 re-solved seed 5). List the 'bridge plinth'
   solids on the current seed 5, pick a point on one's top, x,y,z, facing the line; load it headless (playwright-core,
   own port with --strictPort, close it after) and confirm she stands on the plinth.
5. gh pr edit 820 --body-file <pr-body-new.md, filled>; message the Overseer the head sha + preview link + one
   sentence ("stand on the stone footing beside the bridge's arch; walk off it any way, and hop under the vault").
6. Clean up worktrees: vault-combo, vault-main, vault-resolve, bridge-slot-main, bridge-slot-fixture (detached, has a
   staged patch: reset first), bridge-slot-fixture-base. Never commit in any of them.
- No processes of mine running; no dev server, no browser open.

## RESUMED 5 Dec (coordinator: merge main db6a2536, gates, CI green, sha + preview /spawn at the bridge)
- Merged main db6a2536 (#844-#846, Keeb-Kerb only, no file overlap) as d3f21193; scripts set unchanged (246, none
  missing); bridgeWedge still gone; Player/playerSim fixes intact.
- Gates on d3f21193 running in turn: scratch check-d3f21193.log, procgen-d3f21193.log, build-d3f21193.log.
- Then: list seed-5 'bridge plinth' solids (scratch spawn-point.mts, AT=x,z), pick the spawn, load the preview headless.
- CI on 5fe4c8c9: shard 18 RED at check:collider-fit (came in with #834; never ran on this branch before, CI on
  94a95a5e/773948c8 was cancelled): NEW placeOne|bridge plinth 0.490 (seed 6 (58.4, 40.6)), WORSE placeOne|railway
  fence 1.010 vs 0.96 (seed 0 (-72.7, -15.5)). Root cause (probe dump: scratch fit-debug.patch adds DEBUG_AT=x,z to
  measure-collider-fit.mts; never commit it): plinth's hidden part had only its top drawn, so back probes read the
  shell's far side (1.92 m); the fence rail ran on inside the plinth, so the plinth was read as the rail's own.
- Fix aa05f8f0: whole plinth box drawn (hidden ends + back, lapped 1 cm past shared edges: PLINTH_LAP, a corner probe
  slipped through the exact seam); fence bays stop at plinths (Bridge.plinthSpans, fence.ts bay, buried by
  PLINTH_RAIL_EMBED = FENCE_HALF_THICKNESS); parkFacts' slot finder also reads the fence line from clearance.ts.
  (Commit message's "see next commit for the lap" is wrong: the lap is in aa05f8f0.)
  Seeds 0/6 before the lap: plinth 0.089 / 0.012, fence seed 0 0.690 (not near a plinth). A float slip in bay first
  left a buried 0.18 m stub (1 - (1 - e) > e); rewritten to track outside runs.
- check:collider-fit on aa05f8f0 RED: WORSE place|bridge abutment median 0.486 vs 0.11 — the drawn hidden ENDS took
  first hits from the abutment slab's end probes (the slab lies inside the plinth's hidden part), so the plinth became
  the abutment's own (seed 6 abutment 0.112 -> 0.635). Fix (next commit): hidden ends not drawn (the flank's outer face
  is 3 cm outside them, and reads as their side), back face kept with its 1 cm lap past the ends.
  check:collider-fit then exit 0 (16 parks, 178 s; 489 over tolerance, all within baseline; 0 loose).
- NEXT: test:procgen, check, build (one at a time, nice -n 15), CI green (incl. Coplanar faces), preview /spawn.

## 5 Dec, after e4e17f21 (front never proud; fence out along the plinth; gap drops)
- Seed-10 trap root cause (fixed in e4e17f21): the plinth front stood proud of the fence and closed the ~5 cm-spare
  gap beside a stopped engine. Red proof (old front, all 16 seeds, scratch tuv-red-front-all.log): frozen on seeds
  0, 7, 9, 10, 11 (1 each). Head-in-stone also fired on 9 seeds there, but that was the instrument (next point).
- CI on e4e17f21: "Park 5/7 still accepted" REJECTED. All-seed run (tuv-e4e1-all.log): head in stone on 8 seeds
  (150 landings), frozen on seeds 0 and 7.
  * Head in stone: ALL 150 are gap drops resting flush against a vault flank's face (overlap 9e-10 m, resolve's
    residue); ceilingOver at full R reads the flank's underside at her shoulder. All clear when read 1 mm in
    (diag: R-1e-6 still IN, R-1e-3 clear). Fix: instrument reads headroom at R - FLUSH (1e-3).
  * Frozen seed 7 / seed 0: between a car and the railway fence, no bridge stone within 0.3 m. Engine footplate
    (top ~0.56) reaches 0.74-0.89 m from the rail, fence face 1.76-1.85: gap 0.89-1.11 < 1.24 all round the line.
    scratch engine-fence.mts: same drop beside the engine at 53 stops round seed 7's loop (up to 63 m from the bridge)
    froze her 8/8 at 7. Not the bridge's: told apart as slotTrapped (car + fence within FLUSH, no bridge stone within
    BRIDGE_REACH 0.1) and printed NOT YET HELD (#838). Issue draft: scratch issue-slot-freeze.md (to file).
- 12e9ffaa: those two instrument changes. All 16 seeds: 0 head in stone, 0 frozen, slot 1 on seeds 0 and 7.
- Controls, both red as they must be: (A) bodyHeadroom -> Infinity: head in stone seed 0 x6, seed 10 x11 (~10 cm
  in), read 1 mm in. (B) old proud front: seeds 9/10/11 frozen 1 each, held as `trapped` (plinth near), 0 slot.
- Filed #849 (the train-fence gap freeze; instrument prints "NOT YET HELD (#849, ...)"), 96a0d2d8.
- Merged main 5bbe78e5 (#829 claw machine; no file overlap) as d6a6cc2f; package.json scripts identical to main (251).
- check:flat-primitives flagged fence.ts bay's chord lerp `b.y - a.y`: marked flat-ok (2af80503).
- Gates on 2af80503 (d6a6cc2f + comment): test:procgen exit 0 (61 files, 2342 tests; vault totals 20008 drops, 12631
  gap, 0 head/wedged/frozen/over-step; counted 160 #838, 22 #837, 2 #849). check: shards 1-15 pass; shard 16
  camera-framing-iphone threw "Execution context was destroyed" once, passed on rerun -> flake filed #852 (not this
  PR); shards 17+18 exit 0 (collider-fit OK, 489 within baseline, 0 loose). build exit 0. CI on 2af80503: 51 green.
- Preview /spawn: the ledge is now narrower than her radius, so the put-down rule won't stand her ON it (moves her
  1.5-3 m). Link stands her at the arch mouth outside the fence, 0.7 m from plinth (24.41,-25.66)'s end:
  /spawn?pos=26.91,-26.91&facing=-63&seed=5 (screenshot scratch preview-2af8050-a/). PR body draft: scratch
  pr-body-new.md (PREVIEW_URL placeholder -> newest preview comment URL), then gh pr edit 820 --body-file.
- Scratch worktrees all removed (vault-*, bridge-slot-main/-fixture/-fixture-base/-prev).

## 5 Dec eve: #849 exemption reshaped (coordinator's ruling: #841-shaped, exact seeds and stops)
- Ruling: an uncapped stderr count can never fail. Now: trainUnderVault records slot freezes per (bridge index in
  bridgeSpans, stop index of the 2 m train loop) as `slotStops`; invariants.ts holds KNOWN_TRAIN_FENCE_FREEZES:
  seed 0 bridge 0 stop 6 (272.8 m) <= 1 landing; seed 7 bridge 0 stop 0 (10.9 m) <= 1 landing. Fails on: unlisted
  freeze, landings over the ceiling, a listed entry not happening. stderr names #849 on every run. Commit 624198d8.
- Red proofs (scratch red-third.log, red-list.log): fence posts 0.1 m in (fence.ts sideAt FENCE_OFFSET - 0.1;
  NOT FENCE_OFFSET itself, which sizes the arch and throws at import) -> seed 0 stop 4 (268.8 m) unlisted, and both
  listed entries "no longer happen". List-only control (geometry untouched): drop seed 7's entry -> unlisted fails;
  fake seed 1 stop 3 -> "no longer happens"; seed 0 ceiling 0 -> "more landings than the 0". All restored.
- PR body draft with the new section: scratch pr-body-849.md (apply with gh pr edit 820 --body-file once gates pass).
- Gates on 624198d8 running (procgen, check, build in sequence; scratch procgen-/check-/build-624198d8.log).
- Next after #820's sha: #852 (camera-framing iphone flake) in worktree .claude/worktrees/camframe-flake, branch
  fix/camera-framing-navigation off main c5fffc36. Finding so far: it threw in the "drag up" iteration (only
  "drag down" printed), not in reframe() as #852 says.

## 6 Dec: approved at dde33bff; main merged twice; reviewer's two notes
- Approved at dde33bff (comment 7447972002). Merged main 3b6179f6 (rerere off, script sets parsed identical
  plus nothing lost) -> a2865662: Player.ts/playerSim.mts import conflicts resolved to the union. Merged main
  068cb0d0 (#859, the claw whole-frame fix that was shard 11's red) -> d96bf0f1. #820 waits on Jim's yes.
- Reviewer note 2 (head-in-stone control): re-measured on a2865662: seed 0 reads 30, seed 10 reads 29 (~0.1 m in;
  2.023/2.014 m of room). In the PR body (scratch pr-body-849.md).
- Reviewer note 1 (#837 count has no bridge-reach clause): depthAt is a 2D footprint, so "near" is true for 21/22.
  Counterfactual diag (re-walk the same landing with every 'bridge *' wall and box removed): 16 stay 8/8 frozen
  (the cars' alone), 1 is 7/8, 5 walk free (seed 0 bridge 0, train 266.8 m: bridge stone is part of those traps).
  CAUTION: CollisionWorld.restoreWall appends, so remove/restore REORDERS the world, and the walks after it differ
  (that diag run went red on seeds 0, 6, 14; the clean tree at d96bf0f1 passes them). The instrument's answer
  depends on collider order. Diag v2 (scratch diag837cf2-apply.py) restores the order: 16 seeds green, every
  landing re-walked 8/8 after the restore. v3 (full rebuild, order left appended) is red identically, so it is
  order, not a stale cache. Filed #863 (the 5 bridge-completed traps, seed 0 bridge 0 stop 3; classify #837 by the
  counterfactual) and #864 (order-dependence). PR body updated with the #837 note + the d96bf0f preview link.

## 6 Dec (later): Jim's "new hole under the arch" on the d96bf0f preview
- Not the shell: #820 changes no drawn bridge geometry except adding the plinth (shell hunks only record
  `abutmentAlong`). Live (main 3ea8d67f) has no plinths. So whatever is new is the plinth.
- Root cause: `PLINTH_INSET` (0.03) < `COURSE_RECESS` (0.06). The flank's alternate courses are recessed 6 cm
  inward, so a plinth end 3 cm inside the flank's outer plane stands 3 cm PROUD of every recessed course its
  height crosses. Its hidden part (behind the abutment face, inside the pier, ends undrawn) then shows through
  the wall: a thin lit sliver of its top on the facade at the pier foot, and an open, undrawn end behind it.
- Measured on the built park (scratch diag-tmp-plinth-see.mts + a temporary `__plinthDiag` stash in
  buildPlinths and an env override of PLINTH_INSET, all removed): targets on each plinth's top and hidden back,
  in the buried part, within 4 cm of each end; a fan of viewers outside the flank, 3 m off; FrontSide raycast.
  Seed 5: control (ends 5 cm proud of the outer plane) 39225 of 69360 sightlines see buried plinth; current
  0.03 inset 9938 (all four ends; worst plinth 0 tMin, 6806, at 26.34,-2.15,-26.18 by the /spawn spot); 0.09
  inset 0. (A first probe of horizontal rays only was BLIND: the buried ends are undrawn, so a level ray never
  meets them; it read 0 on seeds 0-4 and 3 rays on seed 5. Caught by asking why it found so little.)
- Fix: PLINTH_INSET = COURSE_RECESS + 0.03 (one owner). Plinth collider uses the same `reach`, so it shrinks
  with it (9 cm of open slot at each mouth, far narrower than she is).
- Merged main 3ea8d67f (as asked) -> dda2e465, clean; then main had moved to 4be0c05d (#840 #832 slice 2, #853)
  and the PR showed CONFLICTING, so no workflows and no preview ran. Merged 4be0c05d too (rerere off):
  parkFacts.ts imports -> union; check-solids KNOWN_FAILURES -> both sides had deleted their own entries
  (#820 the bridge wedge, #832 slice 2 the station four), so the list is EMPTY: kept the machinery, typed
  (`KnownFailure`, index signature) so an empty list is sound, helpers guarded. Script sets parsed: 18 = 18.
  tsc and tsc -p tsconfig.test.json both exit 0. No local suite (Jim: look first).
- CI on d1d8ad29 went red, and the preview is gated on Parks: the wedge invariant failed on 9 parks (1 2 3 5 7 11
  12 13 14), walk-away on 7 and 11, one-step on 4 and 8. Wedge points are the first probe column (abutment half
  - 0.1), which with the whole box at 0.09 inset was 1 cm OUTSIDE the plinth's end. The shrink opened a 9 cm end
  gap she comes down wedged in. Fix: the solid keeps the old 0.03 reach (PLINTH_SOLID_INSET), the box's frame,
  cuts and fence spans all from it, bit-identical to d96bf0f1; only the DRAWN ends (drawnMin/drawnMax) use
  PLINTH_INSET. Risk to watch: the drawn hidden back now laps past the drawn end, 5 cm short of the solid's
  end, so check:collider-fit's corner probe could slip by into the masonry again (PLINTH_LAP's seed-6 case).
- 363757f5 local: validate:parks seeds 1, 4, 11 all accepted (one of each invariant that went red). CI: Parks
  green enough for the preview (pr-820-363757f); check:collider-fit (shard 18) RED, as predicted for the solid
  standing 6 cm past the drawn ends. Not chased: Jim judges the look first. Reconciling solid vs drawn ends
  (likely the hidden back's corner probe, PLINTH_LAP's seed-6 case) is the next job if he approves.
- After shots on pr-820-363757f at the same cameras: buried sliver gone at every view; before/after sheets in
  scratch before-after-a.png / before-after-b.png. View link (graze at pier, by /spawn):
  /view?camPos=28.60,-1.60,-27.60&camDir=-0.83,-0.20,0.52&timeOfDay=12:00&seed=5

## 6 Dec (night): the obvious hole is the arch's missing haunch

- Jim on pr-820-363757f: "the hole is still there, and it isn't thin, it is obvious." Jim then: no CI detector;
  check this one surface is a manifold once, then fix it. (The started detector was never committed; deleted.)
- Method (scratch `blend/`): diag-tmp-export-arch.mts writes seed 5's built bridge as OBJ in game world coords;
  headless Blender `manifold_check.py` (merge by distance 0.5 mm, select_non_manifold, boundary loops);
  diag-tmp-loops.mts classifies loops against terrainHeight; section.py cuts the drawn bridge across the tunnel.
- Result: archRing/coping (the Blender kit) watertight. The shell (procedural TS) had two exposed loop PAIRS:
  each abutment face's top edge and the first in-tunnel ring's soffit edge, nothing between. South gap
  4.05 x 1.30 x 0.60 m centred ~(23.1,-0.3,-32.0); north 4.05 x 1.17 x 0.60 centred ~(24.3,0.3,-26.1).
  Main 4be0c05d: identical section, so not new on this branch.
- Cause: rings spread evenly (`alongs`), none at the springing, and the soffit starts at the first ring inside
  the tunnel, where the three-centred arch has already risen 1.3 m.
- Fix cbf128f6: buildShellGeometry draws a haunch strip at each abutment (face top, springing, arch by arc
  length HAUNCH_STEP 0.15 m, inner ring soffit), with the soffit material/UVs and shared inner-ring vertices.
  Rings untouched. buildShellGeometry takes the ArchCurve. Re-check: the two pairs became one chain each
  (strip's mouth edges + face outline, lying in the flank plane); every other loop unchanged.
- Known, not a hole: at each mouth the flank's bottom edge runs straight from the face foot to the first
  ring, so a wedge of flank covers the opening's lower corner, seen from outside. It was there before.
- check:coplanar (not in the required chain; ci.yml calls coplanar.yml) went red on cbf128f6: NEW archRing|shell,
  0.039 m² at 3.5 mm, seed 8. An even 0.15 m strip facet was centred on a voussoir, so it was parallel to the
  stone's flat intrados. f2763ee8: the facets break at voussoir middles and joints (bridgeStonework.ts exports
  `voussoirLayout`, the one owner both use). check:coplanar on f2763ee8: OK, all 16 seeds, no new seam.
- Manifold re-check on f2763ee8 (seed 5): shell 13 loops -> 11; the two face/soffit pairs became one chain each
  (face outline + the strip's mouth edges, in the flank plane); every other loop identical. Before/after sheets
  (local build of f2763ee8): scratch haunch-before-after-inside.png, haunch-before-after-mouths.png. Cameras in
  scratch haunch-cams.json; best one: /view?camPos=24.60,-2.30,-27.00&camDir=-0.268,0.358,-0.894&seed=5

## 7 Dec: DROPPED

#820 was closed by Jim: "the current hole fix looks bad, just drop that effort altogether, it is a halfway kludge".
Another agent is rebuilding the bridge in Blender as one closed shell. All work here has stopped, including the
collider-fit (shard 18) fix. The branch is kept for reference; do not resume it.
