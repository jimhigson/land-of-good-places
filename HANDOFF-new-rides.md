# New rides (#1073) — handoff

Branch `feat/new-rides`, worktree `.claude/worktrees/new-rides`. Rollercoaster, log flume, a park whose size follows from its attractions.

- **Park size**: `src/world/parkSize.ts` from `plotRadii.ts`. Growth ×1.24, area +54%, planet 220 → 272.9 m (same edge steepness). A new ride = one row in `PLOT_RADII` + manifest + anchor.
- **Shared by both rides**: `src/world/thrillRide/` — `ThrillRide` (train by the clock, boarding, letting go), `shots.ts` (eyes / her / outside through one camera), `station.ts`, `frame.ts`, `wind.ts`. `World.thrillRides`, `Game` hooks every ride in that list. Lazy chunk per ride (`fastCoaster/part.ts`), fetched in `main.ts`'s `loadGame`.
- **Coaster**: `src/world/fastCoaster/` — `circuit.ts` (shape, speed, banking), `track.ts`, `train.ts` (a stand-in until the Sculta train). `check:fast-coaster` = `scripts/check-fast-coaster.mts` (not yet in the `check` chain).
- **parks/5.json is provisional**: restart 0, not accepted. Its faults: thin bushes (budget must follow the park's area), ride not warped (13 cm rule), welcome sign on the railway (layout luck?), coplanar faces in the stand-in train. The other seven parks are still today's and do not fit the new size: only `?seed=5` works on this branch. All eight are solved once at the end, with both rides in.
- **main is already red** on `check:boot-chunk` (5136 KB over 5120), without this branch.

Left: warp the ride onto the planet, Sculta train + station, wheelchair lift (from #980), queueing children, map picture, invariants, flume (second engineer), final solve of all eight.
