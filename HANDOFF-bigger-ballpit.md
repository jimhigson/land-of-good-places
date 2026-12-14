# Handoff: bigger ball pit (#906)

Branch `feat/bigger-ballpit`, built on #895 (`feat/procgen-local-rules`, merge
it in whenever it moves; once #895 is on main, merge main). Do not push to
#895's branch. Worktree `.claude/worktrees/bigger-ballpit`.

## Done (committed)

- **Landing latch** (`SlideBody.flown`): once her middle passes the mouth she
  stays "out" until she gets off. Park 5 at 60 fps on #895: her nearest chute
  point came back to 98% in the balls, the ride took her for stuck, put her
  down mid-pit, balls flew 815 m.
- **No CCD on free bodies** (`Physics.addFreeBody`, default `ccd = false`).
  With the latch in, park 5 at 60 fps showed the real fault: Rapier's CCD
  substep re-solved a ball pinched between her and the floor and handed her
  2,267 N·s (110 m/s). Park 10 at 20/30 fps: 136 m/s. Without CCD the chute
  ride measures the same at 20/30/60/120 on all 16 parks.
- **Pit 8 m** (`ballPitSize.ts`, leaf module re-exported by `layout.ts`),
  `BALL_PIT_COUNT` 600 (lattice holds 637).
- **Plot sized from `BALL_PIT_REACH`** (`parkManifest.ts`): footprint reach+0.95,
  bounding reach+2.45, near castle reach+17.45..19.95 — pit grows away from the
  castle; mouth stays where it was relative to the castle.
- **`ManifestEntry.level`** + `terrain.ts lawnOffLevel`: layout candidates for
  the pit must have the lawn from wall foot to floor edge within
  [-(depth-0.03), +(kerb-0.02)] of the middle's level. At R=8 only ~44% of park
  sites pass (planet curve alone drops 0.16 m at 8.65 m).
- **`SLIDE_LANDING_RUN` = 13** (`slide/landing.ts`): max measured run from the
  mouth 11.16 m (park 2, 60 fps, 8 m pit on old sites), then 12.36 m on new
  park 4 (60 fps) — raised from 12 to 13 mid-solve (23:50). `pitPoses` offers
  mouths at R-1, R-1.5, R-2 (7, 6.5, 6) only if radius + R - PLAYER_RADIUS >= 13.
  Parks solved before the change with a mouth < 5.62 m out will be rejected by
  the final validate and need one more `build:parks`.
- Invariants: `theBallPitFloorStaysUnderTheLawn`, `theSlideMouthHasRoomToLand`,
  slide-finishes clause uses the pit's radius not a literal 6.
- Lab `scripts/physics/slide-ride.mts`: LANDING json, `run`, `--trace`.

## Findings

- One layer of 0.06 kg balls cannot brake a 21 kg child by momentum (0.2 kg/m²).
  What stops her is the padded floor (0.9, Max rule) once the light balls make
  way. Her 0.01 Min-rule grip makes her glide over balls; giving her grip
  (0.5) or heavier balls (0.2, 0.4 kg) made balls act as bearings — worse
  (6-14 m). Packed layer: no better.
- Low frame rates (20/30 fps) throw her out of the chute itself on several
  parks with or without CCD — pre-existing, out of scope, file an issue.

## Scratch tools

