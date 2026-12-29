# Ferris wheel gate (branch fix/ferris-booth-2, PR #1258)

Jim, 29 Dec 2026: booth hard to find, bigger, a bit further out, "integrated with the ride, but also obvious"; dead path by it to go; check where she gets off; the keeper talks to her (GAME_DESIGN.md, "The space ferris wheel, remade").

- `wheelPlan.ts` owns it all: the gate's line, booth, post, pier, exit, talking spot, way in.
- Park 5 was refitted, not solved: `scripts/refit-ferris-gate.mts` from 2ee0bfda4's park.
- The talk: `world/ferrisWheel/boothTalk.ts` (at boot) and `keeperTalk.ts` (loaded with the pets' invitation). Links: `/ferris?talk=full`, `?talk=short`; `?car=moon` skips it.
- Invariants: `theFerrisGateIsPartOfTheWheel`, `everyPathLeadsToSomething`. Check: `check:ferris-choice` (`CHECK_FERRIS_CHOICE_ONLY`, `_TIMES`, `_WAIT` narrow it).
