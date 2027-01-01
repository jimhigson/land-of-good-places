# HANDOFF: two players, the game's own menus and tools, each in her own half

Branch `mp/s2-menus`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md` and `HANDOFF-mp-s2-seam.md`; read those
first. The model is the session's own, chosen by the workflow that started
it: ask the session, it is not written here. Pushed after every commit. No
pull request: the integrator merges it.

Jim's words this answers: *"player 2 can't hit 'p' to take a selfie"*, *"If
either player opens the map in split screen, it should split on the other
axis too"*, *"For two player, the fireworks display only starts when both
players are ready to watch it and then is full screen"*, and *"both players
should be able to do everything in their split"*; only the real pause stops
both.

## Every interaction in this area, and where it stands

| what | how it is reached | two players now |
|---|---|---|
| Selfie on her own feet | P, LB, the button in her row, the shutter on the screen | **each child's, in her half** |
| Selfie from a ride's seat | the same, on a ride | player one only (`Game.selfieRide`), whole screen |
| The real pause | Escape, RB, the mouse's pause button | **either child's button; a card says who** |
| Park map | M, Select, the button; stick or arrows, use, F / X, a finger | **each child's, in her half divided again** |
| Map: a pick on a ride or stall uses it on arrival | a pick | player one only |
| Map: a pick from inside a building | a pick | player one only (player two is refused) |
| Cute-o-dex | I, Start, C, the button; steer, use, up front | **each child's own book, in her half** |
| Cute-o-dex: what she finds flies to its button | by itself | **each child's** |
| Cute-o-dex prize, book prize | by itself, the star button | **each child's, in her half** |
| Cute-o-dex: "Read it again!" | a book's cubby | player one only (the reader) |
| Keeb-Kerb's prize card | after the cabinet | player one only |
| Pets in the backpack | B, R3, the button | **each child's** |
| Fireworks | the chip at the picnic area | **both ready, then full screen** |
| What's new | at the start of a visit | over both; **either child shuts it** |
| F3 developer line | the keyboard | **the keyboard's child's** |
| Wardrobe / dressing up, the pets' wardrobe | walking into it in her hotel room | player one only |
| Drawing her own T-shirt | the T-shirt stall, `/draw-shirt`, the creator | player one only, whole screen |
| The book reader | the library, the Cute-o-dex | player one only, whole screen, stops the park |
| The way out (the round ✕), the look hint | the screen | player one only |

## What was built (files)

- **`src/game/menus/PlayerMenus.ts`**: `PlayerMenus` (at `Game.menus`, null
  with one player) and one `ChildMenus` for each child who is not player
  one: her own `Screens` and `Controls`, her selfie, map, Cute-o-dex, pets
  menu, her pause button, her way out of the fireworks. `control(dt)` runs
  straight after every child's controls are read; `update(dt)` after the
  park has moved. Each menu of hers takes her use button by
  `session.screen.takeControls` while it has her controls, so nothing in the
  park is offered to her meanwhile.
- **`childSelfie.ts`**: `selfie/Selfie.ts` handed her body, pets, controls,
  pane, store and half; her picture is hers by `screen.claimCamera`.
- **`childMap.ts`**: `ui/ParkMap.ts` made again for her.
- **`realPause.ts`, `PauseCard.ts`, `ui/pauseCard.css`**: the one toggle
  both pause buttons press, and the card that names who.
- **`selfie/selfieChunk.ts`**: the one lazy chunk, whoever asks.
- `game/render/ParkRender.ts`: `picture(camera, w, h, exposure,
  sameShadows, index)` (moved from `Game.picture`; with more than one
  picture, or for a child who is not player one, the photo is drawn as her
  own half is: her place, her light, nothing of the other child's) and the
  black bands of a selfie in one half (`RenderHost.betweenOf`).
- `ui/ParkMap.ts`: `inPane(where)`; `style.css`: `.parkmap[data-pane]`, and
  `#app` shrinks only for a map that is not in a pane.
- `game/views/GameViews.ts`: `setMaps(first, second)`, `mapOpen`.
  `Together.ts`: not one picture while a map is open.
- `ui/CuteODex.ts`: `new CuteODex(container, { store, flags, half, keys })`
  and `inHalf(container, keys)`; `ui/dexUse.ts`: `dexUses(id, state,
  store)`; `ui/DexPrize.ts`: `stops`.
