# Faster start on deep links (perf/fast-start)

Jim, 27 Dec: a link straight into the game shows blank blue for seconds; and
what is a question about the park belongs to park generation, not to a boot.

- Saved answers: `src/world/prebuilt/answers.ts`, `pnpm run save:park-answers`.
  Rerun after any change to what is solid outdoors, and when merging main.
- Far-away shapes: `src/core/farShapes.ts`, `pnpm run save:far-shapes`. Rerun
  when a model changes.
- `check:start-work` counts what an opening works out; `check:boot-chunk` holds
  the page to naming every boot chunk and the physics engine.
- "Same park" was proved by comparing every object, attribute, instance and
  collider with main's, but for the ball pit's balls, which the engine turns by
  a hair with each step it takes.

Not done, in order of size (warm, busy Mac, of about 3 s): the crowd's map
reading every solid (100 ms); starting the sound (125 ms, now overlapping the
downloads); reading what is drawn for the balloon (40 ms); path settling (45 ms).
The rest is building the park itself, spread thin.
