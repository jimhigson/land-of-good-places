# Chips stall (PR #1228)

- World class `src/world/chipStall/ChipStall.ts`; putting sauce on in `SauceStep.ts` (`/chips`, also `/chip-sauces`), what is drawn of it in `src/art/models/sauceShape.ts`; buying in `Shopping.giveChips`; eating in `src/entities/chipsPose.ts`.
- Seed 5 has it from `scripts/add-chip-stall.mts` at (2.2, 39.7). After taking main's `parks/`: run that script, `pnpm run save:park-answers`, `pnpm run validate:parks`, `LGP_SEEDS=5 pnpm run build:parks`.
- Its camera looks past the whole park (`among`, `reach`), not only its own roof: the Water Fight's bridge is in front of it.
- `check:stall-accommodate` solves the park from nothing: many minutes, so give it time.
- The bottles always stand there. Idle, carton and bottles are one mesh, `chips-counter`; from her opening it till all is put back they are drawn one by one (`putTogether`), and the other is out of the scene, never hidden in it: `check:coplanar` measures hidden things too.
- Sauce, salt, red face, steam: GAME_DESIGN.md "Sauce on her chips". The carton in her hands is the counter's own: `takenApart` in `chipStall.ts` cuts `SauceShape`'s triangles by the chip each lies nearest (`owners()`); what is on the carton itself stays till the last chip.