`/private/tmp/claude-501/s/721454580087/scratchpad/bp/`: `ride-all.sh <out>`
(32 rides, P=7 ~1.5 min), `table.mjs <dir>`. Dirs: `base` (#895 as was),
`latch-ccd0` (fix, 6 m pit), `r8-oldsites` (8 m pit, old parks).

- Low-fps chute throws filed as #907.
- On **main** itself park 5 at 60 fps lands normally (put down 2.6 m); the
  thrown/815 m landing is on #895's head (this branch's base). Parks 4 and 9
  on main: put down 11.0 and 8.9 m (reproduced).
- Invariant control on old parks with the 8 m pit (seeds 0, 10, 13): floor
  invariant red on 13 only (11 rays); mouth room red on 0 (10.97 m) and 13
  (9.33 m), green on 10 (12.76 m); paving red on all three. As predicted.

- 14 Dec 00:50: main build:parks has 12 seeds accepted (0 1 4 5 6 7 8 9 10 11
  13 14), 2 3 12 15 still restarting. Seed 6 was solved under the old 12 m
  rule (mouth 5.0 m, room 12.38 < 13): re-solving it alone in a side worktree
  `.claude/worktrees/bigger-ballpit-s6` (log `bp/build-parks-s6.log`); copy its
  `parks/6.json` + manifest line over when done, then remove that worktree.
- New parks ridden so far (`bp/early`): all land in the balls; park 9 at 120
  fps lies 90-98 deg on the chute's last stretch for 0.32 s (lab allows 0.25).
- Merged origin/main (#895 squashed as 17142b2df) at 5cff4cffb; three-dot diff
  shows only this branch's files.

- 14 Dec 01:15: 15 of 16 seeds re-solved and sitting UNCOMMITTED in this
  worktree's `parks/` (copies in scratchpad `bp/N-new.json`); seed 6 came from
  the side worktree (13 m rule), now removed. Only seed 15 still solving in
  the main run. All 15 ridden at 60 and 120 fps (`bp/early`): all land in the
  balls, none thrown.
- Park 2 at 120 fps ran 13.9 m from the mouth (furthest 6.59 m from the middle,
  limit 7.38): `SLIDE_LANDING_RUN` = 13 is below the longest run measured. Park
  2 has ~14.7 m of room, so it lands; a future park with exactly 13 m would
  not be guaranteed. Raising it to 14.5 needs mouths at R-0.5 and re-solving
  ~9 parks: report it, do not do it now. Fix the constant's doc.
- Tried to shorten the run by physics on parks 2 and 4 (env overrides in a
  throwaway worktree): ball spin damping 5; balls gripping her (Max rule) with
  and without spin damping 8 and grip 0.9; floor grip 1.5; ball grip 0.1.
  Gripping balls carry her 15-20 m (bearings); the rest change nothing
  material. Kept the physics as it is.
- Park 9 at 120 fps head first 0.32 s: trace shows her 0.55-0.66 m across and
  0.45 m up the chute's side wall over its last 3 %, turned sideways — chute
  bend on the new park, not the pit. Lab-only gate (not CI). File an issue.
- 14 Dec 02:45: seed 6 (13 m rule) copied in; side worktree removed. Seed 15
  solving alone: `LGP_SEEDS=15 LGP_RESTART_LANES=4 LGP_PARK_TIMEOUT_MS=5400000
  pnpm run build:parks` (log `bp/build-parks-s15.log`). A 6-lane run died on a
  solve hung past the 1800 s probe timeout (`bp/build-parks-s15-hung.log`).
  Do NOT edit `src/world/slide/landing.ts` (or anything in
  `node scripts/lib/park-source-hash.mjs --files`) until seed 15 is written:
  a moved source hash makes build:parks exit 1.
- check:slide-rider 0, check:pet-slide 0 on new park 5. check:exits went red
  on new park 5: the door walk's start was looked for from the gate's height,
  and the library there is 5 m lower, so the start inside its door landed in
  its roof. Fixed in the instrument (f8986d9e4), re-run exit 0. Same notes as
  #895's CI for old park 5 otherwise.
- Filed #908 (park 9 at 120 fps sideways on the last bend).
- Screenshots of a landing on new park 2: `bp/shots-2/seed2-01.png` (in the
  balls), `seed2-15.png` (stood in the pit after).
- 14 Dec 05:10: all 16 parks committed (56f358e7d). Draft PR #909 against
  main. Ride table after: `bp/after` (all in the balls; 9@120 head-first
  0.32 s is #908). PR body source `bp/pr-body.md`, table `bp/table.md`.
- test:procgen (all but 15) was red on scatterDecoupling-seed12: the
  climbable floor (#891) is a park-wide count; bowing the spur added one
  climbable tree, the floor planted 5 vs 6, its sixth tree 36 m away went.
  Fixed (e5153626f): the digest names floor trees, the test counts a floor
  tree in one park only as near the change, bounded by the floor count's
  change. Controls offline (`bp/scatter2/control.mjs`): without the
  allowance 9 strays (the CI list), floorBy 0 -> red. Seed 12 file exit 0.
- Landing run doc corrected (2ed7adfb8): longest run 13.9 m > 13 m demand.
- Running now: validate:parks -> check:served-cull-audit -> check (chain),
  and full test:procgen; exit codes land in `bp/checks/exits.txt`.
- 14 Dec 08:30: PR #909 CI (head 53a516254): Procgen invariants PASS, all 16
  "Park N still accepted" PASS, Checks FAIL on 5 shards, all from the new
  parks (main is green and unchanged):
  - shard 20 check:collider-fit: 9 kinds NEW/WORSE (ratchet baseline). Helper
    re-taking per precedent 8c951ce4e on branch `feat/bigger-ballpit-colfit`.
  - shard 19 check:tap-dash: seed 5's pinned journey no longer routes. Helper
    re-finding per precedent cfb097b32 on `feat/bigger-ballpit-tapdash`.
  - shard 7 check:stall-accommodate: waterFight moved, 1 new side without a
    booth solid under it (groundBlockers at the wall claim's middle).
  - shard 6 check:nav-frame: after the "far, 80 m" relative tap she ended in
    hotel.lobby (the tap likely lands on the new park's hotel tower), so the
    castle-door tap starts 900 m away.
  - shard 4 check:hotel: crowd child Uma 5.81 m below the lobby floor at
    (600.0, 609.1) after 8 s.
  Cherry-pick helpers' commits from their branches when they report.
- 14 Dec 09:10 status:
  - collider-fit: cherry-picked eb7f6be81 (baseline re-taken, exit 0; re-run
    exit 0 after the lean fix too).
  - tap-dash: cherry-picked 3216249ac (5 pins re-found, controls red; exit 0
    after the lean fix).
  - stall-accommodate: ROOT CAUSE game bug, fixed 1bb74c751: `placeAt` set
    rotation.y on a root still leaning, then leant again (double planet tilt).
    NOTE the commit message's last line is WRONG: hydrated parks DO call
    placeAt (worldPhase.ts hydrateWorldPhase, stallMoves), so parks 5, 8, 10,
    13 (ferris booth) leant twice in game; main's park 12 too. validate:parks
    5,8,10,13 after the fix: all accepted (exit 0).
  - check:hotel: instrument. Uma came through the castle door 3 frames before
    the measure, 0.37 m over the mall floor; the column top is the mall's
    ceiling (not drawn) at -1.03, read as "5.81 m below". Fix (uncommitted at
    this note): column looks past ceilings (`ceilingOf`), plus an in-the-air
    control. Red copy scripts/check-hotel-red.mts (untracked, delete).
  - check:nav-frame: instrument flake. Park taps 2.5 s each chained off
    timing; on new park 5 the 67 m tap crosses the hotel door band (on lawn,
    filed #910) on some runs. Fix (uncommitted at this note): park taps walk to
    their end + clause that every park tap ends in the garden. Debug copy
    scripts/check-nav-frame-dbg.mts (untracked, delete). scripts/tmp-probe/
    untracked, delete.
- 14 Dec 09:00: nav-frame fix COMMITTED f26477d76 (taps aimed from the last
  route's planned end; 8/8 green at budgets 1-6 ms; control red). Filed #910
  (hotel door band on lawn) and #911 (crowd child strands her at the castle
  exit, 0.3 ms budget only). check:hotel fix written, red/green runs in
  flight (bp/checks/hotel-{red,green}.txt); commit when green. PR body draft
  updated in scratch bp/pr-body.md (not yet pushed to the PR).
- 14 Dec 09:20: check:hotel fix COMMITTED 46c012021 (red copy exit 1, green
  exit 0). check:served-cull-audit exit 0. PR body pushed. All five CI reds now
  have a commit. Running locally on 46c012021: full `pnpm run check` and
  `test:procgen` (bp/checks/check-final.txt, procgen-final.txt). CI on
  46c012021 being watched. Left: exit codes into PR body, preview URL loaded
  (/slide?seed=2), final report.

- 14 Dec 10:30: CI on 7b76120e0: three reds, each masked before.
  - shard 19 `check:rail-race` on park 5. Root cause: #895 (993dff3f7) took
    the whole check out of acceptance; its camera/face clauses depend on the
    ring (boundary). Parks 3, 5, 15 (this branch's re-solves) have hairpins
    where her far eye faces the lens at 0.319/0.311/0.335 (< 0.35, 512
    stations); park 5's arch also sits on its hairpin (ceiling 0.724: 18.7 m
    ahead < 20.25, phone 23.2 m vs monitor 25.8). Main's 16 parks: all >=
    0.361. FIX COMMITTED d8417817d: face measure moved into
    lib/raceCameraFindings.mts (512 stations, was 48), invariants
    `raceCameraFramesTheRide` + `riderFaceStaysInView`. Red on 3, 5, 15; green
    on 0, 6. Full 16-seed sweep main (control) + branch:
    bp/inv/{main,branch}-all.txt.
  - RE-SOLVING 3, 5, 15 in side worktree `.claude/worktrees/bigger-ballpit-solve`
    (detached d8417817d; log bp/build-parks-face.log). When done: copy
    parks/{3,5,15}.json + their manifest lines into this worktree, remove the
    side worktree. Then:
    - re-ride 3, 5, 15 for the landing table (60 + 120 fps);
    - validate:parks 3,5,15;
    - re-take the collider-fit baseline (helper script commit 8abd3fe02) and
      the tap-dash pins (08914aa11);
    - the full check chain plus test:procgen.
  - Park 6 also fails check:rail-race, on level 3 balance: 5/24 wins against a
    6/24 floor. Main's parks range 6-19 (park 10 is at 6). That is game balance,
    not ring shape. File an issue, don't fix.
  - shard 20 `check:solids-line` on park 5: (a) the "her line on the line"
    case finds no start; (b) she can't step off carriage 2 at Bluebell Halt.
    A helper agent is on it in `.claude/worktrees/bigger-ballpit-solids`
    (branch fix/solids-line-park5). Cherry-pick its commits. NB park 5 will
    change with the re-solve, so re-run solids-line after.
  - shard 11 `check:served-claw-machine`: one frame of the machine's own work
    took 9.2 ms against 8.33.
    - CI desktop p99 was 12.4 ms here; earlier runs on this branch measured
      4.2 and 2.9 ms.
    - Locally it is 2.7-3.3 ms (3 runs, exit 0). The claw is untouched by this
      branch.
    - Needs a root cause; time-box it to about an hour.

## 14 Dec, about 12:30

- **Parks 3 and 5 re-solved** under the race-camera invariants (df39b5188).
  - Park 3: restart 2. Park 5: restart 7.
  - Rides (bp/face-rides): 3 lands at 5.28 m (60 fps) and 5.80 m (120 fps); 5 lands at 5.84 / 5.41 m. Pit radius 8.
  - Seed 15 is still solving at restart 30 or later, in the side worktree.
- **New park 5:** check:rail-race 0 (eye 0.395), slide-rider 0, pet-slide 0, hotel 0, stall-accommodate 0.
- **solids-line fix** (helper, check-only) cherry-picked as f9d4e2678. Exit 0 on both park 5s.
- **tap-dash pin** for the new park 5 brought in as fc59b2a2d. The controls go red, all three.
- **check:exits went RED on the new park 5.** Off-the-lattice put-downs landed inside the hotel's spire-a crystal and inside the Reptile House's head, two hollow drawn meshes.
  - FIX 0bbdfc4f8. `Physics.shellRound` uses ray parity, per solid, along 6 skewed rays; 5 of 6 odd means inside. `putDown` refuses any spot whose middle is inside a shell.
  - The hotel tower is now one solid per piece. Merged, its parity was unreliable: 62 of 8450 sweep put-downs were left inside, against 0 split.
  - Independent control instrument: `scripts/tmp-probe/drawn.mts` (three.js parity on drawn meshes; SHELL_OFF=1 is the control).
- **Filed:** #914 (solids side findings) and #915 (east-side tap-dash).
- **TODO after the put-down change:** test:procgen, validate:parks on all 16 (putDown feeds the invariants), check:exits, check:hotel, check:reptile-house, check:solids, check:solids-park, then the full check.

## 14 Dec, about 14:00

- **Park 15 in**: restart 32 (8175de102). Rides: 5.53 m at 60 fps, 6.14 m at 120 fps; both in.
- `validate:parks` on all 16 under the shell rule: exit 0, 16 of 16 accepted.
- **Shell rule proven red**: rule (s) plus the Reptile head exit (bp/rule-s/mutated.txt). Real `check:exits` exit 0.
- **Independent sweep**: 53 put-downs inside a shell with the rule off, 0 with it on (bp/drawn/).
- Side worktrees `-solve` and `-mainref` are removed.
- **Running now**: the full `check` and `test:procgen` (bp/final/).
- **PR body draft**: bp/pr-body.md, all sections in. Update the exit codes, head and CI, then run `gh pr edit 909 --body-file`.

## 14 Dec, about 11:00 (Jim's preview report, coordinator's order a-d)

Jim on #909's preview: "in one run the player clipped into the ground and was
shot into the sky" (about 1 ride in 5, seed 2 probably, 120 Hz Mac). Also: pit
4 balls deep, walls twice as high, domed heap, "kick balls" action — those go
in ONE follow-up PR off main after #909 merges (order d). Leave the sideways
camera alone (another agent).

- **CI on a2b5633de**: shard 20 collider-fit (baseline re-taken, e985a52e6),
  shard 7 npc-sim-lod and shard 11 cull-audit — both red locally too, both from
  the new park 5. A helper is on them in worktree `909-park5-reds`, branch
  `fix/909-park5-reds` (cherry-pick its commits, skip its handoff commit).
- **Launch reproduced** with `scripts/physics/launch-hunt.mts` (untracked so far):
  `LGP_SEED=2 ... launch-hunt.mts --rides=1 --fps=120 --rng=12 --pets=3 --walk=0`
  -> a 46.7 ms frame at 10.016 s with her middle 5.5 cm over the pit floor going
  down 2.7 m/s; next frame middle +9.23 m/s, all of her 3.3 m over the floor.
  Cause: no swept collision on her pieces (CCD off since e368802fd), so a long
  step carries her into the balls under her, and the balls pinned on the floor
  are pushed out of her at once.
- **Fix under test**: soft CCD (`setSoftCcdPrediction`) per piece in
  `SlideBody.drive`, 2x her step, min her skin. Experiments on the repro: soft
  0.3 m -> fastest up <= 2.4 m/s, all of her <= 0.35 m; substep 1/120 also fixed
  it; contact frequency 10 did not.
- Main worktree `909-main-launch` (origin/main + the hunt) to check main.
- Pets matter: the launch showed with 3 companions out (`--pets=3`).

## 14 Dec, about 12:30 — launch fixed (7d5b52ff8, edfa6f9a8)

- **Two launches, both fixed in `SlideBody`, both only once out of the mouth:**
  1. long frame sinks her into pinned balls -> look-ahead (soft CCD, 2x step).
  2. lying still at 60 fps (park 2, `--fps=60 --rng=13 --pets=1`, ride 7): her
     hip spring pressed her legs into the pit floor; one 18 ms step pushed them
     out at 14.5 m/s (196 N·s, legs 8.8 -> 101 rad/s), all of her 5 m up, 22 m
     away. Fix: **energy ceiling** (`SPARE_LIFT` 5 cm): her energy (KE incl.
     spin + PE along up) never above the least since the mouth + 5 cm lift;
     over it, all pieces' lin/ang velocity scaled. `holdEnergy()` in `follow()`.
     With it: same ride took 5626 J, all of her 0.88 m, handed back 3.5 m.
- **Tried and dropped**: limiting the hip/neck motor force (`jointSetMotorMaxForce`,
  3x the piece's weight torque) blew her up IN THE CHUTE at 30 fps (legs 260 m/s,
  nothing touching) -> out at 33 m/s, over the pit wall. Do not retry.
- **Battery with both fixes** (bp/launch/fix5): 66 rides on park 2 at 30/45/60/120
  fps, 0-3 pets — no throw (the hunt's LAUNCH flag on ride 7 is the one-step
  post-step spike, all of her 0.88 m).
- **Main** (909-main-launch, origin/main 17142b2df): 30 rides at 60/120 fps, no
  launch. Main has the old small pit; Jim's launch is #909's.
- **check:slide-launch** (in shard 2): parks 2, 5 at 120 fps; legs pressed 10 cm
  into the floor as she sinks; energy rise <= 0.25 m lift (52 J). Control (both
  fixes off) 477/451 J; game 1/4 J; ceiling removed -> red at 432/466 J. At 60 fps
  the press only gave the control 56 J, at 30 fps 0, so 120 only. Takes ~10 s.
- `scripts/physics/launch-hunt.mts` committed as a lab (`--no-guard`, `--no-look-ahead`).
- Old full local check (check2) was stopped: it predates the fix. Re-run it.

## Next

1. Cherry-pick the helper's park-5 fixes (npc-sim-lod, served-cull-audit) when
   it reports. Then landing table re-measure (slide-ride.mts, 16 parks, 60+120),
   check:slide-rider, pet-slide, exits, solids, solids-park, test:procgen,
   validate:parks, served-cull-audit, full `check`. Push; CI green.
2. Newest "Deploy PR preview" URL + `/slide?seed=2`; load it; report (b) to
   the coordinator. Do not merge.
3. (d) follow-up PR off main after #909 merges.
