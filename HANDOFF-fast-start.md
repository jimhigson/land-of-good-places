# Faster start on deep links (perf/fast-start)

Jim, 27 Dec: a link straight into the game shows blank blue for seconds; and
what is a question about the park belongs to park generation, not to a boot.

- Saved answers: `src/world/prebuilt/answers.ts`, `pnpm run save:park-answers`.
  `pnpm run build` reruns it (`scripts/save-start.mts`, about 15 s, nothing if
  the source is unchanged) and fails if it cannot. Commit what it changes.
- Far-away shapes: `src/core/farShapes.ts`, `pnpm run save:far-shapes`. The
  build reruns it too.
- `check:start-work` counts what an opening works out; `check:boot-chunk` holds
  the page to naming every boot chunk and the physics engine.
- "Same park" was proved by comparing every object, attribute, instance and
  collider with main's, but for the ball pit's balls, which the engine turns by
  a hair with each step it takes.

Step one is on main (#1223). Step two (#1217): the build saves the answers
itself; paths are drawn once; the buried kerb and the ball heap are read.

Not done, of about 2.7 s on a quiet Mac: the crowd's map reading every solid
(100 ms); starting the sound (120 ms); the buttons' pictures (150 ms, but about
390 KB as files); building the mall's shops only at its door. The rest is
building the park itself, spread thin.
