# HANDOFF: the axolotl in the fountain (#1070)

Branch `feat/fountain-axolotl`. See it at `/axolotl`.

- `src/world/fountainAxolotlHome.ts` (boot): whether there is one, "Catch it!", the link. `src/world/fountainAxolotl.ts` (lazy): the swimming and the catch.
- Body: `art/sculta/axolotl_pet.sculta` -> `src/art/models/axolotlPet.ts` (lazy, `AXOLOTL_PET_BODY`). Catalogue entry: `src/world/building/shops/axolotlPet.ts`.
- One only, and the fountain is empty once she owns it (Keeb-Kerb's rule, not the roof's).
- No statue in the hotel's top corridor: a seventh blocks the doorways (`STATUE_KINDS`).
- Checks: `theAxolotlStaysInTheWater` (every park, `test:procgen`), `test/store/fountain-axolotl.test.ts`.
- When they land: `feat/pet-personality` needs a water-loving character for `/axolotl/i`; `feat/dex-hints` needs a hint.
