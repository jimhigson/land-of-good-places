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
edge pushes, low walls). **Corrected 9 Dec:** I wrote that its hotel place-counts differ
run to run under load. They do not: I had compared two different builds (see the roofwall2 section).); `check:slide-rider` fails on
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

## roofwall2 (follow-ons, 9 Dec)

1. **Gaps, measured, nothing built** (real `Player` + real `World`, seed 5, `enterCastleSpawn(2, ...)`):
   - Slide gap is x 17.5..21.45 (the plate ends at 21.45, the gap's last metre is the +X corner).
     Walking in boards the slide **by arriving**: `Building.checkRideTriggers` fires within 1.9 m of the pad
     (20, 14.56), no press, no height test (a bounce over the pad boards it in the air). The 1.9 m circle
     leaves a strip x 17.5..18.1 on the west: lanes x 17.6-18.1 walk out and fall (34 m at 3 s, 689 m at
     10 s, ~20 000 m at 60 s); lanes x >= 18.2 board at ~0.4 s.
   - A fall has no floor and no rescue in code (only the menu's Next day, `Game.nextDay`).
   - main leashed her: `Building.ts:1625 setPlayBounds(castleFloorBounds(floor))`, a rectangle at ROOF_EDGE
     (21.45 x 15.8) plus the lift shaft, applied at every height by `Collision.resolve` a body radius inside
     (`boundaryShortfall`): at the slide gap she stopped at z = 15.18. Read, not run.
   - Lift gap: on foot the closed door stops her (x -20.67). No bounce threads it (270-290 deg, 0.5 deg steps,
     13 and 17 m/s, seed 5). The one bounce of 48 that left through a doorway left through the **slide** gap
     (17 m/s, bearing 45, 1.0 m up, (19.7, 15.8)); in the real game it boards the slide first.
2. `check:benches` head-on: the bench solid was exactly the drawn wood; the clause measured the wrong body
   (see the commit). Green on seeds 5 and 0, red under `BENCHES_PROVE=short|fat`.
3. `check:solids` hotel counts: no run-to-run difference found. Three runs on one build (hotel census only;
   one under six busy loops, load average 11) gave identical lobby counts (4978 places, 34 not home, first at
   (-599.34, 0.01, 638.99), 897 stood on). Counts move with the **build**: roof guard in 4978/34, roof guard
   out 5025/81 (also with a fresh `Girl` per census), five unrelated colliders at x 90000 instead of the guard
   5025/81. The first 4908 walking cells are identical; the difference starts at the first run-and-jump landings
   (2 cm). No wall-clock budget or RNG in the census (`performance.now` only feeds cost lines).

## roofwall3 (9 Dec): the slide gap closed at the plate's edge

`addRoofGuard` (Shell.ts) gains a piece across the slide's gap: x from the gap's start to the ring's east
end, z from `outerZ` (= `ROOF_EDGE_Z`, 15.78) for 0.5 m, floor (0) to `ROOF_GUARD_TOP`; named
`ROOF_GUARD_EDGE_SOLID`. A body stops with its middle at z 15.151 (the old engine's edge: 15.16). check:benches
has a slide-gap clause (14 lanes x 17.6..20.2, all stopped, control with the piece out: 14 of 14 fall) and the
slide's doorway is no longer a "door" in the bounce clause. Real Player on seed 5: lanes x >= 18.2 board at
0.53, 0.50, 0.40, 0.37 s (same as before to the first decimal); lanes x 17.6-18.1 are held at the wall, slide
east along it (the kerb end pushes them) and board at 0.77-0.97 s; a bounce over the pad boards in the air (1.80 s);
a bounce at the gap's west edge now boards too (it left the roof before). check:slide-rider output is identical
to the base's (it fails the same 5 of 527 trackside frames). `boundary.ts`'s stale `Building.boundTo` credit is
corrected: what holds her is solid (kerb, merlons, the guard, the lift door).
