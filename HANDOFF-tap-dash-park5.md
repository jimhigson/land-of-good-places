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

## Probe (untracked, delete at end)

`scripts/tmp-tapdash-probe.mts` + temporary `globalThis.__PROBE_NO_HOP` /
`__PROBE_NO_CLEAR` flags patched into TapNavigator.ts (uncommitted). Draws
PROBE_DRAWS routes on a separate stream, scans the PROBE_TOP longest: both-out
at 1/60 and 1/30 first, then in / no-hop / no-clear, then pets on finalists.

Instrument controls (park 0 unchanged since 08914aa11):
- seed 0's pin reproduces 08914aa11 exactly: in 4.20/4.20, no-hop 4.43/4.47,
  no-clear 4.40/4.40, both out 4.73/4.77; pets 3.71/3.59 m.
- seed 0's dropped pin (75.2, 41.8)→(-43.4, 51.2): 3.88/3.90 both out, no bite
  — as 08914aa11 said.

## Scan A (stream 7777: 3203 routes of 3500 draws, longest 201.9 m, top 150)

No route bites all three. Closest (in / no-hop / no-clear / both, 1/60 / 1/30):
- 174.5 m (88.60, 22.25)→(-49.92, -25.54): 4.03/4.07; 4.38/4.40; 4.23/4.23; 4.58/4.60 — no-clear green.
- 185.9 m (88.63, 22.88)→(-59.53, 2.26): 4.07/4.07; 4.32/4.33; 4.27/4.27; 4.62/4.60.
- FINDING (not this ticket): 189.7 m (-77.83, -33.75)→(69.68, 53.46) is 4.43 s
  with BOTH fixes in (no-clear 4.67) — a slow dash the check's own draws miss.

## Seeds 0, 9, 13 are fine

Real check with seed 5's dead pin deleted (temp copy
`scripts/tmp-check-tap-dash-nopin5.mts`, untracked): exit 0, all clear —
their pins pass with both fixes in, and seed 5's own draws are green.

## Streams 1-4 (3500 draws each, top 250 each): nothing bites all three

Two kinds of route on park 5:
- starts at x 78-93, z 21-23 or (29, 1.7), (54, 9): the hop bites (+0.25-0.33 s)
  but the clear-dash adds only 0.15-0.2 s — no-clear green.
- starts at x 80-93, z 26-29: hop irrelevant (in = no-hop), clear-dash +0.27 s,
  but most are ALREADY LATE with both fixes in (4.37-4.68 s): a slow-dash spot
  on park 5's east side. Finding, not this ticket. E.g. 187.6 m
  (80.54, 28.10)→(34.66, -61.91) is 4.68/4.70 under every variant.
- closest: 167.3 m (91.996, 21.72)→(-59.05, 43.14): in 4.12/4.13, no-hop
  4.33/4.33 (green by 0.02), no-clear 4.57/4.57, both 4.92/4.93.

## Status

- [x] scan A, streams 1-4 — nothing
- [ ] targeted: starts drawn in discs (92,21.7,r2.5), (88,22.5,r4), (82,22.7,r4)
  (`PROBE_FROM=cx,cz,r`), ends anywhere
- [ ] pin in the file, real check green + 3 controls red
