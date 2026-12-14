# Handoff: check:tap-dash seed 5 pin, re-found on park 5 restart 7

Branch `fix/tap-dash-park5`, from `df39b5188` (feat/bigger-ballpit, PR #909).
No PR, no merge, `parks/` untouched. Method: commit 08914aa11's message.
**DONE** — pin committed in 65dc106bb + 4971b8ab7 (cherry-pick both, or just
4971b8ab7's tree for `scripts/check-tap-dash.mts`).

## Baseline (df39b5188, both fixes in)

`pnpm run check:tap-dash` exit 1: seed 5's pin
(-87.81, 57.44) → (-46.20, -35.49) no longer routes. The child throws, so the
parent dies before seeds 0, 9, 13 report.

## The new pin (seed 5, 157.6 m)

(91.937, 21.761) → (-50.368, 70.833). Starts on the track side of the railway
fence, off her map: held up, she hops on (the hop fix); then brushes the water
gun rack on the water fight lawn at (51.1, 31.4) and dashes again once clear
(the DASH_CLEAR_AHEAD fix). Traced frame by frame.

Real check on 4971b8ab7, door to door, 1/60 / 1/30:

| run | exit | pin | runtime |
|---|---|---|---|
| both fixes in | 0 | 4.20 / 4.20 s | 55 s |
| hop fix out | 1 | 4.53 / 4.53 s | 50 s |
| clear-dash out | 1 | 4.57 / 4.57 s | 52 s |
| both out | 1 | 4.92 / 4.93 s | 51 s |

Each control: 5 FAILs, each naming a pin; seeds 0, 9, 13 reproduce 08914aa11's
numbers exactly. Pets on the pin (probe): 3.74 / 3.62 m (limit 5).

Controls are the source edits of #901 reversed, in TapNavigator.ts:
hop out = `(this.sinceProgress > HOP_SECONDS || this.player.blocked)` →
`this.sinceProgress > HOP_SECONDS`; clear-dash out = delete the
`else if (... clearAhead(... DASH_CLEAR_AHEAD))` line.

## How it was found (for the next re-solve)

A throwaway probe (not committed) copying the check's child: same park
build, reset and stride loop, with both fixes switchable per run. Its own
control: seed 0's pin reproduced 08914aa11 exactly, and seed 0's dropped pin
gave 3.88 s, no bite.

- 16,065 routes drawn over the whole park (5 streams), 1,150 longest scanned:
  none red under all three. Where the hop bit (starts at x 78-93, z 21-23)
  the clear-dash added only 0.15-0.2 s; where the clear-dash bit (x 80-93,
  z 26-29) the hop did nothing.
- Starts drawn by the same stand test in small discs at (92, 21.7) r2.5,
  (88, 22.5) r4 and (82, 22.7) r4, ends anywhere: dozens bite all three at
  both frame steps. 157.6 m had the widest margins (0.15 s under, 0.18 and
  0.22 s over).

## Finding, not this ticket

Park 5's east side has dashes late WITH BOTH FIXES IN, which neither fix
touches and which the check's own draws do not hit: e.g. 187.6 m
(80.54, 28.10) → (34.66, -61.91) at 4.68 / 4.70 s under every variant;
199.8 m (87.62, 28.54) → (9.78, -79.60) at 4.47 s; 189.0 m
(87.90, 29.03) → (-61.24, -42.65) at 4.42 / 4.43 s.
