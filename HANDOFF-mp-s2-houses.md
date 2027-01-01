# HANDOFF: two players, inside the five houses

Branch `mp/s2-houses`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md` and `HANDOFF-mp-s2-seam.md`; read those
first. The model is the session's own, chosen by the workflow that started
it: ask the session, it is not written here. Pushed after every commit. No
pull request: the integrator merges it.

Jim's words this answers: *"all dynamics that apply specifically to p1 are
wrong and need to be addressed"* and *"both players should be able to do
everything in their split."*

The area: inside the arcade, the Penguin House, the planetarium, the library
and the Reptile House. Their doors already opened for both children
(`mp/s1-doors`); nothing else in them did.

## How each house was converted (the same four moves)

1. `interactZones(by?: Actor)`: the room's zones for a child who is **in the
   room** (`isInside(by.player)`), not for player one's being there.
2. `attachPlayers(players)` beside `attachPlayer(player)`. The houses keep
   both: the doors, deep links and checks still speak of player one.
3. State that was one field is kept **per child** (`PerPlayer`), and a thing
   one child uses at a time has **who has it** as its own field (the bucket's
   `feederIs`, the claw's `by`, the tortoise's `other`): no `World.busy`
   (nothing hands it to a subsystem: see "Seam gaps").
4. A child who is not player one works a close-up or a card with **her own
   controls read directly** (`actor.controls`), her use button through
   `screen.takeControls`, in **her own half** (`screen.claimCamera`,
   `screen.overlay()`).

Player one with one player is exactly as before in every house: the same
`onWatch`, the same `Game` camera claims, the same `screens` panels.

## Every interaction in the area, and where it stands

### Penguin House (`world/penguinHouse/`)
| what | state |
|---|---|
| The ice underfoot (grip) | every child in the hall, each her own; back to 1 when she leaves |
| The ice slide (falls over, slides, splashes, the secret from the top) | a slide state per child (`Guest.slide`); the secret goes to her store; her own camera zooms out; **player one only**: the camera looking at the hill (`slideFocus` is `Game`'s) |
| Ice chairs (sit, get up, hop to get up) | per child; a chair somebody is on shows a faint "Taken" |
| The suit (take, wear, take off) | her own store and money |
| Penguin face paint | **player one only** (`deps.paint` is `Game`'s face paint panel) |
| Feeding time (bucket or keeper) | first come, first served; the other is shown "Taken" and keeps the rest of the hall. With two playing it is in the feeder's own half (`claimCamera`), the words in her pane, whichever child she is. A second child throws with her use button, aims with her stick or keys, stops with her way-out keys; player one works it as before |
| The keeper's fish for a child dressed as a penguin | for the first child in the hall who is dressed as one (her store), one fish at a time |
| Footprints | every child's and every child's pets' |
| The penguins' eyes, the drips, the snow machine | for the first child in the hall |
| Pets that slide by themselves | **player one's line only** |
| Keeper's words | one bubble, seen by both |

### Planetarium (`world/planetarium/`)
| what | state |
|---|---|
| The projector chip | every child |
| Walking to a place | each child to her own free place (not the other's); player one by `Game`'s navigator, another child by `Actor.walkTo`; moving her stick cancels it |
| The show | one show. Each child who sits sees the dome **in her own half** (`claimCamera`, vehicle = the show), so both sitting is one full-screen picture. Player one, when watching, has the card (Next / Back) as ever; a second child alone has it with her use button (Next) and second button (Back), in her pane. Anyone leaves with hop or her way-out keys; the show goes on for the other |
| "Whose sky?" | **player one only**; a second child who starts the show gets Britain's |
| Lights down | only in the picture of a child who is watching (`Planetarium.lightsInPicture`, called from `game/views/worldScope.ts` before and after each picture, with two pictures only) |

### Arcade (`world/arcade/`)
| what | state |
|---|---|
| Claw machine: Play, Drop, stick, way out | first come, first served. The other child stood at it is shown "Taken". A second child's close-up is through **her own camera in her own half**, worked with her own controls, said in her own pane; she and her own pets dissolve |
| Claw prize | a placeholder that grants nothing (`clawPrize.ts`), for either |
| Keeb-Kerb cabinet | **player one only** (`MiniGameHost` is `Game`'s) |
| Wild Keeb-Kerb | **player one only** (`arcadeWildlife` is asked by `arcade.playerIsInside` in `parkZones.ts`) |

### Reptile House (`world/reptileHouse/`)
| what | state |
|---|---|
| Exhibit chips (hello) | every child. A second child has **her own close-up** through her own camera (`ExhibitCamera` of her own, made on her first hello; not warmed, so her first shot solves as she presses). The fifteenth hello's secret goes to the child who said it |
| Hidden babies | found by whichever child spots one (found once, for the park: player one's save keeps which). The finder's store has "Snake spotter". **The baby's close-up is player one's**; for another child it comes out with hearts |
| Noodle-o-meter | measures the child who asked |
| Tortoise ride | first come, first served; her own hop or stick gets her off |
| The stall's shop, the nursery's adopt chip | **player one only** (`ShopPanel`) |
| Sunny's tail (outside) | every child |
| Creatures minding a child | the first child in the hall |

### Library (`world/library/`)
| what | state |
|---|---|
| The owl's card and "Say hello" | her own store: her own card, her own recommendation. The glowing book is for whoever last asked; player one's camera glances only at her own |
| The owl's welcome on coming in, the shush | **player one only** |
| Story cushions | one each (there are two): "Taken" on the other's; her own hop or stick gets her up |
| Story time | one story. Another child sitting through it has the Story listener card in her own things when player one does. **The story's camera, and the story starting by sitting, are player one's** |
| Books and the book reader, the dragon's book | **player one only** (`LazyBookReader` is `Game`'s and pauses the park) |
| The secret book (pull) | every child |
| The cat | every child |
| The dragon ("Say hi") | every child; the Dragon friend card to who said it. **The dragon's own hello on walking in is player one's store** |
| The stacks' fade | **player one's camera only** |

## Seam gaps found (fixed here, small, or worked round)

- **`discoverSecret(id, store?)`** (`src/state/secrets.ts`, commit "Seam gap:
  a secret can be kept in the store of the child who did the thing"): it
  wrote to `gameStore` alone. One optional argument; every old call is as it
  was.
- **Nothing hands `World.busy` to a subsystem** (`attachPlayers` gets the
  list only). Worked round: each one-child thing keeps who has it itself.
- **A panel of a second child's cannot be worked as a screen**: `screens`
  (`core/input/Screens.ts`) is driven by player one's controls alone, and
  `ScreenPanel` has only `press` and `second`. Worked round by reading her
  controls directly for the three panels here (feeding, the show's card, the
  claw). A panel with a list to move about in ("Whose sky?", a shop) cannot
  be given to her this way.
- **No per-child `SaveFlags` on `Actor`**: the hidden babies' finds are
  player one's save's.
- **A close-up that writes a child's follow camera needs the screen split**:
  done by claiming her own lens (`claimCamera({ camera: actor.camera.camera })`)
  while it runs, for player one too when two play (the claw, an exhibit, a
  baby). `Game`'s own close-ups (story time, the book glance) do not do this
  yet: two children standing together in one picture, player one's story
  shot takes the picture from both.

## Files touched outside the area

- `src/state/secrets.ts`: `discoverSecret`'s second argument (above).
- `src/game/views/worldScope.ts`: **two lines**, one at the end of `enter`
  (`world.planetarium.lightsInPicture(index)`) and one at the end of `leave`
  (`world.planetarium.lightsInPicture(null)`).
- `test/procgenShards.ts`: one test file under this branch's comment line.
- **No edit** to `Game.ts`, `World.ts`, `main.ts`, `parkHosts.ts`,
  `parkZones.ts`, `interact.ts`, `Selection.ts` or `SessionActions.ts`.

## What `Game` asks of a house is still player one's, by name

`penguinHouse.feeding`, `arcade.clawPlaying`, `planetarium.watching`,
`reptileHouse.playerOnTortoise`, `library.playerIsSeated`, and every
`playerIsInside`: each is true for **player one** only, so her Escape, her
pointer and her pause go on meaning what they did. For either child:
`penguinHouse.isFeeding(player)` / `feedingTime`, `planetarium.isWatching(player)`,
`claw.isPlayedBy(player)`, `X.isInside(player)`.

## Tests

`test/multiplayer/housesForEach.test.ts` (14 tests, the real park headless
with two real `Player`s, about 12 s). Each clause was seen red by breaking
it; the messages are beside the assertions.

## Watched (M4 MacBook Pro, headless Chromium on Metal, seed 5, dev server, 1280x720)

`/spawn?pos=0,0&seed=5&players=2&p2=keyboard`, player two put down in each
room (`teleportTo`, which the house adopts), her keys pressed:

- **Penguin House**: chip "Sit down" with an **E** keycap in her half, none
  in player one's; `E` sits her, Space gets her up. Feeding time: `E` at the
  bucket; her half is through the bucket's camera with the six faces and
  "Give every penguin a fish!" in her pane; `D` moves the ring, `E` throws;
  Escape stops it and does not pause the park. The slide: she falls over at
  the top, her own camera's zoom goes 1 to 0.85 and back, grip 0.5 on the ice
  against player one's 1 in the park, and "secret.penguinSlide" is in her
  store and not player one's.
- **Planetarium**: `E` on the projector walks her to a place; her half is the
  dome, the card "Tonight's sky" is in her pane, `E` is Next ("The Plough"),
  Space gets her up. With player one stood in the room, player one's half
  has the house lights up and no stars.
- **Arcade**: `E` Play; the close-up is in her half, "Move the claw, then
  press Drop!" in her pane; `D`/`W` move the claw, `E` drops ("Got one!"),
  Escape stops and does not pause.
- **Reptile House**: `E` "Hop on!" and the tortoise carries her; Space gets
  her off. `E` "Say hi!" at Noodle: her own close-up in her half
  (`hold`, then `idle`), player one's camera `idle` throughout.
- **Player one with two playing** (mouse and pad; her chips run from the
  console): chair, feeding time in her own half (claim, still split, words in
  her pane), the show in her own half with "Whose sky?", **both watching:
  one full-screen picture**, the claw in her own half, a library cushion.
- **One player** `/spawn?pos=0,0&seed=5`: chair and Space; feeding time
  through `Game`'s own view (`cameraOverride`), words on the page's root;
  the show through `Game`'s view with "Whose sky?"; the claw's close-up
  `hold` then `idle`, Escape not pausing; a cushion and Space. No pane,
  no console error, in any of the three passes.

Not watched in a browser: the library as player two (headless test only),
a hidden baby found by player two, the keeper's fish for a child dressed as
a penguin, two children on the ice slide at once.

**Frame time was not measured.** With one player every new loop is one turn
and nothing new is built (one `Guest`, one `Watcher`, as there was one slide
and one seat before); `updateShots`, `updateOtherSitters` and
`lightsInPicture` return at once.

## Checks run

Exit 0 at the last commit: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities
test/arcade test/library` (102 files, 1075 tests), `check:cycle-tdz`,
`check:hot-path-churn`, `check:penguin-house` (83 s), `check:reptile-house`
(58 s), `check:exhibit-camera` (38 s), `check:library` (234 s).

