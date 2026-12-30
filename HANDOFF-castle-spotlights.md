# Castle spotlights and pauses (PR #1324)

- `core/hallLightShader.ts`: the hall's own light, per pixel, in every lit material. Its box and trench are asked on the castle's plan (the walls lean out as they go up from the planet).
- `coaster/hallRun.ts`: everything about speed in the castle. A pause at each knight, one train in the hall at a time, others wait 18 m short of it with its doors shut. The stops come from where the knights stand (`castleShow/frontRow.ts`) and an upright phone's view, so they follow the hall in any park. Outside it a car goes at its own speed, as before.
- `Coaster`: departures are at least one hall's worth apart (`headway`), so on the timetable no train waits at the castle. If the station sends one sooner, it queues there.
- `CastleShow.attend`: which knight is lit and waves (train standing at him, or her within 4.6 m by herself).
- `check:castle-show` parts 5, 8 and 9. MUTATE=onward, crowd, lamps, waves, glance.
- `parks/5.json` carries saved walking answers that follow the show's solids. After #1297 lands: merge, take main's `parks/`, run `pnpm run build:parks` (saves the answers again, no solve).
- Known on main too: `check:coplanar` has a seam at `great-hall-diners-1/crowd`.
