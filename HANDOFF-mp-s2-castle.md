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
| grown-up "Ask them along" | player one (and unreachable: in the air over the mall) | on the roof garden, solid; one child at a time; the other's chip says "Coming with your friend" and does nothing |
| two children's chips in one joined picture | one row between them | both rows, each trimmed in her colour; a row at the foot is at the foot of her own side |
| the mouse's look-around hint on the slide | across the whole screen, whoever rode | only while player one rides, at the foot of her own half |
| roof garden's animals: keep clear, look, offer, ask | player one | the nearest child; offered to each by her own distance; asked by a second child it joins her own things at once |
| roof grass's rustle | heard from player one | from a child who is on the roof |
| roof clouds, battlements (fly off), flying ceiling | both (doors-big) | both |
| show hall (the coaster's knights): doors, drawn | both (views) | both; and the waving knight and the following lamp are for a second child in there by herself |
| shops' chips | player one | **still player one** (see the list) |
| door's refusal bubble | one | one (see the list) |
| links: `/castle`, `/castle?deck=N&at=x,z`, `/slide-steps` | player one; the other left at the gate | both, side by side |

## Review round 1 (played, 1 Jan 2027): five findings, all reproduced, all fixed

Worked in worktree `wf_1795debc-8eb-22` on local branch `mp/s2-castle-w22`
(the name `mp/s2-castle` was held by the first engineer's worktree), pushed
to `origin/mp/s2-castle` after every commit.

| finding | reproduced | fix | test |
|---|---|---|---|
| Both at one lift, or both seated at the feast, in one joined picture: one child's chips drawn | yes: player two's row `data-show=false` for as long as player one had a row, at the lift doors, in the car and at the feast | `LabelManager`: two labels of one item that are different children's own (`LabelIdentity.player`) both stand, with the plain margin between. `ActionChips.share(index, other)`, `.home`, `.standing`: each row trimmed in her colour (`data-player`, `playerPane.css`), at home at the foot of **her own side** of a shared picture, and the second child's put over (or under) player one's where they would touch. `PlayerHalves` says all of it | `test/multiplayer/chipsTogether.test.ts` (7) |
| Player one starts the slide, player two's half is sky for 1.7 s | yes: her camera 1,285 m from her from 336 ms to 2,044 ms | `Together.startSplitting`: a child further from where the shared camera looks than its picture's corner (plus the follow's slack) has her own camera put straight on her. The slide takes player one, and the camera that was the shared one, to the park behind her iris: player two's half was cut from that | `together.test.ts`, "a child whose shared camera went off with the other" |
| "Click, then move the mouse to look around!" across the whole screen whoever rides | yes (with the mouse moved first, so it is "in use") | `RideCamera.mouse` (true unless told): the slide's camera asks the mouse only while player one rides (`Building.showRide`), so nothing is offered for another child's ride. `ScreenControls.moveHop` takes the hint into player one's pane with her hop button: at the foot of her own half | `test/multiplayer/rideLookMouse.test.ts` (2) |
| The grown-up is in the air over the mall | yes: model and zone at (610.7, 0.8, 609.9) | `Building.placeGrownUp`: in the roof garden's own group at (`GROWN_UP_X`, 0, `GROWN_UP_Z`), the spot `dressing.ts` already keeps its planting clear of; his zone at `floorX(CASTLE_ROOF, ...)`, `BUILDING_BASE_Y`. Now at (1210.7, -6.4, 609.9). **Solid** (`physics.solid(root, 'hull')`) while he stands there, removed while he rides and made again when he is back | `castleForEach.test.ts`, "the grown-up stands on the roof garden" |
| The three "NOT CONVERTED" | | the three fixes above | |

Each new clause seen red by taking its fix out (messages in the files'
headers). **Edits outside the castle's files**, all small and all for a
finding: `ui/LabelManager.ts`, `ui/ActionChips.ts`, `ui/playerPane.css`,
`ui/ScreenControls.ts`, `game/hud/PlayerHalves.ts`, `game/views/Together.ts`,
`core/RideCamera.ts`. `Game.ts`, `World.ts`, `main.ts` untouched.

Watched after (dev server, park 5, 1280x720, headless Chromium on Metal,
`players=2&p2=keyboard`): both at `lift-0`: two "Call the lift" rows, hers
over player one's; she in the car: her three floors at the foot of the right
side with player one's "Call the lift" still up. Both seated at the feast:
player one's four chips at the foot left, player two's three over them to the
right; player one leaves by her chip, hers stay. Player one onto the slide:
player two's camera never more than 7 m from her (0 far frames of 390).
Player two rides with the mouse in use: no hint; player one rides: hint from
x = 91 to 549, inside her half; one player: 411 to 869, the middle, as before.
Grown-up: asked by player two (E), player one's chip "Coming with your
friend", rides with her (model in the chute), back on the roof after; one
player: asked, rides, back. A walk tapped straight through him goes round
(closest 1.24 m; with his solid taken away as a control, 0.10 m).

Checks at the head, exit 0: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities` (93
files, 938 tests), `check:cycle-tdz`, `check:hot-path-churn`,
`check:ride-camera`, `check:labels`, `check:castle`, `check:slide-rider`,
`check:pet-slide`. Not rerun: `check:ball-pit`, `check:ball-pit-far`,
`check:roof-grass`, `check:castle-show` and `check:castle-floors` (both red on
the base, as below). Frame time not measured: with one player nothing new
runs (no `share`, `home` null, `mouse` true); with two, one rectangle test a
frame for the second child's row while the picture is joined.

Seen on the way, not touched:
- **One frame of about 1.6 s the first time the slide starts** with two
  players (dev server): the whole game, not one half. It is what made the
  blank half last 1.7 s and not 0.45 s.
- The slide's look-around by keys, stick and finger (`core/input/rideLook.ts`)
  is read from every device: either child's keys turn the rider's view.
- In one joined picture a second child's row put over player one's may cover
  a child (the PLAYER RULE is kept for each row's own child only).
- After "Ask them along" the chip still says "Ask them along" (a second press
  un-asks), for one player too.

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
- **(Fixed in review round 1, above.)** The grown-up cannot be reached by anyone, player one included. His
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
- **The slide's look-around** by keys, stick and finger is every device's,
  whoever rides; only the mouse is kept to player one's own ride.
- **The grown-up's asking**: the chip's words do not change once he is asked.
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
