# HANDOFF: two players, inside the hotel

Branch `mp/s2-hotel`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md` and `HANDOFF-mp-s2-seam.md`: read those
first. The model is the session's own, chosen by the workflow that started
it: ask the session, it is not written here. Pushed after every commit. No
pull request: the integrator merges it.

Jim's words this answers: *"all dynamics that apply specifically to p1 are
wrong and need to be addressed"*, *"both players should be able to do
everything in their split"*.

## The idea

The hotel kept one of everything a child does in it: one seat, one nap, one
camera moment, one lift. It keeps a **`Stay` for each child** now
(`src/world/hotel/stay.ts`, by her place in the hotel's `Occupancy`): her
seat at breakfast and the pet that eats beside her, her nap and the pets
sent to bed with her, her camera moment (`HotelCinematic`: her cereal, a
painting, a window), **her own lift** (a portal lift has no car, so each
child has a `HotelLift` to herself), her pets' turns at their wardrobe.
Player one's stay is made with the hotel and is what every bare call and
every check reads. With one player there is one stay and every loop is one
turn.

`HotelInterior.interactZones(by?)` builds the room's zones for the child who
asks, **every one of them `everyone: true`** except the telly's, and every
`actions` / `run` goes through `stayFor(by)`.

## Every interaction and reaction in the hotel, and what became of it

| thing | for a second child now |
|---|---|
| Tower's front door, lobby's way out, corridor/suite door | were done (`mp/s1-doors-big`) |
| Sliding doors, disco lights, sparkle | were done |
| Lift: call at the doors, board, choose a floor, ride, get out | **done**: her own `HotelLift`, and her own plate in her pane (`ui/LiftChooser.ts`): her use button calls and presses, her stick or keys move the light |
| Lift alcove doors and dial | **done**: as open as the widest lift at that alcove |
| Desk: "Check in here!" / "Say hello!", the receptionist's words, the flash, the star | **done**: her own key (`flagsOf(store)`), the words are the one bubble |
| Welcome called out on walking in | **done**: for any child without her key |
| The key and the suite's lock | **done**: each child's own flag. The lock's wall comes down with the first key in the park; a child without hers is turned back **every time she is found past where the wall stopped her** (`turnedBackAtHerDoor`), not once in 1.8 s |
| "Go in, this is yours!" / "Where is my key?" on her door | **done** |
| Breakfast chairs: sit, three cereals, "Leave breakfast" | **done**: a chair is one child's, first come, first served (not offered to the other). Her own jump gets her up (see "Found") |
| Breakfast's close-up, the pet that trots over, its clothes | **done**: in her own picture, her own pet from her own store |
| Nap: bed, blanket, eyes shut | **done**: a bed is one child's. Her use button, her jump or her tap wakes her and nobody else |
| Nap: pets to the little beds | **done**: every child's pets have beds of their own, built with the rooms: see "Decisions" |
| Nap: Zs | **done**: her own set, made the first time she sleeps |
| Nap: the night sky | **done**, for either child, with one player too: her picture's alone (`worldScope`), and night in the sky's lowest band, which is all a room shows (`DayNight.applyNapNightSky`) |
| Nap: the hotel's light dims | **changed**: only while every child in the hotel is asleep |
| Paintings: "See the painting" | **done**: one child at a painting at a time; the shot is in her picture |
| Windows: "See the view" | **done**: in her own picture; the hotel stays drawn for the other child |
| Bathrooms: "Use the toilet!", the privacy roof | **done**: whoever presses; the roof closes over either child |
| Her wardrobe's doors | were done (nearest child) |
| Walking into her wardrobe (opens her clothes) | **done** for both: player one's in her own half with two players (`DressUpScene`'s `screen`); a second child's by `game/session/herWardrobe.ts`, her own store, her own controls. One child in the wardrobe at a time |
| The pets' wardrobe: pets choosing outfits | **done**: her own errands, her own line, her own save; one pet at the cabinet at a time |
| The telly, the sofa, the remote, subtitles, pets' row | **done**: one child at a time, first come, first served; with two players in her own half (`tv/TvInPane.ts`), her controls on the remote, her pets in the row |
| Lobby's gallery ghosting when it hides her | **done**: ghosts for whichever child it hides (in both pictures) |
| The net under the world | was done |
| Deep links (`/hotel`, `/hotel-breakfast`, `/hotel-cafe`, `/hotel-suite`, `/hotel-bathroom*`, `/hotel-tv`, `/hotel-wardrobe`, `/hotel-pet-wardrobe`, `/wardrobe`) with `players=2` | **done**: player one lands as the link says; the other child is brought into the same room at its door or lift landing, through her own iris (she was left at the gate) |
| Residents (the strolling guests, diners, keepers) | not touched: the crowd is the crowd track's; diners and keepers are drawn for both and belong to nobody |

## What changed, by file

- **`src/world/hotel/stay.ts`** (new): `Stay`.
- **`src/world/hotel/interior.ts`**: `stays`, `stayOf(visitor)`, `stayFor(by)`,
  and `herOf` / `actorOf` / `storeOf` / `flagsOf` / `paradeOf` / `handsOf` /
  `inputOf(stay)`. Every action takes `by?: Actor`. `players` (set by
  `Hotel.attachPlayers`). `showThrough(stay, camera)`: with one player
  `onCinematic` (Game's `cameraOverride`) as before; with two, **either
  child's** moment is `screen.claimCamera`, so player one's is in her half
  too. `nappingOf(player)`, `looksOut(player)`, `someoneAtAWindow()`,
  `enterBeside(visitor, room)`, `updatePetWardrobe`, `updateLiftButtons`,
  `sendHerPetsToBed`, `everyoneHereSleeps`. Public names scripts call
  (`isNapping`, `wakeNap()`, `petBeds`, `interactZones()`, `liftPanel`,
  `lookOutside(room)`, `animate`) mean player one's as before.
- **`src/world/hotel/Hotel.ts`**: `attachPlayers`, `interactZones(by?)`,
  `wakeNap(player?)`, `nappingOf`, `looksOut`, `dressingSpot(player?)`,
  `onWardrobeOf`, `showsParkOnTv` (also while a child is at a window),
  `bringTheOthers(room)` after every link.
- **`src/world/hotel/petWardrobe.ts`**: a store as the last constructor
  argument, `gameStore` when none.
- **`src/ui/LiftChooser.ts`, `liftChooser.css`** (new): a lift's plate for a
  child who is not player one. Generic over `LiftPanelSource`: the castle's
  and the rides' lifts can use it.

### Seam gaps filled (small commits of their own)

- `src/state/profile.ts`: **`flagsOf(store)`**. An `Actor` carries her
  store and not her flags; this answers with the `SaveFlags` made with that
  store's profile. Anybody who needs a per-child flag (secrets, "has been
  told") can use it.
- `src/game/views/worldScope.ts`: `pictureSpace` asks `Hotel.looksOut` for a
  picture that is not player one's; `useRig`'s night also for a child asleep
  (`Hotel.nappingOf`).
- `src/game/pointer/parkClicks.ts`: "tap anywhere wakes her" is asked of her
  own nap, for either child.
- `src/ui/ActionChips.ts`: a row of chips wraps inside her own part of the
  screen (`bounds`), not at 92% of the window: four chips ran off a half.

`World.ts`, `Game.ts`, `main.ts`, `parkHosts.ts`, `parkZones.ts`,
`interact.ts`, `Selection.ts`, `SessionActions.ts`: not touched.

## Decisions taken, say so if they are wrong

- **The lift's plate for a second child is her own plate in her pane**, not
  chips: five floors will not go on three keys. It is placed at her pane's
  left edge; in one joined picture that is the middle of the screen.
- **Each child checks in herself.** The suite's lock is one wall, so it is
  down once either has a key; the child without one is eased back with the
  door's star blinking, as player one always was.
- **Pets' beds**: the little beds are built once, one for each of *player
  one's* pets in each bedroom (one with none). A second child's pets take the
  free ones in the bedroom she sleeps in, then the middle bedroom's, in line
  order; a pet with no bed left stays up. Player one's pets do not take a
  bed another child's pet is in. No new beds are built for her pets.
- **The light dims only when every child in the hotel is asleep.** The rig
  is the whole hotel's; dimming it for one would dim the other's room.
- **Looking at a painting hides her body** (the camera is her eyes), in both
  pictures: the other child sees her vanish for the look.
- **With two players a child's chips and rainbow stay up through her camera
  moment** (breakfast's close-up). With one they are put away by Game.
- A link's other child lands at the room's door or lift landing, a step to
  the side, not beside wherever the link sat player one.

## Found on the way

- **Fixed, because it trapped her**: on the base (`bff94b6a2`), one player,
  "See the view" left her held in an undrawn room for good: the look hides
  the hotel, the hotel's frame is gated on being drawn, so the shot never
  started and the press that ends it was never read; and the park was not
  drawn for it. Watched on the base build: a child and her pet on a blank
  screen, no way out. Now the frame runs while a child is at a window and
  the hotel asks for the park. Not checked on `main`.
- **Fixed**: a second child on a keyboard or pad who sat at breakfast could
  not get up: "Leave breakfast" is the fourth chip and only three have a key.
  Her jump gets her up. Player one's way by key is still Game's Escape.
- Not fixed: the fourth chip shows the third's key (`ActionChips.keyFor`
  gives `R` to every chip past the second), for player one too.
- Not fixed: a child's name label is sized for her follow camera; in the
  breakfast close-up it is huge.
- Not fixed: the receptionist's bubble is sized from player one's camera.

## Tests

`test/multiplayer/bothInTheHotel.test.ts` (10), shard 2 under the
`// mp/s2-hotel` line: the headless park, two real players, player two with
her own store and flags. Desk and key, the suite door for each, her lift up
and down alone, a chair each, a nap each, her pets to bed, a window in her
picture, a painting for one.