- `ui/PetMenu.ts`: `deps.store`. `state/selfies.ts`: a store for
  `selfiesToLookFor` and `selfieTaken`. `selfie/Selfie.ts`: `host.store`,
  `host.screens`. `ui/LabelManager.ts`: `hushed[slot]`.
- `world/fireworks/`: `attachPlayers`, the ready gate, `PicnicArea.besideHer`,
  `WatchingCrowd(area, taken)`.
- `Game.ts` (4,879 lines, was 4,894): `menus` built after `halves` and
  disposed before it; `menus?.control` after `sessions.readOthers()`;
  `menus?.update` after the selfie block; `onPress` / `ignores` ask the
  menus too; `realPause.toggle(0)` in `parkControls`; `selfieInHalf`, and
  `whole` no longer counts a selfie that has her half; `betweenOf` in the
  render host; `picture` delegates; `draw` is public for `check:sky-seen`.

## Foundation gaps found, and what was done

- **A photo for one child had no way to be drawn as her picture is**:
  `ParkRender.picture` / `pictureAs` (this branch, in the selfie commit).
- **`GameViews` never asked `ViewLayout` for a map's part**: `setMaps`.
- **Labels could only be put away for every picture**: `LabelManager.hushed`.
- **Not fixed, the seam's or the halves': in one shared picture two children
  who have selected the same thing get one chip between them** (a label
  manager keeps one label an item). Seen at the picnic area: player two's
  press still works, she has no chip. Each child's chips need their own item.
- **`PointerControls.onPress` does not say whose finger it was**: player
  two's finger on her own picture takes the controls from player one's open
  map (`ParkMap.pressedOn`), as player one's own would.

## Decisions taken, say so if they are wrong

- With two players **player one's selfie, map and Cute-o-dex are in her own
  half too**, and her Cute-o-dex no longer stops the park.
- The pause card says "`<name>` paused the park"; a child with no name is
  "Player 2". Either child's pause button carries on. Player two's pause
  button does **not** start a park that something else stopped (player one's
  book reader), nor pause from a ride's seat.
- A ready child at the fireworks is not held: walking out of the picnic area
  takes her word back. The second child sits at the other end of player
  one's bench, in a seat the crowd leaves empty with two players. Either
  child's way out ends the one show. Her pets are not sent to the grass in
  front of the bench (five places, player one's line has them).
- A mouse click on player two's map or book works it: the mouse is player
  one's, and DOM panels do not know whose press it was.
- Opening her Cute-o-dex shuts her map; taking a selfie shuts her map and
  her pets' list.

## Watched (M4 MacBook Pro, headless Chromium on Metal, dev server, seed 5, 1280x720)

`/spawn?pos=0,0&seed=5&players=2&p2=keyboard`:

- **Selfie, player two**: `P`: the screen splits, her half is the phone's
  picture between black bands with the shutter under it, player one walks
  3.5 m meanwhile; `Space`: the photo with Save and Skip in her half;
  `Backspace`: back to one picture. No label over her face.
- **Selfie, player one, two players**: her button: her half only; player two
  walks 6 m meanwhile. **One player**: as before (`labels.quiet`, no claim).
- **Pause**: player two's `Escape`: the park stops, "Player 2 paused the
  park" in her blue; `Escape` again carries on.
- **Map**: player two's `M`: her half is 640x360 of park over 640x360 of
  map, player one keeps 640x720; `E`, `D`, `E`: she walks to the pointed
  spot; a click on her map walks her. Player one's button: both halves
  divided. `M`, `M`: the game has her controls, then the map is shut. All
  shut: one picture again.
- **Cute-o-dex**: player two's `I`: her own empty book in her pane, player
  one walks on, the park not paused; `D`, `E`: a thing up front; `Escape`.
  Player one's button: her book in her pane, player two walks on.
- **Pets**: a pet put in player two's backpack: her button appears with `B`;
  `B`, `E`: it hops out to her line.
- **Fireworks**: both at the picnic area by day: player two's `E`: "Come
  back at night time!". At night: her `E`: the sign and her chip say
  "Waiting for Eleri"; player one's press: both riding, one full-screen
  picture, the show running; player two's `Escape`: both on their feet.
- **One player** `/spawn?pos=0,0&seed=5`: `Game.menus` null, `#ui-root` 32
  children, `M` halves `#app`, `I` pauses, `Escape` pauses and carries on.

## Checks run (exit 0 at the last commit unless said)

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities` (91 files, 924 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:fireworks`,
`check:park-map`, `check:labels`, `check:finds-fly` (dev server),
`check:selfie` part `photos` (dev server). **Not run**: the full `check`,
`check:exits`, `check:hotel`, `test:procgen`, `check:selfie`'s other five
parts, `check:menu-reach`, `check:map-indoors`, `check:deep-links`.
**Frame times were not measured**; with one player nothing of this is built
and the one-picture draw path is the code it was.

New test: `test/multiplayer/menusForEach.test.ts` (6), seen red by breaking
each clause (the messages are in its header).

## After the review by playing (1 Jan 2027, commit `3cfe2dc18`)

Three findings, each seen first on the dev server with
`/spawn?pos=0,0&seed=5&players=2&p2=keyboard`, then fixed:

- **A Cute-o-dex open in the joined picture lay over half of it, and the
  other child could be under it** (seen: `split:false` with either book
  open). Now `GameViews.panelOpen`, said every frame by
  `PlayerMenus.control` for either child's book or its prize, and
  `Together` counts it as apart, as it does an open map. Seen after: the
  screen splits as the book opens and joins again when it shuts, either
  child's. Test: `together.test.ts`, "splits while either child has her
  book open", red with the clause out ("expected 'joined' to be
  'splitting'").
- **Each child's map took its keycaps from the page, which is player
  one's** (seen: her map's nearest `data-input` was `HTML=none`, no keycap,
  while her pane said `keyboard`). The map stays beside the game, so it is
  told instead: `ParkMap.hintsFor(device)`, called each frame with
  `session.hint` for each child's map, written on a change. Seen after:
  player two's keyboard map shows `F`, player one's mouse map shows none.
  No unit test: a `ParkMap` needs a whole park; it is one line read in the
  browser.
