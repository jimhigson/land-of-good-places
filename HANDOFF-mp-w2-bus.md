# HANDOFF: two-player, the cat bus arrival for two

Branch `mp/w2-bus`, from `claude/magical-meitner-2l7h1y` at `1d506a0`. Part of
`HANDOFF-multiplayer.md` and `HANDOFF-mp-w2-sessions.md`: read those first.
The model is the session's own: ask the session, it is not written here.
Pushed after every commit. No pull request: the integrator merges it.

Jim, 1 Jan 2027: *"on getting off the bus, player 2 is currently stuck outside
the park, but since they are close together this disembark animation should
show once for both players, then start in non-split mode"*. Earlier: if either
character is new, both ride in together.

## The fault

`makeSecondPlayer` put the second child down at player one's side. With the
bus bringing player one in, her side is the kerb outside the wall, and nothing
ever moved the second child from it.

## What is built

- **The ride in (the film, `BusJourney`)**: `new BusJourney(rider, second?)`.
  With two players the second child sits in the seat across the gangway from
  player one's (`CatBusHandle.companionSeat`), where a child of the crowd sat.
  The other children are who they always were (the seat's look is still
  rolled). One film, its words and its button once. `main.ts` asks
  `playersChosen()` (new, in `deviceSplit.ts`: the one answer to "who is
  playing on this page", which `Game` now asks too) and `guestLook()`.
- **`src/game/session/guestLook.ts`** (new, light): `dressGuest(store)` and
  `guestLook()`. The guest's shirt and name moved here out of
  `secondPlayer.ts`, because the film is drawn before `Player` may be loaded.
  **When player two has a character of her own (`mp/w3-select`), `main.ts`'s
  `rider(guestLook())` is the line to change.**
- **The arrival (`ArrivalSequence`)**:
  - `forTwo()` before `attachPlayer` (from `Game`), `attachSecond(player)`
    (from `World.attachGuest`). The second child rides in the companion seat,
    held by `fullBusHolder`.
  - She takes the first of the children's turns through the door
    (`KID_DELAYS[0]`, 1.6 s after the doors begin), at player one's pace along
    her own way off (`wayOffBus` from her seat), and every child takes the
    turn after (`scheduleKids`). There was already a turn more than there are
    children, and the bus already waits it out, so the timeline is unchanged:
    `ARRIVAL_CONTROL_AT`, `ARRIVAL_DURATION`, the camera's shot and the bus's
    departure are what they were.
  - Her way in is her own curve through the middle of the gate to a spot
    `ARRIVAL_SECOND_APART` (1.6 m) from player one's, asked of the finished
    park at her own radius (`secondWayIn`): the -x side, then the +x side,
    and if neither is clear, player one's own way in stopped 1.6 m short.
  - Both are handed their controls in the same `handOver()`. Her spot is
    moved by however far the put-down rule moved player one's (on seed 5 a
    lamp stands on it).
  - Letting either go (`Player.letGo`, which is what `check:exits` asks) ends
    the arrival for both, each on her spot inside the gate.
  - `holdsPlayers`: true until the hand-over. `secondStandsAt`.
- **The screen**: while `arrival.holdsPlayers` with two players,
  `views.arrange(true)`: one picture, through player one's camera, with the
  arrival's own shot. At the hand-over `Game.tick` calls
  `sessions.lookAtOthers()` and **`views.afterArrival(mode, close)`**.
- **The one switch: `AfterArrival = 'split' | 'together'`** in
  `game/views/GameViews.ts`. `AFTER_ARRIVAL = 'split'` is the default;
  `GameOptions.afterArrival` and a developer's `?afterArrival=together`
  override it. `'together'` is the least thing that works: one picture through
  player one's camera while the two are within `TOGETHER_WITHIN` (7 m) over
  the ground, then split for good. It does not frame both children, and it
  does not join again. **Jim is being asked which he wants.**
- **No bus** (`besideSpot.ts`, new; `standBeside` uses it): the second child
  is put down at player one's right as her camera sees it, and where that is
  over the edge of the space she is in, at her left, in front, then behind.
  The put-down rule does not know the park's edge (it asks only for floor
  and room), so by the wall she could be put down outside it: 127 of 2480
  put-downs asked round the edge in the test.
