# HANDOFF: two players, wave 3, the start and device screens

Branch `mp/w3-start`, from `claude/magical-meitner-2l7h1y` at `ca04bd26d`.
1 Jan 2027. The model is the session's own: ask the session. The spec is
`HANDOFF-multiplayer.md` (Jim's request and answers).

## What is built

- **`src/game/setup/playSetup.ts`**: the data and the rules, no browser.
  `PlaySetup = { players: 1 | 2, devices: [DeviceChoice, DeviceChoice?] }`,
  `DeviceChoice = { keyboard, mouse, gamepad: number | 'first' | null,
  touch: 'whole' | 'first' | 'second' | null }`. `ONE_PLAYER`,
  `twoPlayerDefault(present)` (null where two cannot play with what there
  is), `sharedTouch(present)` (a half each), `setupProblems` / `isValidSetup`,
  `moveDevice`, `withPresent`, `twoPlayerChoices`, `controlsOf(choice)` (what
  `new InputSystem` takes), `readSetup`.
- **`src/game/setup/deviceBoard.ts`**: the device screen's state with no
  screen: `openBoard`, `boardWithPresent`, `boardMove`, `boardHop`,
  `tokensOf`, and `Pushes` (one push per push of a stick).
- **`src/game/setup/devicesPresent.ts`**: `Presence`, what a page can tell
  is there. A fine main pointer means a keyboard and a mouse; a phone has
  neither until a key goes down or a mouse moves.
- **`src/game/setup/chosenPlaySetup.ts`**: `playSetup()` is what the game
  reads. Kept in `sessionStorage` (`lgp:play-setup`) so a page that reloads
  into another slot's park comes back with the same players.
- **`src/game/setup/askPlaySetup.ts`**: the two screens in order; `main.ts`'s
  `boot()` calls it before the slot picker or the creator. Deep links and a
  reload with a slot intent skip it.
- **`src/ui/StartScreen.ts`**, **`src/ui/DeviceScreen.ts`**,
  **`src/ui/playSetup.css`**. `keyboard` and `mouse` are new drawings in
  `src/core/icons.ts`.
- **`src/core/input/devices/machineDevices.ts`**: the one `InputDevices`,
  read by `screenLoop.ts`, the device screen and `Game`'s `InputSystem`.
- `src/boot/linkNumbers.ts`: the `parse*` number readers moved out of
  `main.ts` (2,502 lines before, 2,460 after).

## The seams for what comes next

- `Game.ts`, at `this.input = new InputSystem({ devices: machineDevices })`:
  `// two-player: sessions are built from this on mp/w2-sessions`. With two
  players chosen the game still starts one player with everything.
- `main.ts` `boot()`, at `askPlaySetup`: `// two-player: "Who's playing?"
  gets a marker for each player from here on`.

## How the device screen is worked (decisions)

- Player one is the left card, player two the right. **A thing moves itself**:
  a controller's stick or d-pad left or right moves that controller; the
  left and right arrows or A and D move the keyboard. Any press makes its
  picture jump.
- **Or press its picture**: a finger, the mouse, or up and down to it and the
  use button, A or Space. Up and down go back, pictures, Go. Go starts lit.
- The brief said "pressing a button on a pad moves that pad to the next free
  player". Not done that way for a controller already on the board: A is
  also Go, so a press cannot be both. A controller that **wakes up** is
  placed by its first press (a browser shows none until then), and that
  press is not Go.
- Every controller works the screen, not only the newest (`hearOtherPads`):
  the screens before the park hear one controller, the last woken.
- A move that would leave a player with nothing brings something back (the
  keyboard for a controller, a controller for the keyboard, else a spare) or
  is refused. A thing with nothing to swap for is drawn as not a button.
- A third controller is spare, shown under the cards; pushing it takes a seat.
- A phone with no controller: "Turn on a controller. Then press a button on
  it." and "Or share the screen: a half each", which goes straight on.

## Scripts changed (they press `.start-one` first)

`check-no-midwalk-links`, `check-loading-bar`, `check-update-keeps-place`,
`check-update-adoption` (also: `settled` counts the start screen as open),
`check-arrival-starts`, `check-walking`, `check-icon-outlines`, and the
journey in `.github/workflows/start-size.yml` (a `script` step that presses
One player if the screen is there, so the same journey measures `main`).
Only `check:served-loading-bar` was run here. `scripts/` is not typechecked.

## Checked

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup`,
`check:cycle-tdz`. Watched in headless Chromium on the built preview: mouse
only, keyboard only, stubbed controllers only, fresh and returning, 1280x720,
390x844 and 844x390 with touch; one player reaches the park each way.

## Open

- The start screen and the slot picker still hear only the newest
  controller (as the whole game did before this).
- On a real phone or tablet: whether `(pointer: fine)` is right for telling
  a machine with a keyboard from one without.
- Two markers on "Who's playing?", creation in a half: not started.
