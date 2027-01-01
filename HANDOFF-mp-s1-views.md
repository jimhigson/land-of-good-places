# HANDOFF: two-player, each half draws and lights its own child's space

Branch `mp/s1-views`, from `origin/mp/s1-seam` at `513d16b67`. The brief is the
`mp/s1-views` track of
`/private/tmp/claude-501/s/436451223254/scratchpad/plan2b.json` (and its
`sequencing`). The model is the session's own, chosen by the workflow that
started it: ask the session, it is not written here. No pull request: the
integrator merges.

## Step 0: one player on the base commit (513d16b67), before any change

Headless Chromium on the Mac's GPU (Metal, Apple M4 Pro), built preview,
1280x720 at pixel ratio 2, 5 s standing after a 4 s settle, `?perf=1`.

| | draws p50 | triangles p50 | frame p50 / p99 | main thread p50 / p99 | programs |
|---|---|---|---|---|---|
| `/spawn?pos=0,0`, one player | 331 | 312,293 | 8.4 / 10.6 ms | 7.3 / 10.3 ms | 154 |
| `/hotel` (lobby), one player | 356 | 65,421 | 8.3 / 9.3 ms | 4.2 / 5.1 ms | 155 |
| `/spawn?pos=0,0&players=2&p2=keyboard` | 581 (273 + 250) | 507,294 | 11.6 / 14.9 ms | 11.0 / 14.3 ms | 154 |

The frame interval is capped by the 120 Hz vsync; the main thread's time is
the number to compare.

## What is built

With two players each picture is of its own child's space, lit as that space
is. Watched: player one walks into the hotel, player two stays in the park.
Left half: the lobby, lit as with one player. Right half: the park in
sunlight, shadows round player two, the crowd walking; at 22:30 her lamps and
fairy lights are on. Player one walks back out: two pictures of the park.
With one player nothing here is called.

- **`src/world/occupied.ts`**: `occupiedSpaces(players, playerPosition, out)`,
  `spaceStem(space)`, `stemIn(set, stem)`. `World.isOccupied(space)`,
  `World.stemOccupied(stem)`.
- **`World.update`**: `parkAt` (the park's near grass, lamp shadows, statue
  beams, footprints, headlights, castle show and weather follow the first
  child in the park when player one is in a room; with one player it is
  `context.playerPosition` itself); the crowd and the train live while any
  child is where the crowd lives (`crowdLiveAt` once a player); the arcade's
  wildlife runs for any child in the arcade; `dayNight.update(context,
  anyChildOutdoors)` with two players; flowers rest only if no picture sees
  out (`shutIn.othersSeeOut`).
- **`NpcSystem`**: learns `context.players`. Live for any player, a child of
  the crowd is frozen only where no player is, stepped every frame near any
  player.
- **`src/world/indoors.ts`**: `spaceIsIndoors(space)`, `spaceHasNightSky(space)`.
- **`DayNight`**: `update(context, parkLit = !indoors)`; `useRig(indoors,
  nightSky)` and `restRig()`; `fitShadowsTo(camera, aloft, around =
  shadowCentre)`. The golden (`dayNightGolden.test.ts`, recorded on the class
  before any of it) is byte-equal.
- **`DrawnSpaces`**: `drawOnly(stem | null)` and `leaveOutOfPicture(root,
  out)`, both masks in the getter, never a write.
- **`src/game/views/worldScope.ts`**: the one view scope (`drawOnly`, the
  rig, `BulbLight.useRig(room)`, `snowOnTopsInPicture(room)`), and
  `pictureSpace(host, index)`. `ParkRender` adds it the first time it draws
  more than one picture.
- **`RenderHost.spaceOf(index)`, `positionOf(index)`** (Game's literal; the
  `travelling` list went onto one line, so `Game.ts` is 4,915 lines, was 4,921).
- **`ParkRender`**: `try/finally` round `drawViews` and `warmViews`; the sky's
  ground, the castle show and the far scenery only for a picture of the park;
  a picture lit apart from player one's is drawn through a stand-in scene.
- **`src/core/sceneStandIn.ts`** (step 8, below): `standInFor(scene)`,
  `realScene(scene)`. `BulbLight`, `packFires` and `sunShadowCache` ask
  `realScene` where they compared a scene they were handed.
- **`simLod.ts`**: `npcView.note(camera, picture)`, on screen if any picture
  has her. `noteNpcViewCamera(camera, picture = 0)`.
