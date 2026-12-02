# HANDOFF — Keeb-Kerb as a pet (#799)

Branch `feat/keeb-kerb-pet-799`, worktree `.claude/worktrees/keeb-pet`. Engineer (Opus).
Based on `origin/main` + `origin/feat/keeb-kerb-791` (merged for `look.ts`; re-merge when it changes).
Dev server: port 5861 `--strictPort`, kill by PID. Headless playwright-core only.

## Scope rules
- Touch nothing under `src/minigames/keebKerb/` — ask "main" via SendMessage.
- Every colour/shape from `KEEB_KERB_LOOK` (`src/minigames/keebKerb/look.ts`). None of our own.
- Asked main (2 Dec) for a shared boot-safe checked-ball builder in `src/minigames/keebKerb/`
  (`keebKerbBallGeometry()` + `keebKerbBallMaterial()`); a local stand-in until it lands.

## How pets work (findings)
- Species = tail of the catalogue id (`pet.<species>`). `PetKind`/`PET_KINDS` in
  `art/models/pets.ts` = bodies `createPet` can build. Parade/rides/beds/backpack are
  species-agnostic: driven by `CreatureHandle` + catalogue `model()`.
- Per-species lists found:
  - `pets.ts`: `PetKind`, `PET_KINDS`, `RecipeKind` exclusion, `createPet` dispatch.
  - `WildPets.ts`: `CATALOGUE_FOR_KIND` (Record<PetKind>), `emerge` picks from `PET_KINDS`.
  - `catalogue.ts`: `SHOP_ITEMS` entries; `petKindsForShop` (derived).
  - `CharacterCreation.ts` `PET_OPTIONS` (= pet.ripika + stickerPet pets, derived).
  - `fitouts.ts` sticker & pet shop pen (derived; pen sized for four!).
  - `hotel/interior.ts` corridor statue row (PET_KINDS, fitted span) + `paradePetKind`.
  - `ferrisWheel/gondola.ts` neighbour pets cycle PET_KINDS.
  - `hotel/petBedFit.ts` measures every walksInParade catalogue item (bed size/pitch!).
  - checks: `check:assets` (PET_KINDS, height parity), `check:backpack-peek` (catalogue),
    `checkGondolaSightline.mjs` RIDERS (hand-copied table!), hand-picked lists in
    `lib/petSlide.mts`, `check-exits`, `check-solids`, `check-hotel`, `check-library`.
- Warm-up: whatever is in the scene graph (`boot/shaderWarmup.ts`). Toon+vertexColors
  programs exist via `world/staticBatch.ts` folded batches.

## Plan
1. `art/models/keebKerbPet.ts` builder from look.ts; `createPet('keebKerb')`.
2. Catalogue `pet.keebKerb`; one availability switch.
3. `?pet=<species>` URL param for the deep link.
4. Checks: extend per-species lists; prove red by removing it from one.
5. Screenshots (following / ride / bed) on `qa-screenshots` `keeb-kerb-pet/`.

## State
- [ ] model  - [ ] catalogue + switch  - [ ] deep link  - [ ] checks  - [ ] PR  - [ ] screenshots
