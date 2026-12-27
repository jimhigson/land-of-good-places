# Chips stall (PR #1228)

- World class `src/world/chipStall/ChipStall.ts`; buying in `Shopping.chipActions`; eating in `src/entities/chipsPose.ts`.
- Seed 5 has it from `scripts/add-chip-stall.mts` at (2.2, 39.7). After taking main's `parks/`: run that script, `pnpm run save:park-answers`, `pnpm run validate:parks`, `LGP_SEEDS=5 pnpm run build:parks`.
- Its camera looks past the whole park (`among`, `reach`), not only its own roof: the Water Fight's bridge is in front of it.
- `check:stall-accommodate` solves the park from nothing: many minutes, so give it time.
