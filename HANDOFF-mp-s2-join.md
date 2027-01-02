# HANDOFF: two players, the seven area branches joined

Branch `mp/s2-join`, from `origin/claude/magical-meitner-2l7h1y` at
`bfe082b3a` (which already had `mp/s2-seam` and `mp/s2-park`). 2 Jan 2027.
Part of `HANDOFF-multiplayer.md`; the foundation is `HANDOFF-mp-s2-seam.md`,
and each area has its own `HANDOFF-mp-s2-*.md`. The model is the session's
own, chosen by the workflow that started it: ask the session, it is not
written here. Pushed after every commit. No pull request: the Overseer
merges it into the working branch.

## What is here

`origin/mp/s2-rides`, `-stalls`, `-menus`, `-castle`, `-hotel`, `-houses`,
`-touch`, merged in that order with `git merge --no-ff`, one commit each,
then one more commit for a join found by playing. After each merge: `tsc`,
`typecheck:test`, the six vitest folders, and what the join broke was fixed
before the next.

`package.json`: no branch changed it. The `scripts` object was parsed on the
base, on each of the seven and on the result: 393 names each, none added,
removed or changed, and the `check` chain's step set is the base's.

`Game.ts` is 4,810 lines (4,893 on the base), `World.ts` 2,174.

## Every conflict, and how it was resolved

`rerere` is off in this worktree (`git config rerere.enabled` says `false`):
no resolution was replayed.

### `mp/s2-rides`
- **`ui/ActionChips.ts`, `game/hud/PlayerHalves.ts`**: the park's way of two
  rows in one picture (`neighbours`, `identity.owner`) and the rides'
  (`beside`, `home`, `showing`). Both kept, side by side.
- **`test/procgenShards.ts`**: both lists (so at every merge after).

### `mp/s2-stalls`
- **`Game.ts`, `whole` in `tick`**: a ride's camera does not take the whole
  screen while each child's ride has her half (rides), and a curtain game
  does not while each has her own (stalls). One line with both.
- **`building/Building.ts`**: imports from both; `interactZones` hands the
  asking child to the wild pets (park) **and** the shops (stalls).

### `mp/s2-menus`
- **`Game.ts`**: the stall's screen stays moved out (`stallScreen.ts`,
  stalls) and the selfie host field stays gone (menus). After every child's
  controls are read: `booths.control`, `shopping.controlOthers`, then
  `menus?.control`, in that order (a booth or a stall silences her controls
  before her menus see them, so M is mayo at the chips stall and not her
  map). `whole`: a selfie has the whole screen unless it has her half
  (menus); with no selfie, a ride's camera unless halved (rides); a curtain
  game unless each has her own (stalls). `picturing` is the menus' getter;
  `rideScreens` stays.
- **`game/render/ParkRender.ts`**: each picture's own booth (stalls) and the
  selfie's black bands (`banded`, menus) in one loop.
- **`game/views/Together.ts`**: apart while either child's picture is her
  own (`ownShot`, stalls) or a map or a book is open (menus).
- **`ui/PetMenu.ts`**: the park's side (store and `shutByPressElsewhere`);
  the menus' duplicate `store` field dropped.
- **`ui/playerPane.css`**: both blocks.

### `mp/s2-castle`
The same things had been built up to three times by different branches.
Each was made one:
- **Two children's chips in one picture** (`ui/LabelManager.ts`,
  `ui/ActionChips.ts`, `PlayerHalves.ts`): the park's `LabelIdentity.owner`
  and the castle's `LabelIdentity.player` were the same field: `owner` is
  the one, `share()` sets it, `othersOwn` reads it. Kept from each: the
  park's `neighbours` / `keepClearOfThem`; the rides' item of her own
  (`#hers`) and her side of a shared ride picture, **renamed `rideHome`**
  (a number); the castle's `share`, `standing`, and `home` (a rectangle: her
  own side of a joined picture, at the foot). `beside` is one public field
  for both the rides' and the castle's use. The castle's `ROW_GAP` (8 px) is
  `BESIDE_GAP`; the park's `ROW_GAP` keeps its name.
