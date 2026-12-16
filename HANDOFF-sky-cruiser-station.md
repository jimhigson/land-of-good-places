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

## Plan / state
1. [ ] dimensions leaf `src/world/coaster/cruiserStationDimensions.ts` (owns STATION_HEIGHT)
2. [ ] raise script + run on 16 parks
3. [ ] station planner + decision plumbing + record poses
4. [ ] Blender build/export/pack (`art/blend/cruiser_station_*.py`)
5. [ ] `CruiserStation` in game, cart stops at the platform, old deck gone
6. [ ] boarding walk, NPC idle laps, exit at the stair foot, invariant