- **One press did not save player two's photo** (seen: the first press only
  lit Save, the second saved). Now `InputScreen.lit`: her screens light
  where the outline starts the frame they come to the photo, on any device,
  and `PhotoPrint` asks for it when it is not on the game's own screens.
  Seen after: Save lit as the photo comes up, one press saves. Test:
  `menusForEach.test.ts`, "Save is lit from the start", red with the clause
  out ("expected undefined to be 'true'"), with a control.

Player one's own photo, map and book with one player are the code they
were: `hintsFor` is never called and `lit` never set.

Also watched after, same machine and server: two pads (`&p2=pad1`, player
one on the keyboard): player two's map shows her pad's `X` and player
one's shows `F`; one player (`/spawn?pos=0,0&seed=5`): `Game.menus` null,
`#ui-root` 32 children, the map's root has no `data-input`, M, I and
Escape as before. No console or page errors. Checks at this commit, exit
0: `tsc --noEmit`, `typecheck:test`, the six vitest folders (91 files, 927
tests), `check:cycle-tdz`, `check:hot-path-churn`, `check:park-map`.

## Still player one's

- **A selfie from a ride's seat** (`Game.selfieRide`): player two gets none
  on a ride, and player one's on a ride has the whole screen.
- **The book reader**: whole screen, player one's controls and store, stops
  the park for both. "Read it again!" in player two's Cute-o-dex does nothing.
- **Her wardrobe and the pets' wardrobe** (`Game.openWardrobe`,
  `hotel.onWardrobe`): player one's body, store and camera.
- **Drawing her own T-shirt** (`Game.openShirtDrawing`, `openDrawShirt`):
  whole screen, `gameStore`, stops the park; "My T-shirt" is still hidden
  in a creator in a half.
- **The map for player two**: a pick on a ride or a stall only walks her
  there (`Game.attractionNear`); a pick from inside a building is refused
  (`LeavableBuilding.leaveNow` is player one's door).
- **Keeb-Kerb's prize card** (`cuteODex.celebrate`), and secrets' progress
  words (`secretProgressLabel` reads `gameStore` and `saveFlags`) in player
  two's book.
- **The round ✕ and the look hint** (`ScreenControls`): player two has no
  button on the screen to call a selfie off or leave the fireworks; her keys
  and pad do both.
- **Player two's pets at the fireworks**: not sent to sit in front of the
  bench.
- **`npcs.makeRoom`** is one slot: two selfies at once share it, the later
  one's winning.
- With a map of hers open and focused, a child's chip still shows its keycap
  (the one-player rule that hides it is for a map beside the whole game).
- The mouse's pause button is at the top right of the whole screen, which is
  player two's half.
