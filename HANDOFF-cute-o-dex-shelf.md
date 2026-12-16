# HANDOFF — Cute-o-dex shelf (branch `feat/cute-o-dex-shelf`)

Jim, 16 Dec 2026: the Cute-o-dex becomes a 3D shelf of square cubbies, every
item in its own space as its real model; it replaces the backpack in the menu;
using an item (wear, hold, bring along) happens from the dex; no separate
"in the backpack" state.

## Decisions

- **Rendering**: one extra `WebGLRenderer` (precedent: `characterCreationPreview.ts`)
  on a canvas *behind* the scrolling DOM shelf. Each cubby is a real `<button>`
  (HIGHLIGHT rule for free); its transparent window is where the 3D is drawn,
  with viewport+scissor per visible cubby. Loop runs only while the dex is open.
- **Model**: `InventoryItem.stowed` -> `following` (inverted; true = walks or
  floats with her, only a paradeable thing can). `CutePlacement 'backpack'` ->
  `'shelf'`. Save reader takes legacy `stowed`/`'backpack'` (tolerant, no
  version bump: an older build reading a new save degrades to "on the shelf").
  Hydrate back-fills a dex entry for every owned thing so nothing is unseen.
- **Library card** (only keepsake) gets a Keepsakes shelf; not counted in 100%.
- **Use**: tap a cubby selects it (two-step, SELECTION RULE); a tray at the
  bottom shows its state and 1-2 big buttons (Wear it! / Hold it / Come along!).
- **Menu**: backpack pill removed from `Hud.ts`; dex pill mounted where it was
  (`Hud.mountDexPill`). Another engineer is editing Hud.ts on
  `feat/map-split-menu-tidy` — touch only the backpack bits, rebase often.
- **Deep link**: `/cute-o-dex` grants a showcase (`?all` = everything), session
  unsavable, opens the dex on the first frame.
- BackpackPeek (things peeking out of her bag) and pets-in-bag-on-rides kept.

## State

- [x] shelf renders (first slice) + deep link + draft PR #926
- [x] tray / uses, drawer deleted, menu entry
- Scratch screenshot script: `.claude/dexshot.mts <base> <path> <out.png> <w> <h> "click=sel;wait=ms;scroll=y"`
- style.css line ~458 still says "the backpack" in the menu-pulse comment: left
  alone because the map-split engineer edits that comment; fix after their merge.
- [x] model rename + save migration + tests (`test/store/dex-shelf-migration.test.ts`)
- [x] checks updated: menu-reach, book-reader (both run green against my dev server),
      solids/petSlide/keeb-kerb-pet/qa-petbed use `following`
- [x] comments + GAME_DESIGN.md ruling recorded
- [ ] local `pnpm run check` (first run caught check:flat-primitives on the
      shelf's fit — fixed with flat-ok) and `pnpm run test:procgen`, then mark #926 ready
