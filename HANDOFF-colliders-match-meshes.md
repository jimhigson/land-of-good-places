# HANDOFF — #832 every collider matches its drawn mesh, tilt included

Branch `fix/colliders-match-meshes-832` off origin/main 893e23ca. Worktree
`.claude/worktrees/colliders-match-meshes`. Engineer: the #807 agent (a949256f).
Coordinator: main. Related: #807 (station platform one-off, to be closed when
this subsumes it; branch fix/station-leaned-platform), #826 riders
(a029698ced061c369), #820 bridges (a44b39a2ce66c340a).

## Phase 1 (now): measure, report to the coordinator before any refactor
- Instrument: every collider (CollisionWorld.forEachSolid) and walk surface
  (WalkSurfaces platforms, garden ramps) on all 16 checked-in parks against
  the drawn scene: tops raycast across the footprint, sides by horizontal rays
  at her heights. Control first: #807's platform mismatch on #792's seed-5
  park flags; a known-good does not.
- Deliver: worst-first list by kind, worst error per kind, a proposed general
  mechanism, its frame cost (8.3 ms budget), what it means for CollisionWorld
  (sub-stepping, hollow boxes, keepOutsFor).

## Phase 2 (after the coordinator's go)
- Mechanism: the mesh's placing transform owns its collider, tilt included.
- Move every collider; re-express #807's platform fix; salvage B (standing.ts).
- All-seeds invariant in test/procgen/invariants.ts; ARCHITECTURE-DECISIONS entry.

## Rules
nice -n 15, one heavy job at a time, Node 26 first on PATH
(`$HOME/.local/share/fnm/node-versions/v26.5.0/installation/bin`).

## Findings
- Instrument: `scripts/measure-collider-fit.mts` (+ `scripts/lib/triangleSoup.mts`,
  a 1 m plan-grid triangle soup; whole park 2.33 M triangles in ~0.35 s). ~20 s
  a seed. Tops: anchor the drawn top as a plane near the footprint's middle,
  `lean` = angle between drawn top normal and the given surface's normal,
  `worst` = drawn − given where that plane is drawn. Sides: rays inward at
  0.1/0.5/1.0/1.6 m against the solid's own meshes; fit `ny = a + b·n̂` over the
  hit faces: |b| = lean of the drawn sides vs the plumb collider, `toPlanet`
  its cosine with the planet's outward lean (≈ +1 stood on the sphere), a = taper.
- Controls (seed 5, 4 Dec): main station platform lean 21.99° worst −0.482 m
  (Bluebell) / 6.56° +0.171 (Sunny Side); #807 head 14c2b248: 0.00° +0.011 /
  0.00° +0.010. Indoor crates: MUTATE=lift worst exactly −0.030, tilt lean
  exactly 5.00°, shift side out 0.032→0.131. Library/reptile plinth plates
  (FramePlate/FacadePlate) read 0.0°/0.000 m (known-good leaned frames); lift
  is absorbed there because each has a second drawn top face 2–3 cm above
  (shell-plinth faces at −10.267/−10.298): resolution = drawn-face spacing.
  Bridge abutments read side lean 1.0°/2.6° at tilt 13° = drawn plumb (#820's
  finding), so the instrument reads what is drawn, not an assumed lean.
- First reading (seed 5): solid TOPS are mostly right (radius tops follow the
  lean); the class is (1) world-Y-flat walk surfaces — station platforms,
  carriage floors: lean = planet tilt exactly; (2) solid SIDES: drawn leaned
  with the planet (toPlanet ≈ +1, lean ≈ tilt up to 28° at the rim: lamp
  posts, fence posts, trees, boundary pillars, booths, benches, dodgems
  barriers, canopy posts, train pieces) against plumb colliders.