- **`?perf=1`**: `context().arrival` (`elapsed`, `holdsPlayers`, `finished`)
  and `players[i].riding`.

## Pets

Two riding in means every seat is somebody's, so both children's pets ride in
their backpacks (`CompanionRide`'s `'in her backpack'`) and come out behind
them at the gate. With one player her companion still has the seat beside her.
The other choice (the second child in a crowd child's seat, player one's pet
in its seat) needs the crowd told to send one child fewer before the crowd is
built: not done.

## Decisions taken, say so if they are wrong

- The second child sits across the gangway, not behind.
- The arrival's only "skip" is being let go. The film's button is the skip a
  child can press; the arrival then plays whole, as with one player.
- The arrival camera is player one's. Player two moving her stick does not
  release it (`manualMoveActive` is asked of player one's controls).
- Player two's own "has arrived" flag is not written (`markArrived` is player
  one's save). She has no save yet.
- `secondStandsAt` is on the -x side of player one first: the stop is on her
  +x side.

## Not done

- The second child's name is not over her head in the arrival (labels are
  resolved for player one only: see the sessions handoff).
- The other children's push-apart does not know of the second child: they
  leave the door after her and fan out, and nothing was seen to overlap.
- `/arrive?at=<beat>` with two players was looked at only at `park`.
- `check:cat-bus`, `check:exits`, `check:arrival-camera`, `check:swept-bus`
  and `test:procgen` were not run here. The bus's path, the timeline and one
  player's hand-over are unchanged; the children's turns are computed by
  `scheduleKids` now and come out the same with one player.

## Looked at (headless Chromium, Metal, Apple M4 Pro, built preview, 1280x720)

Start screen -> Two players -> Go -> creator -> the film -> the arrival, on a
fresh profile, read off `?perf=1`'s `context()`:

- The film sat through (47 s), its button clicked as soon as offered, pressed
  12 s later, and pressed with Enter on the keyboard (player two's device):
  the same arrival after each. One picture throughout, both `riding`.
- The arrival: the second child is in the bus behind player one at the door
  (4.6 s), steps down behind her (6.7 s), is through the gate behind her, and
  at 9.7 s they are side by side. Handed over at 10.8 s as sampled: two
  pictures, neither riding, player one at (-2.34, 75.27), player two at
  (-3.94, 75.28), 1.6 m apart, both inside the gate.
- Then `S` held 1.2 s walks player two 3.5 to 5.8 m and player one 0; a click
  in the left half walks player one 4.2 m.
- `/arrive?at=park&players=2` and `/arrive?at=stepping-down&players=2`: the
  same two spots at the end.
- `&afterArrival=together`: one picture at the hand-over, two once player two
  has walked off.
- No bus: `/spawn?pos=102,0&players=2` and `pos=101.5,3` (by the wall): player
  two inside, on the park side. A returning save with two players: player two
  beside player one where she was saved.
- One player, this build against the base commit, `/arrive?at=rolling-in`: her
  path sampled every 80 ms is the same curve (never more than 0.28 m from the
  base's samples, which are 0.24 m apart) and ends on the same spot; the frame
  5 s in is the same picture.

## Tests

`test/multiplayer/busArrival.test.ts`, in shard 2: the real `ArrivalSequence`
and two real `Player`s on the park's own ground round the gate.

- Sat through: both held, then through the gate one after the other (7.92 s
  and 8.77 s), never nearer than 1.37 m on the way in, handed over at 10.07 s,
  1.60 m apart, both inside the park.
- Let go at nine moments, by either: both inside, apart, not put back.
- One player: the same spot, the same moment, no second child.
- No bus: round the park's edge, eight camera bearings each: always inside.

Seen red: the second child not given back at the hand-over ("player two has
her controls: expected true to be false", sat through and let go at 0 s); her
getting up with player one and stopping 0.2 m from her ("never walks into
player one: 0.19 m"; "not standing on each other: 1.12 m"); always at her
right ("beside (102.0, 0.0), camera turn 0").

## Found on the way, not touched

- On seed 5 something stands on `ENTRANCE_PLAYER` (a lamp is drawn there):
  one player is moved 0.75 m by the put-down rule at the end of her arrival,
  and `/spawn?pos=-1.6,75.1` says so in the console.
- `ArrivalSequence`'s comments say eleven children ride in; `ARRIVAL_KID_COUNT`
  is ten.
