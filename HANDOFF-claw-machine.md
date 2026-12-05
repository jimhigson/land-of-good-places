# HANDOFF — Claw machine in the arcade (#825, part of #791)

Branch `feat/claw-machine-825` (off `feat/arcade-791`, PR #792 merges first), worktree
`.claude/worktrees/claw-machine-825`. Engineer (Opus). Overseer = "main".
Dev server port **5951 --strictPort**, kill by PID. Headless playwright-core only.
Scratch: `scratchpad/claw-machine/`. Heavy jobs under `nice -n 15`, one at a time.

## People
- 3D Artist aa635d6f41e720ef5, branch `art/claw-machine`. Leaf `src/world/arcade/clawMachineDimensions.ts`
  merged here (3d884d50). Node names FINAL (see their message, copied below). Glb to come:
  `src/art/assets/clawMachine.glb` -> `clawMachineGlb.ts`, styles `src/art/models/clawMachineStyles.ts`.
  Asked them (2 Dec) to drop CLAW_MACHINE_STAND_Z/FACING: the stand spot is layout.ts's (one owner).
- Arcade engineer ae3f4be863d0d5a6c (#792): OK'd placement + editing layout/room/Arcade.ts.
- Pet engineer af0661e19cb0ba6c6 (#801): their `arcadeFloorKeepOuts()` reads `arcadeStandSpots()`;
  they avoid the room CollisionWorld, so my collider is a keep-out for the pet with no change there.

## Decisions
- Machine at room-local (3.6, 0), glass facing +Z (facing 0); footprint 1.6 x 1.6, top 2.8.
  Stand spot (3.6, 1.72) facing 180 = half-depth 0.8 + ARCADE_CABINET_STAND_OUT 0.92 (the room's rule).
  Keeps x=0 walk (arrival -> Keeb-Kerb) clear by > 2 m.
- Collider: one filled box (addBox, kind 'arcade claw machine') to the top 2.8.
- She is held with `Player.beginRide` (KeychainShop precedent): holder 'the claw machine',
  companion 'not a ride', ridePosture 'walking' at scripted speed 0. endRide at the stand spot.
- Camera: the ExhibitCamera director (the game's one composed close-up shot), wrapped like
  `library/storyCamera.ts`; glass panes are `seeThrough`; claim folded into Game.tick's focusClaim.
- Controls: stick/WASD/arrows move the claw screen-relative (`core/screenBasis.ts`); Space/Enter/E
  or the big on-screen "Drop!" button drops. Touch: press/drag on the screen points the claw at
  the spot under the finger (ray onto the prize plane, clamped to the play volume).
- Odds: one constant `CLAW_WIN_CHANCE`; a near-miss can only follow a win (never two misses in a row).
  The claw always grabs the nearest capsule within reach (generous).
- Prize: toy capsule; what's inside is `clawPrize()` (one small function). Grants NOTHING to the save
  until the Overseer says what the prize is.

## Milestones
1. [x] layout.ts region + stand spot; room.ts collider; placeholder model with the artist's node names
2. [x] clawGame.ts pure sim + unit tests (odds, states)
3. [x] in-world system: zone (rainbow highlight), ride hold, input, animation, reveal, camera
4. [x] /claw-machine deep link
5. [x] arcadeRoom.test.ts: reachability (control first) + outside probes at the machine
   (control: collider removed -> 225 cells flooded inside; red: collider 0.1x0.1 -> 48 cells, 32/32 probes inside)
6. [x] draft PR #829 (base feat/arcade-791); early preview sent to main 3 Dec (loaded + played headless first)
7. [~] `check:claw-machine-browser` (scripts/check-claw-machine-browser.mts), in shard 12 as
   `check:served-claw-machine`; GREEN locally. Caught Esc pausing the park (fixed: Game excludes
   arcade.clawPlaying from the pause toggle; claw reads menu||cancel). Mutations A-D running
   (scratchpad mutations.sh: camera never home / steer flipped / never wins / no finger aim).
8. [ ] screenshots desktop + 390x844 on qa-screenshots claw-machine/
9. [x] swap in the artist's glb (clawMachineAssets.ts rewritten; arcadeRoomAssets exports canvasOf/words/star/finish)
10. [ ] check / test:procgen / build green

## Findings
- **The shot (2 Dec)**: she is 2.98 m with her party hat, as tall as the machine, an arm's length
  from it. From every eye that sees into the case her body box is >= 33% of the frame (420 eyes
  measured, `.cache/claw/shots.mts`), so the exhibits' HER_SHARE 22% can never pass; the solver fell
  back to an eye BEHIND the machine looking at her face. Fix: two optional ShotRules in
  exhibitCamera.ts, off for everything else: `herShare` (claw: 0.5) and `ideal.side` ('left': the
  prize door + reveal are on her left, her head hid them from her right shoulder). Subjects are bare
  marker Object3Ds in the pit (claw rest = star, play-area corners at claw and capsule height =
  crowd), not the glass panes (side panes' middles hid behind corner posts). Solved eye on seed 5:
  swing -60, back 2.4, height 2.8, zoom 5.5 (desktop) / 5.31 (390x844).
- Steering measured screen-relative in the browser: → screen dx +0.10, ↑ screen dy +0.04 (`.cache/claw/steer.mts`).
- Artist's glb merged (5348071b). Their notes: prongs are FLAT nodes (keep at claw.pos + (prongRest -
  clawRest)), close with rotation.set(close, yaw, 0, 'YXZ'); lid hinge at back, open = negative X to
  -CLAW_CAPSULE_LID_OPEN; door flap negative X to -CLAW_DOOR_OPEN; drop button scale Y ~0.6;
  glass depthWrite false, no outline; LOWEST_Y 1.331, PRONG_CLOSED 0.53, PRONG_GRIP 0.19.
  Their manifest entry renumbered #46 -> #47 in my merge (Keeb-Kerb took #46).

## Preview URLs
- ef37d72: https://pr-829-ef37d72-land-of-good-places.blockstack.workers.dev/claw-machine (played a round headless: won, home, no page errors)
- Screenshots: qa-screenshots branch, claw-machine/*.png (a8babcc3)

## Mutations of check:claw-machine-browser (scratchpad mutations.sh)
- A camera.release() removed: RED (camera stays hold, she is never let go, zoom 5.5)
- B steering basis flipped: RED (all four keys move the claw the wrong way on screen)
- D never wins (willSlip = true): RED (no win in 3 drops, no prize, camera never home)
- C finger aim disabled: first run RED (both taps left the claw at rest); second run timed out
  at boot (machine load ~45), so re-run it
- Esc: a real bug the check caught on its first run (Esc paused the park instead); fixed

## STOPPED 3 Dec ~09:30 (Jim halted all agents). State at cbcf6bee

Done since fe9ed545, all pushed:
- 27004195: test/arcade/clawGame.test.ts added to procgen shard 6. This was
  every procgen shard's startup error.
- e8945926: no ink on the joystick shaft or the drop button, as on the cabinets.
- 429c0b9b: the grabbable capsules are instanced. The machine went from 74
  meshes to 34.
- 36681ff1: check:claw-machine-browser asserts she hides <5% of the case's
  on-screen box, and that the case fills >=75% (across on the phone, one way on
  desktop), at the close-up and the reveal.
  - Proved red on the old camera: desktop 52.4%, phone 52.2%, desktop fill 46%/64%.
- 0b639cd4: the camera stands square-on where her head was
  (CLAW_IDEAL swing 0, back 1.6, height 2.3) and she is hidden.
  - ShotRules.herHidden makes her no occluder and gives her no share of the frame.
  - ExhibitCamera.hidingHer times it: hidden from 60% of the way in until 40% of
    the way out.
  - ClawMachine.hideHer only shows what it hid.
  - The check also asserts that the eye stays above CLAW_GLASS_TOP_Y and looks
    down, and that she is drawn again once the camera is home.
  - Neither camera assertion has been run against the new camera yet.
- cbcf6bee: the Artist's art/claw-machine 51863474 is merged.
  - It adds the joystick-base node, deletes the hidden faces and halves the
    capsule weight to 448 tris.
  - The .cache/claw/coplanar.mts probe reports 0 pairs. tsc is green.

OPEN, in order:
1. **Camera framing is unverified.** Run the check (port 5951 is stopped; start
   your own) and look at desktop-2-close-up.png and phone-2-close-up.png:
   `CHECK_CLAW_MACHINE_URL=... CHECK_CLAW_MACHINE_SHOTS=<dir> pnpm run check:claw-machine-browser`
   - HIDE_HER_ALONG 0.6 may pop her visibly mid-flight. Judge it from frames
     taken during the 'in' phase.
   - If the solver picks an eye below 2.1 m, check the new eye assertion.
     EYE_HEIGHTS starts at 2.3.
   - Then send the screenshots to main.
2. **The deleted ceiling.** The case has no inner ceiling now, so the eye must
   stay above 2.1 m looking down. The check asserts this, but it has not run yet.
3. **render-budget (arcade).** It was 161 draws / 139k tris against a ceiling of
   103 / 69,278 on ef37d72f. The probe (.cache/claw/budget.mts) now gives the
   claw 34 meshes and 14 shadow casters, about 63k tris including the shadow
   pass, down from 116k.
   - Measure: `MEASURE=1 pnpm run check:served-render-budget`.
   - The coordinator says to instance or merge rather than raise the ceiling.
     The pile is already baked into the body.
   - The remaining cost is the body (12.4k) plus its outline (12.3k). Look at
     the glow meshes and at whether the outline of the static pile is needed.
4. **Coplanar on CI.** It should be green now. Confirm on the next run.
5. **CI shards 3, 4 and 11** carry the arcade base's own failures (cull-audit
   rail race/slide; a 2-clause failure in shard 3). They are identical on
   ff9ff98c and belong to the arcade engineer, not this PR.
6. **The prize.** clawPrize() is still the star placeholder and grants
   nothing. Wait for Jim.
7. Optional: re-run mutation C (finger aim) when the machine is less loaded.

The local unsharded test:procgen run cannot be used here: under a load of 40
every failure was a timeout. CI's sharded run is the honest one.

## RESUMED 4 Dec (coordinator's resume of af472619). State at 0427ea9a

Done, all pushed:
- f58c4f88: she and her pets **dissolve** rather than pop.
  - ModelFade (src/art/style/modelFade.ts) swaps in alphaHash clones for the
    fade only. ExhibitCamera.herShown is the amount: fading from 20% to 60% of
    the way in, and back over the same stretch home.
  - The parade's group fades with her (World.attachParade -> Arcade.attachCompanions).
  - Desktop flight frames were viewed: a dithered dissolve, not a pop.
- e5f7b0e0: **ShotRules.fill** and CAMERA_SHOT_ZOOM_MAX 10.
  - The case was 56% of the height at CAMERA_ZOOM_MAX 5.5. On 1280x800 it asks
    for 8.0-9.3. A nearer eye does not help.
  - IsoCamera.snapShotZoom applies the shot's zoom. The pinch keeps 5.5.
- 0427ea9a: **ShotRules.contain.drawn** holds points of something drawn to the
  lens, and the claw holds all 8 glass corners there.
  - With only the back-top corners held as label points, the phone cut the
    case's sides off (1.07).
  - The check now plays **loaded dice** (ClawMachine.dice): desktop slips the
    first drop and wins the second, the phone wins the first.
  - It waits for each round from that drop's own start. The old loop was flaky
    and counted 3 drops.
  - Proved red: removing `!this.lastSlipped` gives 9 failures (3 drops, 2 near misses).
- check:claw-machine-browser exits 0. Desktop zoom 8.70 fills 67%x88%. Phone
  zoom 5.48 fills 91% across, corners at 0.92. The eye is 2.8 m up, looking -0.35.

Later commits, all pushed:
- 653647b7: merged #792's head b3a4f4b5, which has merged main.
  - package.json was rebuilt by parsing: 249 keys = 244 + 5, every step on both
    sides kept.
- 9b6ee030: **draws went from 34 to 14.**
  - While still, ClawMachineModel.bakeRest() bakes the moving parts into one
    body and outline. It is built from the live nodes after the first sync, so
    the swap is exact.
  - The baked and live parts are declared shownAlone for check:coplanar: 0 pairs
    with the declaration, 1116 without it (the control).
  - The four glass panes are now one mesh.
- 488c1c86: **check:undrawn-still is green.**
  - Before: 2400 changes in 600 garden frames, from the capsules re-uploading
    every frame.
  - The fix writes a matrix only when it changes, compared at float32, and
    snaps the joystick's ease.
- eee2fe8e: check:flat-primitives is green (the corners of her local box are flat-ok).
- c93922b4: check:claw-machine-browser waits on the game for ROUND_TIMEOUT_MS
  instead of 4 s of wall clock.
  - On CI (SwiftShader) the prize took more than 4 s to open after the reveal
    on eee2fe8e: shard 12 said "prize never shown".
  - The local run exits 0.

CI on eee2fe8e is red in three places:
- Shard 10: the arcade tris. That is the decision above.
- Shard 3: check:exits hotel.suite. It is IDENTICAL on #792's own b3a4f4b5
  (run 47329148172), so it is #792's, not this PR's.
- Shard 12: fixed by c93922b4.

The preview was loaded and played on desktop and at 390x844 with no page errors:
https://pr-829-eee2fe8-land-of-good-places.blockstack.workers.dev/claw-machine

Screenshots are on the qa-screenshots branch under claw-machine/4-dec/.

**Render budget, the arcade at /arcade (1000x700, seed 5, M4 Pro):**
- Now 99 draws against a ceiling of 103, which is OK.
- 103,620 tris against a ceiling of 69,278: **OVER, and the coordinator must decide.**
- The room without the claw machine is 85 draws and 60,868 tris. That leaves the
  machine 8,410 tris.
- The machine is 42,752 tris (no shadow pass: the arcade's only shadow light is
  invisible):

  | part | tris |
  | --- | --- |
  | body (cabinet 3.2k + static pile 9.2k) | 12,428 |
  | outline | 12,334 |
  | 11 loose capsules (body + ink, 4 instanced) | 9,856 |
  | moving parts, baked (body 3,306 + outline 2,910) | 6,216 |
  | glows | 1,726 |
  | glass, shine and marquee | 192 |

- The cabinet with no capsules at all is about 14k, already over 8.4k. No real
  reduction that keeps the look fits. The options:
  - (a) Re-measure the arcade's ceiling with the machine in it.
  - (b) Lose ink on the pile and capsules (-14k) **and** have the Artist make the
    capsules low-poly. Even then it is over.
- **STOPPED on tris, as instructed.** Nothing has been degraded.

## 4 Dec, later: coordinator's three conditions (option (a), re-measure the ceiling). STOPPED on condition 1

Head c1758b14 (pushed): her dissolve's programs are warmed behind the cover into the arcade and its
clones are kept (was 29 ms M4 / 72 ms 4x at the fade); `check:claw-machine-browser` now counts programs
from Play to home, proved red with the warm off (87 -> 90 desktop, 120 -> 123 phone). The loose
capsules join the at-rest bake while all lie on their spots (`ClawGame.capsulesHome`).

Frame time, shipped build, `?perf=1` cpu (main thread incl. render calls), seed 5:
- arcade idle, 4x throttle: p50 3.8-4.4, p99 5.6-5.8 ms. Mid-round (after Play), 4x: p50 2.9-3.0, p99 4.7-5.2.
- garden control, phone 4x: 29.4 / 39.4 ms (doc's stand-in park: 31.0 / 43.0): the instrument is right.
- **FAIL: the first Play press of a visit is one frame of 161-176 ms (M4 Pro) / 612-624 ms (4x).**
  The second press is clean (<= 1.5 / 6.6 ms): the director remembers the eye.
  Cause (CDP profile, dev, 1x): the close-up's first solve. `approachClear` (10 samples x 6 rays a step)
  and `eyeTooClose` (6 rays a candidate) brute-force every triangle of the machine's baked body and its
  ink (~25k tris, one bounding volume each). eyeTooClose 136 ms incl, approachClear 127, intersectObjects 181.
  Plus 25 live-part geometries uploaded at first Play (bake hid them): a separate ~40 ms frame on dev.
  Proposed: (a) split big occluder meshes into spatial chunks when collecting occluders (same triangles,
  same answers); (b) then warm the claw shot on entering the room (`ExhibitCamera.warm`); upload the live
  parts' geometry behind the entry cover. Waiting for the coordinator's call.

Counts at check:render-budget's viewport (1000x700 DPR 1): arcade 95 draws / 103,620 tris; without the
claw 85 / 60,868. Claw parts: body (cabinet+pile) 12,428; body ink 12,334; glows 1,726 (3 draws);
marquee+glass+shine 192 (3); at-rest bake (moving parts + 11 capsules) 8,234 + ink 7,838 (2).
Capsule merge: -4 draws, 0 tris. A/B at room distance: 0.1% of the machine's pixels differ (ink edge order).
check-render-budget.mts NOT yet edited (condition 3 waits on condition 1).
Scratch: .cache/claw/{frametime,presscost,spike2,playcost,parts,restab,restcrop,links}.mts.

## 4 Dec, evening: coordinator approved (a)+(b)+(c) + guard. Head 8909e534 (pushed)

Done (commits 53dae561, c02d7050, 8909e534):
- (a) `occluderPieces.ts`: big hall meshes cut into 64-tri pieces (opt-in, `ExhibitCamera.prepare`).
  Exact by construction: `PieceProxy` culls by the WHOLE's bounds as three does (`WholeCull`), then its own
  padded ones. Needed: many reptile-house geometries have STALE bounding boxes (`.cache/claw/stalebounds.mts`:
  rc-case-plinth/rim, rr-snake-head, rn-mound...) and fresh piece bounds found 8 extra gecko-wall blockers.
  Proof: `.cache/claw/pieces-same.mts` 15/15 identical (control collapse: 2 differ; no whole-cull: geckoWall
  differs); `.cache/claw/exhibit-eyes.mts` identical to cbc98172 (worktree claw-base-cbc98172, detached).
  Repo search: nothing else indexes mesh triangles for rays. `withinReach`: per-piece world box within far.
- Fine stepping for `ShotRules.stepwise` (claw only): fan /10, after clearance, per sightline target, per
  approach sample. Play solve at 4x: 33 steps max 22 ms -> 206 steps max 2.3-2.9 ms, 47-50 ms total.
- (b) `ClawCamera.warm` on first inside frame (under the cover: perf frame 2, hold 'collect').
  Warm slices: 1x max 0.6/1.2 ms (cut/solve), 4x max 3.5/5.8. Uses director WARM_BUDGET_MS 2.
- (c) `drawLiveOnce`: live parts drawn unculled on the first draw, then bake alone.
- Prize glyph pre-painted in the constructor.
- `ModelFade.prime`: clones drawn once at full strength under the cover; `cloneMaterial` (plain clone
  toDataURL'd face canvases: 17 ms M4). The 'in' frame's render 7-9 ms at 4x is gone.
Dev frames, desktop: Play->home 1x max 5.8-6.0 ms, 0 over 8.33; 4x max ~17-19 (engine: see below).
Engine costs found (report, not ours): Player.endRide -> putDownSpot/OpenFloor 2.4-3.2 ms at 1x
(13.6 at 4x) at the round's end; ball pit warm-up (BallPit settle, budget 2 ms) runs 3-7.5 ms a frame
and one 28-29 ms frame at boot with or without our warm; Highlights shell build ~6-8 ms at boot.
NEXT: guard in check:claw-machine-browser (no frame Play->home over 3x8.33 = 25 ms, like nav-frame's 3x),
prove red with warm removed; prod re-measure; render-budget ceiling 103,620 no headroom; PR body; CI.
Guard (uncommitted until the runs finish, then committed): check:claw-machine-browser boots `?perf=1`,
watchFrames() at Play (forced GC first, perf ring copied every 1 s, game.tick + claw update/applyCamera
wrapped; Player.endRide timed apart as the engine's), framesHeld() at home:
- FRAME_LIMIT_MS = 3 x FRAME_BUDGET_MS = 25 ms on perf cpu minus the put-down; CLAW_SHARE_LIMIT_MS = 8.33.
- 1x green: frame worst 6.0-7.0, share 4.4-4.8, put-down 3.6-3.7. 1x warm removed: share 12.4-13.1 RED
  (3-4 over), frame 13.3-14.0 (not red at 1x). 4x warm removed: frame 57-67 RED, share 52-61 RED;
  4x green: frame 20.7-20.9 (put-down 15.5-15.7 inside it before it was taken off), share 5.3-7.9.
- CHECK_CLAW_MACHINE_THROTTLE knob added for the 4x proof.
Render budget: arcade entry draws 95 / tris 103,620, `triHeadroom: 1`, per-part table in the comment.

### Gate on ce5c0d8d (guard + ceiling pushed)
- CI run 47363219825: shard 3 red on `check:solids` clause 5, "station bench at (40.6, -44.4), 68° at
  0.05 m: 0.31 m into it". #792's own head 6dee7aa3 fails the SAME clause (run 47357986926, job
  145128825189); main 893e23ca is green, so it is #792's. `check:exits` passed in CI on this head.
- Local `pnpm run check` exit 1: stops at shard 3's `check:exits` hotel.suite "off the lattice" (#792's,
  fixed on #792 by 9c1a96a4). Shards are `&&`-chained, so local shards 4-17 did not run: CI is the evidence.
- #792 moved to 6dee7aa3 (13 commits, hotel suite + check:exits + check:map-indoors). No file touched by both
  sides. Merge it in once shards 10/12 report on ce5c0d8d, then CI on the combination.

### 4 Dec, late: CI on ce5c0d8d, then the press at 4x (commits b75b0ca3..e3391fd0)
- Merged #792's head 6dee7aa3 (b75b0ca3): no file on both sides; scripts identical; tsc, typecheck:test,
  check:served-map-indoors-rooms and check:served-claw-machine green on the combination.
- CI 47363219825 shard 12 RED: watchdog ran out (26m34s) two minutes into the claw check, on a slow runner
  (every map-indoors case ~45% slower than on cbc98172's run). 12 already carried map-indoors-rooms +
  tap-open-ground-1 (19m47s with the claw check on a normal runner). 98809820 moves
  check:served-claw-machine to shard 11 (4m49s-8m32s over 4 runs; claw adds 2m33s). Step set unchanged (111),
  check:chain-coverage ok, checks.yml note updated.
- The press at 4x was still solving: a remembered eye was re-checked only after the full 840-eye fan was built
  (isClearCircle + lens 2.5-4 ms/frame). 8595e732: remembered eye judged first, fan only if it fails.
  Proof `.cache/claw/exhibit-pref.mts` (15 exhibits x cold + 5 remembered eyes x plain/stepwise = 180 shots):
  shots identical; reports differ only in the 68 cases the remembered eye was taken; control (trust a failing
  remembered eye) changes 36 shots. check:exhibit-camera, check:reptile-house green.
- f3805180: stepwise press slice FINE_SOLVE_BUDGET_MS = WARM_BUDGET_MS (2 ms), claw only.
- Shipped build (vite preview :5953), seed 5, frames over 8.33 ms:
  - Play press 1x: 0 (worst 3.3-4.1 ms; was 161-176 ms at c1758b14).
  - Play press 4x: 0-2 per press, worst 10.6 desktop / 11.4 phone first press, 7.1 / 8.9 second (was 612-624).
  - Arcade idle 4x: 0 (p99 4.2 / 4.8, max 6.5 / 6.7). Mid-round 4x: 0 (p99 3.7 / 3.5, max 4.4 / 3.8).
  - Round end 4x: the engine's put-down (Player.endRide/putDownSpot) 13.6-15.7 ms, reported not fixed.
  - Remaining press frames at 4x (profile, .cache/claw/pressprof.mts): render 3.5-5.3 + one 2 ms solve slice +
    the frame's other updates; one engine frame ~+1.4 s (NPC syncTransform 2.9 + warmNavigation 1.6).
- Guard re-proved red at f3805180 with warmCamera removed: share 14.2 desktop / 15.5 phone (3 / 4 over) vs
  2.4 / 2.7 with it. Without warm the phone reveal fails too.

### 4 Dec, evening: coordinator's two items (flake, warmed press). Engine costs are #839: leave them
- **Item 2, the warmed press still solving: FIXED, 4b754b78.** The remembered eye WAS taken (tried 1), but the
  re-check of that one eye was 122 steps (6-7 ms at 1x, 23-34 ms at 4x, in 2 ms slices). Two causes:
  (1) the re-check itself, against an unchanged scene: `judgedReading` (exhibitCamera.ts) now records
  everything judging reads (occluders as collectOccluders collects them: matrix, geometry, versions,
  bounds, faces, instances; subjects; feet; rules; room; camera zoom/aspect/near), for stepwise + herHidden
  shots only (the claw). Same reading item for item, so the press takes the remembered shot with no solve.
  A solve is remembered as judged only if the reading at its end equals the one at its start.
  (2) the stick, its ball, the drop button and the chute flap were not in `cast()`: the warm-up saw them
  inside the ignored bake, a press saw them as walls. Now cast.
  Proof `.cache/claw/judged.mts`: press 1/3 = 0 steps, press 2 (judgement deleted) = 122 steps and the
  identical shot; controls (1% zoom, 1 mm nudge to the room shell) re-check. exhibit-pref.mts 180 shots
  unchanged; check:exhibit-camera, check:reptile-house, typecheck:test green.
  At 4x (.cache/claw/presshandler.mts, dev): press handler 4.3-4.5 ms first press (director 0.9-1.1),
  1.2-1.7 second; the machine's per-frame share at most 1.2 ms. Shipped build 4x, first press still has
  1-5 frames over 8.3 (9-12.7 ms): perf attribution says tick 7.1 + render 5.6 (three.js JS, 3 new
  geometries): the engine's (#839), not the claw's.
  Guard now also times the press handler (`start`, between frames) as its own share entry.
- **Item 1, the render-budget exit 1: my instrument, not load, not the check.** It ran at 15:17:41 against
  the 5951 dev server ~25 s after the mutation proof restored clawMachine.ts with no page open. Vite queues
  that `full-reload` for the next page to connect, so the run's page loaded twice and the check rightly
  refused it ("the page loaded 2 times"). Reproduced: edits from 20 s before to 5 s into a run, 7 of 7
  exit 1 in 3-8 s with no arcade row (the original's signature). Control 1/1 clean. A drain page
  (`.cache/claw/drain.mts`) after an edit takes the queued reload, and the next run is clean.
  Not reachable in CI: check:served-render-budget starts its own dev server and nothing edits sources.
  Runs logged to scratchpad/claw-machine/rb/: metal 20/20 exit 0 (load 6-37), swift (SwiftShader) and
  swift4x (+ CPU_THROTTLE=4) in progress. The arcade was 95 / 103,620 on every run.

### 4 Dec, night: state for a restart
- Head da6e5f49 pushed (03c17834 flat-ok fix for shard 1's check:flat-primitives; merges of 1205ca04, main
  1b411321 and main 6c92ac0d, rerere off, 111 steps = main's 110 + check:served-claw-machine). PR base is main.
- Coordinator cancelled CI 47401290404 on da6e5f49 to let #841 (main green again) through. ON THEIR WORD:
  fetch, merge main (rerere off, parse step sets), push, wait for CI, load the new preview's /claw-machine,
  send sha + preview. Main's own red until #841: shard 3 (station/bridge traps), shard 18 check:collider-fit.
- Render budget: Metal 20/20, SwiftShader 19/20, SwiftShader 4x 10/10; arcade 95 / 103,620 on all 50.
  swift-10 failed on the castle: dev-server websocket dropped (no server restart logged), not reproduced in
  36 armed boots (.cache/claw/wsclose.mts, control proved), not seen in 9 CI shard-10 logs. Reported, not fixed.
- Guard (check:claw-machine-browser) now times the press handler; green 1x/4x, red with warm-up removed and
  with a 20 ms press (numbers in its comment).

### 4 Dec, stopped by Jim's order (Keeb-Kerb feedback first). EXACTLY WHERE #829 STANDS
- Head = this commit, on top of a845434e "Merge main 8ba10e08 (#841, main green again)". Pushed. PR #829 base
  is main. Three-dot diff vs main: our 50 files only. Check chain parsed: 111 = main's 110 +
  check:served-claw-machine (shard 11).
- Local gates on the 8ba10e08 merge: check:collider-fit OK, check:solids OK, check:solids-park OK, tsc 0,
  typecheck:test 0, build 0, check:shard-1 0. test:procgen was killed mid-run by the stop: NOT run on this
  merge (it passed, 2294 tests, on da6e5f49, and #841 touched only check-solids.mts and the collider-fit
  baseline). The claw check passed on da6e5f49 (66 ok; machine's own worst 2.5 / 1.0 ms).
- CI: this push starts a fresh run; nobody has read it. No preview of today's work loaded yet: the newest
  loaded preview is the 61c54a8 build (/claw-machine boots at the machine, Play chip, no page errors).

### Next steps on restart
1. Read CI on the head. Expected green now main is (#841). If shard 1 fails, check:flat-primitives; if 18,
   check:collider-fit (our machine's collider is not in main's baseline, passed locally).
2. Run `pnpm run test:procgen` on the head (exit code checked) if CI's procgen gate has not already.
3. When green: take the newest "Deploy PR preview" comment URL on #829 (never construct it), load
   `<url>/claw-machine` yourself (`.cache/claw/preview.mts`, URL_=... SHOT=...), and send the coordinator
   the sha + that link.
4. Nothing else is open for #825: items 1 (render-budget exit 1: my own edit's queued vite reload) and 2
   (judged eye, 0 solve steps on a warmed press) are done and in the PR body. Reported, not fixed:
   swift-10's dev-server websocket drop on the castle (unreproduced in 36 armed boots); engine first-press
   costs at 4x (#839).
- No dev servers, background jobs or browsers of mine are running. The worktree claw-rb-61c54a8e is removed.
