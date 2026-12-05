# Handoff: #851, a won claw round with no prize reveal

Branch `fix/claw-reveal-851`, rebased onto main c5fffc36, which has #850 in it.

## Root cause (found)
In `ClawGame.updateCapsules`, the `opened` event was detected as
`capsule.t >= CLAW_REVEAL_OPEN_AT && capsule.t - dt < CLAW_REVEAL_OPEN_AT`.

Taking `dt` back off the clock can land exactly on 0.5 in floating point. Then no frame crosses, and the round is won with no `opened`: no prize, no name, no chime. The same rounding the other way fires `opened` on two frames running.

Browser frame times make both common: the stamps are vsync-aligned and coarsened to 0.1 ms, so the clock's true value often hits 0.5 exactly. No injected noise is needed. The reviewer saw it on an unmutated 4x phone run (about 1 in 11).

## Fix
Keep the clock's value from before the frame (`before`) and test `before < X && t >= X`. The clock only goes up, so exactly one frame matches.

## Guard
`test/arcade/clawGame.test.ts`, "the reveal opens on every win". It plays 600 won rounds on browser-shaped frame times.
- On main: red, 119 of 600 not opened exactly once.
- With the fix: green.

## Browser evidence (scratchpad `claw851/`)
- Under SIGSTOP noise, before the fix: 3 of 72 wins were wrong (1 never opened, 2 opened twice).
- Under the same noise, after the fix: 72 of 72 opened exactly once.
- The 4x, no-noise before/after (`ab4x.sh`) is running.

## Review items from #850 (folded in, each proved)
- **Frozen `tts`:** the press must have thread time greater than 0.
- **Hung trace:** `Tracing.end` gives up after 30 s.
- **Foreign marks:** marks are filtered to the first mark's pid:tid.

## Sibling, reported only
`KeebKerb.ts:319` and `:338` use the same pattern with `>` and `<=`. It did not miss in 600k simulated trials.

## Next
`ab4x` results, then the gates, then the PR.
