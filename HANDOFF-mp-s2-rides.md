# HANDOFF: two players, the rides

Branch `mp/s2-rides`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md`; read that and `HANDOFF-mp-s2-seam.md` first.
The model is the session's own, chosen by the workflow that started it: ask
the session, it is not written here. Pushed after every commit. No pull
request: the integrator merges it.

Jim's words this answers: *"both players should be able to do everything in
their split"*, *"If both are on the same ride, it is also full screen and
shows the external view of both of them"* (his later answer: the same
VEHICLE only), *"p2 not being able to take a selfie or the train stopping for
them"*.

## What is done, in one paragraph

The park train, the Skyride, the rollercoaster, the log flume and the hot air
balloon (with its parachute jump) take **whichever child asks**, and her ride
is drawn in **her own half**. On the
train both can ride at once: each waits on a platform for herself, has her own
seat, her own view, her own pet's bench, her own hop off and her own "let me
off". Two children on **one train** are one full-screen picture from outside;
on two trains each keeps her half. The Skyride, the big rides and the balloon
take one child at a time, first come, first served. Everything else in the area is
still player one's: the list is at the end, and it is long.

## Review pass, 1 Jan 2027 (evening): what the review found, and what was done

The track was played by a reviewer. Its four findings, each reproduced first
(scripts in `/private/tmp/claude-501/s/436451223254/scratchpad/s2r/`):

1. **"A second child cannot do the Rail Race, the ferris wheel, the giant
   slide or any ride lift."** True. Now:
   - **The Rail Race is converted** (either child, one at a time). The
     platform's press is `everyone`; player one still goes through
     `MiniGameHost.enter`, another child straight to `requestBoard(by)`. Her
     race is in her half through the race's camera (`aboard.board`, with the
     new `Boarding.fit`, so the rig is solved for her half's shape), her own
     HUD is in her pane, worded for her own device, her own controls boost and
     duck, and a win's secret goes to her own store
     (`discoverSecret(id, store)`). With two playing the level is chosen with
     her stick or keys (up and down) and picked with her use or hop button:
     the chosen level is marked and carries her use keycap (`RaceMoment`
     `levelPick`, `RaceHud.setChosen`); a mouse still clicks one. The wiring
     left `Game.ts` for `src/game/session/raceScreens.ts` (`showRaces`).
   - **The ride lifts are converted** (`RideLifts`, `RideLift`). Each lift is
     for the child it has or is coming for, else the first child at its doors,
     else player one (`RideLifts.riderOf`; one turn and no work with one
     player). "Call the lift" is `everyone`. Player one has her panel as ever.
     A second child has no panel: a ride's lift has two stops, so her call
     brings it and it takes her to the other one by itself
     (`RideLift.carry`, the wheelchair trip's own autopilot). While a lift is
     another child's, player one is offered neither its doors nor its panel.
   - **The ferris wheel is NOT converted, and cannot be in this track.** It is
     7,284 lines over `world/ferrisWheel/` and `minigames/ferrisWheel/`; its
     ride puts the park away for everybody (`World.parkAway`), which would
     stop the other child; its keeper's talk, car choice and HUD are `Game`'s
     own and whole-screen. Jim's "same car type means the same car, and no
     first person" needs the wheel's ride rebuilt for two riders and a park
     that keeps running under it. It needs a track of its own.
   - **The giant slide is NOT converted, and cannot be in this track.** It is
     boarded by standing on the platform on the castle roof
     (`Building.checkRideTriggers`), and the ride is `Building`'s own state:
     `this.inside`, `currentFloor()`, player one's `SpaceManager`
     (`startGiantSlide` is `this.spaces.changeTo`), the grown-up, `finishRide`.
     `Building.update` says so itself ("No trampoline launch and no slide for
     her: both keep one child's state, player one's"). It needs the castle
     track's per-visitor state first; `Building.ts` is that track's file.
2. **"Player one starting the Rail Race takes the whole screen from a child on
   a converted ride."** True, and fixed by the conversion: player one's race
   is an `aboard` boarding now, so `rideScreens.halved` is true and each child
   keeps her half (watched: player two on the train, player one through the
   menu and the race, two pictures throughout). **Still true of player one's
   ferris wheel and giant slide**, which are not converted.
3. **"Player one's click on the park steers player two's parachute."** True.
   `BalloonRide.parachutes(player)` says whose parachute it is and
   `parkClickDeps` asks it with its own child: player one's click is a walk
   again (watched: 0 steers, walked 4.8 to 5.1 m), and a second child's own
   press on the park now steers her own.
4. **"With both on one train player two has no 'Get off' chip and her E does
   nothing."** True. Three causes, all fixed: her session was `unseen` while
   the one picture had the whole screen (`PlayerHalves.place` now asks
   `rideScreens.shared`); a thing has one label, so her row for the same
   platform was dropped (`ActionChips.beside`: for the very thing the other
   child's chips are up for, hers say they are her own); and both rows had
   the same home at the bottom middle (`ActionChips.home`: each child's side
   of the one picture). Watched: "Get off" at the left for player one,
   "Get off [E]" at the right for player two, her E puts her down and player
   one rides on.

**Edits outside the area's own files in this pass**: `src/Game.ts` (4,843
lines, was 4,892: the race's wiring moved out, `rideScreens` made public for
`PlayerHalves`), `src/game/hud/PlayerHalves.ts`, `src/game/views/PlayerPanes.ts`
(`data-tall` on a pane), `src/ui/ActionChips.ts` (`home`, `beside`,
`showing`), `src/ui/RaceHud.ts`, `src/state/secrets.ts` (a store parameter),
`src/game/pointer/parkClicks.ts`, `src/style.css` (the chosen level; the
running order as a row in a tall pane). `World.ts` and `main.ts`: nothing.

**Tests added** (each seen red by breaking its clause; the message is beside
each): in `ridesForEach.test.ts` the Rail Race (who races, whose controls),
a ride's lift (whose it is, carried to the other stop, player one's panel),
the parachute (whose press steers); in `chipsInHalf.test.ts` a chip each in
one picture of a ride. Not under test: `session.unseen` in the shared ride
picture (it is `PlayerHalves`, which needs the whole game; watched instead).

**Watched in this pass** (headless Chromium on Metal, dev server, seed 5,
1280x720, `players=2&p2=keyboard`): player two presses E on the Rail Race's
platform, chooses Level 2 with S and E, races with Space, Escape puts her
back on the platform, while player one walks about in her half; player one
races while player two rides the train; player two up and down the Rail
Race's lift by E while player one stands elsewhere; player one alone at the
lift has her panel and its floors; both on one train with a chip each; the
parachute as above. One player: the race's HUD on the page, one picture, no
pane, no claim, the camera's shape the window's; the lift's panel and floors
as before. No page errors.

**Checks in this pass** (exit 0 at the last code commit): `tsc --noEmit`,
`typecheck:test`, `vitest run test/input test/ui test/setup test/multiplayer
test/store test/entities` (91 files, 930 tests), `check:cycle-tdz`,
`check:hot-path-churn`, `check:station-move-up`, `check:labels`.
**`check:rail-race` exits 1 on two clauses**: "even the worst run takes
105.2 s" and "the cart's nose points 2.44° off the rails drawn under it".
Both measure the ring and the simulation (`simulate.ts`, `route.ts`,
`track.ts`, `seat.ts`); the check does not import `RailRace.ts`, the only
file of the race this branch changed, so they are not this pass's. It was
not run on the base to see them red there. Not run: the full `check`,
`check:exits` (its `DRIVEN_IN` keys for `RailRace.ts` and `RideLifts.ts`
read exactly as before), `check:hotel`, `test:procgen`,
`check:hud-during-rides`, `check:balloon-views`, `check:parachute`. Frame
times were not measured.

## The two new pieces every ride uses

### `src/world/rides/aboard.ts` (the ride's side; knows nothing of screens)

- `interface Boarding { camera: PerspectiveCamera | null; vehicle: object;
  showsHer: boolean; end(): void }`. One child on one ride. The ride owns it
  and **changes it in place** (a cut is `boarding.camera = next`,
  `boarding.showsHer = ...`).
- `aboard.board(by, boarding)`, `aboard.leave(by, boarding?)`,
  `aboard.of(by): Boarding | null`. A module-level list kept against the
  `Actor`.
- `class Riders`: a ride's own "who is playing", whichever way it was told:
  `attach(players)` from `attachPlayers`, `attachFirst(player)` from
  `attachPlayer` (a check that stands one child in front of one ride gives no
  list: it makes its own). `all`, `first`, `or(by)`, `shared`, `players`.
- `lookWith(view: RideCamera | null, by, shared)`: with two players a
  first-person view is turned by its rider's own controls only.
- `RideCamera.steeredBy` / `RideCamera.mouse` (`src/core/RideCamera.ts`): set
  by `lookWith`. Null / true with one player: it reads every key, pad and
  finger as it always did (`check:ride-camera` is unchanged: trace 0ced8dec).

### `src/game/session/RideScreens.ts` (the screen's side; a `GameSystem`)

Once a frame, **with two players only**, it reads `aboard.of(actor)` for each
child:

- **Player one** is still shown her ride by `Game`'s own `cameraOverride`,
  sweeps and glides. `RideScreens` only marks it as a camera claim of hers
  with the ride's `vehicle`, so (a) `halved` is true and her ride has her half
  and not the whole screen, and (b) "same vehicle" can be seen.
- **A child after the first**: her half's iris shuts
  (`session.screen.wipe`), her picture is the ride's camera behind it
  (`claimCamera`), it opens; the same way off, with her follow camera snapped
  to her. A cut mid-ride changes the claim's camera in place, no iris. Her
  **leave button** (`menu` or `cancel`: Escape, Start, B on her own device)
  calls `boarding.end()`.
- **Every child in the same `vehicle`**: `shared` is player one's follow
  camera (it is on her wherever her seat is), both children are drawn, and
  `Game.ownView` returns it, so there is one full-screen picture from outside.
- A ride camera's `aspect` is set to the picture it is drawn in (her half, or
  the whole screen), each frame it differs.

`Game.ts` edits, all of them (it is 4,892 lines, was 4,894): the import; the
field `rideScreens` beside `picturing`; `this.addSystem(this.rideScreens)`
after `session.view = this.views.at(0)`; `ownView` has
`?? this.rideScreens.shared` before `?? this.cameraOverride`; in `tick`,
`whole` has `(this.ownView !== null && !this.rideScreens.halved)` where it
had `this.ownView !== null`; and two wrapped statements (the train's and the
Rail Race's `onRideChange`) joined onto one line each to pay for it.
`World.ts`: the two `new PlatformWait(...)` calls are handed `this.labels`.
`main.ts`: nothing.

## Converting another ride (what the five done ones did)

1. `private readonly who = new Riders()`; `attachPlayer(player) {
   this.who.attachFirst(player) }`, `attachPlayers(players) {
   this.who.attach(players) }` (`World` calls it already: every ride is in
   `parkHosts.ts`).
2. **One child at a time** (the Skyride, `ThrillRide`): `private rider: Actor
   | null`, and the old `player` field becomes a getter, `(this.rider ??
   this.who.first)?.player`. So every line that said `this.player` now means
   "the child it has, else player one" and the ride's body is untouched.
   Whatever asks about a child *on foot* (on the platform? at the gate?) takes
   the player as a parameter, defaulting to that getter.
   **Every child at once** (the train): a list of `Riding` records, one a
   child, and a seat each.
3. `interactZones(by?)`, `actions`/`run` pass `by` on, then `everyone: true`.
   While it has one child it is **not offered** to the other (`[]`).
4. At boarding: `lookWith(view, by, this.who.shared)`, `aboard.board(by, {
   camera, vehicle, showsHer, end })`; `onRideChange` (player one's camera in
   `Game`) **only if `by.index === 0`**. Off: `aboard.leave(by, boarding)`,
   and again `onRideChange` only for player one.
5. Anything read off `context.input` is the rider's own: `by.index === 0 ?
   context.input : by.controls`.
6. `isRiding`, `endRide()`, `rideView`, `requestBoard()` called bare go on
   meaning player one: `Game` and 30 scripts ask them.

**`check:exits` keys every `beginRide` / `endRide` / `teleport` call by its
source text** (`DRIVEN_IN` in `scripts/check-exits.mts`). Change such a line
and its key must change with it. One did: `Train.ts`'s
`player.beginRide(this.holderFor(by));`. The Skyride's and `ThrillRide`'s
lines read exactly as before (that is why `this.player` stayed a name).
`check:exits` itself was not run (the brief says not to).

## Every interaction in the area, and where each stands

**The park train** (done for both, at once)
- Waiting on a platform: arming by stepping on, the "Waiting for the train…"
  bubble over her own head, walking off cancels: each child's own
  (`PlatformWait.updateOther`; her bubble is made the first frame a second
  child exists, registered through the `LabelManager` `World` now hands it).
- Boarding: whichever train stands at her platform. Player one has seat 0, a
  second child seat 2 (the bench behind, facing forward). With two playing,
  each one's pet has a bench of the last carriage (seats 4 and 5); with one
  player the pet's bench is seat 2 as before.
- Riding: her seat pose, her own first-person view (a second child's
  `RideCamera` is made the first time she boards), turned by her own controls.
- Pets: through `Player.beginRide`, so each child's own line (all but one in
  her backpack, one on her bench).
- Off: the "Get off" chip at a platform (`everyone`), her own hop, her own
  leave button. Player one's leave button still brings the train straight in
  to the next platform, **unless the other child is aboard too**: then she is
  put down at the next platform and the train runs on in its own time.
- The trains stop for every child and her pets (the seam did this), shut
  their doors early for neither while a child is aboard, and are as loud as
  they are for the nearest child.
- Same train: one picture from outside. Different trains: a half each.

**The Skyride** (either child, one at a time)
- The bubble "Waiting for the next car…", each child's own. While the ride
  has one child the other is told she is waiting.
- "Ride Skyride" on the offered car: `everyone`; not offered while it has
  the other child. The crowd may not take a car while any child is on the
  entry platform.
- Getting in, the lap, the glance at the knights, the seat behind for her
  pet (her own line), "let me off", the hop out: the child it has.
- The exit's one-way gate opens for each child leaving, for herself.
- Player one is walked down the stairs by the game (`onOut`); a second child
  walks down herself.

**The rollercoaster and the log flume** (`ThrillRide`; either child, one at a
time)
- "Ride ..." on the train at the platform: `everyone`; offered to the child
  on the platform, to nobody while it has a child.
- The shots' camera, cut as the ride goes, in her half; her own "let me off";
  put down at the way out. A train in waits for any child on the stairs.

**The hot air balloon and the parachute jump** (either child, one at a time)
- "Ride Balloon" on the basket and at the booth: `everyone`; not offered
  while it has a child (from her press until she is on her feet again).
- Getting in is seen by her own camera; once it flies her picture is the
  ride's (`boarding.camera = this.viewCamera`, so "Change view" cuts it).
- Up in the basket the chips "Use parachute" and "Change view" are built
  only for the child in it. A second child always has the parachute chip
  (the on-screen jump button is player one's).
- The jump: her own jump button; under the parachute her own controls and
  her own camera's "up the screen" (`rider.frame`); her own pets under their
  own parachutes (`rider.parade`). Her picture is her follow camera's again
  from the leap.
- "Let me off", and the hop out at the end of the flight: the child it has.

**Not converted**: the list at the end.

## Tests

`test/multiplayer/ridesForEach.test.ts` (shard 2 of `test/procgenShards.ts`,
under this branch's comment line): the real park, headless, two real players,
each ride driven by its own `update`. Eight tests, each seen red by breaking
its clause (the message is beside each test): a second child waits and is
taken, and not player one; player one boards the same train (same vehicle, a
seat each, a bench each for the pets); her own hop lets her off and player one
rides on; "let me off" is hers alone and the chip is `everyone`; each big ride
takes whoever asked, one at a time; the Skyride the same, then player one
asked bare; the balloon the same.

## Watched (M4 MacBook Pro, headless Chromium on Metal, seed 5, dev server)

1280x720, `/spawn?pos=20,20&seed=5&players=2&p2=keyboard`; children put on
platforms and rides from the console (`game.world.train.stations`,
`ride.requestBoard(game.world.players.at(1))`). Scripts:
`/private/tmp/claude-501/s/436451223254/scratchpad/rides/` (`train.mjs`,
`train2.mjs`, `train1.mjs`, `big.mjs`, `balloon.mjs`, `one.mjs`, `one2.mjs`).

- **Train, player two alone**: two pictures, hers through her seat's camera,
  player one's her own; she is not drawn through her own eyes.
- **Both, on two trains**: two pictures, each her own seat's view; player
  one's half has her "Get off" chip.
- **Both, on one train**: one full-screen picture from outside, both children
  and both names in it, a pet on the last carriage.
- **Player two presses Escape mid-journey**: she is on the next platform in
  her half; player one rides on in first person in hers.
- **Player one off**: one shared picture again.
- **Player two on the Skyride while player one rides the rollercoaster**:
  a half each, each through her own ride's camera. Escape lets player two
  off; then player two on the rollercoaster with player one on foot.
- **Player two in the balloon**: her half is the basket's view with "Use
  parachute" **E** and "Change view" **F** under it; player one's half has no
  keycap. Space: she is under a parachute in her own follow camera's
  picture, and lands on her feet.
- **Player one on the Skyride, the rollercoaster and the balloon with two
  playing**: two pictures throughout, hers the ride's, a claim of hers while
  she rides and none after.
- **One player on the Skyride, the rollercoaster and the balloon**: one
  picture, no pane, no claim, `rideScreens.halved` false, her camera the
  ride's and then her own again.
- **One player**, `/spawn?pos=20,20&seed=5`: boards the train; one picture,
  `rideView.steeredBy` null, the view as it is on the base (it looks back down
  the train at her pet: that is the base's, not this branch's).
- No page errors in any of them.

Not measured: frame times. Nothing new runs with one player but one early
return a frame (`RideScreens.update`) and one `Riding` record a boarding.

## Checks run

Exit 0 at the last commit: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities` (91
files, 925 tests), `check:cycle-tdz`, `check:hot-path-churn`,
`check:ride-camera`, `check:station-move-up`, `check:fast-coaster`,
`check:labels`, `check:log-flume`. **Not run**: the full
`check`, `check:exits` (and `check:exits-rides`), `check:hotel`,
`test:procgen`, `check:solids` (its train clauses set `train.platformWait =
null` and patch `lookout()` and `parade` by name: all three names are kept),
`check:castle-show` (it reads the Skyride's `herCar`, `riding`, `rideView`,
`glance`, `lookAtKnights`: all kept), `check:hud-during-rides`,
`check:served-selfie-rides`.

