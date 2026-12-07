# Handoff: seed 11 station walk-in (#867)

Branch `fix/station-walkin-all-seeds`, worktree `.claude/worktrees/walkin-seed11`. Off main 4be0c05d.

## The problem

`check:solids` clause 13's walk-in at seed 11's Bluebell Halt, carriage 1: she ends the walk 0.46 m inside the carriage. CI builds seed 5 only, so nothing went red. Issue #867.

## Root cause (traced frame by frame)

It is none of the three suspects (walk surfaces, the refused drop, or plumb car pieces).
- The rim is 0.567–0.588 m over her feet, inside the 0.59 m reach, so `walkingOntoStep` calls it a step and `resolve` lets her body in.
- Jasper, riding in carriage 1, is a rider body (`ParkTrain.riderBodies`, r 0.5). He holds her middle at 1.120 m, the two radii, 0.16 m short of the rim. So she is never stood on the rim, and never bumped off it either.
- The refused-drop count there was 0: there is no gap at that spot.

#840 exposed it by walking in at both stations; before #840 only the first stop (Sunny Side) was asked.

## Fix

`standing.ts` gains `roomOnStep`, the lateral twin of the headroom rule. A step whose top leaves her no room where she gets up is a side.
- Her body at the first point of the top, feet on the top, is checked with `wedgeDepth`.
- If wedged, she is pushed as `settlesWedged` would push her, and must still be over the same top.
- `crowdedStepTally` counts these refusals; check:solids' walk-in line reports it.

Unit tests are in `test/collision/refusedDrop.test.ts`:
- proved red with the rule off (2 fail);
- the push control proved red without the push (1 fails).

## Round 2: room asked at the top's edge (stability)

The first version asked for room at whichever lookahead sample first fell over the top, 0–9 cm in depending on where her frame ended. On seed 11's wooden garden walls (a post on the wall top, 0.19 m off her line), that flickered between room and no room.

The rule now bisects to the edge on her line and asks 2 cm in (`EDGE_BISECTIONS`, `EDGE_IN`). There is a unit test for "the same answer from wherever on her walk in it is asked", proved red with the old probe.

