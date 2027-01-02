# HANDOFF: two players, wave 3, character select for two

Branch `mp/w3-select`, from `claude/magical-meitner-2l7h1y` at `9fbdebda1`.
1 Jan 2027. The model is the session's own: ask the session. The spec is
`HANDOFF-multiplayer.md`; read `HANDOFF-mp-w3-start.md` and
`HANDOFF-mp-w2-sessions.md` first. No pull request: the integrator merges it.

Jim, the same day, on what he saw before this: *"slot selection should only
exit in 2p mode when both have chosen"* and *"should show character creation
screen as split-screen so both players can do it, if creating new
characters"*. Both are requirements, and both are built.

## What is built

- **`src/game/setup/slotMarkers.ts`**: the two markers' rules, no browser.
  `openMarkers`, `moveMarker` (never onto the other child's card: it hops
  over), `chooseCard`, `unchooseCard`, `pressCard`, `pointAtCard`,
  `bothReady`, `turnOf`, `pointerSeat` (whose press a mouse or finger is).
- **`src/game/setup/seatControls.ts`**: `openSeats(setup)` gives each child
  an `InputSystem` made from her `DeviceChoice` (on `machineDevices`) and a
  `Screens` of her own, read once a frame. `ownsPointer`, `pointerKind`.
- **`src/ui/TwoPlayerPicker.ts`**: "Who's playing?" with a marker each: a
  frame in her colour (pink / blue, dashed while looking, solid once chosen)
  and a "Player 1" / "Player 2" tag on the card, a strip underneath saying
  who is ready. It goes on 650 ms after **both** have chosen. Cards are
  `slotCardFace()`, now exported from `SlotPicker.ts` and used by both boards.
- **`src/ui/SplitCreators.ts`** + **`twoPlayerSelect.css`**: the screen in
  halves on its longer side, player one first. A child who chose an empty
  card has the whole creator in her half; a child with a saved game, or who
  has finished, has her character there with "Player N is ready!". Two new
  children are two creators at once. Sizes in a half come from container
  queries (`container: half / size`), not the window.
- **`CharacterCreation`'s `seat`** (`CreatorSeat`): its own `Screens`, its own
  name-box id, and no focus unless the keyboard is hers. `Screens` takes
  `{ focus: false }`; `NameKeyboard`, `spellWithButtons` and
  `ColourWheelPicker` take the screens they belong to.
- **`src/game/setup/secondCharacter.ts`**: who player two is
  (`{ slot, made? }`), kept in `sessionStorage` as `lgp:player-two` beside the
  play setup, and `secondProfile(version)`: `guestProfile(slot)` hydrated
  from her save, or made from what she chose when her card was empty.
- **`src/game/setup/chooseTwoCharacters.ts`**: the flow. `main.ts` calls it
  for two players and hands it `resume(slot)` / `startNew(slot, choice)`,
  which are the one-player paths (`resumeSlot`, `startFresh` with `made`).
- **`Game.ts`**: the second player is made with `secondProfile(...)` and has
  her own `SaveSystem` (`secondPlayerSave` in `game/session/secondPlayer.ts`),
  started 2.5 s behind player one's. A developer's `players=2` link still
  gets the guest "Player 2", with no save.
- `PlayerSessions.report()` (`__perf.context().players`) now has `name` and
  `slot`.

## Decisions taken, say so if they are wrong

- **Touch only, a half each**: the picker is not in halves, so they take
  turns. A tap is the go of the first child who has not chosen, player one
  first; a tap on a chosen card is its owner backing out.
- **The mouse over a card moves player one's marker there**; a click chooses.
- **No deleting a game on the two-player board.** It is on the one-player one.
- **Drawing your own T-shirt is left out of a creator in a half** (it takes
  the whole screen and writes to player one's store); the "My T-shirt" choice
  is hidden there too.
- **The one focus is the keyboard's child's.** The other child's name box is
  read-only and opens the big letters wherever she presses it.
- **A finished child cannot go back into her creator**, and there is no way
  back from the creators to the picker. B or Escape on the picker with
  nothing chosen goes back to "How many players?".
- **Player two's new slot**: nothing is written until her first autosave in
  the park; until then she is carried as what she chose (`made`), for this
  build only.
- **No park is begun ahead** behind the two-player picker (`beginAhead`):
  player one is not known until both have chosen.
- **One player is untouched**: same board, same creator, same ids.

## The seam for `mp/w2-cursors`

`chooseTwoCharacters.ts`: `const pointerBadge: PointerBadge | undefined =
undefined;`. Make it `setPointerBadge` and the picker says "Player 1" on the
mouse pointer while it is open and clears it as it shuts
(`TwoPlayerPickerHandlers.pointerBadge`). `SplitCreators` sets
`cursor: not-allowed` on a half the mouse is not the child of: the drawn
"no action" pointer belongs there.

## Checked

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/store test/multiplayer`, `check:cycle-tdz`. New tests, both in shard 2,
both seen red once: `test/setup/slotMarkers.test.ts` (with the hop rule
taken out), `test/setup/secondCharacter.test.ts` (with her flags not
hydrated: the bytes differ).

Watched, headless Chromium on the Mac's GPU, built preview, `?perf=1`:

- Two saves, mouse + keyboard, 1280x720 and 720x1280: each on her own card,
  the picker stayed up after player one chose, park with Eleri (slot 1) and
  Wren (slot 3), both looks right, each slot's save still its own child after
  a reload. Swapped (player one takes slot 3): the page reloaded into slot 3
  and player two was Eleri from slot 1, written with her own park's clock.
- One save + one new (either way round): creator in her half, the other half
  waiting; the mouse on player two's "Let's go!" did nothing; new child saved
  to her own slot at her own first morning.
- Two new, 1280x720 and 720x1280: two creators at once, player one by mouse
  and the big letters, player two typing; focus stayed with the keyboard.
- Two stubbed controllers: each moved only its own marker and creator.
- A 844x390 touch phone, "a half each": turns on the picker, creator by touch.
- One player: picker, creator and park as before.

## Not done

- `pointerBadge` is not joined (above).
- Drawing a T-shirt in a half; going back from the creators.
- The creator in a half of a phone is tight: her picture is small and the
  choices scroll. Not looked at on a real phone.
- Player two's name label is still not drawn in the park, and everything
  else on `HANDOFF-mp-w2-sessions.md`'s "still serving player one only" list.
- The cat bus: both ride in together if either is new (stage 2). Today
  player one's save decides, and player two is put down beside her.
- `Screens` with `focus: false` does not follow the mouse: a child with a
  mouse and a controller finds her outline where the controller left it.

## Found on the way, not touched

- The creator's default name is the game's `PLAYER_DEFAULT_NAME` for both
  children, so two new children both start as the same name.
- With one player, a new game's first save came 10 to 15 s after the park
  opened (the bus ride does not save).