## Decisions taken, say so if they are wrong

- The outside view of two children in one vehicle is **player one's follow
  camera**, at her zoom. No ride has an outside camera of its own yet.
- A second child goes into and out of a ride's camera behind **her iris**;
  player one keeps her glides and sweeps.
- With two playing, each child's pet rides in the train's last carriage, so
  the crowd has two seats a train and not four.
- A leave press by one of two children on one train does not hurry the train.
- The Skyride, the big rides and the balloon are one child at a time for now:
  the other is simply not offered it (the Skyride tells her she is waiting).
- A second child cuts from her own camera to the balloon's as it lifts off,
  with no glide.

## Found on the way, not touched

- The on-screen ✕ (player one's "let me off", `ScreenControls`) sits at the
  top right of the page, which is over a second child's half.
- With one player the train's first-person view opens looking back down the
  train at her pet in the next carriage, not along the line.
- A pink wedge is drawn in the bottom left of player one's half while she
  rides the train in first person beside a platform (the rainbow outline of
  the platform's zone, seen from inside it).

## Still player one's (precisely)

**The train**
- The railway's one headlight goes with player one's train, or the engine
  nearer her.
- A second child has no on-screen ✕ and no chip mid-journey: only her own
  Escape / Start / B.
- A selfie from the seat (`Game.selfieRide`).
- Through her own eyes a child is not drawn in **either** half (one
  `group.visible`), so the other child sees her seat empty as her train goes
  by.

**The Skyride**
- Both children in one car (it has one child at a time).
- Seen getting in and out (`Game.advanceCruiserShot`, `cruiserHome`): a
  second child's picture is her seat's view from the press.
- Walked down the stairs after a lap (`Game.walkOffTheCruiser`).
- The crowd steps round player one's feet only (`herFeet`).
- The castle's show as the car goes through it follows player one
  (`World.update`, the seam's list).

**The rollercoaster and the log flume**
- Both children in one train.
- Running into the flume on foot and sliding down its fall (`FootSlide`), and
  the flume's own sound and splash by where she is (`LogFlume.works.player`).
- The ride's sound is not per half.

**The hot air balloon and the parachute**
- Both children in the basket.
- Seen getting in and out close up (`Game.advanceBalloonShot`,
  `balloonHome`), and the camera following the jump (`Game.balloonJumped`).
- The burner is as loud as it is for player one, or the child in it.

**The Rail Race** (converted in the review pass; either child, one at a time)
- Both children in one race (it has one player's cart and three rivals).
- A second child has no touch pad of her own that matters (her HUD's pad is
  in her pane, but a finger is player one's pointer) and no on-screen leave
  button: her own Escape / Start / B.
- The finish's "press anything to skip" reads her own controls; a selfie past
  the line (`Game.ridePhoto`, `pastTheLine`) is player one's.
- The boarding iris for player one is still the whole screen's
  (`Game.rideCamera`), so the other child's half shuts for a moment too.
- The race ring appearing, the rivals going up onto it and the carts'
  headlamps are the park's, so the other child sees them from where she is.
- `Player.letGo()` (a check's way off) leaves the HUD up, as on the base.

**The ride lifts** (converted in the review pass)
- A second child has no panel and no choice of floor: her call takes her to
  the other stop. Player one's panel is on the page, not in her pane.
- A wheelchair user's trip by lift (`TapNavigator.byLift`, `RideLifts.byLift`,
  `walker`) is player one's; a second child in a wheelchair calls it herself.
- `/skyride-lift`, `/rail-race-lift` (`requestAtLift`) stand player one there.
- The castle's and the hotel's lifts are their own tracks'.

**Not converted at all** (no zone of theirs is `everyone`, so a second child
is not offered them; each still has `attachPlayer(player)` alone; why is in
the review pass's section above)
- **The ferris wheel**: the kiosk, choosing a car, the ride above the clouds
  (`World.parkAway` stops the park for everybody), `ferrisHud`, and Jim's
  "the same car if they choose the same type, and no first person".
- **The giant slide**: boarded by walking onto the platform at the top of its
  steps on the castle roof (`Building.checkRideTriggers`, player one's
  `inside` and floor), the change of space, its chase and trackside cameras,
  pets down the chute, the landing in the ball pit. The slide's steps are
  walked by a second child only as far as the castle's track lets her onto
  the roof.
- **The little slides and the trampoline** in the castle (`Building`): the
  castle's track.

**The screen** (`RideScreens`)
- One child's ride with the other child's **non-ride** whole-screen thing (a
  stall's close view, a story, a curtain game, a selfie) still gives that
  thing the whole screen; her ride goes on unseen and she is put down as
  ever. **So do player one's ferris wheel and giant slide** (not converted):
  a second child on a ride has no picture while player one is on either.
- A ride camera in a half keeps its field of view and takes the half's
  aspect; nothing re-fits a tall half as `fitCameraToViewport` does.
- A second child who leaves the game (`World.releaseVisitor`) while on a
  ride is not taken off it first.

## State

- [x] `aboard.ts`, `Riders`, `lookWith`, `RideScreens`, the `Game.ts` lines.
- [x] The train, for both at once. Tests, watched.
- [x] The Skyride, the big rides and the balloon, either child, one at a
  time. Tests, watched.
- [x] `check:log-flume`: exit 0, 44 `ok` lines (run at the `ThrillRide` commit, before the balloon's; it took about 35 minutes on a loaded machine).
- [x] Review pass: the Rail Race, the ride lifts, the parachute's press, a
  chip each on one train. Tests, watched.
- [ ] The ferris wheel and the giant slide (and the castle's little slides
  and trampoline): "Not converted at all".
