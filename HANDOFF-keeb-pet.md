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

## Decisions / state
- PR #801 (draft). Pet = `createKeebKerbFigure()` (figure.ts, owned by game engineer) wrapped in
  `createKeebKerbPet()` in `art/models/pets.ts`: sizer to PET_RENDER_HEIGHT, `head` is a proxy whose
  rotation x -> figure `nod`, y -> turn group; expressions -> `blink`/`grin`; walk -> `walk`+`stride`.
- Switch: `KEEB_KERB_PET_UNLOCK` in `src/world/building/shops/keebKerbPet.ts` ('likeTheOtherPets' |
  'byFinishingTheGame'); `awardKeebKerbPet()` there must be called by the arcade's finish (feat/arcade-791).
- Deep link: `?pet=<species>` on any deep link (main.ts `grantDebugPet`), e.g. `/spawn?pos=0,30&pet=keebKerb`.
- Merged figure pose fields: blink/nod/grin (2c7b07e9), stride (c80cd331, branch feat/keeb-kerb-791-stride).

## KNOWN FAILURES (waiting on `earDroop` from the game engineer; do NOT use vy or fork figure.ts)
- Pet is 1.61 m wide (ears at rest spread). Asleep in a pet bed (rolled on its side) the top ear goes
  up through the canopy (screenshot bed-03). Ferris outer chair reach 1.85 > 1.80 side glass.
- When `earDroop` lands: droop 1 asleep (1.115 m), ~0.6 elsewhere (~1.31 m, puff-like).

## Measurements (precise Box3, metres)
- keebKerb standing w 1.606 h 1.460 d 1.086; puff w 1.234; bed fit unchanged (spans x 1.09 z 1.49 < snake 1.71 / puff 1.53).

## Gotcha
- NEVER `git stash` here: refs/stash is shared by every worktree. An empty `git stash` + `pop` popped
  another agent's stash (restored with `git stash store` c3ad2d75, 2 Dec).

## Todo
- [x] model  - [x] catalogue + switch  - [x] deep link  - [ ] pen of five  - [ ] statue row check
- [ ] checks + red proof  - [ ] GL programs  - [ ] phone  - [ ] screenshots  - [ ] gondola table
