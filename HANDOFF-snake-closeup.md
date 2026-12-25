# HANDOFF: baby snake close-up (#1071), `feat/snake-closeup`

- `src/world/reptileHouse/babyCloseup.ts` owns the moment: the hall's `ExhibitCamera`
  with a fan of eyes close round the baby (`ShotRules.near`, `zoomMax`, `timing`, `holdsHer`).
- All five babies are in the one hall, the same in every park. The one on the
  tortoise moves, so its shot is solved on the press; the others are warmed on entry.
- `Game.tick` swallows her presses while it runs (`InputSystem.anyPress`, `swallow`).
- Model: `art/sculta/baby_snake.sculta` -> `src/art/models/babySnake.ts`.
- Check: `pnpm run check:baby-closeup` (shard 19). See it: `/reptile-house?at=-13,0&facing=180`, press "Found you!".
