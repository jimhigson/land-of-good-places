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
1. [x] api.ts pushed
2. [ ] draft PR
3. [ ] core movement + level 1 playable via /keeb-kerb
4. [ ] all levels, inhale/spit, float, checkpoints, celebration
5. [ ] touch controls (portrait + landscape)
6. [ ] checks: scripted completion, onComplete once, touch 390x844, no mid-play programs

## State / decisions
- (filled in as it goes)

## Preview URLs
- (per milestone)
