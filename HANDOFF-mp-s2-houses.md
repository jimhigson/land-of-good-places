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
| Feeding time (bucket or keeper) | first come, first served; the other is shown "Taken" and keeps the rest of the hall. A second child throws with her use button, aims with her stick or keys, stops with her way-out keys; her half is through the bucket's camera and the words are in her pane |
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
| Lights down | **the whole room's**, not the watching child's half alone (see "Still player one's") |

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
- `test/procgenShards.ts`: one test file under this branch's comment line.
- **No edit** to `Game.ts`, `World.ts`, `main.ts`, `parkHosts.ts`,
  `parkZones.ts`, `interact.ts`, `Selection.ts` or `SessionActions.ts`.

## Tests

`test/multiplayer/housesForEach.test.ts` (13 tests, the real park headless
with two real `Player`s, about 12 s). Each was seen red by breaking its
clause; the messages are beside each assertion.

## Still player one's

See the end of this file's last section, kept current: "Still player one's,
precisely".
