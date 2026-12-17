# Handoff — Rail Race station (platform + back-and-forth stairs over the wall)

Branch `feat/rail-race-station`, worktree `.claude/worktrees/rail-race-station`.
Engineer, Opus. Jim, 16 Dec 2026: *"like the sky cruiser, the rail race needs a
platform and stairs leading up to it (over the park wall) modelled in blender,
probably with 50% or 100% more stairs this time, and with the entrance stall at
the bottom of the stairs."*

## Findings (measured, seed 0 unless said)

- The race ring's centre line is 6.5 m outside the edge; the race ring's inner
  cart edge is ~1 m outside it, at rail height. So anything at platform height
  must stay **inside the edge line**. The park-edge leash (`Garden.ts`
  `parkEdgeLeash`, 30 m tall, inner face on the edge line) already stops her
  ever leaving the park — the stairs cannot be a way out.
- Rails stand 4.3–10.8 m over the ground at the edge, across all 16 parks.
- No room in today's parks: within ±20 m of the booth on seed 0 the strip
  inside the wall carries a path (2–4 m in) and the railway (1–8 m in). So the
  station needs its own plot in the layout, and **all 16 parks re-solve**.
- A seed-0 solve on main (park-file-probe `write`, restart 4) took 3 min 42 s.
- Sky Cruiser branch (#933) has no boarding walk yet, and plans to edit
  `parks/*.json` by script (raise its station) — conflict with this branch's
  re-solve: whichever merges second re-solves/re-runs. Boarding here stays
  the booth's own (no walk up the stairs to board).

- **Lean**: a point h up at plan radius r leans ~h·r/R out in plan (R 220),
  so a 9 m-high platform at r 50 reads ~2 m past the edge in world (x, z).
  Measure "inside the park" at a point's foot down its own up (ground ray).
  The first seed-0 accept rejected restart 2 on this (instrument bug, fixed).
- **Plan shortfall**: the drawing's metres run along the planet; 9 m of
  station covers up to 1.3 m less plan at r 110. The placer now solves the
  tower so the platform end's foot is on the edge line; the plot allows the
  slide (`STATION_PLAN_SHORTFALL`, `STATION_SLIDE`); bridge reach now 9.0 m.
- Machine load ~55 on 14 cores: a seed-0 accept attempt took 52 min and one
  speculative restart hit the 1800 s probe timeout and killed build:parks.
  Use LGP_RESTART_LANES=1 (default) and/or LGP_PARK_TIMEOUT_MS.

## Plan

1. `src/world/railRace/stationDimensions.ts` — one owner of the station's
   numbers; the Blender script reads them with `ts_const`.
2. `art/blend/rail_race_station_build.py` + `_export.py` →
   `src/art/assets/railRaceStation.glb` → `pack:rail-race-station`.
3. Layout: new plot `railRaceStation` (nearEdge), booth `near` it, on its park
   side. Arch station anchored on the station's bearing. LAYOUT_VERSION bump.
4. World: build the station on its plot, tower centre a fixed distance from the
   edge, bridge from the tower top over the wall to the edge line; mirrored so
   the first flight's foot is on the booth's side. Solids from the drawing.
5. Invariant in `test/procgen/invariants.ts`.
6. `LGP_SOLVE_ALL=1 pnpm run build:parks`, commit `parks/`.

## State

- Done, pushed: 1 dimensions leaf; 2 Blender build/export/pack (4 nodes,
  3 068 tris, 152 KB); 3 manifest plot `railRaceStation` + booth `near` it,
  LAYOUT_VERSION 7, arch from the station's bearing
  (`src/world/railRace/stationPlot.ts`); 4 `src/world/railRace/station.ts`
  (placement + build, `physics.solid(group,'mesh')`), built last in
  `RailRace`'s constructor; 5 invariant
  `railRaceBoothStandsAtTheFootOfItsStairs`; ASSET_MANIFEST row.
- Main (17 Dec): keep the plain manifest plot (Sky Cruiser is pointed at
  this approach). **No full re-solve until #933 merges**; seed 0 only for
  the first-slice preview — the other 15 seeds stay red on the draft.
- Next: `LGP_SEEDS=0 LGP_RESTART_LANES=3 pnpm run build:parks`, commit
  `parks/0.json` + `parks/manifest.json`, preview with `seed=0` pinned,
  screenshot via headless playwright, report to main. Later (after #933):
  `LGP_SOLVE_ALL=1 pnpm run build:parks`, full check + test:procgen.
