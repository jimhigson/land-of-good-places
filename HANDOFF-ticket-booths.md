# Ticket booths beside their rides (Jim, 26 Dec 2026)

- Asked: a booth only for ground rides with no obvious door: Dodgems, Water Fight, balloon; the ferris wheel's name on the wheel.
  None at the Rail Race, Rollercoaster, Log Flume, Skyride or slide. Fireworks stays.
- Rule: `src/world/ticketBooth/spots.ts`. More booths: a line in `booths.ts`, one in `BOOTH_RIDES`, and the stall's `prop`.
- Invariant: `rideBoothsStandByTheirRides`. Model: `pnpm run sculpt:ticket-booth`.
- Balloon: its booth is chosen with its deck in `src/world/balloon/site.ts` (what the camera sees, off the envelope), its stones in `steppingStones.ts`.
- parks/5.json: made by `scripts/refit-ticket-booths.mts` from main's; redo it from main's whenever main changes the file, then `validate:parks`.
- If the race lanes (#1202) land first: `LGP_SEED=5 pnpm run refit:race-bars` after the merge.
- The Water Fight's flecks are main's (#1203). Do not merge; report to the Overseer.
- The rule's clearances are the path router's own (`ROUTER_CLEAR`). Without them 27 of 48 bearings got a first spot the router always refuses, and fresh parks did not solve (0 of 5). Now 5 of 7 starts of seed 5 solve; main solved 4 of 5.
- State, 27 Dec: main merged to d17bc6636, park 5 accepted and stamped, checks done. Red on main too: `stall-accommodate` (Keeb house, 3 sides), `flat-primitives`, `rail-race` (#1190).
