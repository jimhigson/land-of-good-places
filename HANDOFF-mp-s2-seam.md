# HANDOFF: two players, the seam for "both can do everything"

Branch `mp/s2-seam`, from `origin/claude/magical-meitner-2l7h1y` at
`69523e2fe`. 1 Jan 2027. Part of `HANDOFF-multiplayer.md`; read that first.
The model is the session's own, chosen by the workflow that started it: ask
the session, it is not written here. Pushed after every commit. No pull
request: the integrator merges it.

Jim's words this answers: *"all dynamics that apply specifically to p1 are
wrong and need to be addressed"*, *"both players should be able to do
everything in their split"*, *"player 2 also doesn't get actions like 'pick
flower' 'kick balls' etc and player 1 gets keyboard hints on their in-game
actions even though they're using the mouse ... (for the mouse none since
clicking is obvious enough)"*, *"the train doesn't stop if they are standing
in front of it"*, and for the shadows *"near the camera's visible area, not
dependent on the player at all"*.

This is the foundation eight engineers convert one area each on. It is a
conversion guide first and a record second.

## The idea in four lines

- The park keeps **one list of players** (`World.players`). Each entry is an
  **`Actor`**: her body, and her own controls, store, camera, pets and screen.
- Everything done in the park is done **for an Actor**. Where none is passed
  it is **player one**, so nothing unconverted changes.
- A zone says **`everyone: true`** when what it does is done for whoever
  asked. A second child is **offered only those**. Nothing is ever offered to
  her and then done to player one.
- A second child has **her own** selection, rainbow, chips and use button
  (`SessionActions`), in her own half, from her own controls.

## What the seam gives (names, signatures, files)

### `src/world/players/` (import from `'./players'` / `'../players'`)

- **`Actor`** (`Actor.ts`): `index: number`, `player: Player`,
  `store: CharacterStore`, `controls: InputSystem | null`,
  `camera: IsoCamera | null`, `parade: Parade | null`,
  `frame: FrameContext | null`, `screen: ActorScreen | null`,
  `walkTo(x, y, z): boolean`. Everything but `index`, `player` and `store` is
  null for a stand-in a check attaches with no game round it.
- **`ActorScreen`**: `overlay(): HTMLElement`, `wipe: ScreenWipe`,
  `wiping: boolean`, `claimCamera(claim: CameraClaim): () => void`,
  `claim: CameraClaim | null`, `takeControls(panel: ScreenPanel): () => void`,
  `controlsTaken: boolean`.
- **`CameraClaim`**: `{ camera: PerspectiveCamera; vehicle?: object;
  outside?: PerspectiveCamera; whole?: boolean }`.
