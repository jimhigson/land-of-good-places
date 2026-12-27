# perf/too-small

Jim, 26 December 2026: specific far-off things cut down, and one rule: what would be tiny on the screen is not drawn.

- `src/core/tooSmall.ts`: the one size (`TOO_SMALL_PX` 4, approved by the coordinator; `?tooSmall=8` on a URL tries another). `UNSEEN_PX` 0.5 for lights and for the parts of people. Asked by `world/itemCull.ts` and `InstancedCrowd`.
- `core/detail.ts` `pictureShare`: every size is of the picture as it really is, so a phone on its side draws coarser.
- `world/building/ballPitFar.ts`: the pit's dome. `world/rail/sleeperStrip.ts`: flat sleepers, shared with `feat/race-far-sleepers`. The race itself belongs to that branch.
- `check:cull-audit` measures what is drawn, from the game's camera and from 600 m up, and fails on anything small that is drawn. Its header says how it was shown red.
- Red on main too, not from here: `check:flat-primitives` (planetarium).
