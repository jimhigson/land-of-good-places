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
4. [ ] all levels, inhale/spit, float, checkpoints, celebration
5. [ ] touch controls (portrait + landscape)
6. [x] checks written + wired: check:keeb-kerb (shard 1, node) and check:served-keeb-kerb (shard 9,
       browser via with-dev-server; env CHECK_KEEB_KERB_URL). Raw: check:keeb-kerb-browser.
   - node check proved red x4 (top row blocked; float disabled; SWALLOW_DISTANCE=-1; flags never home).
   - browser check green locally (111 programs before == after; onComplete once; touch 390x844).
     First run caught a real bug: pad overlapped Inhale at 390 wide -> pad width min(8.6rem, 40vw).
   - browser red-proofs: B1 onComplete every level + B2 MeshNormalMaterial on swallow (run 1);
     B3 controls.claim without stopPropagation + B4 keyboard axis ignored (run 2).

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

## Preview URLs
- (per milestone)
