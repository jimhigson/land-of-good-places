# Less memory in the park (branch `fix/less-memory`)

Nothing on screen may change. Measured in Playwright's WebKit at iPhone size
with macOS `footprint`; totals wander by about 50 MB, so run a control.

Done, one commit each:

- `src/core/paintedTexture.ts`: painted textures drop their canvas once uploaded
  and paint it again if asked (a new texture upload, a lost graphics context).
- `src/physics/shapes.ts`: the walking grid's shapes are 32-bit, and trimmed.
  The grid built from them has the same cells (seeds 1 and 5).
- `src/physics/Physics.ts`: Rapier's JavaScript copy of each shape is dropped.
- `vite.config.ts`: built scripts hold no character past U+00FF.
- `src/world/DayNight.ts`: the shadow blur's target has no depth buffer.

Left, biggest first: about 170 MB of the JavaScript heap is holes left by what
boot throws away (`findPicnicSite`, `KerbCover`, `refusalsOf`); models are held
as text inside the scripts; the shadow map is 2048 square on phones (a smaller
one would be seen, so it is Jim's to decide).
