# Pets are invited, not caught (#1085)

- One scene for every pet: `src/world/petInvite/` (`invites.ts` in the boot; `scene.ts`, `shot.ts`, `nods.ts` lazy).
  `Game` builds `PetInvites` and gives `invite` to `WildPets`, the fountain and `Shopping`.
- The pet is hers from the press (`gameStore.invitePet`), so a reload halfway keeps it; `arriving` stops the
  line drawing a second one until the scene is over (`Parade.welcome`).
- Her pets and the crowd are kept off by `Parade.keepOffStage` / `NpcSystem.keepOffStage`.
- Controls: `input.swallow()`, `uiRoot.inert`, and the first InteractRouter claim while `invites.holds`.
- Deep link: `/invite?ask=bunny|kitten|mouse|puff|ripika|keebKerb|axolotl|stall|toys|nursery`.
- Checks: `check:invite-pets` (browser; `CHECK_INVITE_PETS_ANGLE=metal` on a Mac) and
  `theAxolotlIsAskedInPlainView` in `test:procgen`.
- An egg's pet hatches into her line as before: it is not asked.
