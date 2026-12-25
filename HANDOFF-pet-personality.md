# Pets with personality (#1057)

Includes all of #1016 (`feat/pets-give-way`), so it replaces that PR.

- `src/entities/parade/personality.ts`: who is like what. `petWander.ts`: a pet's own mind (in her line, strolling, looking). `interests.ts`: what there is to look at. `petFooting.ts`: can it walk there. `herWay.ts`: her path, and the space in front of her while she stands.
- `ParadeMember.giveWay`: aside, away, on ahead, or over her head. Backpack only when off screen (`minds`), never in view.
- Falling in: `Parade.aimAt` / `cutsAcross` (straight to the line she walked), `closeUp` (line order is the order they fell in).
- `check:pet-personality` (`--off` is the control, `--trace` the long walk, `--measure` asserts nothing). Rig: `scripts/pet-rig.mts`.
- A scene asks them to keep clear with `Parade.keepOffStage({ points, radius } | null)`; `stageClear` says when they are off it (about 1 to 2.5 s).