- **`CastleShow`**: `update(dt, her, pack, others)`: the hall is drawn, and
  `CastleDoors.update(..., others)` opens the doors, for any child in the
  park. `showFor(camera, ofSeveral)` masks per picture instead of writing
  `visible`. (`CastleDoors.ts` was in nobody's list; it has one new argument.)

## Step 8, measured: two pictures with different lights

Unminified build, CPU profile, 5 s, player one in the lobby and player two in
the park, M4 Pro, headless Metal, 1280x720 at ratio 2.

| | getParameters + getProgram + setProgram (self) | per frame | main thread p50 | heap churn |
|---|---|---|---|---|
| both in the park (same lights) | 81 ms over 481 frames | 0.17 ms | 9.9 ms | 80 MB/s |
| hotel and park, one scene | 425 ms over 501 frames | 0.85 ms | 9.7 ms | 136 MB/s |
| hotel and park, through the stand-in | 74 ms over 556 frames | 0.13 ms | 8.6 ms | 92 MB/s |

So it cost about 0.7 ms a frame, over the 0.5 ms line, and the stand-in is
built. After it the re-keying is what two pictures of the park cost, so in
this pair of spaces no material that matters is drawn in both pictures; the
count of shared materials was not taken. One stand-in: with three pictures
lit three ways, two of them would share it. Pinned to three 0.185.1 by
`viewRig.test.ts` (reads three's source).

On the minified build the same scene is 8.0 ms main thread p50 (8.9 before
the stand-in), 408 draws (283 + 131), 231 programs, steady over 8 s.

## One player, after (same links and machine as step 0)

| | draws p50 | triangles p50 | main thread p50 / p99 |
|---|---|---|---|
| `/spawn?pos=0,0` | 331 | 312,292 | 6.3 / 8.7, 9.2 / 11.4, 7.5 / 9.6, 7.1 / 10.3, 7.0 / 10.1 ms (five runs) |
| `/hotel` | 356 | 65,421 | 3.9 / 4.6, 4.6 / 5.7 ms |
| two in the park | 582 (273 + 250) | 506,961 | 8.8 / 11.5, 9.0 / 12.3 ms |

Draws and triangles are the same. The times were taken with the Mac's load
average between 12 and 20 (other agents), and spread more between runs than
they differ from step 0's 7.3 ms: not a measured speed-up or slow-down.

## Read, not built: ItemCull under the mask (step 6's check)

`ItemCull` never reads a registered root's `visible`: `findWholes` files the
*children* of a root with an accessor, by the accessor's `set`, and walks the
scene whatever is hidden; `leaveOut` writes the children's own `visible`.
So under the mask it plans for a space three then skips. Measured both in the
park: picture 0 is 273 draws / 241,536 triangles before and after. A masked
second picture of a *room* cannot be reached until a door opens for player
two. Player two's picture of the park with player one in the hotel is 131
draws / 82,123 triangles; one player alone at that spot at 640x720 is 156 /
92,897 (she has a pet and a name label, and stands half a metre off): close,
not equal, not explained further.

## Known gaps, written down and not fixed

- **Step 11 is not built**: one `RevealHold` still stops both pictures while
  one child's room warms. No door opens for player two on this base, so it
  could not have been watched.
- Both children in the park: the near grass, rain, statue beams and castle
  show track follow player one; player two has none centred on her.
- One child on the castle roof and one on a roofed deck share the castle's
  interior light (`Building` sets it for player one).
- Player two alone in a room while player one is in the park: the room's root
  and its lights are shown by its building for player one only (the doors
  tracks'). The rig and the mask are ready for it; `viewRig.test.ts` covers
  the reachable case (player one in each room, player two in the park).
- The library's and Penguin House's own lamp pictures stay off while another
  child is in the park: `World.update`'s `bulbLight.rest(...)` runs only when
  nobody is in the park. A room's picture then has a room's plain light.
- With player one in a room and another child outdoors, the sky over player
  one's open-topped room follows the clock (with one player it is the sky of
  the moment she walked in).
- The fireworks' dimmed sky is kept per picture only where the sky is
  repainted (a nap or the library in the other picture).
- `warmPasses` warms the suite telly's dissolve (player one's) for any
  picture whose child is in the hotel.

## Not run

- `check:render-budget` opens its own browser, not through `quiet.mjs`: left
  to CI.
- `check:undrawn-still -- --mutate` crashes before it measures
  (`building.banquet` is undefined at `scripts/check-undrawn-still.mts:197`),
  on this base too. That its `crowdLiveAt` patch still reaches `World` and the
  crowd was shown another way: patched on the instance with player one in the
  lobby, 0 of 24 children held and the train moved 18.13 m (unpatched: 24
  held, 0.00 m).

## Checks run, all exit 0 at the last commit

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities` (73 files, 772 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:undrawn-still`,
`check:npc-sim-lod`, `check:crowd-cull`. `check:seed-coverage` fails only on
`test/collision/downBesideWall.test.ts`, which is main's.

## Tests, each seen red with its clause taken out

- `occupied.test.ts` (3): `2 failed | 1 passed`.
- `crowdTwoPlayers.test.ts` (3): `2 failed | 1 passed`. Prints: control 24 of
  24 garden children held, train 0.00 m; with a second child in the park 24 of
  24 walked, train 18.27 m, held only in hotel.breakfast, hotel.corridor,
  library.
- `dayNightGolden.test.ts` (1): 51,660 numbers over 420 steps.
- `viewRig.test.ts` (9) and `drawn-spaces.test.ts` (+1): `7 failed | 7 passed`
  with `parkLit`, the shadow centre, the park's fog, the mask and the other
  pictures' frustums taken out. Prints each room's lights.

## Found on the way, not touched

- `check:undrawn-still -- --mutate` is broken (above).
- The far ground is cut again for every camera that asks: a second picture of
  a room had it cut twice a frame (0.4 ms a frame on another agent's build of
  the base). Stopped for a room's picture here; two pictures of the park far
  apart may still do it.
- `scene.updateMatrixWorld()` runs once a picture in `ParkRender.park` (562 ms
  of 5.4 s with two spaces in the graph).
- Port 4953 was another agent's server.

## Scratch

`/private/tmp/claude-501/s/436451223254/scratchpad/s1views/`: `measure.mjs`,
`hotel2.mjs` (walks player one into the hotel and out, profiles with
`PROFILE=1`), two screenshots, and `dist-prof/` (an unminified build, not
deleted: `rm -rf` is refused here).

## State

- [x] Step 0 measured (above).
- [x] Step 1: `src/world/occupied.ts` (`occupiedSpaces`, `spaceStem`,
  `stemIn`); `World.isOccupied`, `World.stemOccupied`; the garden test in
  `World.update` asks the set with two players and is the old expression
  with one.
- [x] Steps 2 to 10 (above). Step 8 measured and built.
- [ ] Step 11 (a hold per view): not built.
