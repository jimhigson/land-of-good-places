# HANDOFF: two-player, wave 1, track D (a store per character)

Branch `mp/w1-store`, from `1be0869`. Part of `HANDOFF-multiplayer.md`: read
that first. The model is the session's own: ask the session.

## What is here

- `src/state/parkSession.ts`: `ParkSession` owns the clock, the pause and the
  debug overlay. `parkSession` is the page's.
- `src/state/store.ts`: the store class is exported as `CharacterStore`, made
  in a session as `'host'` or `'guest'`. `gameStore` is player one's, a host in
  `parkSession`. Its `get()` still has `.paused`, `.debugOverlay` and `.world`:
  the state is a view of the session (`viewOfSession`), not a copy.
- `src/state/profile.ts`: `PlayerProfile { slot, store, flags, autosave }`,
  `playerOne` (today's singletons) and `guestProfile(slot)`.
- `src/state/flags.ts`: `SaveFlags` is exported; `saveFlags` is player one's.
- `src/state/save.ts`: `writeSave(file, slot?)`. Only the page's own slot moves
  `lgp:slot`. Format and version unchanged.
- `src/SaveSystem.ts`: `new SaveSystem(sources, profile = playerOne)`, and
  `start(delayMs)` to put a second autosave half a beat behind the first.
- `Player`, `WornHat`, `WornFlower`, `WornJetpack`, `WornKeychain`,
  `CarriedItem`, `HeldBalloons`, `Parade`: a store as the last constructor
  argument, `gameStore` when none is given.
- `core/overlayPause.ts` is the one owner of overlay pausing: `Shopping`,
  `FacePaintStall`, `CuteODex`, `DexPrize`, `WhatsNew` and `BookReader` use it.
  When the park stands still is unchanged.

## Decisions taken here, say so if they are wrong

- **A guest's save keeps her own park's clock.** She lives by the host's clock
  while visiting (`get().world`, and `acquiredAt` on what she gets), and her
  file's `world` is written back as it was loaded. A child made as a guest
  starts her own park at its first morning.
- **"Player one" for the last-played key means the page's slot**: `writeSave`
  moves `lgp:slot` only when the slot written is `activeSlot()`.
- Loading a host's save restarts the session (running, overlay off, clock from
  the save), as loading always did. Loading a guest's touches none of it.

## Two things that cost time, so the next person is spared

- **The state object must stay a V8 fast object.** Getters written in the
  state's literal, or a new pair of getter closures per state, make it a hash
  table: 35 ns against 0.5 ns for a `get()` and four reads. The second only
  shows on a state made by *loading a save*. `viewOfSession` explains the shape
  that works, and `test/store/character-stores.test.ts` asks V8.
- `SaveSystem` in a vitest needs a `window` with `addEventListener`
  (`core/uiScale.ts` listens at load): see `pretendWindow` in
  `test/store/two-players-save.test.ts`.

## Fixed after review (branch `mp/w1-store-fix`)

- `scripts/physics/crowd-frame.mts` built her with a stray fourth argument,
  `true`, which became her store and stopped the script at `store.get()`. The
  argument is gone.
- `test/store/store-argument.test.ts` reads every construction of the classes
  that take a store or a profile, `scripts/` included (`tsc` does not read
  `scripts/`), and refuses an argument too many or a literal in the store's
  place. Which classes and which argument come from each constructor in
  `src/`: give a class a `CharacterStore` or `PlayerProfile` parameter and it
  is held to this with no edit to the test.

## Not done

- No call site outside the list above was moved off `gameStore` or
  `saveFlags`: shops, the HUD, the Cute-o-dex, secrets, selfies, the hotel and
  the rest still act for player one.
- `Game.ts` and `main.ts` are untouched: nothing makes a second profile yet.
- `OverlayPause` still pauses the whole park. Giving it a player is stage 4.
- `store.ts` was not split into smaller modules.
