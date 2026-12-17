# HANDOFF — Sky Cruiser station (raised platform, switchback stairs, booth)

Branch `feat/sky-cruiser-station`, worktree `.claude/worktrees/sky-cruiser-station`.
Engineer, reports to "main". Dev server: my own vite on port 6731 (`--strictPort`);
kill by PID (see scratchpad `vite.pid`). Headless playwright-core + swiftshader only.

## Ask (Jim, 16 Dec 2026)
Real coaster station modelled in Blender: raised platform, back-and-forth staircase,
booth at the bottom; she walks up the stairs to board; NPCs ride when she isn't;
everything solid.

## Findings
- The kid is 2.12 m tall (KID_HEIGHT), radius 0.62, step-up 0.62. The station track
  sat at 1.1 m (STATION_HEIGHT) — her hip. A switchback for 1.1 m is two of her
  steps, so the station track is RAISED (to 3.0 m) rather than building at 1.1 m.
- Raising without re-solving: precedent `scripts/recarve-cruiser-window.mts` edits
  stored profiles + pylons and restamps the manifest. Station carve is
  `h = S(1-e) + raw*e`, so a new S shifts each control by dS*(1-e_station)*e_castle.
- Station poses: candidates side x shift x end, chosen clear of solids and paths.
  Recorded as built decision `cruiserStation`; for checked-in parks the choice is
  made against the finished hydrated world by a one-off script.
- Lap is 52-110 s, so idle NPC laps must not make her wait a whole lap.

## Decisions from main (17 Dec)
- Place the station as an ordinary manifest PLOT pinned near the stall (Rail Race
  precedent: `railRaceStation` plot, booth `near` it, on feat/rail-race-station).
  Layout solver backtracks on plots; paths/scenery keep off plots. Castle-carve
  refusal only if the plot cannot express it.
- Full re-solve LAST: after model + boarding + NPCs; fetch+merge origin/main first.
- Send the first-slice preview as soon as the station stands on seed 5 or 8.

## Plan / state
1. [x] dimensions leaf `src/world/coaster/cruiserStationDimensions.ts` (owns STATION_HEIGHT)
2. [x] raise script + run on 16 parks (`scripts/raise-cruiser-station.mts`)
3. [x] planner `procgen/world/coaster/station.ts` (+ stairs-foot ground check), geometry
   `cruiserStation.ts`, adapter `stationWorld.ts`, built decision `cruiserStation`.
   Fits only seeds 5, 8 on today's parks (`scripts/place-cruiser-station.mts`).
4. [x] Blender build/export/pack (`art/blend/cruiser_station_*.py`, GLB 161.5 KB)
5. [x] in game: `stationBuild.ts` builds + solids it; cart stops at the deck. NB the
   file is NOT `CruiserStation.ts` — macOS is case-insensitive and that name
   clobbers `cruiserStation.ts`.
6. [x] boarding walk `stationWalk.ts` (up from booth, down to foot), NPC idle laps
   (2 kids, 7 s dwell, cart hurries home at 20 m/s when she asks).
7. [ ] record poses on seeds 5/8, first-slice preview + screenshot to main
8. [ ] plot approach (manifest plot + LAYOUT_VERSION bump + pose from plot + invariant),
   reachability instrument with a control, merge main, `LGP_SOLVE_ALL=1 pnpm run build:parks`
9. [ ] ASSET_MANIFEST.md entry, final report