- **`ScreenPanel`**: `{ press?(): void; second?(): void }`.
- **`ScreenWipe`**: `(midpoint, onOpened?, ready?, onOpening?) => void`
  (`Transitions.irisWipe`'s arguments).
- **`ParkPlayers`** (`ParkPlayers.ts`), at **`World.players`**:
  `all: Actor[]` (player one first; the array never changes identity),
  `first: Actor` (throws before anybody is attached), `any`, `shared`,
  `or(by?: Actor | null): Actor` (by, or player one),
  `of(player): Actor | null`, `at(index): Actor | null`,
  `setFirst(player): Actor`, `add(player): Actor`,
  `seat(actor, parts: ActorParts)`,
  `forEachNowAndLater(listener: (actor) => void)`,
  `nearest(x, z, within = Infinity): Actor | null`,
  `anyWithin(x, z, reach): boolean`.
- **`PlayerHost`**: `{ attachPlayer?(player); attachPlayers?(players:
  ParkPlayers) }`. `World.attachPlayer` calls both, in order, on everything in
  **`players/parkHosts.ts`**; `attachPlayers` once only.
- **`PerPlayer<T>`** (`PerPlayer.ts`): `new PerPlayer((actor) => state)`,
  `of(actor): T`, `peek(actor): T | undefined`,
  `some(players, test): boolean`.
- **`Busy`** (`Busy.ts`), at **`World.busy`**: `take(thing: string, by):
  boolean`, `free(thing, by?)`, `freeAll(by)`, `holder(thing): Actor | null`,
  `takenByOther(thing, by): boolean`. `World.releaseVisitor` frees all of
  hers.
- **`parkZones(world, by?)`** (`parkZones.ts`): what `World.interactZones(by?)`
  is now. Every subsystem is handed `by`; one that ignores it is player
  one's.

### `src/world/interact.ts`

- `InteractZone.actions?: (by?: Actor) => readonly ZoneAction[]`
- `InteractZone.everyone?: true`
- `ZoneAction.run(by?: Actor): void`, `ZoneAction.taken?: true`
- `pressAction(label, run: (by?: Actor) => void, glyph?, thing?)`,
  `pressZone(zone, run: (by?: Actor) => void, ...)`
- `takenChip(label = 'Taken', glyph?): readonly ZoneAction[]`
- `zonesFor(zones, by: Actor | undefined, out: InteractZone[]): readonly
  InteractZone[]`
- `onlyLowPriority(zone, by?)`, `pickInteractZone(zones, x, y, z, by?)`

### `src/world/`

- `World.players`, `World.busy`, `World.interactZones(by?: Actor)`,
  `World.attachVisitorParade(parade)` (a second child's pets: bushes, keep
  off the line, leaves, lamp shadows).
- `Selection`: `canvas: HTMLCanvasElement | null`; `SelectionDeps.by?():
  Actor | undefined`. Every `zone.actions(by)` and `action.run(by)` is hers.
- `Highlights(scene, sources, player = 0)`: its own name for its rainbow;
  only player one's moves the shared sweep.
- `SoftBushes.update(dt, her, others, players?)`, `notHere(her, players?)`.
- `ParkTrain.attachPlayers(players)`; `lookout()` yields every child and
  every child's pets.
- `Flowers.attachPlayers(players)` (no `attachPlayer` any more).
- `Building.interactZones(by?)`; the kick is made for `by`.

### `src/game/session/`

- **`SessionActions`** (`SessionActions.ts`): a second child's `selection`,
  `chips`, `highlights`, `petPrompt`, `clicks`, `claims: InteractClaim[]`;
  `zones()`, `tap(point)`, `update(frame)`, `dispose()`;
  `static give(session, host: ActionsHost)`. On `PlayerSession.actions`
  (null for player one, whose are `Game.selection`, `actionChips`,
  `highlights`).
- **`SessionScreen`** (`SessionScreen.ts`) implements `ActorScreen`; on
  `PlayerSession.screen` for every session. Also `page`, `pane`, `whole`,
  `panel`.
- `PlayerSession`: `screen`, `actions`, `unseen`, `store`, `hint:
  HintDevice`, `walkTo(x, y, z)`; implements `ActorParts`.
- `PlayerSessions`: `wholeCamera(): PerspectiveCamera | null`,
  `pictureOf(index): PerspectiveCamera | null`; `takesTap` sends a second
  child's tap through her `actions.tap`.
- **`parkWalks.ts`**: `walksInPark(session, world, zones)` (doorways, the
  castle roof, stand spots kept clear, what her pets look at: every
  session's), `seatInPark(session, world, page, whole?)`.
- `parkClickDeps({ ..., second: true })`: a child who is not player one.

### `src/game/views/`, `src/game/hud/`, `src/ui/`

- **`screenClaims.ts`**: `wholePicture(claims: readonly (CameraClaim |
  null)[]): PerspectiveCamera | null`. The rule for "same vehicle".
- `GameViews.addPlayer(follow, own?)`.
- `namesApart.ts`: `liftToClear(own, other, margin)`, `nameLift(view, own,
  other)`.
- **`useKey.ts`**: `HintDevice = 'keyboard' | 'gamepad' | 'none'`,
  `hintDeviceOf(controls, hasKeyboard = true)`, `setHintDevice(device)`.
- `ActionChips(container, selection, activeCamera, riding, player, menu?,
  hint?)`; it writes `data-input` on its own root.
- `LabelManager`: a label that is `only(label, slot)` is told that
  picture's verdict alone.
- CSS: `[data-input='keyboard'|'gamepad'|'none']` set `--hint-*` custom
  properties; `kbd.use-key`, `.use-key__kb`, `.use-key__pad` read them. The
  **nearest** `data-input` above a keycap wins (the page is player one's,
  each pane its own child's, each chip row its own). `.action-chip[data-taken]`.

## Converting a subsystem, in five steps

The two worked examples are commit `652afa22b` (`git show 652afa22b --
src/world/Flowers.ts src/world/building/Building.ts
src/world/train/ParkTrain.ts`). Flowers is the whole pattern in 30 lines.

1. **Take the list.** Add `attachPlayers(players: ParkPlayers) {
   this.players = players; }`. `World` already calls it (`parkHosts.ts`):
   nothing in `World.ts` changes. Keep `attachPlayer(player)` for as long as
   some part is still player one's alone, and delete it when none is
   (`Flowers` has none; `ParkTrain` keeps it for riding).
2. **Replace the one `player` field.**
   - "whoever this is for": `const by = this.players.or(given)` then
     `by.player`, `by.store` (never `gameStore`), `by.controls` (never
     `context.input`), `by.parade`, `by.camera`.
   - "every player": `for (const actor of this.players.all)`. One turn with
     one player (`ParkTrain.lookout`).
   - "any / nearest player": `players.anyWithin(x, z, r)`,
     `players.nearest(x, z)`.
   - state that was one field (`private seated = false`): `private readonly
     seats = new PerPlayer(() => ({ seated: false }))`, then
     `this.seats.of(by)`.
3. **Zones.** Give `interactZones` the parameter if where a zone is depends
   on who asks: `interactZones(by?: Actor)` (the kick: `Building`). Pass
   `by` into `actions` and `run`: `actions: (by) => ...`, `pressZone(zone,
   (by) => this.pick(i, by), ...)`. **Then, and only then, add `everyone:
   true`** to the zone. That line is what offers it to a second child.
4. **One-child things.** `if (this.busy.takenByOther(KEY, by)) return []`
   (or `takenChip('Eli is here')`) in `actions`; `if (!busy.take(KEY, by))
   return` where it starts; `busy.free(KEY, by)` where it ends. `World.busy`
   is the one owner: get it handed in as the list is.
5. **The screen.** Anything that took the whole screen takes hers:
   - a panel or card: mount it in `by.screen.overlay()`; while it has her
     buttons, `const give = by.screen.takeControls({ press, second })`, and
     `give()` when it closes. Her chips and rainbow are put away meanwhile
     and her use button is the panel's. The other child plays on. **Never
     `gameStore.setPaused`** for one child's panel (only the real pause
     stops both);
   - a ride's camera: `const letGo = by.screen.claimCamera({ camera,
     vehicle: thisCar, outside })`, and `letGo()` when she gets off. Her half
     is drawn through it. **Every child in the same `vehicle` object: one
     full-screen picture through `outside`**, by itself. Different vehicles:
     a half each;
   - an iris: `by.screen.wipe(midpoint, onOpened, ready)`.

Then a test (below), and the list at the end of this file loses a line.

### Rules that keep eight engineers out of each other's files

- `World.ts`, `Game.ts`, `main.ts`, `parkHosts.ts`, `parkZones.ts`,
  `interact.ts`, `Selection.ts`, `SessionActions.ts`: **no edits needed to
  convert a subsystem**. If you think you need one, it is a seam gap: say so.
- `Game`'s own things (selfie, map, dex, pet menu, pause keys, each camera
  claim) are one engineer's, and they touch `Game.ts`: it must not grow
  (4,894 lines now, 4,900 at the base).
- A new claim on a second child's use button: push an `InteractClaim` onto
  `session.actions.claims`, or better, use `takeControls`.

## Testing without a browser

- **Pure**: `test/multiplayer/parkPlayers.test.ts` (the list, `PerPlayer`,
  `Busy`, `zonesFor`, `wholePicture`, `SessionScreen`, `hintDeviceOf`,
  `liftToClear`).
- **The real park, headless, with two real players**:
  `test/multiplayer/actionsForEach.test.ts`. Copy its `beforeAll`:
  `buildHeadlessPark()`, two `Player`s (the second on `guestProfile(2).store`),
  `world.attachPlayer(one)`, `world.attachVisitor(two, doors)`,
  `world.players.seat(second, { store: hers, ... })`. Then ask
  `world.interactZones(second)`, run `zone.actions(second)[0].run(second)`,
  and look at **her** store and **player one's** (`gameStore`): the second
  is the control.
- The headless park brings a new child in on the cat bus: she is `riding`.
  `stand(player, x, z)` in that test takes her off first.
- New test files go in shard 2 of `test/procgenShards.ts` under your own
  branch's comment line.

In a browser: `/spawn?pos=x,z&players=2&p2=keyboard` on a dev server;
`game.sessions.at(1).actions.selection.selected`, `game.world.players.all`,
`game.sessions.at(1).screen.claimCamera(...)` from the console.
`/private/tmp/claude-501/s/436451223254/scratchpad/s2seam/` has `flower.mjs`,
`kick.mjs`, `train.mjs`, `joined.mjs`, `claim.mjs`, `one.mjs`.

## Traps

- **`everyone: true` is a promise.** Add it only when `actions` and `run`
  use the `by` they are handed and nothing under them reads `this.player`,
  `gameStore`, `context.input` or `context.playerPosition`. Grep the whole
  call chain.
- **`attachPlayers` runs before anybody has a session.** `World.attachPlayer`
  is called before player one's `PlayerSession` exists, and a second child
  is `add`ed before hers. So in `attachPlayers` and in a
  `forEachNowAndLater` listener, keep the `Actor` and read `actor.controls`,
  `actor.store`, `actor.parade`, `actor.screen` **later, each time**. Never
  copy them out at attach.
- **`actor.player` can change** (`setFirst`: a check's stand-in, then the
  child). Read it each time; key state by the `Actor` (`PerPlayer`), never
  by the `Player`.
- **`scripts/` is not typechecked and calls things bare**: `zone.actions()`,
  `action.run()`, private members by name. `by` is optional everywhere for
  that reason: `players.or(by)`. Keep every name a script calls working for
  player one (58 `actions()` calls, 34 scripts call `interactZones()`).
- **`FrameContext` is player one's.** `context.input`,
  `context.playerPosition`, `context.cameraForward` in a subsystem's
  `update(context)` are hers. For every child use `actor.player.position`
  and `actor.controls`; `actor.frame` is the whole frame as she has it.
- **A label on the page that is one child's** (her chips): `labels.only(label,
  slot)`, and `PlayerHalves.place` moves it to slot 0 while the two share one
  picture. A DOM label told every picture's verdict flickers.
- **One picture of both** (`views.joined`): there is one view, so nothing is
  "her picture's alone". `highlights.view`, `chips.bounds` and `only` are all
  put back to the whole picture there (`PlayerHalves.place`). Anything you
  add that is per view must do the same.
- **Her picture may not be on the screen** (`session.unseen`: something has
  the whole of it). Nothing is offered to her then.
- **Zone lists are built once a child a frame.** With two players
  `world.interactZones` runs twice. Do not do anything but build zones in it.
- **The rainbow sweep is shared.** Only `Highlights` number 0 moves it.
- A hint's keycap is hidden by CSS for a mouse, but a chip row is **rebuilt**
  (its width changes): anything that measures itself must include the hint
  device in what it rebuilds on, as `ActionChips.keyFor` does.

## The three rough edges

- **The wheel** zooms nothing over another child's half
  (`PointerControls.onWheel` asks `viewAt`). Over one shared picture it
  zooms, as before.
- **Both names are read.** Where the other child's name would lie on hers,
  it is raised to sit over it (`namesApart.ts`, per picture, in
  `ViewLabels`). In one picture of both, player two's goes over player one's.
- **The sun's shadows with two players** are fitted to the ground each
  picture's camera sees (`viewNotes.ts`: `fitShadowsTo(camera, 1, ...)` while
  `views.split || views.joined`), not round a child. One player: round her,
  exactly as before.

## Decisions taken, say so if they are wrong

- **Player one is the default, not an error**, wherever no `Actor` is passed.
- A second child's chips are laid over her picture from the page's root, not
  inside her pane: a pane clips, and in one shared picture her chip may be on
  the other side of the line.
- With the mouse as the last thing used, **no keycap anywhere** on player
  one's page (chips, and the pills' C / P / B too). A key press brings them
  back.
- With two players the shadow box is by the camera in **every** two-player
  picture, joined or split, so a zoomed-out half has softer shadows than one
  player's has at the same zoom.
- `SnowPrompt` is not given to a second child: `Snowballs` is player one's.
- "Same vehicle" is **object identity** of `CameraClaim.vehicle`. The ferris
  wheel's "same car type means the same car" is the wheel's to arrange.
- The seam's camera claim has **no user in the game yet** beyond the tests
  and the console; `overlay()`'s first user is a second child's purse
  (`PlayerHalves`). Watched from the console (below).

## Watched (M4 MacBook Pro, headless Chromium on Metal, seed 5)

Dev server, 1280x720, `/spawn?pos=0,0&seed=5&players=2&p2=keyboard`:

- **Flower**: player two beside a flower 88 m from player one. Her half shows
  "Pick the flower!" with an **E** keycap; player one's half shows no keycap
  (`html[data-input=none]`, her pane `keyboard`). `E`: her store has 1
  flower, player one's 0.
- **Kick**: walked into the ball pit with `W`; chip "Kick balls" **E**; `E`:
  kicks 0 -> 1.
- **Train**: player two put on the line 14 m ahead of the red train at 4 m/s:
  2.69, 1.24, 0, 0, 0, 0 m/s, stopped 2 m short of her; she steps off: 1.54,
  2.75, 3.95, 4 m/s.
- **One picture of both**: player two's chip is over her flower in the
  shared picture; standing 1.3 m apart at zoom 0.42 both names are up, hers
  over player one's.
- **Camera claim** (console): player two claims a camera over the fountain:
  two pictures, hers through it, player one's unchanged. Player one claims
  one on the same `vehicle` with `outside`: one full-screen picture through
  it, pane 1 put away. Both let go: joined again.
- **One player** `/spawn?pos=0,0&seed=5`: keys -> `html[data-input=keyboard]`,
  chip with E; mouse moved -> `none`, chip rebuilt with no keycap.

Built preview, 1280x720, device pixel ratio 2, 5 s standing, load average 3
to 6:

| | draws p50 | triangles p50 | CPU p50 / p99 |
|---|---|---|---|
| one player | 331 | 312,292 | 5.9 / 8.6 ms, 5.9 / 7.3 ms |
| two, one picture | 370 | 319,434 | 6.2 / 7.7 ms |
| two, split (player two 70 m off) | 484 | 535,655 | 8.1 / 9.6 ms |

One player's draws and triangles are what the base's handoffs give (331,
312,291 to 312,293), `#ui-root` has its 31 children and no pane. The base was
not re-measured on this machine today: no slow-down shows against its written
numbers (6.2 to 7.5 ms CPU p50), and nothing finer can be said.