**Seen red** (park 5): `stayFor` answering player one's stay: `6 failed | 3
passed` ("her own key: expected false to be true", "player two is sat:
expected false to be true", "player two is asleep: expected false to be
true", "her picture is the park's: expected false to be true"). The window
look hiding the hotel with two players: `1 failed | 8 passed`. Her lift
asking player one's room: "and knows the floor she is on, not the one player
one is on: expected 'Breakfast · Floor 1' to be 'Lobby'". A second child's
nap sending player one's pets: `2 failed | 8 passed` ("a pet of hers was
sent to bed: expected 0 to be greater than 0").

## Checks run, all exit 0

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities test/hotel` (93 files, 932 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:undrawn-still`,
`check:tap-spacing`. Not run: `check`, `check:exits`, `check:hotel`,
`test:procgen`.

## Watched (M4 MacBook Pro, headless Chromium on Metal, dev server, park 5, 1280x720)

`/hotel?seed=5&players=2&p2=keyboard`, player one on the mouse, player two
on the keyboard:

- Both arrive in the lobby, one picture. Player two at the desk, `E`: her
  flags have the key, player one's have not; "Good morning, and welcome to
  The Land Hotel!".
- Player two at the lift doors: her plate "Call the lift E" in her pane;
  `E`, in the car; `S` / `W` move the ring; `E` on "Yours! Floor 50": the
  screen splits, she is in the top corridor, player one still at the desk.
- Player two at breakfast: "Have breakfast E", sat, four chips in two rows
  inside her half, `E`: the close-up in her half with a bunny trotting in,
  player one's half unchanged. Space: up.
- Player two asleep in the suite: blanket, night sky in her half only,
  player one's lobby in daylight and not held. `E`: awake.
- Player two "See the view": the park from the tower in her half, player
  one's half the lobby. `E`: back.
- The same three as player one with two players: each in her own half
  (`cameraOverride` stays null; her screen's claim has her picture), and
  player two walks on while player one sleeps.
- One player, `/hotel-breakfast?seed=5`: eats (whole screen,
  `cameraOverride`), leaves, calls the lift with `E`, rides to floor 50
  with Enter, looks out of the suite's window and comes back, sleeps and
  wakes with Space. No pane, no chooser, no page errors in any run.
- Links with two players (`/hotel-breakfast`, `/hotel-suite`,
  `/hotel-bathroom`, `/hotel-pet-wardrobe`, `/hotel-tv`, each with
  `?seed=5&players=2&p2=keyboard`): both children in the room, player one as
  the link says (sat at breakfast, sat at the telly), player two on her feet
  at the room's landing, one picture, no page errors. `/hotel-tv`: player
  one's telly has the whole screen and player two is not in it.

Not watched: the pets' wardrobe and the pets' beds with a second child who
has pets (tested headless with a stand-in line only); two pads; a portrait
screen; frame times (no new per-frame work with one player beyond one-turn
loops; not measured).

## After the review by playing (1 Jan 2027, second session)

Six findings, each reproduced on a dev server first, then fixed. The local
branch was `mp/s2-hotel-fix` (the first session's worktree still had
`mp/s2-hotel` checked out); every commit was pushed to `origin/mp/s2-hotel`.

| finding | what it was | now |
|---|---|---|
| A child with no key walks out of the suite door into thin air | the lock is one wall, down with the first key; after that only `refusing` (1.8 s, shared) stood in her way | `turnedBackAtHerDoor`: asked of where she **is**. Past the wall's face with no key and the wall down, she is eased back, every time. Watched: 60 pushes, never past x -589.9 (door plane -589); with her own key she walks in. One player: the wall, as before |
| Player two's nap has no night while player one is in the park | not `worldScope`: the banded sky (31 Dec) draws a room's whole backdrop from `uLowest`, the haze's colour, and the nap's night never wrote it | `applyNapNightSky` writes `uLowest`, `uCloud`, `uFair`; `placeSkyDiscs` leaves a nap's moon alone. This was finding five too: **player one's nap had no night with one player either** |
| Player one's telly blanks player two | `Game.onTvWatch` sweeps `cameraOverride`: one picture, nothing for the other child | with two players the watch is `TvInPane`: her own half, and the other child naps, walks and presses as she likes |
| Player one's clothes take the whole screen | the same, through `sweepView` | `DressUpScene` given her `screen`: buttons in her pane, picture by her own claim |
| Player one's nap has no night at all | see above | fixed, one player and two |
| Player one's pet loses its bed to player two's pets | beds were made for player one's pets only | a bed for every child's pets, turn about; a pet borrows only a bed nobody's pet wants tonight |

And the two "not converted" items are converted: the telly for a second
child, and her own clothes.

### What changed, by file (this session)

- `interior.ts`: `turnedBackAtHerDoor`, `SUITE_LOCK_REACH`; `tvWatched`,
  `tvPane`, `tvWatchOf`, `tvPets`, `tvWindow`; `ownedCompanions` is every
  child's, `PetBedEntry.owner`; `dressingSpot` is nobody's while another
  child is in the wardrobe. The constructor's `shared.players` (the rooms
  are built before `interior.players` was set).
- `tv/SuiteTv.ts`: `sitDown(instant, by?)`, `watcher`, `inHerHalf`, the
  zone is `everyone`. `tv/TvInPane.ts` (new).
- `ui/TvSubtitles.ts`: `dispose()`.
- `ui/DressUpScene.ts`: `screen`, `hers`, `inHerHalf`.
  `ui/CharacterCreation.ts`: the wardrobe's `hers` (`WardrobeOwner`: her
  store, her `Screens`); the mouse presses nothing of hers.
- `game/session/herWardrobe.ts` (new), made by `SessionActions`.
- `game/pointer/parkClicks.ts`: a click or tap is the remote's for whichever
  child watches in her half (`Hotel.tvWatchOf`).
- `Game.ts`: two lines changed for the above and `openWardrobe` shorter:
  4,891 lines (was 4,894). `World.ts`, `main.ts`: not touched.
- `DayNight.ts`: the nap's sky, as above.
- Tests: `bothInTheHotel` has the second push at the door and the telly
  (11 cases). `dayNightGolden` and `viewRig`: the golden was recorded again,
  on purpose, for the nap's three uniforms; with those three lines out the
  old digest held, so nothing else moved.

**Seen red**: the door with the new call commented out: "no key: found -0.5
m past the end wall, she is back in the corridor: expected -589.5 to be less
than -589.92". The telly given player one's controls: "her own push sideways
got her up: expected true to be false".

### Decisions taken this session, say so if they are wrong

- **The telly is one child's at a time**: one sofa, one remote, first come,
  first served. The other is not offered it while it is on. Two children
  watching together is not built.
- **In a half the watch cuts to the view** (no sweep), and her body is put
  away for it in both pictures: the other child sees an empty sofa.
- **Pet beds are shared out turn about** (player one's first pet, the other
  child's first, then the seconds): a side bedroom holds two, so with two
  players each child has one by the bed she can see. With one player the
  beds are exactly as before.
- **A second child's clothes**: her arrows move along the tabs and rows and
  put each choice on at once (as player one's pad does); her use button
  lights "All done!" and then presses it; her "back" is "All done!" too.
  Drawing a T-shirt is left out for her, as in the split creator.

### Checks run this session, all exit 0

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities test/hotel` (93 files, 933
tests), `check:cycle-tdz`, `check:hot-path-churn`, `check:undrawn-still`,
`check:tap-spacing`. Not run: `check`, `check:exits`, `check:hotel`,
`test:procgen`.

### Watched this session (M4 MacBook Pro, headless Chromium on Metal, dev server, park 5, 1280x720; no page errors)

- Two players, `/hotel`: player one checked in, player two pushed at the
  suite door sixty times and never got past the wall's face; checked in
  herself and walked through.
- Two players, player one out in the park, player two asleep in the suite:
  night in her half. One player asleep: night. Awake: day again.
- Two players, `/hotel-suite`: player one watches the telly in her half
  with its subtitles and remote; player two sleeps, wakes, walks. A click on
  the remote changes channel, a click on the picture or in the other half
  does nothing. Then player two watches with `E`, `S`/`W` and `E` for the
  park tour, Backspace to get up; player one is not offered the sofa.
- Two players, `/wardrobe`: player one's clothes in her half, player two
  naps meanwhile, "All done!" by the mouse.
- Two players: player two walks into the wardrobe on her keys: her own
  clothes in her half, a top chosen with `W D S D`, Backspace: it is on her
  and in her store. Player one's click on her "All done!" did nothing, and
  player one was not dressed while she was in there.
- Two players, pets: player two given three pets before the rooms were
  built: her mouse slept in its own bed by her, her puff in its own next
  door, her third borrowed the bed of a toy that was not out; player one's
  pet slept in its own.
- One player: nap, telly (whole screen, Escape), wardrobe (sweep, Escape):
  as before.

Not watched: two pads; a portrait screen; touch; frame times (with one
player the new work is one comparison a frame at a door and one at the
telly; not measured).

### Found, not fixed

- The telly remote's buttons are pressed about 35 px above where they are
  drawn (a pointer on the power button lights the first channel), with one
  player too: not this work's.
- In a half, the wardrobe's tab names run into each other ("Glasses",
  "Backpack").