- **The engine's model (decides what "match" means)**: every side/top question
  is asked at her FEET — is that world (x, z) inside a footprint that is the
  same at every height; tops/bases are radii (along the local up). She is drawn
  leaned at her feet (`faceOnGround`). So a footprint is right at a height her
  feet are at only if the drawn section at that WORLD height matches. A prop
  stood on the sphere leans (world lean = tilt): its section drifts tan(tilt)
  per metre her feet rise (walk → jump apex 1.25 m → landing on a low top). A
  plumb footprint is right at one height only. Sides are therefore probed by
  world-horizontal rays at 0.1/0.5/0.9/1.25 m (+ just under a low top).
  The fit against HER up (`lean`) reads ≈0 for things stood on the sphere
  (her body stays parallel) and ≈tilt for plumb-drawn (bridge abutments 15°/11°).
- Proposed mechanism (Phase 2, needs the go): a solid is a prism along its
  DRAWN axis — shear s = up.xz/up.y from the drawing transform (matrixWorld /
  instance matrix), footprint stored at reference height y0, evaluated at the
  asking height (her feet y; a top query at the top; planning at the ground).
  Registered by one owner from the Object3D/instance that draws it. Tops: plane
  ⟂ axis through the drawn top (plumb-drawn → level). Walk surfaces: planes from
  the frame (FramePlate pattern; carriage floor per frame from car matrix).
  Only Player calls resolveMovement per frame; cost = a translate per gathered
  collider + bbox growth by |s|·Δh in the solid grid; sub-step budget must add
  |s|·|Δy|. Bench script: scratchpad/fit/bench.mts (WT=<worktree>).

## Phase 1 result (4 Dec, all 16 seeds, head 6beea52a + report fix) — sent to the coordinator, WAITING FOR THE GO
Reproduce: `for s in 0..15: LGP_SEED=$s OUT=…/seed-$s.json node … scripts/measure-collider-fit.mts`
(~20 s a seed), then `node scripts/measure-collider-fit-report.mts …/seed-*.json`.
- Walk surfaces: station platform worst +1.18 m (seed 13, lean = tilt 20.5°,
  max 25.7°); carriage floor −0.26 m at build pose (12.3°; ≈0.57 m scaled to a
  25.7° station). Known-good: FramePlate/FacadePlate ≤0.05 m, 0.0°; bridge deck 0.06.
- Side drift (leans with the planet, footprint same at every height; over her
  feet band 0.1–1.25 m): rail race trestle 0.80 m (34.7° at 33.2° tilt), boundary
  wall 0.71, boundary pillar 0.70, tree 0.65, railway fence post 0.63, stall
  booth 0.59, lamp post 0.58, sky cruiser pylon 0.56, station canopy post 0.56,
  … wooden garden wall 0.42, bus shelter post 0.41, station bench 0.32, train
  engine 0.33 (moving), train carriage 0.29 (moving).
- Drawn plumb (footprint already right at every feet height): bridge parapet 339,
  slide leg 148, bridge abutment 22, bush 765 — matches #820's finding.
- Top lean (drawn top world-level): stall booth +0.57, reptile house roof −0.52,
  library roof −0.47, stall awning −0.41, bridge arch +0.31 …
- Placement medians (association-limited where meshes are merged): reptile house
  0.62, fountain rim 0.63, boundary wall 0.35 — need eyes before trusting.
- Cost baseline: resolveMovement 8.0–8.2 µs/call (seed 5, Player only, once a
  frame) = 0.1% of 8.3 ms.
