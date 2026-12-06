# Handoff: the claw check's whole-frame guard, independent of runner speed

Branch `fix/claw-frame-guard`, off main 3b6179f6. Coordinator's task: the whole-frame guard flaked on
real CI (#801's a4bcabae, shard 11, phone worst 25.7 ms against 25, on code that measured 12.4 ms on
7801d68a; that runner's p99 doubled). Make it runner-speed independent while still catching GPU-process
waits (shader links). No limit raise, no retry. Also the #853 reviewer's nit: nonce the marks.

## What the branch does

- `src/core/perfAttribution.ts` exports `GL_WAITING_CALLS`, the one list of context calls that can wait
  on the GPU process (the attribution already wrapped exactly these; no behaviour change).
- `scripts/check-claw-machine-browser.mts`:
  - Carries #853's three review fixes (cherry-picked 24205d49's check-script part only): frozen thread
    clock fails, the trace end is bounded, and (now replaced) the first-thread filter.
  - **A frame is now its tick's thread time** (trace `tts`, `share b` to `share e`, her put-down's engine
    spans taken off) **plus its time off the CPU inside the waiting GL calls** (each call marked
    `gl b|e`; wait = wall − thread across the call, so the call's own work is not counted twice). Held
    to the same 25 ms. The wall clock's worst is still printed, never held.
  - **Every mark carries a nonce made per watch** (`claw <nonce> <n> <what>`); the collector keeps only
    those and counts the rest as left out. All of a watch's marks must come from one thread.

## Findings

- CI evidence that the flake was the runner, not the frame's work: on a4bcabae the machine's own share
  (then by the wall clock) was 3.3 ms phone / 4.2 desktop against 2.7 / 4.1 on 7801d68a, while the whole
  frame's p99 went 10.4 → 21.4. The extra time was outside the game's JS: descheduling or software-GL
  backpressure in the render calls, neither of which the new measure counts.
- In a steady round the waiting calls are rare: 58 on desktop, 2 programs' first uses (the tally:
  getActiveUniform 20, getUniformLocation 20, info logs, ACTIVE_UNIFORMS 2 ...). So a stall landing in
  one is rare too.
- Her dissolve, unwarmed both ways (the cover's warm pass AND `ModelFade.prime` in `warmCamera`), links 3
  programs on one frame: 15.5 ms at 1x on the M4 Pro (under 25, `programs()` catches it), 45/38 ms at 4x.
  The wall-sum version had double-counted 10 ms of the throttle's spin inside the calls: fixed by the
  off-CPU measure.

## Proofs (scratchpad `clawframe/`)

- 30 ms busy-wait in the 200th render: red, desktop 31.6 / phone 31.4 ms, share guard green.
- Heavy fragment shader on a copy of a machine mesh, 300th render: red, 987.0 ms desktop (own 3.9,
  waiting 983.2 in 47 calls) / 93.7 phone (own 3.5, waiting 90.2). Control, waits not counted: green
  at 5.0 / 5.2 while that frame took 102.5 / 88.6 ms by the wall clock.
- Nonce: a worker marking `claw …` from before the trace: this branch green (38424 left out); #853's
  first-thread rule red 3 of 3 (it took the worker's thread as the page's, 9408 page marks dropped,
  and measured 1531 of 1567 shares against the worker's marks: red only because 36 were not covered);
  nonce filter removed: red ("marks came from 2 threads").
- SIGSTOP campaign (renderer stopped 6–14 ms about every 30 ms, 2 workers, each alternating the two
  checks): main's wall-clock guard red in 2 of 12 runs (phone 25.1, 25.3 ms), this branch 0 of 12
  (worst 4.0–6.5). Every proof was rerun at a498e8c7; the numbers are in the `FRAME_LIMIT_MS` doc.

## State

- Dev server: mine on 5959 when running (pid in `clawframe/vite.pid`); stopped at handback.
- PR #859 (draft until CI is green). The local SwiftShader finding (a warmed program first used before
  its link finishes) is being filed as its own issue by the coordinator: not this PR's.
- #853 (claw-reveal-851 worktree) is still open waiting on Jim: keep that worktree.
