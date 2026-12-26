# Golden hour (feat/golden-hour, on feat/weather)

- `src/world/sunArc.ts`: the sun's place for a clock time. Same until noon, hangs low 0.65 to 0.755, sets 0.03 of a day later than before. All in fractions of a day, so it follows DAY_LENGTH_SECONDS.
- `src/world/DayNight.ts` `SKY_KEYS` from 0.59 on: the colours. `weathered()` belongs to the weather agent and mutes them under cloud.
- Pictures: `/private/tmp/claude-501/s/721454580087/scratchpad/golden/` (`go.sh views times weather`; dev servers 6451 before, 6452 after).
- Not done: CI, frame time, a real phone.
