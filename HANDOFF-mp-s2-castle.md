# HANDOFF: two players, inside the castle

Branch `mp/s2-castle`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md`; the foundation is `HANDOFF-mp-s2-seam.md`.
The model is the session's own, chosen by the workflow that started it: ask
the session, it is not written here. Pushed after every commit. No pull
request: the integrator merges it.

Jim's words this answers: *"all dynamics that apply specifically to p1 are
wrong and need to be addressed"*, *"both players should be able to do
everything in their split"*.

## Every interaction and reaction in the castle, and whose it is now

| thing | before | now |
|---|---|---|
| front door, slide-top door, roof by air | both (doors-big) | both |
| lift: call, board, floors, ride | player one; a second child walked into the doors and was taken down | **each child her own lift**. Player one: the panel, as ever. A second child: "Call the lift" chip, then the floors as chips (E the first other floor, F the next, R "Get out here") |
| ginormous slide from its platform | player one | **either, one at a time**: the other waits on the platform and goes when it is free. With two players the ride's camera is her own half's (`claimCamera`), player one's too |
| trampoline | bounced nobody (see "Found") | whoever lands on it |
| ball pit: kick | both (seam) | both |
| ball pit: balls' physics | by player one's picture and distance | by every child's picture and distance; heard from the nearest child |
| ball pit: the secret of emptying it | player one's store | the kicker's |
| banquet: sit, eat, leave, pets to their table | player one | each child her own place; a taken place is not offered to the other |
| toilets: use, privacy roof | player one | whoever pressed, standing in the room; the roof for anyone in it |
| grown-up "Ask them along" | player one | one child at a time; the other's chip says "Coming with your friend" and does nothing. **Nobody can reach him: see "Found"** |
| roof garden's animals: keep clear, look, offer, ask | player one | the nearest child; offered to each by her own distance; asked by a second child it joins her own things at once |
| roof grass's rustle | heard from player one | from a child who is on the roof |
| roof clouds, battlements (fly off), flying ceiling | both (doors-big) | both |
| show hall (the coaster's knights): doors, drawn | both (views) | both; and the waving knight and the following lamp are for a second child in there by herself |
| shops' chips | player one | **still player one** (see the list) |
| door's refusal bubble | one | one (see the list) |
| links: `/castle`, `/castle?deck=N&at=x,z`, `/slide-steps` | player one; the other left at the gate | both, side by side |

## What changed

**`src/world/building/Building.ts`**

- `attachPlayers(players)`: the park's list. `visitorFor(by)` (the castle's
  `Visitor` for an `Actor`; player one where none is named), `actorOf(visitor)`,
  `paradeOf(visitor)` (player one's is `petParade`, as the checks set it;
  another child's is `actor.parade`).
- **Lift**: `lifts: LiftRide[]` by `Visitor.index`, made by `liftFor(who)`;
  `liftRide` is still player one's and is `lifts[0]`. `travelTo(floor, arrived,
  visitor = first)` hops on **her** `SpaceManager`. `updateLiftAlcoves`: each
  floor's doors are as open as the widest any child's lift has them.
  `liftOf(by)`, `liftFloorsFor(by)` (null for player one, whose buttons are
  the panel's). `atTheLiftDoorsUpstairs`, `downInTheLift` and
  `LIFT_WALK_IN` are deleted: the stopgap is gone.
- **Slide**: `ActiveRide.rider: Visitor`, `.screen`, `.letGo`. `slideFor:
  Visitor | null` from her step onto the platform until she is off.
  `checkRideTriggers(visitor)`, `startGiantSlide(visitor)`, `startRide(slide,
  giant, visitor)`. `showRide(ride, riding, inTheBalls?)` and `cutRideTo(ride,
  camera)`: with one player `onRideChange` / `onRideCameraCut` exactly as
  before; with two (`players.shared`, settled as the ride starts) her own
  `screen.claimCamera({ camera, vehicle: ginormousSlide })`, swapped on each
  cut, and the ride's cameras are fitted to her pane (`fitRideCamerasTo`) and
  put back to the window's size after.
- **Trampoline**: `wasOnPad[]`, `wasAirborne[]` by `Visitor.index`;
  `handleTrampoline(visitor)` for every child.
- **Feast**: `banquetSeats[]`, `feastDishes[]`, `feastHolderOf(visitor)`,
  `seatTakenByAnother`. `sitAtFeast(index, by)`, `eatAtFeast(kind, by)`,
  `leaveFeast(visitor = first)`. A second child's pets go to the pets' table
  from its other end (`otherPetPlaces`).
- **Toilets, grown-up**: `useToilets(by?)`, `askGrownUp(by?)`,
  `grownUpWith: Visitor | null`; `grownUpComing` is now a getter.
- `enterCastleSpawn` brings every other child in beside player one.
- `InteriorControls.openShop(unitId, by?)`: `by` is handed on and nothing
  reads it yet.

**`interactZones.ts`**: `buildingInteractZones(state, by?)`. `everyone: true`
on the front door, the lift, the trampoline, the slide, the toilets, the
banquet places and the grown-up. Not on the shops.

**`BallPit.ts`**: `attachPlayers`; `fromHer()` is the nearest child;
`someoneOnFootWithin`, `nearestTo`; `noteOther` (what another picture saw,
for the next `runFor`); a first picture that is of a room no longer stops the
balls while two play; `kick(feet, forward, hers: boolean | Actor)`;
`onEmptied(by)`.

**`WildPets.ts`**: `attachPlayers` (the roof's only: the arcade's is not
handed the list and is exactly as it was); `nearestChild`;
`interactZones(by?)`; `ask(one, by?)`.

**`castleShow/CastleShow.ts`**: `attend` is for the other child when `her` is
not in the hall and is not riding through.

**`Trampoline.ts`**: `covers` asks the roof's coordinates.

**Outside the castle's files, one edit**: `src/state/secrets.ts`,
`discoverSecret(id, store = gameStore)`. `Game.ts`, `World.ts`, `main.ts`
untouched (4,894 / 2,175 / 2,501 lines).

## Decisions taken, say so if they are wrong

- **The lift's buttons are chips for a second child**, not a second panel:
  `ui/LiftPanel.ts` registers with `core/input/Screens.ts`, whose keys are
  player one's, and is laid at the left edge of the whole screen.
- **The slide is one child at a time.** One `SlideBody`, one chase solve and
  one shot director: two at once is a rewrite of the ride.
- **A second child's feast row is two dishes and "Leave the feast"** (no
  bread): she has three keys and no corner Leave button, so a fourth chip
  would be the unkeyed one, and it would be the way up.
- **With two playing, the grown-up lets go of a child who leaves the roof
  without riding**; with one he waits as he always did.
- **A wild animal asked by a second child joins her at once**, with no scene:
  the scene is `Game`'s (`PetInvites`).
- The trampoline fix (below) is made, the grown-up's is not.

## Found

- **The trampoline bounced nobody.** `Trampoline.covers` asked the mall's
  coordinates (`worldX`) and the pad is on the roof garden, 600 m along: since
  the floors became separate spaces nobody was ever over it, and a child at
  local (8, 0.4) **on the mall** was thrown into the air by nothing. Fixed,
  in its own commit (`2dc7403a3`): it is what "the trampoline's bounce" needs.
- **The grown-up cannot be reached by anyone, player one included.** His
  model is put at `(GROWN_UP_X, TOP_DECK * BUILDING_FLOOR_HEIGHT, GROWN_UP_Z)`
  in `interiorRoot` and his zone at `worldX / deckY(TOP_DECK) / worldZ`: the
  old stacked roof, in the air over the mall, not the roof garden's own
  space. Not fixed: standing him on the roof garden is a new thing on screen
  and a place to choose. His chip, his "one child at a time" and his ride
  down the slide are converted and tested headless.
- `check:castle-show` is red on three clauses **with the base's file put
  back too**: "flying at the west doors from 24 m out and 14 m along, she did
  not get in", and knight 2's arm shadow, twice.
- `check:castle-floors` is red on the one clause `HANDOFF-mp-s1-doors-big.md`
  already records (the south-east tower by air).
- The feast's fourth chip ("Leave the feast") names **R**, the third chip's
  key, for player one too: `ActionChips.keyFor` runs out of keys at three.
- A child's name through the slide's chase camera is very large (the seam
  already lists it: a name is sized for the follow camera).

## Tests

`test/multiplayer/castleForEach.test.ts` (9), shard 2 under `// mp/s2-castle`.
Each clause seen red by breaking what it is for; the messages are in its
header. `test/multiplayer/twoInTheCastle.test.ts` (12) is brought up to
date: the walk-into-the-doors cases now ride her own lift, and "a second
child on the slide's platform rides nothing" is "rides, one at a time".

