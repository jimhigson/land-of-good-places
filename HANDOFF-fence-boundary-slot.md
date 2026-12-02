# Handoff: fence-to-boundary-wall slot (#821)

Branch `fix/fence-boundary-slot`, worktree `.claude/worktrees/fence-boundary-slot`.
Scratch: `/private/tmp/claude-501/-Users-jim-dev-landOfGoodPlaces/63860b08-4a9b-4597-b7cf-7b1677887a9f/scratchpad/fence-boundary-slot/`.
Dev server port 5899 (--strictPort), headless playwright-core only.

## Findings so far
- Route centre is >= CORRIDOR_RADIUS 1.8 m inside the edge; outer fence is FENCE_OFFSET 2.0 m out,
  half-thickness 0.18; wall collision half 0.45 about the edge line. Clear slot
  = distanceToEdge(fence line) - 0.18 - 0.45. Bad band: 0 < slot < 1.24 + margin.
- Soft play boundary keeps her centre >= PLAYER_RADIUS inside the edge; the wall (top 1.24 m) keeps it 1.07.
- Precedent: PR #820 (bridge plinth), invariant `aChildNeverWedgesBetweenTheFenceAndABridgeAbutment`
  with `ParkFacts.bridgeSlots` (dropWedges + SimPlayer walk-out + control).

## Plan
- Fence.ts: where the outer fence's slot to the wall would be under body+margin, omit the outer
  fence (the wall stands in for it) and add a return from the last post to the wall, so the line
  stays sealed for the router. No route change, no re-solve.
- Invariant in test/procgen/invariants.ts + facts in parkFacts.ts, with a control.

## Status
- Issue #821 filed, told main.
