# Chips stall (PR #1228)

- World class `src/world/chipStall/ChipStall.ts`; putting sauce on in `SauceStep.ts` (`/chip-sauces`), what is drawn of it in `src/art/models/sauceShape.ts`; buying in `Shopping.giveChips`; eating in `src/entities/chipsPose.ts`.
- Seed 5 has it from `scripts/add-chip-stall.mts` at (2.2, 39.7). After taking main's `parks/`: run that script, `pnpm run save:park-answers`, `pnpm run validate:parks`, `LGP_SEEDS=5 pnpm run build:parks`.
- Its camera looks past the whole park (`among`, `reach`), not only its own roof: the Water Fight's bridge is in front of it.
- `check:stall-accommodate` solves the park from nothing: many minutes, so give it time.
- Sauce, salt, red face, steam: GAME_DESIGN.md "Sauce on her chips". In her hands the chips' ends are dipped (`chipStall.ts`), not only heaped on as at the counter: the heap is behind the chips from the front.