## Checks run, exit 0 unless said

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities` (91 files, 927 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:slide-rider`,
`check:pet-slide`, `check:castle`, `check:ball-pit`, `check:ball-pit-far`,
`check:roof-grass`. `check:castle-show` exit 1 and `check:castle-floors`
exit 1, both as on the base (above). Not run: `check`, `check:exits`,
`check:hotel`, `test:procgen`.

The vitest run and `check:slide-rider`, `check:pet-slide`, `check:roof-grass`
were before the last three commits (the link, the feast row, the pit under a
room's picture); `tsc`, `typecheck:test`, `castleForEach`, `check:castle`,
`check:ball-pit`, `check:ball-pit-far`, `check:cycle-tdz` and
`check:hot-path-churn` were after.

## Watched (M4 MacBook Pro, headless Chromium on Metal, dev server, park 5, 1280x720)

`/castle?deck=0&seed=5&players=2&p2=keyboard`:

- **Player two**: at the mall's lift, chip "Call the lift" E; E: drawn in;
  chips "The roof garden E / The great hall F / Get out here R"; E: on the
  roof garden, split from player one. Trampoline: 5 m over the pad. Slide
  platform: riding, her half through the ride's camera, player one's half
  the mall; 13 s later in the ball pit, chip "Kick balls" E.
- **Player one, two playing**: panel "call", then "floors", to the roof; on
  the platform her own half is the ride's camera (`screen.claim`, no
  `cameraOverride`), player two's half unchanged; lands in the pit.