## Checks run

Exit 0 at the last commit: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities` (90
files, 918 tests), `check:cycle-tdz`, `check:hot-path-churn`, `check:labels`.
**`check:soft-bushes` is red on one clause** and was stopped after 25
minutes, part way: "off-centre: 12 of 12 walked right through, 0.60 m off a
straight line at worst (0.5 allowed)"; its other ten clauses up to there
passed. It calls `softBushes.update(DT, player, [])`, three arguments, so the
loop this branch added (over a fourth, absent here) is not reached; it was
**not run on the base** to confirm it is red there too. **Not run**: the full `check`, `check:exits`, `check:hotel`,
`test:procgen`, `check:ball-pit`, `check:solids` (its `train-ignores-*`
proofs patch `lookout()` and `parade` by name: both kept).

New tests, each seen red by breaking its clause (the messages are in each
file's header): `parkPlayers.test.ts` (11), `actionsForEach.test.ts` (7),
and additions to `pointer-views.test.ts`, `together.test.ts`,
`labelsPerView.test.ts`.

## Found on the way, not touched

- A player's name is sized for the follow camera: through a claimed camera
  high over the park it is tiny (seen in the claim test).
- `PlayerSessions.near` and `lookAtOthers` still have no caller.
- `ShopPanel`'s "↑ ↓ choose · Esc close" is plain `<kbd>`, not a `use-key`:
  it shows for a mouse and for a pad.
- With the mouse resting, a keyboard player who bumps it loses every keycap
  until her next key press.

## Still player one's (the list the eight tracks work from)

**Actions and chips**
- Every zone without `everyone`: the castle (doors, lift, shops, grown-up,
  toilets, trampoline, slides), hotel, Reptile House, Library, arcade,
  planetarium, Penguin House, stalls, Rail Race, face paint, keychain shop,
  chip stall, train ("Get off"), Sky Cruiser, ride lifts, balloon, fireworks,
  thrill rides, the axolotl, the entrance, wild pets, tree climbing. Player
  one is offered 85 zones on park 5, a second child 35 (the flowers) and the
  kick.
- `SnowPrompt` and `Snowballs`. `TreeClimbing`.
- `parkClickDeps`'s "press anywhere" cases for a second child: waking from a
  nap, a baby snake's close-up, coming down a tree, off the tortoise, up
  from a story cushion, the telly's remote, steering a parachute.
- `HoverIntent` and the drawn cursors are the mouse's, so player one's.
- The ball pit's secret (`sheKicked`) is credited whoever kicked, to
  whichever store `BallPit` writes (not looked at).
- `ActionChips.hopTakes`, `footIsTheirs`, `pictureStill` (a stall's close
  view) are set for player one's chips only.

**`World.attachPlayer`'s hosts still on `attachPlayer(player)` alone**
(`players/parkHosts.ts` is the list): building, hotel, reptileHouse,
library, arcade, planetarium, penguinHouse (their doors serve both; the
rest of each does not), stalls, facePaintStall, keychainShop, chipStall,
building.shops, train (riding, `platformWait`), coaster and its
`platformWait`, rideLifts, railRace, ferrisWheel, balloon, fireworks,
thrillRides, npcs (chat, giving way, detail), weatherShow, snowballs,
fountain (wading), fountainAxolotl, keebHouse, entrance.

**`World.attachParade`**: everything in it is for player one's line (hotel
beds, banquet, slide, ferris seat, coaster seat, library owl, balloon,
fireworks, arcade and Reptile House close-ups, Penguin House slide,
`weatherShow.attachPets`, `footprints.parade`). A second child's line gets
only `attachVisitorParade`.

**`World.update`** (two players; the views track's `parkAt` rule stands):
the near grass, lamp shadows' centre, statue beams, headlights, castle show
track, weather and footprints' centre follow player one, or the first child
in the park when she is indoors; `lookForHerUpThere(this.her)`;
`softBushes`' rustle sound and flying leaves; `arcadeWildlife` zones by
`arcade.playerIsInside`; `bulbLight.rest` (a room's lamp pictures off while
another child is in the park).

**Tapped walks**: `TapNavigator.byLift` and `rideLifts.walker` (a ride's
lift for a wheelchair user).

**`Game`'s own**: pause and menu keys (`parkControls`), the map, the
Cute-o-dex, selfie (`P`), wardrobe, shirt drawing, pet menu, invites, booth
talk, every camera claim (`cameraOverride`: arrival, door shot, stall,
exhibit, story, claw, every ride), `throughDoor`, `whereInPark`, the router's
claims, `selectionBlocked`, `currentZones`' ferris test, `attractionNear`,
`screenControls` (pause, way out), `RaceHud`, subtitles, `TapBurst`.

**The whole screen** while player one has a ride's camera, a selfie, a
curtain game, a book or the shirt drawing (`whole` in `Game.tick`): none of
them uses `claimCamera` / `overlay` yet.

**Drawing**: which crowd names and bubbles are up (player one's camera);
`FoliageFade` and the buildings' fade; `ParkWater`; one `RevealHold`.

## State

- [x] 1. Actions per player: `Actor`, `everyone`, `zonesFor`,
  `SessionActions`, `Busy`.
- [x] 2. Hints by device, per player, and none for a mouse (one player too).
- [x] 3. `World.players`, `PerPlayer`, `parkHosts.ts`, `parkZones.ts`,
  `walksInPark`, `attachVisitorParade`; bushes for every child.
- [x] 4. Worked examples watched: flower, kick, train.
- [x] 5. The screen seam: `claimCamera`, `overlay`, `takeControls`, `wipe`,
  `wholePicture`. One user (`overlay`); the claim watched from the console.
- [x] 6. Wheel, names, shadows.
- [x] 7. This file.
- [ ] `check:soft-bushes`: one clause red, not shown to be the base's (see
  "Checks run"). Run it on the base before taking it for ours.