- **`test/multiplayer/chipsTogether.test.ts`** existed on both sides with
  different tests. The park's keeps the name; the castle's is
  **`chipsShare.test.ts`** (in the shards under the castle's line).
  `chipsInHalf.test.ts` says `rideHome`.
- **`building/BallPit.ts`**: the castle's list, `nearestTo` and `fromHer`
  are the one set; the park's `players` field, `nearestEar` and second
  `kicker` were the same things again and are gone. `kick(feet, forward,
  hers, by)` takes either branch's arguments.
- **`building/WildPets.ts`**: the park's side of all ten hunks (nearest
  child from `FrameContext.players`, which serves the roof **and** the
  arcade; `askedBy`, so a second child has her asking scene). The castle's
  `players` / `nearestChild` / `attachPlayers` were the same again, for the
  roof only, and are gone with its call in `Building.attachPlayers`.
- **`core/RideCamera.ts`**: `mouse` was added by both (auto-merged into two
  fields): one.
- **`building/Building.ts`, `building/interactZones.ts`**: imports; the
  shops' zones are every child's and say "taken" (stalls), the rest of the
  castle's zones are asked for `by` (castle); the stale "not `everyone`
  yet" comment on the shops is gone.
- **`test/multiplayer/together.test.ts`**: both new cases.

### `mp/s2-hotel`
- **`game/pointer/parkClicks.ts`**: the hotel's `remote` (either child's
  telly), the rides' `parachuting` (its own child's).
- **`ui/ActionChips.ts`**: the row's cap in her half beside the fields above.

### `mp/s2-houses`
- **`state/secrets.ts`**: one signature (`SecretKeeper`); the unused import
  the houses' handoff warned of removed.