- **The link**: both on the mall, 1.2 m apart.
- `/castle?deck=1...`: player two sits (E), eats (E), gets up; player one
  untouched. `/castle?deck=2...`: a bunny brought out beside her: "Invite to
  join" E, her pets 0 to 1, player one's 1 to 1; the toilet used from its room.
- **Ball pit**, player one in the mall, player two out of the front door and
  to the rim: physics running (before the last fix: stopped every frame).
- **One player** `/castle?deck=0&seed=5`: panel, roof, slide through
  `cameraOverride`, lands in the pit, `html[data-input=keyboard]`. No page
  errors in any of it.

Not measured: frame time. With one player every new loop is one turn, no lift
but hers is made, and nothing is claimed or fitted.

Scripts: `/private/tmp/claude-501/s/436451223254/scratchpad/castle/`
(`lift.mjs`, `one.mjs`, `rest.mjs`, `roof.mjs`, `pit.mjs`, `pit2.mjs`).

## Still player one's, in the castle

- **The shops**: every `shop-*` chip and `building.shops` (stalls' close
  views, shopkeepers, the shirt stall). `openShop(unitId, by)` hands `by` to
  `Game.interiorControls().openShop`, which ignores it; the zones are not
  `everyone`, so a second child is offered none.
- **The lift's panel**: a second child has chips and no panel, and no ding
  when her doors open (the panel makes it).
- **The slide**: one child at a time. With two players a ride that ends in
  the chute (let go, stuck) cuts back with no wipe, and there is no glide
  home from the last shot. A tap on the slide in the roof garden
  (`slideTopTapped`, from `parkClicks.ts`) is asked of player one's floor.
  `/slide` and `/slide?grownUp` board player one only.
- **The grown-up**: unreachable for both (Found).
- **The feast**: a second child has no bread chip. Two children's pets share
  the one pets' table, from opposite ends: many pets each would meet in the
  middle.
- **A wild animal asked by a second child**: no asking scene.
  Its hello bubble and the door's refusal bubble are sized by player one's
  camera, and there is one of each.
- **The toilets**: one routine; a press while it runs is ignored, whoever's.
- **The trampoline's combo** (higher each bounce) is the pad's, shared.
- **The show hall**: its track holds `parkAt`'s child alone; one lit knight
  and one lamp, player one's when both are in there.
- **Two children in the lift's car at once stand in the same spot.**
- `playerIsInside`, `playerInRoofedInterior`, `rideCameraNow`, `liftPanel`,
  `requestAtDoor` (`/castle-door`), `adoptRestoredPlayer` / `restoreOnto` (a
  save on a deck): player one's, as named.
- `Shops.update(dt, elapsed, camera)` and `WildPets`' bubble: player one's
  camera.
