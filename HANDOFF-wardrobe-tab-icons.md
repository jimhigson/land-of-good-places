# Handoff — wardrobe tray: real pictures on tabs, looping carousels, no "Suggested"

Branch `feat/wardrobe-tab-icons` (from main 51c44ef9f, after #1013 merged).
Worktree `.claude/worktrees/tab-icons`.

Jim on live /wardrobe, 21 Dec 2026:
- *"'Hat' should be a rendering of your current hat, not a top hat that is
  never in the game."* (rule: header of `src/ui/thingIcon.ts`)
- *"it also can't scroll sideways when there are too many options - should be
  an infinite carousel with currently chosen in the middle. We don't need
  "Suggested" labels either, remove that label"*

## Plan
1. thingIcon: new kinds `kidHead` (her head as she looks: Me, bare head for no
   hat, face for no glasses) and `outfit` (her body below the head); optional
   `colour` on `shoe` and `backpack`. Hat tab = the worn hat's `item` picture.
   Keys hold only the fields each picture shows.
2. Tabs: picture of what she wears now, refreshed on every pick
   (`refreshTabPictures`, from `refreshPreview`).
3. `ui/OptionCarousel.ts`: every option row in the scene's tray loops
   endlessly (clones either side), centred on the current choice. Drag or swipe
   settles on an item and picks it; a tap picks and re-centres; arrows and the
   pad step it. Model: the centred item *is* the choice.
4. Remove "Suggested!" (span, param, CSS).
5. Keys: arrows in the creator (window listener while open). Pad: Game reads
   `input.gamepadFrame` edges while dressing → `DressUpScene.nav`.

## Then
Shots at /wardrobe, 390x844 and 844x390, outfit (longest list). Draft PR, then
the preview link + shots to the coordinator.

## State (21 Dec)
- Draft PR #1024. Commits: thingIcon kinds (d73a765bf), OptionCarousel
  (d45bfa8e8), wiring (bff4942dd). tsc and vite build pass.
- Shots: driver `scratchpad/ti/shots.mjs` and `run.sh`, run under
  `lockf scratchpad/check.lock`. They print each row's chosen and centred
  item, how far it is off centre, and the tab pictures. They swipe with real
  touch (CDP), tap, and press the arrows.
- Pad: `Game` dressUp branch → `DressUpScene.steer(input.gamepadFrame, dt)`
  → `CharacterCreation.nav`.

## 21 Dec, later
- Coordinator: wrap up, no new scope; creator rework on hold until told.
- PR #1024 marked ready at 5d2abb39f (main merged in, tsc and build pass,
  script sets unchanged). Shots and measurements are in a PR comment
  (qa-screenshots 24a5ff5da/1024-wardrobe-tab-icons).
- Left: CI's preview comment → load /wardrobe on it
  (`scratchpad/ti/run-preview.sh <origin>` under the lock) → send the link
  and shots to the coordinator.
- The adoption red on bcb13395d was main's (#1013 moved layout.ts; #1022
  fixed the check's patch). Green on 9bd583c16.
