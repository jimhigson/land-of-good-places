# HANDOFF: two-player, wave 2, track A (a second child on foot)

Branch `mp/w2-sessions`, from `claude/magical-meitner-2l7h1y` at `ca04bd2`.
Part of `HANDOFF-multiplayer.md`: read that first. The model is the
session's own: ask the session, it is not written here. Pushed after every
commit. No pull request: the integrator merges it.

## What is built

`/spawn?pos=0,0&players=2` puts a second child on foot beside the first, in
her own half of the screen, under her own controls. Without `players=2`
nothing is different: one session, made of the game's own members.

- **`src/game/session/PlayerSession.ts`**: one local player. Her controls
  (`input`, also `controls`), `player`, follow `camera`, `profile` (store),
  `wornFlower`, `wornHat`, `wornJetpack`, `wornKeychain`, `parade`,
  `heldBalloons`, `tapNavigator`, `selection` (player one's only, see below),
  `view`, and `frame`, the `FrameContext` her own things are updated with.
  It implements `FramePlayer`. Player one's is built in `Game`'s constructor
  round the `Player` the game makes, and `Game.player`, `camera`, `input`,
  `parade`, `tapNavigator`, `wornHat` and the rest are that session's members
  under their old names. `Game.frameContext` is `sessions.first.frame`.
- **`PlayerSessions.ts`** (`game.sessions`): the list, and what the others
  need at each point of the frame: `readOthers`, `walkOthers`,
  `followOthers`, `updateOthers`, `holdOthersBalloons`. Each is a loop over
  nobody with one player. Also `takesTap`, `journeyTimeScale`, `report`.
- **`deviceSplit.ts`**: `PlayerDevices { keyboard, mouse, gamepad }`, one a
  player, plain data. `GameOptions.players` takes a pair of them: that is
  where the start screen's device page hands its answer. Without it the
  link decides: `playersFromLink(location.search, machineControls())`.
  `&p2=keyboard|pad0|pad1` chooses; with none, player two has the keyboard
  where the machine has a mouse or a controller for player one (then player
  one has the mouse and whichever controller there is and **no keyboard**),
  and controller 1 otherwise (player one: keyboard, mouse, controller 0).
- **`secondPlayer.ts`**: `makeSecondPlayer` (controls on player one's
  `InputDevices`, her own `IsoCamera`, a `Player` on a guest store,
  `World.attachGuest`, a session) and `standBeside`. `defaultGuest()` is who
  she is until she can pick a saved character: a guest profile named
  "Player 2" in a blue shirt, **no save read and none written**.
- **`pointerViews.ts`**: `viewAt` and `viewOf` for `PointerControls`, from
  `GameViews.layout`'s rectangles. Passed only with two players.
- **`GameViews.addPlayer(follow)`**: the second player's `RenderView`.
  `arrange(whole)` now shares the screen whenever there are two views.
- **`FrameContext.players?: readonly FramePlayer[]`** (`index`, `position`,
  `controls`, `space`). Absent with one player. `World.update` keeps it and:
  the park stays drawn while **any** player is in the garden; a second child
  is one of `walkingAbout()` (she pushes the bushes' leaves, ripples the
  water, is known to the statue lights) and of `figures()` (a lamp's
  shadow); she leaves footprints in snow; flowers sway beside her.
- **Time**: `TimeWarp.advance` is asked `sessions.journeyTimeScale()`, which
  is 1 with two players. There is no other journey skip in `Game.tick`.
- **The mouse over the other half**: `canvas.style.cursor = 'not-allowed'`,
  nothing is pointed at, and a click there does nothing. (The drawn cursors
  Jim asked for are not started.)

## The frame, with two

`input.update()` then `sessions.readOthers()`; player one's walk then
`walkOthers` (her own `FrameStrides`, on the game's `dt`); player one's
camera then `followOthers`; `world.update`; the game's systems then
`updateOthers` (her worn things and her line, with her own frame);
`physics.step`; balloons. Drawing is wave 1's `drawViews`, player one's last.

## Still serving player one only (the next track's list)

- **Selection, chips, outline, the interact key**: `Selection`,
  `ActionChips`, `Highlights`, `InteractRouter`, `currentZones()`,
  `PetPrompt`, `SnowPrompt`. `session.selection` is null for player two. An
  `InteractZone`'s `run()` acts on player one, which is why she was not given
  a second `Selection`: her chip would have moved the other child.
- **Everything `World.attachPlayer` hands the player to**: the castle
  (doors, decks, lift, ball pit, trampoline, slide), hotel, Reptile House,
  Library, arcade, planetarium, Penguin House, stalls and their doors, face
  paint, keychain shop, chip stall, shops, train and platform waits, coaster,
  ride lifts, Rail Race, ferris wheel, balloon, fireworks, thrill rides, the
  crowd (`npcs.attachPlayer`: chat, giving way, `crowdLiveAt`, detail),
  weather show, snowballs, flower picking, fountain wading, the axolotl, the
  Keeb house, the cat bus. `World.attachGuest` gives player two the ground,
  the put-down rule and a label, nothing else.
- **`World.update`'s other reads of `playerPosition`**: the light rig and
  `setIndoors`, the sun's shadow box, `garden.update`'s detail, castle show,
  headlights, weather show, icicles, wild pets.
- **Player two's tapped walk**: no `throughDoorway`, `ontoRoof`, `byLift`,
  slide-top tap, tap on a pet or on a thing. Her line has no
  `keepStandSpotsClear`, `lookOutFor` or `World.attachParade` (a guest has no
  pets yet).
- **The HUD**: one `Hud`, `ScreenControls` (the on-screen hop and fly press
  player one's controls), `RaceHud`, subtitles, over the whole canvas. The
  pause button sits in player two's half.
- **`Game`'s own**: pause and menu keys (`parkControls`; with the default
  split player one has no keyboard, so Escape does nothing), the map, the
  Cute-o-dex, selfie, wardrobe, shirt drawing, pet menu, invites, booth talk,
  every camera claim (arrival, door shot, stall, exhibit, story, claw),
  `throughDoor`, `whereInPark`, the save (`SaveSystem` is player one's).
- **Drawing**: labels are resolved for player one's camera (player two's own
  name is never shown, and player one's is placed for her own picture in
  both); `FoliageFade` and the buildings' fade are chosen for player one's
  camera and seen in both; one light rig (player one indoors: player two's
  park is drawn under the indoor rig); the sun's shadow box is round player
  one; `ParkWater`; one `RevealHold`.
- **One picture while** a ride's camera, a selfie, a curtain game, a book or
  the shirt drawing has the screen (`views.arrange`): player two plays on
  unseen.

## Decisions taken, say so if they are wrong

- **A second child left in a room is put down beside player one.** No door
  opens for her, so a link into the hotel with `players=2` would leave her
  in the lobby for good when player one walks out (`walkOthers`).
- **The park is drawn while either child is in it**, so player two's picture
  is never empty when player one goes indoors.
- **A tapped walk does not route round the other child.** She is solid, so
  the walker stops against her until she moves (seen in the browser).
- **Player two's taps are not refused while player one has a panel open.**
- The commits' trailer names the model the session runs, as the harness
  gives it, not the one in the brief.

## Looked at (headless Chromium, Metal, Apple M4 Pro, built preview)

`/spawn?pos=0,0&players=2` at 1280x720 (left and right) and 720x1280 (top
and bottom), and `/spawn?pos=0,0` alone.

- Each picture follows its own child; both bodies are drawn in both.
- Default split: `D` held for 1.2 s walks player two 9.2 m and player one 0; a click
  in the left half walks player one only; the cursor over the right half is
  `not-allowed`. `&p2=pad1` with two stubbed pads: pad 1 walks player two
  only, pad 0 player one only, `W` player one only.
- A finger in the right half walks player two, in the left half player one.
- Player two walked at the hotel's door for four seconds: stopped at it,
  walked away again. Through the castle's front door she walks on 28 m and
  back out: not stuck. What she is standing in there was not established.
- Player one into the hotel: her half is the lobby, player two's the park.
  Player one onto the train: one picture, two again when she gets off.
  Player one walking back out of the hotel was not watched.

## Measured (the same, 5 s standing, device pixel ratio 2)

| | draws | triangles | frame p50 / p99 | main thread p50 |
|---|---|---|---|---|
| 1280x720, one player | 332 | 311,109 | 8.4 / 12.4 ms | 7.2 ms |
| 1280x720, two | 607 (322 + 301) | 511,686 (257,066 + 245,691) | 10.9 / 14.3 ms | 10.4 ms |
| 720x1280, one player | 258 | 278,625 | 8.4 / 11.3 ms | 7.1 ms |
| 720x1280, two | 608 (307 + 305) | 453,227 (225,168 + 222,437) | 11.8 / 15.0 ms | 11.4 ms |

Headless, on a fast Mac: not a phone, and not what a 120 Hz display shows.
One player was not measured against the base commit.

## Tests

`test/multiplayer/playerSessions.test.ts` (the real `Player`, `TapNavigator`,
`Parade` and `InputSystem` on open ground) and `deviceSplit.test.ts`, both
in shard 2. Each was seen red: controls not read (player two moves 0.02 m),
her tap sent to player one, the mouse over the other half left to the game,
the warp asked with two (4 against 1), one player's systems reordered, and
for "solid", `LGP_TEST_GHOST=1`, which takes player two's body out of the
physics (player one comes out 20 m the other side).

## Found on the way, not touched

- `/spawn?pos=0,0` itself warns that the put-down rule moved her 1.00 m.
- Standing just outside the castle's front door, the whole castle is faded
  to a ghost in one player too.
- Port 4938 was another agent's dev server.
