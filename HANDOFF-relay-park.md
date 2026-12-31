# Handoff: the park laid out again (`fix/relay-park`)

The one new layout with every input: hills 12.9 m high, planet radius x 0.9 (finished value),
area x 1.2 (measured on the finished ground), the Penguin House's plot, the 9.46 m road.
Judged by solve rate over restarts of seed 5; never by loosening a rule or raising a budget.

- Solve one: `LGP_SEED=5 LGP_PARK_RESTART=r LGP_SOLVE=1 node --import ./scripts/ts-extension-resolver-register.mjs scripts/park-file-probe.mts solve <out>`,
  judge it: `LGP_SEED=5 LGP_PARK_FILE=<out> node ... scripts/park-attempt.mts`.
- `feat/penguin-house` is merged in: its outside is not built yet, so `PENGUIN_HOUSE_IN_PARK` stays
  false until its engineer builds the house on the plot (`penguinHouse` in `parkManifest.ts`).
- Before: 0 of 14 restarts at the old numbers with the gentle Skyride.
- `parks/5.json` is still the old park, and does not load on this source, until one is adopted:
  `LGP_SEEDS=5 pnpm run solve:parks -- --force`.
- Left: adopt a park, `check:prebuilt-park` and `check:stall-accommodate` back to park 5,
  `check` / `build` / `test:procgen`, look at it in a browser, measure crowd, draws and frame time.