- **`reptileHouse/ReptileHouse.ts`, `reptileHouse/context.ts`**: the houses'
  side, as its handoff says (it has the stalls' `by` and more); `Actor`
  imported once.
- **`building/Building.ts`**: a comment.

### `mp/s2-touch`
- **`ui/playerPane.css`**: both blocks.

## The joins done (what the handoffs asked for, and what playing found)

1. **Penguin face paint is every child's** (houses, "one line at the join
   with `mp/s2-stalls`"): `World.ts`, `paint: (by) =>
   this.facePaintStall.paintAt(['penguin'], by)`. Played: player two's E
   opens the picker in her pane, the park not paused, `facePaint: 'penguin'`
   in her store and not player one's.
2. **The Reptile House's shop and nursery are every child's**: nothing to
   write, as the houses' handoff said: `Game`'s `openShop` is the stalls'
   `(unitId, by)`. Played: player two's "Snake toys" opens in her pane, she
   buys one thing with her own money, the park not paused.
3. **The castle's counters hand `by` to `Shopping`**: the castle's
   `buildingInteractZones(state, by)` with the stalls' `everyone` and
   "taken". Played: player two at the toy counter by keys and player one at
   the hat counter by mouse, both open at once, a half each.
4. **One pets menu for a second child.** The park (`SessionPetMenu`) and the
   menus (`ChildMenus.pets`) each made one, and both were mounted in her
   row: B would have opened two. The menus' is the one (it gives way to her
   map, book and selfie); it took the park's two fixes (no catcher for a
   child without the mouse, her pets' pictures warmed).
   `game/session/sessionPets.ts` is removed.
5. **One carried thing for a second child.** The park (`HeldThing`) and the
   stalls (`Shopping`'s `Hers.carried`) each drew what she carries in the
   same hand. The shops' is the one; `game/session/heldThing.ts` is removed.
   And the park's open item "not rebound when her model is rebuilt" is
   closed: `Shopping.updateOthers` hangs it on the new model after her own
   wardrobe (hotel) rebuilds her.
6. **A second child's pet at a counter is asked in her own scene** (the
   park's `askedBy`, which its handoff says "is ready for whoever gives a
   second child a shop"): `Shopping.askToCome`, with `hasOwnScene(by)`
   (`petInvite/invites.ts`) keeping the stalls' "hers at once" where she has
   no scene (a headless park).
7. **A second child's pause press is heard once.** The menus
   (`ChildMenus`, `realPause`) and the touch branch (`PlayerHalves.update`)
   both toggled the park's pause on her Escape / RB / button: together it
   stopped and started in one frame. The press is the menus' (with the card
   that says who); the touch branch's rule for *where* she may pause
   (`mayPause`, `ScreenControls.pausable`) is asked there; `PlayerHalves`
   only shows her button. Played: player two's Escape stops the park,
   "Player 2 paused the park", Escape carries on.
8. **The booth's pause button is the real pause** (`Game.ts`, the stalls'
   `Booths` `setPaused` goes through `realPause.toggle(0)`), so the card
   names player one and either child carries on. Played with both in games.
9. **Her crosses keep clear of the pause button in her own corner** (touch's
   per-pane buttons meeting the stalls' and the houses' crosses). The stalls
   and the houses had moved a pane's crosses clear of the page's pause
   button in "the half with the screen's top right corner"; the touch branch
   then moved player one's pause into **her own** corner. Played: her water
   fight's cross lay under her pause button, and a click on it stopped the
   park and left her in the game. A pane now says whether a pause button is
   in its corner (`data-pause`, `PlayerHalves`: player one's always, another
   child's with the glass) and the four rules ask that (`playerPane.css`,
   `style.css`, `feedingHud.css`). Played again: cross at 468, pause at 553.
10. **One rule for the pause button over every pane** (stalls `z-index: 46`
    in `playerPane.css`, houses `8` in `style.css`): the stalls' stays (it
    also clears a curtain game's layer), the houses' is a comment pointing
    at it.
11. **The menus' map and book rule meets the together rule**: in
    `Together.frame` (above). Played: player two's M splits the screen and
    divides her half again, and it joins when she shuts it.
12. **The crowd and a child in a booth** (`Player.away`, stalls: "that file
    is the park track's"): `NpcSystem.tellVisitors` leaves her out of who is
    walking about. Only that: see the list.
13. **The wild Keeb-Kerb in the arcade** (houses: player one only): the
    park's `parkZones` already asks `arcade.isInside(by.player)`. Played:
    player two in the arcade is offered it and her scene plays in her half.

**Joins that are possible now and were not done** (nothing asked for them,
each is new work): the hotel's `LiftChooser` for a second child at the
castle's and the rides' lifts; `flagsOf(store)` (hotel) for the hidden
babies' finds and the secrets' progress words; `ActorScreen.buttons`
(stalls) for "Whose sky?".

## Played (M4 MacBook Pro, headless Chromium on Metal, seed 5, 1280x720)

Dev server on 4931, `players=2&p2=keyboard` (player one: mouse). Scripts in
`/private/tmp/claude-501/s/436451223254/scratchpad/join/`. No page or
console error in any run. No screenshot is kept.

| thing | as player two (keys) | as player one (mouse) |
|---|---|---|
| Flower | E: one in her store, none in player one's | click on her chip: one in hers |
| Pause | Escape: card "Player 2 paused the park"; Escape carries on | her button, from inside a game: "Eleri paused the park" |
| Selfie | P: her half, Space, Save by E | her button: her half, player two walks on |
| Map | M: her half divided again | her button: her half divided again |
| Cute-o-dex | I: her book, park not paused | (menus' own review) |
| Train | waits, boards, her half; Escape puts her down | boards the same train: one picture, a "Get off" each, each on her side |
| Chips stall | E, K, M, Enter: `chips.plain` in her book only | (stalls' own review) |
| Curtain game | dodgems in her half | water fight in hers, at once; pause; each leaves by her own cross |
| Castle counter | toy counter, E: a biscuit in her things | hat counter open at the same time by her chip |
| Castle lift | "Call the lift" E, floors as chips, E: the roof garden | her panel: call, then "The roof garden" |
| Castle slide | rides in her half, her own cross top right, lands in the pit | not played here |
| Hotel | E at the desk: her own key | click: her own key (when she is first; see "Found") |
| Claw machine | Play, D, E: "You won a shiny star!" in her pane | not played here |
| Penguin House | face paint (join 1), a chair, down the ice slide | down the ice slide (her camera zooms out) |
| Reptile House | the shop (join 2) | not played here |

`p2=touch`, touch emulation, 844x390 and 390x844: each half has its own
row (book, map, photo), pause and hop, nothing overlapping; a tap in each
half walks its own child.

**One player**, built preview on 4932: fresh start through the start screen
and the creator to the park, a walk by click and by key, P, a returning
save, `/ferris`, `/rail-race`, `/slide`, `/sky-cruiser`, `/hotel`, `/spawn`,
`/chips` (K, M, Enter): one picture, no pane, no error. And **two players
through the start screen** (Two players, Go, two creators, the bus): both in
the park, both walk.

Frame cost, built preview, 1280x720 at device pixel ratio 2, standing at
`/spawn?pos=0,0&seed=5`, three runs of 5 s each:

| | fps | CPU p50 | CPU p99 | draws p50 |
|---|---|---|---|---|
| one player | 120 | 5.3 to 5.7 ms | 6.8 to 7.9 ms | 246 to 299 |
| two, one picture | 120 | 5.5 to 5.9 ms | 6.9 to 7.9 ms | 285 to 335 |

The seam's handoff gives one player 5.9 ms p50 and 7.3 to 8.6 ms p99 on this
machine: no slow-down shows against that. **The base was not built and
measured beside it today.** Two players split apart were not measured.

## Checks run, exit 0 at the last commit

`pnpm exec tsc --noEmit`, `pnpm run typecheck:test`, `pnpm exec vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities`
(109 files, 1,068 tests after the QA fixes), `pnpm run check:cycle-tdz` (the same 5 sites as
the baseline), `pnpm run check:hot-path-churn`, `pnpm run build`.
**Not run**, by the brief: the full `check`, `check:exits`, `check:hotel`,
`test:procgen`. Nor any area's own check (`check:labels`, `check:castle`,
`check:ball-pit`, `check:penguin-house`, ...): each was green on its own
branch and none was run on the join.

## The QA players' findings, fixed (2 Jan 2027)

Three QA players played `8b502f94d` and confirmed six things (two of them
the same one). Each was reproduced first on a dev server (4968, seed 5,
1280x720, `players=2&p2=keyboard`, headless Chromium on Metal), fixed, and
played again with the same script. Scripts and logs:
`/private/tmp/claude-501/s/436451223254/scratchpad/fix5/` (`*.before.log`,
`*.after.log`).

1. **Player two's Escape carried on from player one's pause and ended her
   ride as well.** Her menus toggled the pause, and later in the same frame
   `RideScreens.showOther` heard the same press in a park that was running
   again. `realPause.carryOn(index, input)` is now the one place a press
   carries on: it swallows the press. Player one's side (`Game.parkControls`)
   is untouched: the park cannot be paused by a button while she is on a
   ride that Escape ends (played: player two's Escape does nothing while
   player one is on the Skyride), so the same fault is not reachable for
   her. If that rule is ever lifted, her press wants `carryOn` too.
   Before: Rail Race `riding [false,false]`, phase `waiting`. After:
   `riding [false,true]`, `racing`; Skyride `riding [false,true]`.
   Test: `menusForEach.test.ts`, seen red without the swallow.
2. **Player one's mouse pressed player two's chips** (two findings). Her
   chips are on the page, not in her pane. `SessionActions` puts
   `keepMouseOut` (`views/paneMouse.ts`) on her row when she does not hold
   the mouse, and the row says `data-mouse='out'` for the "no action"
   pointer (`playerPane.css`). A finger still presses them.
   Before: "Call the lift" sent player two up; "Pick up snow" took snow for
   her. After: lift `waiting`, `snowArm.taken [false,false]`.
3. **A face paint picker did not split the picture.** `FacePaintStall.pickerOpen`
   (either child's, the park's stall or the Penguin House's) is part of
   `views.panelOpen` (`PlayerMenus.control`), the book's rule.
   Before: `views 1` with the picker over x 640 to 1280. After: `views 2`,
   both ways round; one picture again when it shuts.
4. **Player two's E chose nothing in her picker after a mouse click in it.**
   Her key presses the lit button by clicking it (`Screens.press`): a click
   with no pointer type, which `paneMouse.ts` took for the mouse's once the
   mouse had pressed anything in her half. It now asks the click's count
   too (none for a key's), as `ui/mouseIsHers.ts` does. After: a mouse click
   on a design, then A, E: `tiger`. Not reproduced in the browser before the
   fix (it was already in when the picker was played); the test in
   `paneMouse.test.ts` was seen red.
5. **Her wardrobe's doors shut on the child dressing in it** while the other
   stood nearer the way-out spot. `WardrobeDoors.update` is handed every
   child in the suite and opens for any (`wardrobeWanted`);
   `HotelInterior.nearestToWardrobe` is gone. Before: `open 0` with player
   one dressing. After: `open 1`, and 0 again when she is done and out.
   Test: `wardrobeForBoth.test.ts` (in the shards), seen red asking only
   the nearest child.

One player, same build (`qa2/o1.mjs`): Escape on the Rail Race pauses, again
carries on, still riding; chips and a flower by E as before.

## Found at the join, not touched

- **At the hotel desk with both children there, player one's chip is hidden
  while the receptionist is speaking**: her bubble is where player one's row
  is, and a bubble outranks a chip. Player two's row, which is raised over
  player one's, stays up. So if player two checks in first, player one (on
  the mouse, so with no key) has no chip until the bubble goes. A click on
  the desk itself was not tried.
- `/penguin-house?at=top&players=2` leaves player two at the gate (the
  houses' links put player one in).
- From the top of the ice slide both children slid to the floor and neither
  was given `secret.penguinSlide`: what earns it was not looked up.
- Player two's own cross is up on the castle's slide; whether it ends the
  ride was not tried.

## Still player one's: one list, from all nine handoffs

Struck out: done by another branch, or by a join above (which one is said).

### The open park and the crowd
- The rainbow umbrella: a second child's is a plain one (a decision).
- Crowd laughs and rustles are not panned per child: each is as loud as the
  nearest child hears it.
- A wild pet's "near enough to be offered" is remembered once for player one
  and once for everybody after her.
- ~~The key ring stand~~ (stalls).
- ~~A pet asked at a shop's counter~~ (join 6).
- ~~What a second child carries is not hung again on a rebuilt model~~
  (join 5).
- ~~The crowd walks planned through a child who is in a booth~~ (join 12).
  **Still**: the crowd may step round, or talk to, the spot she left.
- Tree climbing. `HoverIntent` and the drawn cursors (the mouse's).
- `World.update`: the near grass, the lamp shadows' centre, statue beams,
  headlights, the castle show's track, weather and footprints' centre,
  `lookForHerUpThere`, `bulbLight.rest`.
- `FoliageFade` and the buildings' fade; `ParkWater`; the one `RevealHold`.
- The entrance. Booth talk. `TapBurst`. `whereInPark`, `throughDoor`.
- "Press anywhere" for a second child: a baby snake's close-up, coming down
  a tree, off the tortoise, up from a story cushion.
- Developer links (`/snowballs`, `/axolotl`, the Keeb house's stand).

### Rides
- **The ferris wheel, all of it**: the kiosk and its talk, choosing a car,
  the ride (it puts the park away for everybody), "the same car type is the
  same car, no first person". Player one's ride has the whole screen.
- **Both children in one vehicle** on the Skyride, the rollercoaster, the log
  flume, the balloon and the Rail Race: each takes one child at a time. (The
  train takes both.)
- A selfie from a ride's seat: player one only, and it has the whole screen.
- The train: the one headlight; through her own eyes a child is drawn in
  neither half.
- The Skyride: seen getting in and out, walked down the stairs, the crowd
  round her feet.
- The big rides: running into the flume on foot, the flume's sound and
  splash, sound per half.
- The balloon: seen getting in and out close up, the camera following the
  jump, the burner's loudness; the hop button's parachute face.
- The Rail Race: player one's boarding iris is the whole screen's; a selfie
  past the line.
- The ride lifts: a second child has no panel and no choice of floor; a
  wheelchair user's trip by lift; the lift links.
- A ride's camera in a half keeps its field of view. A second child who
  leaves the game on a ride is not taken off it.
- ~~The giant slide~~ (castle). ~~The trampoline~~ (castle).
- ~~A second child has no cross on the screen on a ride~~ (touch: hers is up
  while her ride has her picture).
- ~~Player one's Rail Race takes the whole screen from a child on a ride~~
  (rides' own review).
- ~~One child's ride and the other's stall, curtain game or selfie on her
  own feet: that thing took the whole screen~~ (stalls, menus). **Still**:
  player one's story time, book reader, T-shirt drawing, ferris wheel, and a
  selfie from a seat.

### Shops, stalls and curtain games
- The T-shirt stall (drawing a shirt): whole screen, player one's store.
- Keeb-Kerb's cabinet in the arcade; its prize card; its own hint line.
- A second child's way into a booth has no door shot. `holdOpen` (her
  curtain opens at once).
- A selfie in the dodgems.
- The crowd is put away only while player one looks into a stall.
- `Shopping.busy` and the icon warm-up while an egg hatches.
- In a curtain game Escape is the way out: only the mouse's button pauses
  from inside one.
- The face paint stall's "Press E" hint; the stall links.
- With two playing, player one's **list** panel (a shop's) is on the page,
  over the whole screen. The panel's "↑ ↓ Esc" keycaps show for a mouse.
- ~~A pet at a castle counter has no scene for a second child~~ (join 6).
- ~~The Reptile House's stall and nursery~~ (join 2).
- ~~The Penguin House's stall~~ (houses; its face paint, join 1).
- ~~The claw machine~~ (houses).

### The game's own menus
- The book reader: whole screen, player one's, stops the park. "Read it
  again!" does nothing in player two's book.
- The map for player two: a pick on a ride or a stall only walks her there;
  a pick from inside a building is refused.
- Secrets' progress words in player two's book read player one's save.
- The look hint. Player two's pets at the fireworks. `npcs.makeRoom` is one
  slot. A chip's keycap stays up under her focused map.
- A mouse click on player two's map or book works it.
- ~~Her wardrobe and the pets' wardrobe~~ (hotel).
- ~~The pause button is in player two's half~~ (touch).
- ~~Player two has no button on the screen for the map, the book or a
  photo~~ (menus give her the row; seen at both phone sizes).

### The castle
- The lift: a second child has chips, no panel, no ding. Two children in
  the car stand in the same spot.
- The slide: one child at a time; no wipe when a ride ends in the chute; a
  tap on the slide is asked of player one's floor; `/slide` boards player
  one; its look-around by keys, stick and finger is every device's.
- The little slides: no branch says it looked at them.
- The grown-up's chip does not change once he is asked.
- The feast: a second child has no bread chip; both children's pets share
  the pets' table.
- The toilets are one routine. The trampoline's combo is shared.
- The show hall: one lit knight and one lamp.
- A wild animal's hello bubble and the door's refusal bubble: one of each,
  sized by player one's camera. `Shops.update`'s camera.
- `playerIsInside` and the others named for player one; a save on a deck.
- ~~The shops~~ (stalls, join 3).
- ~~A wild animal asked by a second child has no scene~~ (the park's
  `askedBy`, kept in `WildPets`).

### The hotel
- Two children watching the telly together.
- A second child's T-shirt drawing in her wardrobe.
- Pet beds are counted when the rooms are built.
- A nap's dim light is not per picture.
- Player one's lift panel is on the page, not in her pane.
- "Leave breakfast" has no key for a second child, and no hint says how to
  leave the telly.
- Hiding her body for a painting, and the gallery's ghosting, are in both
  pictures. Her chips stay up through her camera moment.
- The receptionist's bubble and the door's star are one for both (and see
  "Found at the join").
- A second child's save is not restored into a room. Residents.

### The five houses
- **Arcade**: the claw's warm-up is for player one's camera.
  ~~The wild Keeb-Kerb~~ (join 13).
- **Penguin House**: the camera looking at the hill; the pets that slide by
  themselves; the penguins' eyes, drips and snow machine mind the first
  child in. ~~Face paint~~ (join 1).
- **Planetarium**: "Whose sky?"; the sweep up into the dome; the audience.
- **Reptile House**: a hidden baby's close-up; which babies are found is in
  player one's save; "Met the reptiles" is counted for the hall; a second
  child's shots are not warmed; a tap to get off the tortoise.
  ~~The shop and the nursery~~ (join 2).
- **Library**: every book and the reader; story time's camera and its start;
  the owl's glance, welcome and "Shhh!"; the dragon's own hello; the stacks'
  fade; the one glowing book; read books shown grey; a tap to get up.
- **All five**: a panel with a list in it; the deep links; the name over
  each building.

### Touch and controllers
- The hop button's other faces for player two. `hopTakes`, `footIsTheirs`,
  `pictureStill` and `--foot-taken`.
- Neither child can pause while player one is on a ride or in a panel.
- While one picture has the whole screen every finger is player one's.
- The start screen, the slot picker and the creator hear only the newest
  controller.
- Two pads of the same make that swap numbers cannot be told apart.
- **No real phone and no real Bluetooth pad has been tried.**
- ~~Player two's cross ends nothing~~ (the rides end on her `cancel`).

## State

- [x] Seven merges, each typechecked and tested before the next.
- [x] The joins above. Played with two players and with one.
- [ ] Not merged into `claude/magical-meitner-2l7h1y`: the Overseer's.
- [x] The three QA players, and the fixes for what they confirmed (above).
  The checks above and `pnpm run build` were run again after them, exit 0.
