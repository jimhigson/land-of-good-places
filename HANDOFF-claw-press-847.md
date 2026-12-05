# Handoff: #847, the claw guard's single wall-clock samples

Branch `fix/claw-press-847`, off main 5bbe78e5. One file changes: `scripts/check-claw-machine-browser.mts`.

## Root cause
`check:claw-machine-browser` held each of the machine's shares (one per tick, plus the press) to
8.33 ms as **one `performance.now()` sample**. When a shared runner takes the main thread off the
CPU inside one share, that share fails. There are two CI cases, and both fail the same way:
- The press, 9.1 ms (run 47554554279, phone).
- A release frame, 8.5 ms (run 47557132561, desktop). That one is a frame share, not the press.

## Fix
Each share's edges and spans are `performance.mark`ed, and read back from a `blink.user_timing`
trace. The trace's `tts` is the main thread's own CPU clock (`threadTimes`):
- It excludes descheduling.
- It still counts GC and the CDP 4x throttle, because Chromium's POSIX throttle spins in a SIGUSR2
  handler on the main thread (`thread_cpu_throttler.cc`).

A share with no thread time fails (NaN, never 0), and a run must measure exactly 1 press.

## Instruments (scratchpad `claw847/`)
- `steal.mts <pid>`: SIGSTOPs the renderers descended from that pid for 6–14 ms, about every
  30 ms, then SIGCONTs them.
- `run.sh <tag> <throttle> <steal>`: one run against my dev server on 5957.
- `mutations.sh`: removes the warm-up, and adds a 20 ms wait to the press.

## Proofs (all done)
- **Control:** the old guard under steal was red in 3 of 5 runs.
- **New share guard under steal:** green in 28 of 28 runs.
- **4x:** green in 20 of 20 runs.
- **Mutations:** red at 1x and at 4x.
- **Gates:** `check:shard-1`, `test:procgen` and `build` all exit 0.

## Open, reported and not fixed
- The whole-frame guard (wall clock, 25 ms) went over in 3 of 28 runs under steal (25.1–27.8 ms).
- One phone reveal under steal read after she was let go. It did not reproduce in 15 diagnostic runs.

## Next
Open the PR (body in scratchpad `claw847/pr-body.md`), wait for CI, and hand the sha to the coordinator.
