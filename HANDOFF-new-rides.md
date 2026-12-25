# New rides (#1073): fast coaster, log flume, bigger park

Branch `feat/new-rides`. Lead owns park size, coaster, cameras, shared hookups; a second engineer may take `src/world/flume/`.

- Park size is worked out in `src/world/parkSize.ts` from `src/world/plotRadii.ts`. Add a plot there and the park (and planet) grow. Planet growing with the park awaits Jim's yes.
- The size refactor reproduces 1.0416 / 220 exactly, so parks are unchanged by it.
- `check:boot-chunk` is red on `main` too: 5136 KB against 5120 (25 Dec, ecb95178d).
- Parks: prove on seed 5 only; all eight solved once, at the end, with both rides in.