- Side finding (indoor, not tilt; file don't fix): hotel stair treads' walk
  surface 0.22 m under the drawn tread top at nosings (seed 0 (-601.1, 592.8):
  sample 5.20 vs drawn 5.42/5.44).
- Gaps: 36,494/61,968 tops not anchored (no drawn top within 0.3 m near the
  middle) so unmeasured for top lean; canopies (banded above her feet) not
  probed by sides.

## Phase 2 — GO received (4 Dec). Slices, each green on CI before the next

1. **Mechanism only, no behaviour change** (branch `fix/colliders-match-meshes-832`).
2. Walk surfaces: station platform + carriage floor (own PR; unblocks #792; close #807).
3. Solids kind by kind, worst first (trestle, boundary wall/pillar, tree, fence post, booth, lamp, pylon, canopy post…), reachability re-proved (control first) when a footprint moves in; then the all-seeds invariant + ARCHITECTURE-DECISIONS entry.
Also in scope: hotel stair treads (+0.22 m), head-height probe for canopies, better pairing for the 36k unanchored tops, eyeball merged-mesh outliers before acting, before/after screenshots on the preview. Coordinate with #826 (a029698ced061c369) on train pieces. `nice -n 15`, one heavy job at a time.

### Slice 1 design (decided)
- `SolidHeights` gains `shearX/shearZ` (drawn axis' plan drift per metre of world rise, up.xz/up.y), `axisX/axisY/axisZ` (axis point at which the registered footprint is the drawn section), `slopeX/slopeZ` (top & base are planes ⟂ the drawn axis: y = h + slope·(xz − axis(h).xz); NaN = old radius/level tops). Shear 0 → every query takes the old path untouched.
- **Which height each question is asked at** (the section = footprint + shear·(y − axisY)):
  - her body (resolve, deepestSolidOverlap, auto-hop, faceMeetAhead, stepTopAt w/ feet, ceilingAt w/ feet): **her feet's y**. She is drawn leaned along the same local up as anything stood on the sphere near her, so body-vs-solid contact is the same at every height of her and the feet section is the drawn contact (head under a canopy included).
  - where a top is (highestTopAt, highestTopReached, topsReached, standsAt): **the top's own y over that column** (exact for a plane top: the stretched section at the plane's height is the projection of the top face).
  - planning (isClearCircle, solidDepthAt, closedAt, NavGrid's forEach*): **the registered footprint** = section at the foot (axisY is the drawing's local y=0).
- `addDrawn(matrix, shape)`: shape in the drawing's local frame (local y up the drawn axis, footprint at local y=0). Footprint registered is the drawn **horizontal section** (the local shape stretched by sec(tilt) along the tilt: affine map A = M.xz − M.y·s per local axis). Circle → capsule along the major axis (ellipse ≈ stadium); box → rectangle (parallelogram's long-edge yaw, same area; ≤ 0.09·half error at 33°/45° skew); capsule → segment mapped, thickness by A's support.
- Grid filing for a sheared solid covers its sections from min(axisY, base−KID_HEIGHT)−1 to top+0.5.
- Sub-step: `resolveMovement(..., deltaY)` — steps from |Δplan| + maxShear·|Δy| ≤ maxSafeStep, feetY interpolated across sub-steps. maxShear tracked at registration like thinnestHalfWidth (0 today).
- Walk surfaces: `FramePlatform` (building/surfaces or new file) — local rect at local y = top, from an Object3D's matrixWorld read live (moving carriage) or a fixed Matrix4; plane solve, no Newton.
- Instrument as a check: own workflow like coplanar (`collider-fit.yml` via ci.yml), ratchet baseline per (measure, kind), worst over 16 seeds; fails new/worse only. Needs Jim to make it required.

### Slice 1 progress (4 Dec)
- DONE 2464498b Collision mechanism (shear/axis/slope fields, sectionX/Z, plane tops, addDrawn, grid/near span, resolveMovement deltaY, Player.resolvedFeet reset on teleports, ceilingAt/stepTopAt feet). tsc clean.
- DONE e6103b67 `src/world/drawnPlate.ts` (DrawnPlate) + `test/collision/drawnSolids.test.ts` (12 cases; 5 mutations each go red; in procgen shard 6).
- DONE 6a4c9525 instrument shear-aware (probes from the section; relLean), `scripts/lib/colliderFit.mts` one owner of drift/worsts; seed 5 identical to phase 1; report byte-identical.
- DONE 6161da7a `scripts/check-collider-fit.mts` + generated `scripts/collider-fit-baseline.mts` (279 over + 18 within slack), `check:shard-18` (chain-coverage OK). Green exit 0 in 85 s; MUTATE=shift → 132 NEW/WORSE, exit 1.
- PR #834 opened (slice 1). TODO: local build + test:procgen + check; CI green; send PR + sha to the coordinator.
- Later: `checkSubstepBudget` should count maxShear × a frame's longest rise once anything leans (slice 3). Instrument's `labelOf` keys station platform on `surfaceY` equality — update in slice 2.

### #834 review: changes requested, then fixed (4 Dec)
1. **One bad solid must fail.** 9c8c55e2 adds a `placeOne` measure (each kind's worst single solid's placement, against FOOT_HALF_WIDTH) and `MUTATE=shift-one` (seed 5's first crate, 0.15 m east). Baseline re-taken in 0162b972 (224 placeOne entries; nothing else moved). Green exit 0; shift-one exit 1 with exactly `WORSE placeOne|crate 0.150 vs 0.10`; shift exit 1 with 259 regressions. The coverage line says a second solid in a kind already in the baseline, off by less than its worst, is not caught.
2. **One owner of "drawn".** bf43ad05: `drawnMeshName` in `lib/drawnTops.mts`, used by `triangleSoup.mts`, which also throws on skinned, batched or morphed meshes and on a partial drawRange.
3. **addDrawn's foot.** c6deef41: `DrawnSolid.foot`. The axis point and footprint are at the foot. A base below the foot throws; a base at the foot is not banded. Three unit cases plus two mutations went red.
- NEXT: run local check, test:procgen and build (running), then CI green, then send the sha to the coordinator and reply on the PR. Slice 2 has already been rebased onto 9c8c55e2.
- Still open for slice 3: close the 0.128 m head-in-canopy gap (20° lean) and the 0.284 m gap (30° lean) in `ceilingAt`/`contactWith`'s band test with the head-height probe.

### Slice 2 progress (4 Dec) — branch `fix/drawn-walk-surfaces-832`, worktree `.claude/worktrees/walk-surfaces-832`
Stacked on slice 1 (PR #834). Slice 1 local: build 0, test:procgen 0 (58 files, 2258 tests); full `check` running at 97632de8.
- ad03fe4f #807's net diff (less its handoff) applied; one conflict in standing.ts walkingOntoStep resolved (feetY + #807's refused-drop wrap).
- 5a2bdc71 Station deck = DrawnPlate on the group's own matrix (parent ParkTrain.group never moves); carriage floor = DrawnPlate on live `root.matrixWorld`, made once per carriage (`carriageFloors`); instrument labels both by identity. Bench solid kept as #807's `solidInFrame` at the seat top (moves onto addDrawn in slice 3 with the other solids).
- NEW CASE from the coordinator (#826 QA, seed 6, pr-826-555ef4f): in the rear of carriage 1's tub, pressing towards the engine, she was put out ~1.6 m sideways over the far side and ~1.8 m down; the rider was >1.57 m away. Check main does it; slice 2's proof must cover it. Probe: scratchpad `probe-carriage-tub.mts` (copy into a worktree's scripts/, LGP_SEED=6, MODE=frozen|live). Main worktree for it: `.claude/worktrees/main-probe-832` (detached 893e23ca) — remove when done.
- TODO: run the probe on main and slice 2; find the cause; a proof that walks her about inside every standing carriage's tub; port the invariant's coverage to the carriage floor; tsc, check, test:procgen, build; PR after #834 is green; close #807 when slice 2 lands. #826 touches check-solids/ParkTrain/Player too: whichever lands second resolves.

### Slice 2 progress, continued (4 Dec, rebased onto slice 1 f4d12f1b)
- Root cause of #826's tub eject, measured on main with seed 6 at Bluebell Halt: carriage 0's drawn up is (−0.417, 0.897, −0.146), a 26° lean. Its pieces were plumb boxes with level tops, so she cycled, was shoved 0.36–0.39 m a frame, and was put off over the side. Of 180 walks in the tubs, 121 put her out, dropped her, or jumped her more than 0.3 m in a frame (scratchpad `probe-main-6.log`).
- 63eab9d7: car pieces now use `CollisionWorld.addMovingDrawn` / `moveDrawn`, sharing one drawing reader (`readDrawing`, `drawnBoxPlan`) with `addDrawn`. `ParkTrain` keeps `bodies[].solids` and `moveBodies` calls `moveDrawn(box, root.matrixWorld, solid)`.
- 7efe3d0b: unit tests (19 in drawnSolids). Two mutations go red: the top made level, the section made plumb.
- ec32a610: check:solids' `frozen-train` now stubs `moveDrawn`, and `ghost-train` redirects `addMovingDrawn` too. Without this, neither proof broke anything any more.
- 9697b28d: SimPlayer passes `deltaY` (resolvedFeet), as Player does.
- fb94f94b: `test/procgen/standingCars.ts` plus the invariant `everyStandingCarIsWalkedAbout`, wired into parkFacts. NOT RUN YET.
  - One-seed driver: scratchpad `run-standing-cars.mts`. Copy it into `<wt>/scripts/` with standingCars.ts, then run with `LGP_SEED=6`.
  - Run the control on `main-probe-832` first (expect red on seed 6), then on slice 2.
  - Watch for false positives: sliding round the lantern post at the car's edge could count as being put out.
  - Watch the cost per seed.
- #820 (fix/bridge-abutment-slot) has `onACarTrapped` in trainUnderVault.ts. Once #820 lands, make it a failure.

### Slice 2 rescoped (4 Dec, on main b4b8b4be after #834 merged)
- Review conditions done: 692ce997 `foot` error names both fixes; 05955d3c a `BASELINE LOOSE` entry fails (exit 1). Red proof is in d7b83c6d's message: main's baseline on this branch gave 7 loose entries, exit 1. Re-taken: exit 0, 724 keys, 0 loose.
- Instrument corrected (a186b807): walks go in the car's 8 own directions, "down" is measured in the car's frame, SQUARE is 0.2, and a frame carrying her back by more than her stride counts as a throw. Seed 6 (trapped / put out / thrown):
  - main: 115 / 41 / 177
  - leaning pieces: 59 / 53 / 211
  - #820 alone: 3 / 40 / 340
  - slice 2 + #820: 6 / 63 / 313
- Coordinator's ruling: slice 2 is walk surfaces only. 902895b4:
  - the car pieces are back to plumb `addMovingBox` / `moveBox`, with `addMovingDrawn` / `moveDrawn` and their unit tests kept;
  - check:solids' train breaks are back to main's shape;
  - `everyStandingCarIsWalkedAbout` is REPORT-ONLY: counts go to stderr, and it fails only on its control or on measuring nothing.
- Cause, for slice 3: she falls along world y while the car leans 26°, so the drawn side below the rim catches her stepping off uphill (shoves of 0.6–1.0 m a frame). Slice 3 is ON HOLD until falls follow the planet's local up (#621, eng/sphere-locomotion).
- #621 assessment, sent to the coordinator:
  - it gives falls along local up;
  - it is about 3 months stale: 13 conflict hunks on main, and the semantic merge with riseUnder / perchFloor / #820's carry guard is the real work;
  - estimate 1–2 days.
- TODO:
  - gates on d7b83c6d (running), then open the PR with a `/spawn` on a leaning platform;
  - after #820 merges, re-run standingCars on seed 6 and record the counts;
  - close #807 when slice 2 lands;
  - remove worktrees main-probe-832 and colliders-match-meshes.

### Slice 2 PR #840 (draft) — red on check:solids-park clause 13, root-caused (4 Dec)
- Gates on 0692b239: test:procgen 0 (58 files, 2298 tests), build 0, check 1.
  - The first check run failed on check:flat-primitives (`new Vector3(0, 1, 0)` in the standingCars control); 0692b239 marks it flat-ok.
- Failing clause, clause 13: "walking into it standing at Bluebell Halt". On seed 5, carriage 106.9 m, she ends the walk 0.08 m inside the tub, 0.55 m under its rim.
  - Inherited from #807: #807's head failed identically in CI on 2 Dec.
- Cause: `NpcSystem.separateFromPlayer` → `Player.nudge` resolves with no step ceiling and her drawn height. The tub she is half-way up reads as a wall, and she is thrown out by the whole overlap (0.19–0.37 m) every 5–8 frames.
- #826's `walkStepping` / `resolveMove` (a shove meets the world as her walk did) is the fix. A minimal version in scratch worktree `s2-scratch-832` turned both stations green.
- How it was traced: in `s2-scratch-832` (scratch only, never pushed), with `TRACE_WALK=1 SOLIDS_SKIP_CENSUS=1 node … scripts/check-solids.mts --part=park`. It takes 31 s.
- Asked the coordinator: merge #826 first, then rebase #840 (recommended), or port the hunk.
- Before shots: live site 893e23ca, seed 6 Bluebell Halt, in scratchpad `shots-840/`.
  - From the live camera the feet-vs-boards gap is hard to read.
  - Live refuses `/spawn` at the uphill edge (put-down moves her 0.75 m).
- #621 re-port engineer (a44eb8b09ba030c5d): agreed design.
  - The airborne vertical work runs before the walk resolve; one resolve carries walk plus lift with deltaY equal to the rise.
  - `resolvedFeet` is the post-resolve feet.
  - The ceiling takes its section at the pre-rise feet.
  - Unit-world proof: radial falls beside a 26° box, never wedged or perched; the lag variant goes red.

### Slice 2 after #826 (4 Dec, evening)
- Rebased onto main 6c92ac0d (#826 merged, arcade #792 on main). Head 5d68c885, then 76ead6d0 (comment fix: the bench is placed by `solidInFrame` and stands plumb; it is not `addDrawn`).
- Gates on 5d68c885: test:procgen 0 (60 files, 2321 tests), build 0, check: shards 1, 2, 4–17 exit 0. Two reds, both owned by #841:
  - shard 3: #820's bridge wedge, seed 5, `/spawn?seed=5&pos=23.6,-3.44,-31.7` (main has it too; #841 exempts it);
  - shard 18: collider-fit baseline stale after the arcade re-solved the parks (#841 re-takes it).
- CI run 47390435064 on 5d68c885 was cancelled at 18:59 (all Parks jobs at once, so a run-level cancel, not a timeout), so no preview. 76ead6d0's run should give it.
- When #841 merges:
  - merge main in with `-c rerere.enabled=false`;
  - delete the four station exemptions in `scripts/check-solids.mts` `KNOWN_FAILURES`: `stationBenchMarch`, `stationCanopy`, `stationBenchStepUp`, `stationBenchStepUpHigh`. Leave #820's bridge-wedge exemption;
  - re-take the collider-fit baseline on the combined parks (prove a loose entry fails first);
  - run all three gates, push, fill the PR body's GATES and PREVIEW, mark ready, send the coordinator the sha and preview.
- Parks moved with the arcade. Station middles now: seed 6 Bluebell Halt (41.1, 22.1) leans 12.2°; seed 5 Bluebell Halt (24.5, -80.1) leans 22.4°, the steepest.
- Seed 5 Bluebell Halt, walk surface from -16 (main 6c92ac0d → slice 2):
  - middle (24.5, -80.1): -16.366 → -16.326
  - downhill side (24.59, -81.00): -16.366 → -16.691 (main floats her 0.33 m)
  - uphill side (24.41, -79.20): -16.333 → -15.960 (main sinks her 0.37 m); `/spawn` there is refused on both builds (bench end, moved 0.75 m)
  - along ±2.8 m: -16.366 → -16.105 / -16.547
- Shots in scratchpad `shots-840/`: `before-down-*` / `after-down-*` (seed 5, 24.59,-16.66,-81.00, facing 84), `after-bench-*`, `after-t10-*` (seed 6 old spots, now off the platform). The 0.3 m gap is hard to read from the chase camera.
- Slice 3 additions from the coordinator:
  - give the library's full-height plinth-edge pieces an explicit `library plinth edge` kind. `src/world/library/shell.ts` labels by `edge = height !== plan.height`, so #792 mislabelled them `library walls` (`placeOne|library walls` 1.26 → 1.43, worst on seed 5 at (47.1, -28.3)). Re-take that pair.

### STOPPED 4 Dec (Jim: all agents stopped for Keeb-Kerb). Exactly where things stand
**#840 (slice 2), branch `fix/drawn-walk-surfaces-832`, head = this commit.** Draft PR.
- 6ee9ec33: merged main 8ba10e08 (#841) with rerere off. The only conflict was `collider-fit-baseline.mts`; I took main's version, then re-took it (e3cd021a). `check-solids.mts` auto-merged; its train-hold, `takenSince` and shove hunks were checked by hand.
- cc5962aa deleted the four station exemptions and their use sites. The clauses are back to their pre-#841 shape. #820's `bridgeWedge` stays.
  - Proof they were unused, on 6ee9ec33 with the entries still in:
    - `check:solids` (core) exit 1, its only red: "known failure stationBenchMarch did not happen".
    - `check:solids-park` exit 1, its only reds: stationCanopy, stationBenchStepUp and stationBenchStepUpHigh "did not happen".
    - bridgeWedge still happens and is exempt.
  - Logs are in scratchpad `s2-gates4/solids-{core,park}-unused.log`.
- e3cd021a re-took the collider-fit baseline.
  - The loose proof: main's baseline on cc5962aa gave exit 1 with 7 BASELINE LOOSE entries, all station or carriage keys (numbers in the commit message).
  - The re-take differs from main's in only those 7 keys, plus one comment: `place|fairy light pole` is still 0.80, but its median is over 57 poles where main has 60.
  - Main re-takes its own baseline byte for byte at 8ba10e08, so the 57 comes from this branch, not from noise: 3 poles' side shift became null (unmeasured).
- **NOT YET RUN on this head:** `pnpm run check`, `pnpm run test:procgen`, `pnpm run build`. Expect green: the only reds before were shard 3 (the exemptions, now done) and shard 18 (the baseline, now done). Run all three, checking exit codes, before anything else.
- **Next steps for #840, in order:**
  1. Find the 3 fairy light poles. Run `scripts/measure-collider-fit.mts` with `LGP_SEED=s OUT=…json` for seeds 0–15 on main 8ba10e08 (worktree `main-probe-832` is detached there) and on this branch. Diff the fairy light poles whose `side.shift` is null on one build and not the other.
     - Likely cause: the probes sample the ground with `sample()` at the pole's perimeter, and a pole by a station deck or the train now reads the drawn deck rather than a level plate. Run it with `xargs -P 4 -n 1` through a wrapper script; a `sh -c` one-liner hit "command line too long".
     - If that is the cause, say so in the PR body: a coverage note for 3 poles, value unchanged.
  2. Run the gates (above). Push. CI's PR preview needs only the Parks jobs.
     - The run on 5d68c885 was cancelled at 18:59: every Parks job at once, so a run-level cancel, not a timeout.
  3. Take the preview URL from the PR's "Deploy PR preview" comment and load it.
     - Candidate link: `/spawn?seed=5&pos=24.59,-16.66,-81.00&facing=84`, the downhill side of Bluebell Halt, the steepest platform at 22.4°. Main floats her 0.33 m over the drawn boards there; slice 2 puts her feet on them.
     - The uphill side `/spawn` (24.41,-15.93,-79.20) is refused on both builds (bench end).
     - The gap is hard to read from the chase camera; shots are in scratchpad `shots-840/before-down-*` and `after-down-*`.
  4. Fill the PR body's GATES and PREVIEW sections (draft in scratchpad `pr-slice2-body.md`). Mark the PR ready. Send the coordinator the sha and the preview, with its sentence.
- After #820 merges: re-run standingCars on seed 6 and record the counts here.

**Slice 3: ON HOLD until #842 (the #621 re-port: falls along the planet's local up) lands.** Then:
- put the train's car pieces back on `addMovingDrawn` / `moveDrawn` (kept, with their unit tests);
- make `everyStandingCarIsWalkedAbout` a failure;
- kinds worst first;
- the library's full-height plinth-edge pieces get an explicit `library plinth edge` kind, then re-take that pair. `shell.ts` labels them by `edge = height !== plan.height`, so #792 mislabelled them `library walls` (`placeOne|library walls` 1.26 → 1.43, worst on seed 5 at (47.1, -28.3));
- a canopy head probe;
- the hotel stair treads;
- an ARCHITECTURE-DECISIONS entry;
- the all-seeds invariant.

**Housekeeping:**
- No dev servers, browsers or background jobs of mine are running.
- Scratch worktrees still to remove: `s2-scratch-832` (detached, clean), `main-probe-832` (detached at 8ba10e08, needed for step 1), `colliders-match-meshes` (slice 1, merged), `station-platform` (old).
- Scratch scripts live in the scratchpad only. Never commit them.

### Resumed 5 Dec: merged main db6a2536 (8121a87f); the three fairy light poles explained
- **The three poles that lost their measurement** are all on seed 4: (-35.07, 29.78), (-28.90, 50.11) and (-40.71, 29.71).
  - The first two stand 0.3–0.5 m from a station canopy post. Their probes met only the station's own mesh (`train-station-0` / `train-station-1`).
  - The third stands 1.0 m from the standing train. Its probes met only carriage 1's tub.
  - Slice 2 makes the deck and the carriage floor the drawn plates, so the ground under their probes moves (0.06 m and 0.44 m at the two station poles; the station ones' recorded height went 4.78 → 4.84 and 4.14 → 4.58). The fit over those foreign faces no longer converges, so `shift` is null.
  - Main read them as 0.49, 0.32 and 0.45 m. That is the distance to the station or carriage, not to the pole.
- **Why that is possible: the collider-fit soup cannot see any fairy light pole.**
  - `DRAWN_IGNORE` in `scripts/lib/drawnTops.mts` contains `fairy-`, and every pole is named `fairy-pole-N` (`FairyLights.ts:369`) under the group `fairy-lights`. So every pole mesh is dropped from the triangle soup.
  - On main, 1592 of the 1652 poles get no side fit at all. The other 60 are each fitted to a neighbour: bushes, the library's skirt steps, the rail fence, stone walls, the station, a carriage tub.
  - So all four baseline entries for the kind are readings of neighbours, never of a pole: `place|fairy light pole` 0.80, `placeOne` 1.26, `side` 0.52, `top` 0.36. This is on main and predates slice 2.
  - **Slice 3 item:** let the soup see the poles (keep `fairy-string-*` and the bulbs ignored), re-take the four entries, and make the coverage line count kinds whose own mesh is never met.

### Review round 1 on #840 (5 Dec): one blocker, three nits, all addressed
- **Blocker: the refused-drop rule had no check CI could fail.**
  - Fixed by `test/collision/refusedDrop.test.ts` (bfe35917), which sits in procgen shard 6 (4282c093). The scene is a deck at 0.5, a carriage rim at 0.8 and a 0.2 m gap down to the ballast.
  - Red with the rule removed (1 failed). Red with `refusesStepDown` never refusing (2 failed).
- `refusedDropTally` in standing.ts counts each refusal (13d6e289).
  - check:solids' walk-in line now says how many gaps it met, and on stderr when it met none.
  - Seed 7: Sunny Side 137, Bluebell Halt 0.
  - Seed 5, the park CI builds: 0 at both stations, and the note fires.
- **Nits:**
  - `placeDrawn` names its real caller (75768b64), with a unit case that is red on the old labelling;
  - the station invariant counts seatless places instead of folding Infinity to 0 (cf9614f9);
  - the PR body now lists the `check:solids` changes carried over from #807.
- Merged main 5bbe78e5 (#829), commit 5932997b. #829 brought `check:seed-coverage`'s shard rule: every test file must be in `test/procgenShards.ts`.
- **Gates:**
  - on 5932997b: test:procgen 0 (62 files, 2337 tests), build 0;
  - on 4282c093: check 0.
