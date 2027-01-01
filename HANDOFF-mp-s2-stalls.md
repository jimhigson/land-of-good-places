# HANDOFF: two players, shops, stalls and curtain mini-games

Branch `mp/s2-stalls`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md`; read that, then `HANDOFF-mp-s2-seam.md`.
The model is the session's own, chosen by the workflow that started it: ask
the session, it is not written here. Pushed after every commit. No pull
request: the integrator merges it.

Jim's words this answers: *"all dynamics that apply specifically to p1 are
wrong and need to be addressed"*, *"both players should be able to do
everything in their split"*, and for one child's shop or mini-game *"Own
half, other plays on"*.

## Everything in the area, and where each stands

Most played first. "Both" means: a second child is offered the chip with her
own device's hint, it is done for her (her body, her store, her half), the
other child plays on, and one child at a time at the same thing.

| thing | files | state |
|---|---|---|
| Chips stall: chip, look into it, sauces by letter, take, eat | `world/chipStall/ChipStall.ts`, `world/StallView.ts`, `Shopping.giveChips` | **both** (watched as player two, and as player one with two) |
| Castle's seven counters: chip, look in, collect, wear, take off, eat, egg hatch, balloon | `world/building/shops/`, `building/interactZones.ts`, `Shopping.stallActions` | **both** (watched: two children at two counters at once) |
| Curtain mini-games: dodgems, water fight, Spooky House, Keeb-Kerb's stories | `minigames/MiniGameHost.ts`, `game/stalls/booths.ts`, `minigames/stalls.ts`, `game/render/ParkRender.ts` | **both**, each in her own half, two at once (watched: dodgems and water fight together; Spooky House opened and left) |
| Face painting: chip, picker, painting moment, wash off, paint on her face | `world/FacePaintStall.ts`, `ui/FacePaintPanel.ts` | **both** (watched as player two) |
| Key ring rack: chip, look in, wear / collect / take off, its secret | `world/KeychainShop.ts` | **both** (test only, not watched) |
| What she carries in her hand | `entities/CarriedItem.ts` via `Shopping` | **both** |
| `OverlayPause` for a shop panel and the face paint picker | `Shopping.update`, `FacePaintStall.update` | no pause with two players; one player unchanged (watched: paused with one) |
| Reptile House stall and nursery: the list panel | `Shopping.openShop`, `ui/ShopPanel.ts` | `Shopping` serves `by`, in her pane, her own buttons, no pause with two; **the Reptile House's zones are not `everyone` yet** (its engineer's), so not watched |
| A pet at a counter (asked to come) | `Shopping.askToCome`, `world/petInvite/` | player one: the scene. A second child: hers at once, paid, no scene |
| Shirt stall (draw a shirt) | `Game.openShirtDrawing` | player one's (whole screen; `Game`'s own) |
| Keeb-Kerb cabinet in the arcade | `Game.openKeebKerb`, `world/arcade/` | player one's; with two players it is in her half (her host has her place). A second child is not offered it (the arcade's zone) |
| Claw machine | `world/arcade/clawMachine.ts` | not a curtain game: the arcade's |
| Ferris kiosk, Rail Race platform (booths that sell a ride) | `World.boardStallRide` | the rides' engineers' (`stalls.forEveryone` is false for them) |
| Penguin House stall (`penguinHouse/stall.ts`) | reads `gameStore` | the Penguin House's |

## How it is built

### A stall she looks into

- **`StallView` serves whoever opened it** (`open(by)`): `occupant`,
  `serves(by)`, `takenByOther(by)`, `zones(by)` (its things are offered to
  the child looking in and to nobody else; every one is `everyone: true`),
  `spec.actions(thing, by)`. Its cross, words and keycaps are moved into her
  part of the screen (`by.screen.overlay()`) each time it opens. One child
  at a time is the view's own state: no `Busy` key is needed.
- **`stallViewOf(world, by)`** (`world/stallViews.ts`): the stall a child is
  looking into. `World.stallView` is player one's, as ever.
  `Shops.openStallOf(by)`; `Shops.openStall` is still "any".
- **The entry chip** (`stall:chips`, `stall:keychain`, `shop-<unit>`,
  `stall:facePaint`, a booth's) is `everyone`, and while another child is
  there it is `takenChip(someoneIsHere(actor))`: "Eleri is here", faint,
  does nothing (`players/whoIsHere.ts`).
- **`Shopping`** does everything for `by`: `storeOf(by)`, `bodyOf(by)`,
  `panelOf(by)`. A second child's own `Hers` (her `CarriedItem`, her
  `ShopPanel`, her `OwnScreens`) is made the first time it is needed; the
  map is empty with one player. `new Shopping(uiRoot, player, world, invite,
  sessions?)`: the fifth is optional, so every script's four-argument call
  is unchanged.
- **`game/stalls/ownScreens.ts`, `OwnScreens`**: one per second child. Her
  own `Screens` (`core/input/Screens.ts`, as the setup screens already have
  one a seat), driven from her controls straight after they are read
  (`Shopping.controlOthers`, called from `Game.tick`), so a panel's buttons
  are moved about by her stick or keys and she does not walk meanwhile
  (`input.silence()`); and her camera for a stall she is looking into (what
  `Game.tick` does for player one's: zoom kept and given back, the shot,
  her line put away, her name withheld, her chips' `footIsTheirs` /
  `pictureStill`).
- **`game/stalls/stallScreen.ts`**: the stall as her controls find it
  (directions choose, back closes, the letters). Moved out of `Game.ts`;
  player one's is added to the page's `screens`, a second child's to hers.
- **Face painting** is one painter: `serving` is the child at it; a second
  child has her own `FacePaintPanel` in her pane (`others`), and the paint on
  her face is kept to her own save every frame (`paintOthers`).

### A curtain game

- **`game/stalls/booths.ts`, `Booths`** (`Game.booths`). Player one's host
  is still `Game.miniGames`, so everything in `Game` that asks whether *she*
  is in a game is unchanged. With two players (`booths.each`):
  - her host is given a **place** (`MiniGameHost.place: HostPlace`): the
    size of her half (asked every frame: a half changes shape with no
    resize), her pane for the game's DOM layer, her store, her `buttons`,
    her hint, and her **hands** (below);
  - the park is **not stopped** for her game (`Game.tick`: `paused` and
    `whole` no longer count `miniGames` when `booths.each`); it is her own
    controls that are (`Booths.holdFirst`, after her host's update:
    `input.silence()`, `takeControls({})`, `screen.ownShot = true`);
  - a second child's host is made the first time she goes into a booth
    (`Booths.enter`), updated in `Booths.control` straight after her
    controls are read, and her own screens take the controls after it
    (an empty screen named `booth`), so she does not walk with them.
- **One way in**: `world.stalls.onEnter = (stallId, by) =>
  booths.enter(stallId, by, () => this.intoBooth(stallId))`. Refused while
  the other child is in that booth. Player one's is `Game.intoBooth`, with
  its door shot, as ever; a second child's curtain closes over her half at
  once (no door shot).
- **Drawing** (`ParkRender.drawViews`): with `booths.each` every picture has
  its own host (`host.booths.at(i)`): the park is not drawn in a picture
  whose child's game hides it (it is cleared), and her game and curtain are
  drawn in her picture's own viewport. `park()` counts `miniGames.hidesPark`
  only for the one whole picture. `RenderHost.booths`.
- **The games' own input** (`core/input/heldStick.ts`, `PlayerHands`): the
  dodgems' stick and the water fight's controls read keys, every controller
  and every press on the window for themselves. With `hands` given they take
  only her keyboard (if it is hers), her controller, and a press inside her
  own pane, and tell a touch in her pane's own pixels. `MiniGameContext`
  carries `store`, `buttons`, `hands` (all optional: absent with one
  player, and for a script that starts a game bare).
- **The overlay** (`minigames/overlay.ts`): `mount(container, hud)` puts the
  layer in her pane, adds her own cross (`.mg-quit`), and puts the park's HUD
  away on her own pane only. The page's cross is hidden while player one's
  game has one of its own (two players).
- **`MiniGameStalls`**: `onEnter(stallId, by)`, `forEveryone`, `playedBy`
  (both set by `Booths`), `attachPlayers`; every child may walk into the
  Spooky House's door (`checkDoors`, her own armed doors).
- Whose game: `MiniGameFactory = (store?) => ...`; dodgems (how she looks),
  water fight (how she looks, her best score), Spooky House (her sweets),
  Keeb-Kerb's stories (her look, her pets) all use the store they are
  handed.

## Seam gaps fixed here (separate commits, say so when merging)

- `ActorScreen.buttons: Screens` (`Actor.ts`, `SessionScreen.ts`): what
  moves about a panel made for her from her own controls. The page's
  `screens` for player one; a second child's own, set by `OwnScreens`.
  **Any engineer with a DOM panel wants this**: `new Panel(by.screen.overlay(),
  handlers, by.screen.buttons)` and `takeControls({ press: () =>
  by.screen.buttons.press(), second: () => by.screen.buttons.pressSecond() })`.
  A second child's `Screens` is driven in `OwnScreens.control`.
- `SessionScreen.ownShot` and `Together.frame` (`a.screen.ownShot ||
  b.screen.ownShot`): her picture is her own, never the shared one, for a
  reason that is not a camera claim (a stall's shot on a second child's
  follow camera; a curtain game in her half). It cannot ask
  `b.camera.claimed`: joining and splitting claim that camera themselves
  (tried: four `together.test.ts` cases went red). Set it on a change, not
  every frame: two things write it.
- `discoverSecret(id, store = gameStore)` (`state/secrets.ts`).

## Edits outside the area (few lines each)

- `Game.ts` (4,894 -> 4,878 lines): the `'stall'` screen block moved to
  `stallScreen.ts`; `new Shopping(..., this.sessions)`; `this.booths = new
  Booths({...})` before `renderHost`, `booths` in `renderHost`, and its
  field; in `tick`: `this.booths.control(tick.dt)` and
  `this.shopping.controlOthers(tick.dt)` after `sessions.readOthers()`,
  `this.booths.holdFirst()` after `miniGames.update`, `paused` and `whole`
  not counting `miniGames` when `booths.each`; `stalls.onEnter` through
  `booths.enter`; `interiorControls().openShop` passes `by`;
  `booths.dispose()`.
- `World.ts` (2,175 -> 2,174): `stallView` asks `stallViewOf`.
- `game/render/ParkRender.ts`, `RenderHost.ts`, `viewNotes.ts`: each
  picture's own game (above).
- `building/Building.ts`: `shops.interactZones(by)`, `InteriorControls.openShop(unitId, by?)`,
  `shopTaken`. `building/interactZones.ts`: the counter's zone is `everyone`
  (not the shirt stall's) and says when it is taken.
- `reptileHouse/{context,ReptileHouse,stall,exhibits}.ts`: `openShop(shopId,
  by?)` handed on, one line each. Nothing else of the Reptile House changed.
- `core/input/heldStick.ts`: `PlayerHands`, `inHands` (also used by
  `rideLook.ts`, which passes none and is unchanged).

## Watched (M4 MacBook Pro, headless Chromium on Metal, seed 5, dev server, 1280x720)

`/spawn?pos=0,0&seed=5&players=2&p2=keyboard` (player one: mouse and pad;
player two: keyboard), scripts in
`/private/tmp/claude-501/s/436451223254/scratchpad/s2stalls/`:

- **Chips, as player two** (`chips.mjs`): her half shows "Get some chips!"
  **E**. `E`: the screen splits, her half has the stall's shot with the cross
  in her pane and the letters S M K A and Enter under the bottles; player
  one's half is the park, unpaused, with her own chip and no keycap. `K`,
  `M`, `Enter`: the carton hops to her, she eats, her book has
  `chips.plain`, player one's has not; the stall lets her go and the two
  share one picture again.
- **Chips, as player one with two players** (`p1chips.mjs`): clicked her chip
  with the mouse; the shot and its cross are in her half; player two beside
  her is shown "Eleri is here", faint; player two's `K` and `E` do nothing
  to player one's carton; player one's click on "Take the chips" puts
  `chips.plain` in her book and not player two's.
- **The castle's counters** (`mall.mjs`, `/castle?stall=hat&players=2&p2=keyboard`):
  player one at the hat counter, player two put at the toy counter on the
  same floor. Her `E`: "See the toys!" opens the toy counter in her half
  while player one's hat counter stays open in hers, a cross in each. Her
  `E` on the Biscuit: `toy.biscuit` in her inventory, player one's unchanged.
- **Face painting, as player two** (`paint.mjs`): her picker is in her pane
  (640 to 1280), moved about with her keys without her walking, the park is
  not paused, `rainbowCheeks` is in her save and not player one's, Escape
  closes it.
- **Dodgems, as player two** (`booth.mjs dodgems`): curtain, game and HUD in
  her half, "HOLD Space to go!", the park running in player one's half;
  Escape: back at the booth.
- **Two games at once** (`both.mjs`): player two in the dodgems, player one
  in the water fight, a half each, the park not paused. Player one's mouse
  held in her half squirts in her game and does not steer player two's
  dodgem (it did before `PlayerHands`). Each has her own cross; player one
  left by clicking hers. Player one's chip at the dodgems meanwhile: "Player
  2 is here", taken.
- **Spooky House, as player two** (`spooky.mjs`): opened in her half and
  left with Escape. **Its play was not watched through** (its hot spots were
  not yet on the screen in the seconds watched).
- **One player** (`one.mjs`, `/spawn?pos=0,0&seed=5`): dodgems by its chip is
  the whole screen (layer 1280 wide, no `.mg-quit`, the page's cross shown),
  `miniGames.place` undefined; chips by letters and Enter; face paint pauses
  the park while its picker is up and not after; no `.player-pane`,
  `Shopping.others` empty.

**Not measured**: frame times. Nothing here runs per frame with one player
beyond one empty loop in `MiniGameStalls.update`, `Shopping.updateOthers`,
`FacePaintStall.paintOthers` and `Booths.control`.

## Checks run

Exit 0 at the last commit: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities` (92
files, 927 tests), the eight test files that touch the games and stalls (116
tests), `check:cycle-tdz`, `check:hot-path-churn`, `check:mall-stalls`,
`check:stall-framing`, `check:stall-arrows`, `check:labels`,
`check:tap-spacing`, `check:shop-spacing`, `check:boot-chunk`. **Not run**:
the full `check`, `check:exits` (it sets `world.stalls.onEnter` with one
argument: still fits), `check:hotel`, `test:procgen`, `check:walking`.