**Not run**: the full `check`, `check:exits`, `check:hotel`, `test:procgen`,
`check:claw-machine-browser` (it patches `claw.start` and reads
`clawMachine.dice`, `placed`, `saying`: all kept, and `start()` bare is
still player one's), `check:labels`, `check:penguin-suit`,
`check:keeb-kerb-pet-browser`.

## Found on the way, not touched

- In a split half the planetarium's room is drawn with the park's sky and
  clouds round it; in one picture it had a plain ground round it.
- A second child's Escape while she feeds, watches or plays the claw is also
  whatever `Game` makes of her menu key (it did not pause in the three
  watched).
- `shopWords()` in the penguin suit's chip reads player one's wording.
- With two players and player two on the keyboard, player one has no hop
  key: a chair, a cushion or the tortoise is left by her chip, her pad or a
  tap, as before.

## Still player one's, precisely

**Arcade**
- The Keeb-Kerb cabinet ("Play"): `MiniGameHost` is `Game`'s. Not offered to
  a second child.
- The wild Keeb-Kerb in the arcade: `parkZones.ts` asks `arcade.playerIsInside`.
- The claw's warm-up (its shot solved ahead) is for player one's camera: a
  second child's first close-up solves as she presses.

**Penguin House**
- Penguin face paint ("Paint my face!"): `Game`'s face paint panel.
- The camera looking at the hill while she slides (`slideFocus`, folded into
  `Game`'s one focus claim): a second child's follow camera stays on her.
- The pets that go down the slide by themselves: player one's line only.
- The penguins' eyes, the drips and the snow machine mind the first child in
  the hall, not each.
- `/penguin-house?feeding=1` and the other links: player one.

**Planetarium**
- "Whose sky shall we see?": asked of player one only; a second child who
  starts the show sees Britain's.
- The sweep of the view up into the dome (`Game.sweepView`) is one player's;
  with two playing each half cuts to the dome.
- The audience minds the first child on her feet, not each.

**Reptile House**
- The stall's shop ("Snake toys") and the nursery's "Adopt": `ShopPanel`.
- A hidden baby's close-up (`BabyCloseup`): player one's camera. A second
  child finds it with hearts and the words, no close-up.
- Which babies are found is kept in player one's save (`saveFlags`); a second
  child's own save does not remember her finds.
- The exhibits greeted towards "Met the reptiles" are counted for the hall,
  not per child: the child who says the fifteenth hello has the card.
- A second child is not dissolved out of her own exhibit shot's way, and her
  shots are not warmed.
- A tap anywhere to get off the tortoise (`Game`'s tap handler) is player
  one's; a second child hops or steers off.
- The creatures mind the first child in the hall.

**Library**
- Every book on a shelf and the dragon's book ("Read"): `LazyBookReader` is
  `Game`'s and pauses the park. Not offered to a second child.
- Story time's camera (`StoryCamera`), its starting when she sits, and the
  owl's glance at the glowing book (`BookGlance`): `Game`'s, on player one.
  With the two children in one picture, player one's story shot takes it
  from both.
- The owl's welcome as a child without a card comes in, and her "Shhh!".
- The dragon's own hello when a child walks into the den gives the Dragon
  friend card to player one's store (`LibraryDen.meet`); "Say hi!" gives it
  to who said it.
- The stacks' fade is for player one's camera; with only another child in,
  they stand solid.
- The glowing book is one: it is for whoever talked to the owl last.
- Read books shown grey on the shelves are player one's read books.
- A tap anywhere to get up from a cushion is player one's.

**All five**
- A shop, a face paint panel or any panel with a list in it cannot be given
  to a second child until `screens` can be driven by her controls.
- Deep links (`/arcade`, `/planetarium`, `/library`, `/reptile-house`,
  `/penguin-house` and their doors) put player one in.
- The name over each building is sized by player one's camera.
