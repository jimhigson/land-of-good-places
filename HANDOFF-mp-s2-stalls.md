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
| Chips stall: chip, look into it, sauces by letter, take, eat | `world/chipStall/ChipStall.ts`, `world/StallView.ts`, `Shopping.giveChips` | **both** (watched) |
| Key ring rack: chip, look in, wear / collect / take off, its secret | `world/KeychainShop.ts` | **both** (test) |
| Castle's seven counters: chip, look in, collect, wear, take off, eat, egg hatch, balloon | `world/building/shops/`, `building/interactZones.ts`, `Shopping.stallActions` | **both** (test); pet: see below |
| A pet at a counter (asked to come) | `Shopping.askToCome`, `world/petInvite/` | player one: the scene. A second child: hers at once, paid, no scene |
| Face painting: chip, picker, painting moment, wash off, paint on her face | `world/FacePaintStall.ts`, `ui/FacePaintPanel.ts` | **both** (test) |
| Reptile House stall and nursery: the list panel | `Shopping.openShop`, `ui/ShopPanel.ts` | `Shopping` serves `by`, in her pane, no pause with two; **the Reptile House's zones are not `everyone` yet** (its engineer's) |
| What she carries in her hand | `entities/CarriedItem.ts` via `Shopping` | **both** |
| `OverlayPause` for a shop panel and the face paint picker | `Shopping.update`, `FacePaintStall.update` | no pause with two players; one player unchanged |
| Shirt stall (draw a shirt) | `Game.openShirtDrawing` | player one's (whole screen; `Game`'s own) |
| Curtain mini-games: Spooky House door, dodgems, water fight, Keeb-Kerb's stories | `minigames/MiniGameHost.ts`, `minigames/stalls.ts`, `Game.intoBooth` | see "Curtain games" below |
| Keeb-Kerb cabinet in the arcade | `Game.openKeebKerb`, `world/arcade/` | see below |
| Claw machine | `world/arcade/clawMachine.ts` | not a curtain game: the arcade's |
| Ferris kiosk, Rail Race platform (booths that sell a ride) | `World.boardStallRide` | the rides' engineers' |
| Penguin House stall (`penguinHouse/stall.ts`) | reads `gameStore` | the Penguin House's |
| Crowd hidden while a child looks into a stall | `World.update` `lookingIn` | player one's stall only |

## How it is built

- **`StallView` serves whoever opened it** (`open(by)`): `occupant`,
  `serves(by)`, `takenByOther(by)`, `zones(by)` (its things are offered to
  the child looking in and to nobody else; every one is `everyone: true`),
  `spec.actions(thing, by)`. Its ✕, words and keycaps are moved into her
  part of the screen (`by.screen.overlay()`) each time it opens. One child
  at a time is the view's own state: no `Busy` key is needed.
- **`stallViewOf(world, by)`** (`world/stallViews.ts`): the stall a child is
  looking into. `World.stallView` is player one's, as ever.
  `Shops.openStallOf(by)`; `Shops.openStall` is still "any".
- **The entry chip** (`stall:chips`, `stall:keychain`, `shop-<unit>`,
  `stall:facePaint`) is `everyone`, and while another child is there it is
  `takenChip(someoneIsHere(actor))`: "Eleri is here", faint, does nothing
  (`players/whoIsHere.ts`).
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

## Seam gaps fixed here (separate commits, say so when merging)

- `ActorScreen.buttons: Screens` (`Actor.ts`, `SessionScreen.ts`): what
  moves about a panel made for her from her own controls. The page's
  `screens` for player one; a second child's own, set by `OwnScreens`.
  **Any engineer with a DOM panel wants this**: `new Panel(by.screen.overlay(),
  handlers, by.screen.buttons)` and `takeControls({ press: () =>
  by.screen.buttons.press(), second: () => by.screen.buttons.pressSecond() })`.
- `SessionScreen.ownShot` and `Together.frame`: a second child's follow
  camera in a shot of its own (a stall) is not the shared picture. It cannot
  ask `b.camera.claimed`: joining and splitting claim that camera themselves
  (tried, four `together.test.ts` cases went red).
- `discoverSecret(id, store = gameStore)` (`state/secrets.ts`).

## Edits outside the area (few lines each)

- `Game.ts` (4,894 -> 4,870 lines): the `'stall'` screen block moved to
  `stallScreen.ts`; `new Shopping(..., this.sessions)`;
  `this.shopping.controlOthers(tick.dt)` after `sessions.readOthers()`;
  `interiorControls().openShop` passes `by`.
- `World.ts` (2,175 -> 2,174): `stallView` asks `stallViewOf`.
- `building/Building.ts`: `shops.interactZones(by)`, `InteriorControls.openShop(unitId, by?)`,
  `shopTaken`. `building/interactZones.ts`: the counter's zone is `everyone`
  (not the shirt stall's) and says when it is taken.
- `reptileHouse/{context,ReptileHouse,stall,exhibits}.ts`: `openShop(shopId,
  by?)` handed on, one line each. Nothing else of the Reptile House changed.

## Watched (M4 MacBook Pro, headless Chromium on Metal, seed 5, dev server)

`/spawn?pos=0,0&seed=5&players=2&p2=keyboard`, 1280x720:

- **Chips, as player two**: stood at the stall, her half shows "Get some
  chips!" **E**. `E`: the screen splits, her half has the stall's shot with
  the ✕ in her pane and the letters S M K A and Enter under the bottles;
  player one's half is the park, unpaused, with her own chip ("Invite to
  join", no keycap: mouse). `K`, `M`, `Enter`: the carton hops to her, she
  eats, her book has `chips.plain`, player one's has not; the stall lets her
  go and the two share one picture again.

## Checks run

(filled in at the end of the file's last commit)

## Still player one's

(the precise list is at the end; see the table above meanwhile)
