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

## Next

1. Re-solve running: `LGP_SOLVE_ALL=1 LGP_LANES=8 pnpm run build:parks`,
   log in scratchpad `bp/build-parks.log`. Commit `parks/` when done.
2. Ride table after (`ride-all.sh after`); checks; screenshot
   (`bp/shoot-landing.mjs <port> <seed> <out>`); PR; preview.
