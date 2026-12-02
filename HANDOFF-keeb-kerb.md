# HANDOFF — The Adventures of Keeb-Kerb (#791, game only)

Branch `feat/keeb-kerb-791`, worktree `.claude/worktrees/keeb-kerb`. Engineer (Opus).
Scope: the sub-game only (`src/minigames/keebKerb/`), its checks, the `check`
chain entry, and the `/keeb-kerb` deep link. NOT the building, cabinet, save,
keychain or `/arcade` (branch `feat/arcade-791`, PR #792).

Dev server/preview: port 5841 `--strictPort`, kill by PID. Headless playwright-core only.

## Contract (src/minigames/keebKerb/api.ts) — pushed
- `loadKeebKerb({ reachedLevel, finished, onProgress?, onComplete?, startLevel? }): Promise<MiniGame>`
- levels 0-based; `KEEB_KERB_LEVELS` owns the count; `KEEB_KERB_ID = 'keebKerb'`.
- onProgress(reachedLevel) only grows; onComplete once per visit, final level only.
- finish({id, outcome:'finished'|'quit'}) to leave.

## Milestones
1. [x] api.ts pushed; look.ts pushed (keychain reads it)
2. [x] draft PR #795
3. [x] all 4 levels playable via /keeb-kerb (meadow polished; clouds/candy/night are first drafts)
4. [x] all levels, inhale/spit, float, checkpoints, celebration (finale card + sparkles)
5. [x] touch controls (portrait + landscape), checked at 390x844 and 844x390
6. [x] checks written + wired: check:keeb-kerb (shard 1, node) and check:served-keeb-kerb (shard 9,
       browser via with-dev-server; env CHECK_KEEB_KERB_URL). Raw: check:keeb-kerb-browser.
   - node check proved red x4 (top row blocked; float disabled; SWALLOW_DISTANCE=-1; flags never home).
   - browser check green locally (111 programs before == after; onComplete once; touch 390x844).
     First run caught a real bug: pad overlapped Inhale at 390 wide -> pad width min(8.6rem, 40vw).
   - browser red-proofs (dev server 5841, park seed 5):
     run 1, B1 onComplete on every level + B2 `new MeshNormalMaterial` on swallow -> EXIT=1:
       "after level 1: onComplete fired 1 time(s) (deep link saw 1), expected 0" ...
       "GL programs: 111 when the curtain opened, 112 after playing every level — 1 created mid-play"
     run 2, B3 controls.claim() without stopPropagation + B4 keyboard axis ignored -> EXIT=1:
       "level 1: the scripted run ended at 'play' (x=1.57, y=2.91) after 150.1 s" (B4)
       "portrait: holding ◀ moved her 0.27 m facing 1", "tapping Spit! while full did not spit",
       "holding ▶ and tapping Jump ended at 'play' (x=23.60)" (B3)
     restored -> green EXIT=0 at 443bd473 (all 4 levels ~22 s each by keyboard; 111 == 111 programs).
7. [x] screenshots on qa-screenshots: arcade-791/keeb-kerb/*.png (17 files; refreshed 992796b0 after the camera fix)
   https://raw.githubusercontent.com/jimhigson/land-of-good-places/qa-screenshots/arcade-791/keeb-kerb/00-title.png
8. [x] level polish pass: near-sky clouds/stars on every level, puffy cloud platforms, bigger night
       stars + moon, neutral bounce light (clouds were tinted green), scenery on clouds/night.
   9e60f6de camera: feet 60% down, but the view never rises past level top + 1.8 m — floating at the
       ceiling shows the level below; portrait 390x844 shows a whole level. Browser check green after.
   75978ac7 clear card says "made it across!" when no berries (was "found 0 berries").
9. [ ] sound (none yet). Levels 2-4 layouts are first drafts — playtest with Eleri.

## The look (Jim, 2 Dec): "like Kirby, but yellow and pink checks"
- look.ts: checkA 0xffe27a / checkB 0xff8fbf, shape.checksAround 8, cream face patch, round button
  eyes, long pink floppy ears, sprout, NO arms, mint boots + cream cuffs. Removed belly/limb/bodyFlare.
- figure.ts = the ONE builder (boot-safe: three, ./look, art/style/{materials,checkerSphere}; NOT in
  LAZY_MODULES): keebKerbBallGeometry(detail), keebKerbBallMaterial(), createKeebKerbFigure({size,
  detail, outlines}) with pose {facing,time,walk,stride,vy,onGround,puff,inhale,full,squash,blink,nod,grin}.
  hero.ts is a thin wrapper. Keychain (#792) and pet (#799) use it.
- art/style/checkerSphere.ts came byte-for-byte from feat/arcade-791 1f825dfe — do NOT edit without
  telling main (the placement engineer owns the copy on their branch too).
- c80cd331 (stride) parked on origin/feat/keeb-kerb-791-stride so it didn't cancel the queued preview
  run for 2c7b07e9; fast-forward feat/keeb-kerb-791 to it once that preview is live, then delete the
  side branch.
- Jim wants a playable sandbox to try the ENGINE first: do not polish levels 2-4 before his feedback.

## State / decisions
- three.js (not 2D canvas): host draws+warms a Scene; toon primitives = park look.
- sim.ts is pure (no three), fixed STEP 1/120; levels.ts ASCII screens 16 wide.
- ALL levels built at init (view.ts), shown one at a time -> no mid-play programs.
- MiniGameHost.openGame({id,accent,create}) added for booth-less games (deep link; cabinet reuses).
- /keeb-kerb (title card) and /keeb-kerb?level=N (1-based) in main.ts; deep link saves nothing.
- Touch harness gotcha: CDP Input.dispatchTouchEvent touchEnd's touchPoints = the points that
  ENDED (not the remaining set). To tap Jump while holding the pad: touchStart [jump id] then
  touchEnd [jump id].
- Window debug handle `__keebKerb` (DEV only): phase, levelIndex, sim, reached, progressCalls, completeCalls.
- Verified headless (dev server 5841): desktop keyboard + 390x844 touch both finish level 1, no console errors.
- 5420a9e4: KeebKerb.runSim reads the controls only on a frame that will step (a 120 Hz frame can take
  zero steps and would spend a tap's latch on nothing). Reasoned, typechecked, browser check green —
  NOT proven by a red run (can't force zero-step frames deterministically from playwright).

## CI
- Every shard red on this branch from 09:19 on 2 Dec is NOT this code: `Install Chromium` dies in dpkg
  (libasound2-data 1.2.15.3-1ubuntu1.2 vs installed 1ubuntu1.1) on every cache hit, all branches.
  Another agent's PR #796 (fix/ci-install-chromium) fixes it. Once it merges: merge main into this
  branch, push, and confirm shard 1 (check:keeb-kerb) and shard 9 (check:served-keeb-kerb) green on CI.

## Preview URLs
- b72a5d9 (all 4 levels, before polish/pad fix): https://pr-795-b72a5d9-land-of-good-places.blockstack.workers.dev/keeb-kerb
  loaded headless: desktop title -> Space -> meadow finished by keys in ~27 s; 390x844 card tap starts,
  thumb buttons visible; 0 console errors. Sent to main (SendMessage) for Jim.
