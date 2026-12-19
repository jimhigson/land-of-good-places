# HANDOFF — hot air balloon ride (`feat/balloon-ride`)

Ticket: Jim, 19 Dec 2026 — a hot air balloon ride, low over the whole park and
a little past its edge, first person from a see-through woven basket, entered
and left with the Skyride's camera glide (`core/rideGlide.ts`).

## Plan
- `src/art/models/hotAirBalloon.ts` — the balloon (primitives): woven basket
  with real gaps, ropes, burner + flame, 12-gore envelope. Owns every size.
- `src/world/balloon/` — the ride: launch deck (solid), flight path (measured
  against the built park's colliders + the Skyride's rails), boarding walk,
  glide in/out (Game.ts), pets via `companion: { beside }`.
- `/balloon` in `RIDE_DEEP_LINKS` → stall id `hotAirBalloon` →
  `World.boardStallRide`.
- Placement: runtime search over the finished world (after the world phase,
  before flowers/NPCs), like the welcome sign — no re-solve. Separate commit.

## State
- (update as I go)
