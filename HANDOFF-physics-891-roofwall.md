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

Open, not mine: `check:benches` stays red on 36 bench head-on lines
("let a body 0.155 m into the wood", all 18 benches, identical on the base
branch) and the other `check:solids` clauses (hotel, reptile, edge pushes) were
already red on the base branch; see the report.

## 2. check:flat-primitives

19 hits -> exit 0. Real fixes: `parkLayout.ts` asks `upAt` (the park's own up)
instead of turning +Y by the tilt; `crowd-lab3.mts` uses `INDOOR_UP`. The rest
are false positives or flat labs/rooms and carry `// flat-ok: <reason>` (CharacterBody,
SlideBody: comments only). No change to the check or its baseline.
