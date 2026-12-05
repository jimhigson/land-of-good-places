# Handoff: #851, a won claw round with no prize reveal

Branch `fix/claw-reveal-851`, off main 5bbe78e5. It is separate from #850, and the two touch different files.

## Root cause (found)
In `ClawGame.updateCapsules`, the `opened` event was detected as
`capsule.t >= CLAW_REVEAL_OPEN_AT && capsule.t - dt < CLAW_REVEAL_OPEN_AT`.

Taking `dt` back off the clock can land exactly on 0.5 in floating point. When it does, no frame crosses: the capsule hops out, stays shut, and `won` fires with no `opened`, so the prize, its name and its chime never come.

Browser frame times make this common. The stamps are vsync-aligned and coarsened to 0.1 ms, so the clock's true value often hits 0.5 exactly.

In the browser, under the SIGSTOP noise harness (scratchpad `claw851/`), 1 run in 36 recorded the events "dropped grabbed in-the-chute out-of-the-door won", with no `opened`. The check had read correctly: it waited 5.6 s and no prize ever showed.

## Fix
Keep the clock's value from before the frame (`before`) and test `before < X && t >= X`.

## Guard
`test/arcade/clawGame.test.ts`, "the reveal opens on every win". It plays 600 won rounds on browser-shaped frame times: 60 and 120 Hz, steady and with 25% of frames missed, seeded.
- On main: red, 119 of 600 never opened.
- With the fix: green, 600 of 600.

## Sibling, reported only
`KeebKerb.ts:319` and `:338` use the same pattern with `>` and `<=`. It did not miss in 600k simulated trials.

## Next
Run the browser campaign on the fix (`campaign.sh b`), then the gates, then open the PR.
