# Ferris wheel gate (branch fix/ferris-booth-2)

Jim, 29 Dec 2026: booth hard to find, bigger, a bit further out, "integrated with the ride, but also obvious"; dead path by it to go; check where she gets off.

- `wheelPlan.ts` owns it all: the gate's line, booth, post, pier, exit spot. `exit.ts` computes the exit (no longer in the park file).
- Park 5 was refitted, not solved: `scripts/refit-ferris-gate.mts` from 2ee0bfda4's park.
- Model: `art/sculta/ferris_kiosk.sculta`.
- To do: invariants (booth, exit, no path ends at nothing), checks, docs.