Clause 9's "every face got one answer on every frame clock" still went red on 5 seed-11 faces ("no room / step"). The cause is not the rule:
- On impact she overshoots 0.115 m into the wall.
- `resolveAmong` pushes circles before walls, so the wall post (r 0.21, inside the wall's 0.22 half-width) kicks her +x by 0.02 m.
- That push is read back as 1.2 m/s of sideways velocity, so she slides along the face.
- At 30 fps on a sprint the slide reaches room, and she steps up 0.6 m along.

On main this face was "no room" on every clock, because she was let into the wall and held by the post: the #867 disease.

The all-seeds sweep with the fix is in scratchpad `walkin/fix2-all/`.

## Round 3: the room rule walks on along her line (what landed)

With the room rule's single push, clause 9's "every face got one answer on every frame clock" went red on 15 of 16 seeds, seed 5 (CI) included. The cause: a garden wall whose post stands 0.19 m off her line.
- At the edge, the push out of the post takes her back off the wall, so it was "no room" and the wall became a side.
- Her frame then overshoots 0.115 m into the face. `resolve` pushes the post first (circles before walls), which kicks her 2 cm along the face. Read back as 1.2 m/s, that makes her slide.
- On some frame clocks she slid to room and climbed.

Two resolve-side cures were tried and backed out (7a83a1ab):
- `deepestPush`, ungated (9ea3c104), moved her 0.5 m into riders: riders-are-solid went red on six seeds.
- `freeingPush`, gated (bcabae8b), moved the crowd and so the whole table: seed 2's Bluebell walk-in and seed 12's riders went red by crowd luck. It also left seeds 9 and 10 unsteady, where a wall top level with her feet is 'cleared' and so no freeing push fires.

What landed is the room rule walking on. After the push, she walks 30 strides of 0.05 m along her line, pushed after each stride. If her middle is ever over the top with her in nothing, there is room. At those garden walls, the post pushes her along its face and she gets up beside it, which is main's answer. A child dead ahead pushes her straight back every stride.

Unit tests in `refusedDrop.test.ts`:
- post 0.19 m off her line: a step;
- control, post dead ahead with its foot clear of the edge: refused.
Proved red with `ROOM_STRIDES = 1`, which is the old one-check rule: exactly the post-beside test fails. A post whose footprint covers the edge is the headroom rule's case: the edge is found beyond the post.

The 16-seed sweep of 9fd637e1 still had 6 unsteady faces, on seeds 0, 1, 4, 8 and 13. They are L-corners where the wall's top follows the ground: on seed 0 at (74.7, 0.1), the top where she gets up beside the post is 0.24 m lower than at the post. The walk did find her over the top, but the test asked for a top level with the edge (within `STEP_DOWN_ASKED`). Now any step top under her middle counts. Unit test: two-level top; it is red with the level-only check (the sloped test, exactly).

Then seed 4's (63.9, -11.0) climbs instead. The walk's resolve had no step ceiling, so the climbing top was a side and pushed her 0.45 m back. The walk now resolves with `solidStepCeiling` from her feet, as `wedgeDepth` does. Unit test: a sloped wall climbing 0.3 m/m; red without the ceiling. Seed 4's face is now "on" on every clock, 0 refusals.

Probe seeds 5, 9, 10 and 11 with the level-only version: clause 9 counts identical to main. Seed 11's walk-in is green (room refusals 137 at Bluebell). Seed 11's riders is still red: that is #868, unchanged. Seed 10's slot drop and seed 5's census artefact are as on main.

## The invariant (test/procgen)

`everyStationWalkInEndsOutsideTheTrain` walks five points along each carriage at both stations, with the train empty and with every seat full. On main's seed 11 it first also failed on empty-train walks that were not #867:
- At carriage 1, -0.5 m, she stepped up a rim 0.599–0.614 m over her middle's feet. The drawn deck climbs to the line, and `walkingOntoStep` measures the step from the ground at her front. She then crossed the empty carriage and dropped off its far side.
- At carriage 2, she was let in 0.04 m for one frame at a rim 0.593 m over her feet.

Both are identical on main and the branch. So the on-the-way depth now counts only on frames her walk was not a step up (`SimPlayer.walkStepping`, a copy of `Player.walkStepping`, added for this), and the walk ends once she stands up on the train. A rim called a step that leaves her inside it (#867) is caught by where she ends.

Proofs:
- Red on main's seed 11 (worktree main-probe-867, the invariant files copied in): exactly #867's two cases, "carriage 1, 0.0 m along it, a child in every seat: walked from (55.46, -23.89), she ends 0.46 m inside a piece 0.59 m over her feet, not up on it, at (56.49, -8.14, -22.63)", plus -0.5 m.
- Green on the branch's seed 11: 122/122.

## Carriage ends: sides measured from where she steps from

The first full `test:procgen` failed the invariant on seeds 3, 4, 5 and 10, at Bluebell Halt carriage ends (±0.5–1.0 m along), empty and full alike. She ended 0.17–0.36 m inside a piece 0.53–0.63 m over her feet, not up on it. The trace (seed 5, carriage 2, +1.0 m):
- a shelf a step up (0.55 m), too shallow for her, stands in front of the carriage end (0.80 m);
- `stepping` is true every frame, and she shuttles, then settles 0.36 m in.

The room rule measured sides from the top she gets onto, and from the shelf's top the end is only a second step, so it found room. The fix measures sides as the step up meets them: `solidStepCeiling` from `from` (the carried reference, `carry(edge)`), for the wedge test, the push and the walk alike.

Unit tests: a shallow shelf in front of a block, refused; control, a deep shelf, a step. Red when sides are measured from the top: the shallow-shelf test, exactly.

`test:procgen`: 64/64 files, 2372/2372 tests.

## Round 4: the reference carried with her (seed 8)

The 16-seed sweep on d641b69b put one new failure on clause 9, seed 8 only: wooden garden wall at (48.8, -59.9), "step / no room" (10 of 12 walks got up, 2 never did). Clause 9 was identical to main before d641b69b.

Cause: `roomOnStep` took `from` as one number, `carry(edge)`, and asked it in every column the push and walk moved her to. 77 m out the garden's level surface rises 0.37 m per metre towards the middle. The post (0.23 m off her line) pushed her 0.64 m back and 0.4 m along, 0.6 m towards the middle. There, an uncarried reference read the wall's top as more than a step up. The walk held her at (48.41, -59.09) on every stride: NOROOM on all 214 calls in the 120 fps walk.

Fix (e7b9a668): `from` is the `carry` sampler itself, so the ceiling is `solidStepCeiling(collision, px, pz, from(px, pz))`. Her feet are carried too (`carryFrom(edge, top)`), set after every move.

Unit test: the posted scene moved to z = 77, laid on the planet, a 0.5 m wall, the push towards the middle. A step. Red when the reference is not carried: `1 failed | 16 passed`. Carrying the feet alone is not exercised by it (green either way); it is kept for faithfulness to `Player`.

## Round 5: walked clear counts as room (seed 5, CI)

`pnpm run check` on e7b9a668 (rebased 4b79a537) went red on CI's seed 5, clause 11: "1 shuttled her — bridge parapet in the park from (21.3, -44.2): 8 swings in her last 0.75 s". Clause 11 lives in the census, so the `SOLIDS_SKIP_CENSUS` sweeps never ran it. d641b69b's check was green.

Trace (scratch probe `scripts/zz-push-probe.mts` in the `walkin-proof` worktree, never committed):
- The parapet's top falls away along its face (-z). The push at the edge took her along it to where the top is below her carried feet, so `stepUpAt` = -Infinity at every stride, and she walked round its low end. NOROOM.
- She was held at the face and drifted +z. At z -44.03 the push found room over a kerb 0.2 m lower, so stepping started. 5 frames later the refused-drop rule fired, the step became a side again, and resolve threw her 0.3 m back out. Repeat.
- On main, and uncarried, room was found at f8: she stepped, slid -z along the face and round the end, then walked off across the bridge.

Fix (aa9f8f64): at any stride, room also counts if she is `clear()`, that is nothing over `from` holds her body, the step included (`deepestSolidOverlap` with no step ceiling, feet at `from`). The push now matches main frame for frame.

Unit test: the falling top with a post. Red without `clear()` (`1 failed | 17 passed`).

Note: with `clear()`, the planet test passes uncarried too (pushed to the wall's face is clear). The carry stays because it is how Player measures, and the standing.ts doc says no test tells the two apart.

## Round 6: clear is asked a stride ahead (seed 3)

On aa9f8f64, `pnpm run check` and build were green, but `test:procgen` failed the walk-in invariant on seed 3. At Bluebell Halt carriage 2 and carriage 3, 1.0 m along, empty and full, she ended 0.17–0.22 m inside the carriage.

Trace (TRACE_CLEAR in the walkin-proof worktree): `clear()` returned true at stride 0, right after the settle. The settle pushed her 0.64 m straight back along her line, which left her touching the shelf's face and in nothing, so it counted as clear.

Fix (0a0d2818): `clear()` probes one `ROOM_STRIDE` further along her line, with a threshold of `CLEAR_TOUCH` = 0.01 m.
- Seed 5's parapet push still matches main frame for frame.
- The walk-in invariant passes on all 16 seeds (16 passed).

Unit test: a 4 cm lip in front of a block, asked at 64 samples so the lip is seen. It goes red when clear is asked where she stands ("expected true to be false"). Without `clear()` at all, the falling-top test is still red (`1 failed | 18 passed`).

## Not this fix (filed)

- #868: seed 11 riders-are-solid, an in-air shuttle beside the rider, 0.048 m in. Red on main too.
- #741 comment: seed 1 crowd child, seed 10 slot drop, seed 14 hop-over. All red on main off CI.

## Merged with #842 (main 0ef33c53)

PR #879 is open. #842 landed first. The merge (f42c5b09, `-c rerere.enabled=false`) resolved `standing.ts` by hand:
- main's three-way `stepBeyondRefusedDrop` ('clear' | 'refused' | 'drop'), `LEDGE_FOLLOWS`, the carried `probe.y` and `bodyAt = carryFrom` are all kept;
- the only lines of main's that went are its inline step-up loop body, which `stepUpAt` replaces;
- `roomOnStep` itself was not touched by the resolution;
- `refusedDrop.test.ts` keeps both describe blocks.

#842's filed seeds, check:solids `--part=park` with `SOLIDS_SKIP_CENSUS`, merged branch against main 0ef33c53 (scratchpad `walkin/fix12-all/` and `walkin/main2-all/`):
- #878 (seed 15, Sunny Side walk-in, 0.59 m inside): red on main, green on the branch. `roomOnStep` cures it ("a rim with no room for her on it 137 time(s)"). It is the only pattern difference on seed 15.
- #876 (seed 6, riders): identical on both, so not changed.
- #877 (seed 8, carriage 3): identical on both, so not changed.
- Seed 15 riders-are-solid (Rumi at Bluebell Halt, put down "out after 0.45 s (the least way out takes 0.25 s)") is red on both, and not among the filed issues.

## Still to do

- CI green on the merge, then hand the sha and preview link to the coordinator.
