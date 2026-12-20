# HANDOFF: main-reds-2 (three main CI reds)

Paused by Jim on 20 Dec, 23:30. Worktrees left in place under `.claude/worktrees/`: `ball-pit-kick` (this branch), `ball-pit-bisect` (detached, bisect already reset), `balloon-pick` (#1011).

## 1. check:tap-open-ground (shard 19): DONE, PR #1011

Branch `fix/balloon-pick-reach`, head bc0f8c364. Fix: `InteractZone.pickParts` and `PickBoxes.nearestHit`; the balloon is picked by its basket and its envelope only. Share 4/4 is green locally. Waiting on review and CI.

## 2. check:ball-pit (shard 2): bisected, root cause not found yet

- Reproduced on main b37a30690: part 4 gave "1 ball(s) kicked, 128 rose 1 m … came down 10.34 m"; exit 1.
- `git bisect --first-parent` from 9b89f1cf2 (good) to b37a30690 (bad) named **a47569242, #985, the hot air balloon**, as the first bad commit:
  - 66e89d8b1: 1 rose, 8.21 m (good)
  - a47569242: 142 rose, 10.34 m (bad)
  - Script: `/private/tmp/claude-501/s/721454580087/scratchpad/main-reds-2/bisect-ballpit.sh`
- On seed 5 the balloon deck is at (70, 52) and the pit's middle at (-34.9, -13.5): 124 m apart. So the balloon is not touching the pit. Most likely it perturbs the physics world (body/collider order, or the movers stepping), and that exposes a latent BallPit instability.
- Tell-tale numbers, part 4 at the press:
  - good run: "1 out of the bowl"
  - bad run: "6 out of the bowl"
  - Part 3 ends with 1098 of 1100 balls awake on main (1100 on good), so the stirred heap is still settling when part 4 starts. The kicked stray also lands further: 10.34 m against 8.20 m.
- Next step: run `DBG=1 pnpm run check:ball-pit` (the logging is committed on this branch, in `pressAndWatch`). It prints per-frame risen/awake/away counts and where the risers lay: in the bowl or not, and at what height. Then find what wakes or blasts the heap. Suspects: `BallPit.sleepHeap`/`restAt` putting a heap to sleep mid-tumble; `bringHome`; the engine's own sleep.
- **Remove the DBG logging before raising the PR.**

## 3. Shard 20 timeout: not started, but the lead is different from the brief

- The failing run is 50677335104, `fix/wardrobe-under-walls` (base 7aa66beff), job 156374840945. The watchdog killed it "during check-reptile-house (after 0m47s in it)", so reptile-house was **not** slow; it was simply the step running when the clock ran out.
- Per-step times on that run, compared with the passing run on `perf/item-cull` (base c62e93208, 50686260166, 16m43s total):
  - collider-fit: 2m32s vs 1m31s
  - boundary-wall: **14m00s vs 7m40s**
  - bridge-shell: 2m12s vs 1m20s
  - solids-line: 6m30s vs 3m35s
  - hall-solid: 40s vs 23s
  - reptile-house: 38s on the good run
- Every step is about 1.7–1.8x slower on the failing run, so it may be a slow runner rather than a code change. Profile check:boundary-wall first (half the shard). Then confirm on a main-based run before blaming any commit.