- The mouse over a second child's clothes buttons still lights them (it
  presses nothing).

## Still player one's

- **Two children watching the telly together**: it is one child's at a
  time. While she watches, her body is hidden in both pictures.
- **A second child's T-shirt drawing** in her wardrobe (it takes the whole
  screen and is kept in player one's store).
- **Pet beds are counted when the rooms are built**: a pet a child gets
  later has no bed of its own until the page is loaded again (so it was for
  player one). A child with more pets than a bedroom's share has the rest
  next door or up.
- **The dim light of a nap** is not per picture: the hotel dims only when
  every child inside is asleep.
- **Player one's lift panel** (`ui/LiftPanel.ts`) is on the page, not in her
  pane, with two players.
- **"Leave breakfast" has no key** for a second child (her jump gets her
  up), and no hint says so. No hint says how to leave the telly either (the
  remote's red button, a push sideways, or her "back").
- `Hotel.doorsHere()`, `currentRoom()`, `playerIsInside`, `isNapping`,
  `watchingTv`, `adoptRestoredPlayer`, `restorePending`: player one's by
  name, as before. A second child's save is not restored into a hotel room.
- Hiding her body for a painting, and the lobby gallery's ghosting, are in
  both pictures.
- With two players a child's chips and rainbow stay up through her camera
  moment (the breakfast close-up).
- The receptionist's bubble is one label sized from player one's camera;
  the door's blinking star and its 1.8 s are one for both children.
- Residents (strolling guests, their chat and giving way): the crowd
  track's.
