# Handoff: #861, GL work in play at the claw machine (and the shard 11 flake)

Branch `fix/claw-link-861`, off main 4be0c05d. Coordinator's task: shard 11's frame guard flaked on #854's
59c0f6fc (desktop worst 33.1 ms, own 15.0 + waiting 18.1 in 22 calls, "aim, close-up idle"). Find the GL
work in that frame and move it out of play. Don't widen the ceiling.

## Cause (measured)

- The 22 calls are a program's **first use**: three reads its uniforms and attributes back the first time
  it draws with it (`WebGLProgram.getUniforms`, sync round trips). The programs were already compiled and
  linked behind the cover (`programs()` stays flat). On desktop that program is the **tap marker**, first
  drawn when the chip walks her to the machine.
- Other first uses in a round: phone, the highlight's **rainbow rings** (Play tap) and her **name label**
  ("aim, close-up in"); both halves, the **claw prize sprite** at the reveal.
- **The wait is the GPU process's backlog, not the link.** Under SwiftShader a `getError()` placed just
  before the first-use query took 186.6 ms (tap marker) and 110.5 ms (prize), and the program's own
  `getProgramInfoLog` 0.3–0.5 ms. A sync call waits for everything queued before it.
- `ViewWarmup` (every interior cover) waited for links but never did first uses; only the cover's real
  frame did, for what was in view. `ShaderWarmup` (the park) already did them all (`useOnce`).

## Fix

- `src/core/viewWarmup.ts`: `step` now, after textures and links, gives every live program of the view's
  materials (all of each material's `programs` map) its first use, within the frame's budget.
- `scripts/check-claw-machine-browser.mts`: `GPU_WAITS_IN_PLAY = 0`. A new line fails if any frame or
  the press, from Play to home, makes a call from `GL_WAITING_CALLS`. Runner speed can't move a count.

## Evidence so far

- Metal, fixed: no first uses in the round, "no wait on the GPU process" both halves (was 22 / 26 calls).
- SwiftShader, fixed: whole check exit 0, worst 9.2 / 9.1 ms (main: 199.5 / 334 ms, red).
- Proof runs (red with the first-use loop off, Metal and SwiftShader; green fixed, at 4x and under noise)
  in scratchpad `claw861/proofs.out`.

## Side finding (not fixed, report)

Under SwiftShader only, a MeshToonMaterial program (her skull/crown and a pet's baked face) is created on
a visible frame about 1.9 s after the `/arcade` boot, 1.7–1.9 s long, before Play. Metal: no such link.

## Review on PR #869 (comment 7465071619): changes requested, now done

- **Positive control** for `GPU_WAITS_IN_PLAY` (and the frame guard's waits). Once the round is home, in no
  frame, the page links a program of its own through three (`renderer.compile`) and gives it its first use
  (`getUniforms`/`getAttributes`), each in its own share, then disposes it. Both must be seen to wait,
  and every `GL_WAITING_CALLS` name must exist on the context. Otherwise the instrument's own line fails,
  and the two guards fail with "THE INSTRUMENT IS NOT LIVE". Green: link 3 calls, first use 30, both halves.
  Red proofs in scratchpad `claw861/proofs2.out`.
- **Nit**: `ViewWarmup.step` reads the program list again if a cached program was released (material
  disposed mid-hold). `test/viewWarmup.test.ts`: red with the re-read off, green with it.

## State

- Dev server: mine on 5961, the listening pid in `claw861/vite.listen.pid` (kill that one, not the
  pnpm wrapper). Kill by PID when done.
