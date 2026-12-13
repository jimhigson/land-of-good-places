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
- **`SLIDE_LANDING_RUN` = 12** (`slide/landing.ts`): max measured run from the
  mouth 11.16 m (park 2, 60 fps, 8 m pit on old sites). `pitPoses` offers
  mouths at R-1, R-2, R-3 (7, 6, 5) only if radius + R - PLAYER_RADIUS >= 12.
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

## Next

1. Control the new invariants on old parks (should fail: seeds with mouth
   <4.62 m from middle; seeds 5, 9, 12, 13, 15 floor).
2. Re-solve all 16 (`LGP_SOLVE_ALL=1 LGP_LANES=6 pnpm run build:parks`),
   commit `parks/`.
3. Ride table after; checks; screenshot; PR; preview.
