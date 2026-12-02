# HANDOFF — camera bottom edge (#790)

Branch `fix/camera-bottom-edge-790`, worktree `.claude/worktrees/camera-edge`,
draft PR #793. Dev server for this task: port **5821** `--strictPort`
(kill by PID when done). The red proof ran against a detached `origin/main`
worktree on 5822 — both already removed.

## Status

- [x] Measure framing before any change (`scripts/measure-camera-framing.mts`,
      `MEASURE_SCEN=keys,taps,drag,zoom,tour MEASURE_ONLY=desktop|iphone`)
- [x] Root cause
- [x] Fix: lift/lag scale with zoom, lift up her own up, bands held on this
      frame's axes in passes (`IsoCamera.holdFraming`), closest pinch capped
      where she fits hat and all
- [x] `check:camera-framing` written; wired as `check:shard-15`
      (`check:served-camera-framing`), checks.yml matrix 1..15,
      chain-coverage green; step sets compared by parsing (14 -> 15, only
      `check:shard-15` added)
- [x] Red proof: main a38f4e7d 17 fouls; MUTATE=no-band 12, =snap, =shake
      all exit 1; branch exit 0 (all in PR body and the check's header)
- [x] Preview pr-793-5e12676 verified headless and sent to main (Overseer)
      with numbers and the face-paint bug
- [x] Other cameras: node checks + vitest pass; interiors identical on
      main and branch (PR body table)
- [x] Screenshots on `qa-screenshots` under `camera-edge-790/`
- [x] Merged origin/main (951a453d, Chromium install fix #796)
- [x] First CI run (d9db58a5) red: shard 1 check:flat-primitives (a
      `new Vector3(0, 1, 0)` default — fixed 5e32afd4); shards 15/16 ran out
      of their 26-min watchdog (software GL at 0.7 fps) with 3 false shake
      fouls. Fixed 032aab47: frames simulated not drawn (control: 68 cases
      agree), shake = 3-frame zig-zag. Reproduce CI locally with
      CHECK_CAMERA_FRAMING_DRAW=1 CHECK_CAMERA_FRAMING_CPU_THROTTLE=20.
- [ ] CI green on head, then mark PR ready (do not merge)
- [x] Dev server 5821 killed by PID (restart on 5821 --strictPort if needed)
- [ ] Remove worktree at the very end

## Shared scratchpad hazard

Sibling agents share one scratchpad dir; a `pr-body.md` there was clobbered
by another engineer and posted to the wrong PR (fixed, Overseer told). My PR
body lives in `pr793-body-camera-edge.md`; recover from GitHub's PR edit
history (GraphQL `userContentEdits`) if lost.

## Findings (feet/head = fraction of screen height from the top; 1 = bottom edge)

Before (main a38f4e7d), seed 5, headless Chromium at 120 fps:

- Zoom 1, every direction, keys (walk + sprint) and taps: feet 0.53-0.61,
  head >= 0.41, desktop 1280x800 and iPhone 390x844@3. **The follow itself is
  fine at zoom 1.**
- **Zoom** (key S, toward camera): desktop z2 0.698, z3.5 0.848, **z5.5 1.045**;
  iPhone z5.5 0.843. Cause: lift 1.25 m and walking lag 0.071*v m are fixed
  lengths; the frame shrinks with zoom. Lift was also applied in world-Y, not
  up her own body (sphere): ~0.17 m of screen at 80 m out.
- **Drag to look** (#419), drag then tap to walk: **half-screen 1.18 desktop /
  1.17 iPhone** (18 m leash = off the bottom), held for 3 s while she walks.

After (branch): desktop closest zoom (4.12, hat cap) feet 0.770-0.800, head
0.119; iPhone zoom 5.5 feet 0.70-0.80, head 0.134; drags 0.900 (look band);
every zoom-1 case unchanged (0.54-0.61).

## Separate bug found (NOT #790, now #797, being fixed in #798)

Every tap in the middle of park 5 selects the **face-paint stall from up to
50 m away**. `Selection.boundsFor` caches `boxWithoutBatches(stall group)`, and
that group also holds `FacePaintStall.addNpcDecalPoolInto`'s decals, which sit
on painted NPC children's heads all over the park: measured box
(-40,-19)..(19,51), growing 16 -> 96 m over 90 s. `check:camera-framing`
walks such taps anyway and names what they would have selected on stderr.

## Gotchas

- `check:look-around` §5 now lets the follow settle 1.5 s before its drag
  (snapTo starts the focus at her feet; the look band against a rising follow
  shortened the held offset 13.14 -> 12.43 m).
- Zoom keys are read once per frame: press once per frame or forty presses
  are one notch.

## Open questions for Jim

- Should walking after a drag bring the view home at once (his 3 s rule says
  "3 s of not dragging")?
