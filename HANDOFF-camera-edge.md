# HANDOFF — camera bottom edge (#790)

Branch `fix/camera-bottom-edge-790`, worktree `.claude/worktrees/camera-edge`,
PR #793 (ready, not to be merged by me). Dev server for this task: port
**5821** `--strictPort` (kill by PID when done).

## Status

- [x] Measure, root cause, fix, `check:camera-framing` (CI shards 15 desktop
      and 16 iPhone; checks.yml matrix 1..16; step sets compared by parsing
      `scripts` against main: nothing dropped, added `check:camera-framing`,
      `check:served-camera-framing`, `-iphone`, `check:shard-15`, `-16`)
- [x] First review (PR comment 7347206085, head 6b9ba686): changes requested
- [x] Merged origin/main (1cde0efb, #800 touched checks.yml) — chain and
      matrix re-verified by parsing
- [x] Review 1: zoom cap re-asked every frame the zoom is hers
      (`IsoCamera.capPlayerZoom`); check part `reframe` (hat on, screen turned)
- [x] Review 2: shake = the park's position against the time-interpolated
      chord from frame before to frame after, 3 side-swings in 0.25 s (or 4
      frames), each > 1 CSS px **beyond her own swing** (her feet against the
      anchor through the same lens). Mutation `wobble` (period 4, ±3 cm,
      > 6 m/s). Why "beyond her own": at THROTTLE=20 (12 fps) her walk on the
      bridge slope stutters 7.4/2.4/6.1/0.0/3.8 m/s and the plain chord rule
      fouled the bridge (and once closest-zoom right). Offline analyser:
      scratchpad camera-edge-790/rule.mjs over CHECK_CAMERA_FRAMING_DUMP dirs.
- [x] Review 3: zoom/drag missing runways foul; closest zoom asserted against
      the game's cap; bridge must climb >= 0.5 m; per-case coverage on stderr
- [x] Review 4: `holdInBand` solves the 2x2 (forward/right vs screen up/right);
      check part `turned-shot` (node, real IsoCamera, 0-180 degrees)
- [x] Review 5: `IsoCamera.snapToPlayer` seeds the lifted focus; Game's three
      player snaps use it; `check:look-around` §5 uses it, settle removed
- [x] Review 6: measure-camera-framing's `?? 2.12` dropped (topHeight always
      exists); this file updated
- [x] Other camera node checks all exit 0 (flat-primitives, chain-coverage,
      camera-breath, exhibit-camera, keyring-view, tap-dash, labels,
      arrival-camera, look-around, ride-camera, reptile-house, library);
      build 0; test:procgen 2224 passed
- [x] Final runs: full both screens exit 0 (64 cases, 0 swings anywhere);
      THROTTLE=20 desktop and iPhone exit 0 (max 2 swings, shake at 3);
      red wobble exit 1 (all 4 closest-zoom on shake), red shake exit 1;
      reviewed-head red proof exit 1, 19 fouls (turned shot +75 diverged
      2.27e6 m, +90..+180 feet 1.029; reframe 0.893/0.026, 0.842/0.077,
      0.894/0.025). Dev server 5821 killed by PID.
- [ ] CI green on the combination; PR body updated; report head to Overseer
- [ ] Kill dev server by PID, remove worktree

## Re-review round 2 (issuecomment-7353370174, on 4a532e7e)

