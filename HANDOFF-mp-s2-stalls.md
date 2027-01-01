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
- **The words on a game's hold pad and in its hints** are by her device only
  on the pad itself ("HOLD Space to go!" / "HOLD to go!" / "HOLD anywhere to
  go!"); each game's own hint lines are not.
- **The real pause while player one is in a curtain game with two players**:
  her game's clock runs on (as it always has with one player, where the
  pause key is the game's way out). A second child's game stops.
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
