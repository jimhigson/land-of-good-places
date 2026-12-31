# The hotel's windows

- `src/world/hotel/towerWindows.ts` owns it: a window is lit if its own draw, made afresh every 72 s to 8 min of the park's clock, is under the share lit at that hour. Worked out in the windows' shader; `World.ts` only sets the time.
- Self-lit by night: anything that redoes the light on surfaces should leave `lightsTowerWindows`' material alone.
- `check:served-tower-windows` (shard 22). With `PLAIN=1` it looks at the windows as they were, and must go red.
- The tuning is held down by one figure: at most 14 windows change in a second. A steeper evening or shorter whiles break it.
