# Golden hour (feat/golden-hour, on feat/weather)

- `src/world/sunArc.ts`: the sun's place for a clock time. Same until noon, hangs low 0.65 to 0.755, sets 0.03 of a day later than before. All in fractions of a day, so it follows DAY_LENGTH_SECONDS.
- `src/world/DayNight.ts` `SKY_KEYS` from 0.59 on: the colours. `weathered()` belongs to the weather agent and mutes them under cloud.
- Pictures: `/private/tmp/claude-501/s/721454580087/scratchpad/golden/` (`go.sh views times weather`; dev servers 6451 before, 6452 after).
- Not done: CI, frame time, a real phone.

## Settled 26 Dec, after Jim approved the look

- **Day length:** everything is a fraction of the day. Nothing here assumes 150 s; `DAY_LENGTH_SECONDS` changes in its own PR.
- **Sunny weather** no longer burns out: the weather's own fade (44ea5870f). At the fountain 13 % of the picture is at full red at 0.60, 11 % at 0.65, 4 % at 0.745 (it was 43 %).
- **With all-toon, the outlines and the bulb flare** merged in a local trial: lamps and bulbs come on at 0.78, no clash.
- **Cost:** three whole evenings, before and after, desktop WebKit at 2x: 7.5 to 8.5 ms before, 6.9 to 7.5 ms after. No shader made. The sun's shadow map is redrawn less in a day (2196 before, 1899 after, at 120 fps and 150 s), but in the last stretch before sunset almost every frame.
- Not seen on a real phone.
