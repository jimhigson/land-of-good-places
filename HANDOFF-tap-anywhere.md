# Handoff: tap-to-walk goes wherever she taps, hopping where it must

Branch `feat/tap-anywhere`. Ticket: Jim, 19 Dec 2026 — stop refusing taps (train
track), route by jumping (fountain water, beds, low obstacles), slide and castle
roof reached by walking up the slide.

## Design (as built)

- `NavGrid` **hops**: `findRoute(..., out, free = true)` (her taps only; pets and
  crowd never) adds edges from `hopsFrom(node)`: along each of 8 directions, if
  the next cell has no level within a step, every level in the next
  `JUMP_CELLS` (5) cells with rise <= `JUMP_RISE` (her apex, 1.28 m) or drop <=
  `JUMP_DROP` (10 m) is a hop if `hopClear` (floors and her body at the top of
  the hop, in the take-off's up frame). Cost = length + `JUMP_COST` (40 cells) +
  8 cells per metre dropped. Cached per node per lattice generation.
- Hop landings are rigid in smoothing and flagged: `lastRouteJumps` /
  `lastRouteHeights` (and `RouteRequest.jumps` / `.heights`, `.free`).
- Her flood (`canReach`, used by the tap pick) includes hops.
- **Closures** on her map (`playerNavGrid` → `{ roam: true }`): a closure marks
  levels `CLOSED_LEVEL` instead of shutting them; closed nodes cost x4
  (`CLOSED_COST`). Flag lives in `nodeSample`'s bit 128 (`STAND_MASK` for the
  stand point).
- `TapNavigator`: on a hop leg (`routeJumps[routeIndex]`), presses jump when
  near the take-off or blocked, every 0.3 s while on the ground; doesn't retire
  a hop landing until she is on its level; dash eases down to the next take-off.

## Measured (seed 5, scripts/scratch-tap-anywhere.mts — scratch, not committed)

Before: fountain water 0/4 reachable, track 1/6, castle roof no.
After: fountain water 4/4 (1 hop), track 6/6, slide already 5/6 (top point has no level).

## Open

- Her flood took 3.2 s with hops (profiling). Needs to be cheap.
- Castle roof probe points still to be placed on the roof itself.
- Boot headless and tap; PR.
