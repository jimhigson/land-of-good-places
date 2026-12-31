# Handoff: the park laid out again (`fix/relay-park`)

The one new layout with every input: hills 12.9 m high, planet radius x 0.9 (finished value),
area x 1.2 (measured on the finished ground), the Penguin House's plot, the 9.46 m road.
Judged by solve rate over restarts of seed 5; never by loosening a rule or raising a budget.

- Solve one: `LGP_SEED=5 LGP_PARK_RESTART=r LGP_SOLVE=1 node --import ./scripts/ts-extension-resolver-register.mjs scripts/park-file-probe.mts solve <out>`,
  judge it: `LGP_SEED=5 LGP_PARK_FILE=<out> node ... scripts/park-attempt.mts`.
- `feat/penguin-house` is merged in: its outside is not built yet, so `PENGUIN_HOUSE_IN_PARK` stays
  false until its engineer builds the house on the plot (`penguinHouse` in `parkManifest.ts`).
- Before: 0 of 14 restarts at the old numbers with the gentle Skyride.
- Adopting a solved file without solving again: copy it to `parks/5.json`, stamp its line with
  `stampManifestLine` (`scripts/lib/parkFiles.mts`; layout digest from `park-file-probe.mts hydrate`),
  `LGP_SEEDS=5 pnpm run save:park-answers`, then `pnpm run build` (saves `src/art/farShapes.json`).
- The first accepted park (4d7e769f3) stood the fireworks' picnic and a light pole on the Penguin
  House's empty plot. Mended: `procgen/world/picnicLawn.ts` keeps a lawn before planting.
- Known and left: 1.6 m of lawn between the gateway's paving and the first path, on main too.
