# Handoff: check:tap-dash seed 5 pin, re-found on park 5 restart 7

Branch `fix/tap-dash-park5`, from `df39b5188` (feat/bigger-ballpit, PR #909).
No PR, no merge, `parks/` untouched. Method: commit 08914aa11's message.

## Baseline (df39b5188, both fixes in)

`pnpm run check:tap-dash` exit 1: seed 5's pin
(-87.81, 57.44) → (-46.20, -35.49) no longer routes. The child throws, so
the parent dies before seeds 0, 9, 13 report — their pins are unproven until
seed 5 is fixed.

## Controls (as 08914aa11)

`src/entities/TapNavigator.ts`, temporary edits only, never committed:
- hop out: `(this.sinceProgress > HOP_SECONDS || this.player.blocked)` →
  `this.sinceProgress > HOP_SECONDS`
- clear-dash out: delete the `else if (... clearAhead(... DASH_CLEAR_AHEAD))`
  line
- both out.

## Status

- [ ] candidate search on park 5 (probe: untracked `scripts/tmp-tapdash-probe.mts`)
- [ ] pin in the file, real check green + 3 controls red