New tests, each clause seen red (the messages are in each file's header):
`test/multiplayer/stallsForEach.test.ts` (6, the headless park),
`test/multiplayer/booths.test.ts` (3, no park).

## Found on the way, not touched

- In one shared picture, two children selecting the same thing have two
  chips in the same place and only one is drawn (player one's). Player two's
  use button still works.
- The water fight's and the dodgems' own words name keys whatever she plays
  with ("WASD or arrows to walk", "Press an arrow to go that way!"): shown to
  a player one who has only the mouse and a pad.
- With two players the page's cross for a ride (`ScreenControls` `.leave-x`)
  is at the page's top right, which is player two's half.
- The stall's shot takes several seconds to be found in a dev build, headless
  (`StallCamera` searches a few milliseconds a frame): the keeper's close-up
  stays up meanwhile. The same for player one.

## After the review by playing it (1 Jan 2027, second engineer)

Seven findings, each reproduced first on a dev server
(`/spawn?pos=0,0&seed=5&players=2&p2=keyboard`, headless Chromium on Metal,
1280x720), then fixed and watched again. Scripts:
`/private/tmp/claude-501/s/436451223254/scratchpad/s2stalls-review-fix/`.
The local branch was `mp/s2-stalls-r1` (the first engineer's worktree still
had `mp/s2-stalls` checked out), pushed to `origin/mp/s2-stalls`.

1. **Player one's face painting took the whole screen.** Her picker was the
   page's. With two players it is now one of her own in her pane
   (`FacePaintStall.halfPanel`, made the first time she opens it;
   `firstPanel()`). Watched: panel at 0..640, player two's half still the
   park. One player: the page's panel, 1280 wide, pauses the park, as before.
2. **Both children in the same booth.** Player one walks in at the door for
   0.7 s before her host starts, and the booth was only hers from then.
   `Booths.firstGoing` makes it hers from her press (`BoothsHost.goingIn`:
   `Game.doorShot === 'in'`); cleared in `holdFirst` once she is in or has
   turned away. Watched with player two pressing 0, 150 and 400 ms after:
   refused each time.
3. **Player two's cross was on the page's pause button, and player one's
   mouse pressed it.** Three parts:
   - `ui/playerPane.css`: a pane that reaches the page's top right corner
     keeps `.leave-x` and `.keychain-view-close` to the left of the pause
     button, and the pause button is over every pane (`z-index: 46`; a
     game's layer covers its whole half and took the press).
   - `game/views/paneMouse.ts`, `keepMouseOut(pane)`, put on by
     `PlayerHalves` for each child whose devices have no mouse: a mouse
     press on anything in her pane is stopped on its way in. A finger is
     not. This covers her game's cross and hold, her stall's cross, her
     shop's list and her face paint picker at once. Watched: player one's
     click on player two's cross leaves her in the dodgems, and on her
     stall's cross leaves her at the chips.
4. **Key hints to a mouse player in a game.** `minigames/hintWords.ts`:
   `MiniGameContext.hint?()` (her device, asked when a hint is put up; not
   given with one player) and `hintWords(context, { touch, keyboard,
   gamepad, mouse })`. The water fight's line, the dodgems' line and both
   "go back to the park" lines use it. A mouse player reads "Click a friend
   to squirt · hold for a BIG soak · click the grass to walk" and "Hold and
   drag where you want to go!". One player: the words are exactly as they
   were. The host's hold pad reads its words from the same file, which keeps
   it in the boot (`check:boot-chunk` failed when two lazy games shared it).
5. (Same as 1.)
6. **A child in a game stood in the park.** `Player.away` / `setAway`
   (seam gap, `entities/Player.ts`): not drawn, not solid, not moved.
   `Booths.hold` sets it from `MiniGameHost.inside` (curtain shut over the
   park until it opens on the park again) and puts her pets away with her
   (player one's line is `Game`'s: its one line asks `!this.player.away`).
   Watched both ways round: the other child sees the booth with nobody at
   it and no name, walks over the spot, and she is back at the door after.
   **Not done: the crowd.** `NpcSystem` still steps round and may still
   talk to the spot (it asks `Player.riding` of player one; it should ask
   `away` too). That file is the park track's.
7. **No pause by mouse while player one is in a game.** With two players
   the pause button now stays up then (`Game`: `pausable`), and is the pause
   itself, not `menu`, which is her game's way out
   (`ScreenControls.pauseInstead`, set by `Booths`). Her game stands still
   under the real pause (`HostPlace.paused`, asked in
   `MiniGameHost.update`), as a second child's already did. Watched: pause,
   still in the dodgems, carry on.

New tests, each seen red (messages in the files' headers):
`test/multiplayer/hintWords.test.ts` (3), `test/multiplayer/paneMouse.test.ts`
(1), three more in `booths.test.ts` (pressed by both; the real pause; away
in the existing two), one more in `stallsForEach.test.ts` (player one's
picker in her half). All in shard 2 under the `mp/s2-stalls` line.

Checks, exit 0 at `84f420585`: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities` (94
files, 935 tests), `check:cycle-tdz`, `check:hot-path-churn`,
`check:boot-chunk`, `check:labels`, `check:tap-spacing`, `check:mall-stalls`,
`check:stall-arrows`, `check:shop-spacing`, `check:stall-framing`.
The whole `vitest run` was started once by mistake (an empty file list): 5
failures, none in anything this branch touches and not compared with the
base: `procgen/seed-5` (journey lane carriageway, `journey-sky`, the
fountain wade), `procgen/scatterDecoupling-canonical`, `snowballs`.

`Game.ts` is 4,878 lines, as it was. Edits outside the area this time:
`entities/Player.ts` (`away`), `ui/ScreenControls.ts` (`pauseInstead`),
`game/hud/PlayerHalves.ts` (two lines), `ui/playerPane.css`.

Found on the way, not touched:

- The water fight has no walking by controller (only keys and the pointer
  walk her; the pad has the one button). Its pad words say only what works.
- Keeb-Kerb's own hint line names keys to a pad player (`keebKerb/hud.ts`,
  "← → walk · Space jump"); it is put away for a mouse. The same with one
  player.
- The real pause shows nothing on the screen but the button turned to
  "carry on": with two players a child at the keyboard may not see why
  everything stopped.

## Still player one's

- **A pet at a castle counter or in a shop's list**: the scene of asking it
  (`world/petInvite/`, `Game.invites`) is player one's. A second child's pet
  is hers at once (paid, in her line), with no scene.
- **The Reptile House's stall and nursery**: `Shopping` opens the list for
  `by` in her pane, but the two zones that open it are not `everyone`
  (`reptileHouse/stall.ts`, `exhibits.ts`), so a second child is not offered
  them. Her list panel has therefore not been watched.
- **The shirt stall** (drawing a shirt): `Game.openShirtDrawing`, the whole
  screen.
- **Keeb-Kerb's cabinet in the arcade**: `Game.openKeebKerb` opens it on
  player one's host; the arcade's zone is not `everyone`.
- **A second child's way into a booth has no door shot**: her curtain closes
  over her half at once; she does not walk in and out of the door as player
  one does (`Game.intoBooth`, `advanceDoorShot`).
- **A selfie in the dodgems** (`MiniGameHost.selfie`, `Game.takeSelfie`):
  player one's.
- **`holdOpen`** (the curtain kept shut until the game is warm,
  `RevealHold`): player one's host only. A second child's opens at once, and
  the first frame of her game may be a long one.
- **The crowd is put away** only while player one looks into a stall
  (`World.update`, `lookingIn`): a shopper may stand between a second child's
  camera and her counter.
- **`Shopping.busy`** (a selfie not interrupting an egg or a treat) and the
  icon warm-up while an egg hatches (`Game.tick`) ask player one's stall.
- **Keeb-Kerb's own hint line** is not by her device (the water fight's and
  the dodgems' are now).
- **Pausing from a game by key**: in a curtain game Escape is the way out,
  for either child, so only the mouse's pause button pauses from inside
  one. Who may pause by key with two players at all is the menus track's.
- **The crowd and a child who is in a booth** (`Player.away`): `NpcSystem`
  does not ask it yet.
- **The face paint stall's "Press E" hint** (`buildHint`) and the deep links
  (`/chips`, `/keychain-stall`, `/face-paint`, `/castle?stall=`) are player
  one's.
- Not mine, listed for whoever has them: the ferris kiosk and the Rail Race
  platform (rides), the claw machine (arcade), the Penguin House's stall.

## State

- [x] `StallView` for whoever opened it; chips, key rings, the castle's
  counters; `Shopping` for `by`; a second child's own screens.
- [x] Face painting for whoever pressed.
- [x] No pause for a shop panel or the picker with two players.
- [x] Curtain games in her own half, from her own controls and store; two at
  once; first come, first served.
- [ ] The list above.