A. Door rise indoors. `snapToPlayer` aimed 1.25 m up her body; `update()`
sends the lift through `altitudeAt`/`yAtAltitude`, which indoors (far from
the sphere's axis) rests 4.89 (library, reptile) / 5.07 (hotel) / 5.11 m
(castle) up. Fix (option b, Overseer's choice): `IsoCamera.followAim` is
the one owner, called by `update()` and `snapToPlayer`. Room framing is
unchanged. Commit 351aad02.
- Check: `doors` part, four fresh pages per screen (library + reptile
  walked in from `requestEnterDoor`, hotel `requestEnterLobby`, castle
  `enterCastleSpawn(0)`); after the snap, the focus may move <= 0.1 m up her
  over 1.5 s. Fixed: +0.02/0.00/0.00/0.00 m. Red vs 4a532e7e's IsoCamera:
  4 fouls, rises 3.46/3.50/3.64/3.67 m, feet 0.568 -> 0.743..0.754.

B. Shake at 120 fps. Chord now over the next frame, +/-25 ms and +/-50 ms
at once (largest deviation wins); window 0.4 s. MUTATE=sine (8 Hz, knob
CHECK_CAMERA_FRAMING_SINE_HZ). Final window, 120 fps, desktop PARTS=zoom:
sine 8 Hz exit 1 (7 swings), 4 Hz exit 1 (4-5, only 1.0-2.0 px: marginal),
15 Hz exit 1 (13-14), wobble exit 1 (25-26), shake exit 1, snap exit 1.
Clean full run both screens exit 0 (63 cases 0 swings, 1 case 1); 20x
throttle exit 0 (62/1/1, max 2). Offline rule: scratchpad rule2.mjs.

Also: drag tap now goes to the half of the screen she is not in (desktop
drag up walked 0.0 m before, CI too); walked < 1 m is a foul (proved red).
flat-ok on the indoor `f.y - p.y` lift.

All local checks green on 430cdab5 (tsc, typecheck:test, build, procgen
2224, 15 node checks). Step set 131 -> 136, nothing dropped.

**CI status:** GitHub Actions major outage from ~18:00 on 2 Dec: no
pull_request runs were created for any push after 4a532e7e. When it
recovers, a push (or the next synchronize) should start CI; the preview
comment only comes from a pull_request run.

## Measured for the review (node, real IsoCamera, breath held)

Zoom cap, reviewed head 6b9ba686 -> branch:
- 2.98 m (party hat), iPhone 390x844 pinched to 5.50 then turned to 844x390:
  feet 0.893 head 0.026 -> zoom 4.13, feet 0.770 head 0.120
- desktop pinched bareheaded to 5.50 then the 2.98 m hat on: same numbers
- 2.75 m: 0.859 / 0.061 -> 4.47, 0.769 / 0.120

Band under a turned shot (zoom 3, 2.9 m step), reviewed -> branch:
- +60: converges, 3.91 m/frame jumps, feet 0.762 -> 1.93 m (the one correction), 0.800
- +75..+88: DIVERGED (2e6 .. 4e17 m) -> converges, feet 0.798-0.799
- +90..+180: band silently off (det sign), feet **1.029** -> 0.789-0.797

In the browser: a fresh `/spawn` profile wears the party hat (topHeight 2.98,
bare 2.07-2.09). Desktop hat-on binds 5.50 -> 4.13; iPhone's doesn't (both
caps >= 5.5). Turn binds on both (desktop 800x1280 4.84 -> 4.13; iPhone 5.50
-> 4.13). Past aspect ~1.6 a wider window gives the same cap (1280x557 = 4.12).

Red proofs so far (branch, seed 5):
- `no-recap` PARTS=reframe: exit 1, 11 fouls — hat on 0.893/0.026, desktop
  turn 0.842/0.077, iPhone turn 0.894/0.025
- `wobble` PARTS=zoom desktop: exit 1 — all four closest-zoom walks shake
  (16 side-swings in 0.25 s, ±6.5 px), left/right also snap 0.114 vs 0.092
- `shake` PARTS=zoom desktop: exit 1, 8 fouls
- look-around control: old `snapTo` with no settle fails §5, 13.1768 vs 12.4340

## Separate bug found (NOT #790, now #797, fixed in #798)

Face-paint stall pick box grew over the whole park (NPC decal pool in its
group). The framing check walks such taps anyway and names them on stderr.

## Gotchas

- Zoom keys are read once per frame: press once per frame.
- The store is reached in-page with `await import('/src/state/store.ts')`
  (same module instance the dev server gave the game; the check asserts her
  height changes so a different instance would be loud).
- Reproduce CI locally: CHECK_CAMERA_FRAMING_DRAW=1 CHECK_CAMERA_FRAMING_CPU_THROTTLE=20.
- PR body lives in scratchpad `camera-edge-790/pr-body.md`; recover from
  GitHub's PR edit history if lost.
