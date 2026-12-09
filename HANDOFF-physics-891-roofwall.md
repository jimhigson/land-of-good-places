# HANDOFF: physics-891-roofwall

Branch `feat/physics-891-roofwall` (off `origin/feat/physics-891`). Two tasks.

## 1. The roof garden's guard (Jim, 9 Dec 2026)

A jump from the 0.55 m kerb lands on the 1.60 m merlons and then off the castle
(no ground under the roof garden). Jim chose an invisible wall above the
battlements (not raising them, not moving the kerb).

- `Shell.ts`: `ROOF_GUARD_SOLID`, `ROOF_GUARD_TOP`, `addRoofGuard(physics, roofGroup)`.
  Cuboids over the merlons' footprint (the ring is `CASTLE_MERLON_DEPTH` wide about
  the outer face line), from `ROOF_BATTLEMENT_TOP` (1.60) to `ROOF_GUARD_TOP`,
  with the slide's gap (+Z) and the lift's gap (-X) left open like the parapet's.
  Called from `Building.ts` beside `addLobbyBackWall`.
- Height = a step (`BUILDING_STEP_UP`) over the highest her feet reach on the
  roof = max(step + jump apex = 1.90, trampoline pad 0.32 + 17 m/s launch apex
  8.50 = 8.82) = **9.44 m**. The trampoline binds: unguarded, a 13 m/s bounce
  crosses the rim 1.5-1.9 m up and a 17 m/s one 7.2 m up (probe, seed 5).
  `Trampoline.ts` now exports `TRAMPOLINE_SURFACE_HEIGHT` (was a literal 0.32).
- `scripts/check-benches.mts`, rampart clause: keeps the guard in its alone-world,
  re-jumps the same lanes with the guard out (control), and a new bounce clause
  (3 launches x 16 bearings from the pad, guard in / guard out).
- `scripts/check-solids.mts`: the guard is a `NOT_ROOF_KINDS` entry.
- ARCHITECTURE.md: new "Invisible blockers" section, the list of every `(not drawn)` solid.

Measured (seeds 5 and 0, `check:benches`): rampart jump lanes over the rim 18 of
18 -> 0 of 18 (guard taken out again: 18 of 18); trampoline flights over the rim
0 of 48 with the guard, 10 of 48 without. With the guard unregistered the clause
is red (18 lanes, first +x -11.6 m along feet 1.70 m up on seed 5, 1.61 on seed
0; 10 flights, first a 13 m/s bounce 1.57 m up); with a jump-sized guard (2.52 m)
only the bounce clause is red (9 of 48, first 17 m/s at 7.23 m up).
`check:castle-floors` seed 5 green; `check:castle`, `check:castle-towers` green.
`check:solids`' castle roof garden clauses are all green now (the base had
"no roof reached - 18: a roof garden turret's top"; the guard stops the jump
that put her there). Standable cells on the roof plate (0.25 m grid, seed 5):
68 of 25576 differ with the guard in, all beyond the merlons' inner face.

Open, not mine, identical on the base branch (60e223bd): `check:benches` stays
red on 36 bench head-on lines ("let a body 0.155 m into the wood", all 18
benches); `check:solids` has 12 other red clauses (hotel, reptile house, park
edge pushes, low walls; its hotel place-counts and "places she stood on" differ
run to run under load, so it is also flaky); `check:slide-rider` fails on
"the chute or the castle stands between a trackside camera and the child on 5
of 527 frames" (a mesh/ray test, no physics). Not compared against the base:
`check:exits`, `check:nav-spaces`, `check:pet-slide` (all heavy, ran out of time).
Pre-existing and not touched: walking out of the roof garden's slide gap drops
her 127 m (the gap is a door; the guard leaves it open like the parapet does).

## 2. check:flat-primitives

19 hits -> exit 0. Real fixes: `parkLayout.ts` asks `upAt` (the park's own up)
instead of turning +Y by the tilt; `crowd-lab3.mts` uses `INDOOR_UP`. The rest
are false positives or flat labs/rooms and carry `// flat-ok: <reason>` (CharacterBody,
SlideBody: comments only). No change to the check or its baseline.
