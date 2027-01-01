# HANDOFF: two-player, doors for both children (the castle and the hotel)

Branch `mp/s1-doors-big`, from `origin/mp/s1-doors` (f52df3619). The plan is
`plan2b.json`'s track "mp/s1-doors-big". The model is the session's own: ask
the session, it is not written here. No pull request: the integrator merges it.

Either child now walks in and out of the castle and the hotel on her own,
while the other plays on, and each building stays drawn while anyone is in
it. Built on the sister track's mechanism (`world/occupancy.ts`,
`World.attachVisitor`, `sessionDoors.ts`; see `HANDOFF-mp-s1-doors.md`).
`World.ts`, `Game.ts` and `main.ts` are not touched (4,921 and 2,501 lines,
as before). `liftRide.ts` needed no change.

## What changed

**`src/world/building/Building.ts`** (the castle; `servesVisitors = true`)

- An `Occupancy`. `player`, `inside`, `floor` and `spaces` are now private
  getters that mean player one's, so every line that is still hers reads as
  it did. `attachPlayer` calls `setFirst`; `attachVisitor`, `releaseVisitor`,
  `isInside(player)` and `leaveNow(then, player?)` are new.
- `checkDoorways`, `changeToInterior`, `refuseDoor`, `enterInterior`,
  `arriveFromTheSlide`, `arriveByAir`, `leaveByAir`, `stepThroughDoor`,
  `leaveInterior` and `exitToGarden` take a `Visitor` (the last four default
  to player one, so `building.spaces.changeTo(() => building.leaveInterior())`
  in `check:undrawn-still` and `check:umbrella-arm` still works).
- `showOnly(floor, visitor = first)` shows the floor she is arriving on and
  every floor another child inside is standing on. With one child that is
  exactly one floor. `exitToGarden` hides the castle only when nobody is in
  it, and then shows only the floors still occupied.
- A second child: front door in and out, in at the top of the slide, down
  onto the roof by air and off it again. Found standing on a floor without
  having come through a door (`standBeside`), she is inside from the next
  frame (`updateDoorsOf`).
- `flyCeiling` is written for every visitor from her own floor. The castle's
  lights are on while any child is under one of its ceilings. The roof's
  clouds, grass and the grown-up are live while any child is on the roof.

**`src/world/hotel/Hotel.ts`, `interior.ts`** (`servesVisitors = true`)

- One `Occupancy`, made by `Hotel` and handed to the interior
  (`HotelShared.occupancy` replaces `HotelShared.spaces`). Same getters for
  player one. `attachVisitor`, `releaseVisitor`, `isInside(player)`,
  `leaveNow(then, player?)`.
- `checkTowerDoor`, `changeIn`, `refuseDoor` (Hotel) and `checkDoorways`,
  `enterLobby`, `stepThroughDoor`, `leaveToPark`, `leaveNow`, `refuseSuite`
  (interior) take a `Visitor`, defaulting to player one.
- A second child: the tower's front door, the lobby's way out, and the door
  between the top corridor and the suite (with the key player one was given).
  Adopted when found standing in a room. Her own net under the world.
- Leaves set `hotelRoot.visible = occupancy.any`. **The window moment's
  midpoint is still a plain `false`**; its two ends are `occupancy.any`.
- The disco lights and sparkle burn in every room a child is in. The tower's
  and the lobby's sliding doors open for either child. Her wardrobe's doors
  open for the child nearest them in the suite, so they cannot shut on the
  other one.

## After the review (1 Jan 2027): her way down from upstairs

The review found a second child trapped on the roof garden (in at the top of
the slide) and on the hall or the roof when player one leaves: the lift's
panel and the slide are player one's, only the mall has a door, and she does
not fly. Both findings were right and are one hole. The answer is a way down,
not keeping her out:

- **A child who is not player one, walking into the lift's doors on the hall
  or the roof, is taken down to the mall** through her own iris, into the
  mall's lift lobby where the lift sets player one down
  (`Building.atTheLiftDoorsUpstairs`, `downInTheLift`, in `checkDoorways`;
  the strip of floor is `LIFT_AT_THE_DOORS` in `layout.ts`). She must be on
  the floor against the doors and asked to walk into them
  (`Player.walkAsked`: keys, stick or a tap's route), so a child put down
  there, or walking across the lobby, is not carried off. From the mall she
  walks out of the front door. Going up is still the panel's, and player
  one's. Player one is never carried by it (`visitor.index > 0`).
- Tests in `twoInTheCastle.test.ts` (12 now). **Seen red** before the fix,
  park 5: `2 failed | 10 passed`, "against the doors, the lift takes her down
  to the mall: expected 'The roof garden' to be 'The mall'" and "the lift took
  her down to the mall: expected 'The great hall' to be 'The mall'".
- Looked at (built preview, port 4957, headless Chromium, park 5,
  `/spawn?pos=34.58,7.3,-36.0&facing=180&seed=5&perf=1&players=2&p2=keyboard`):
  player two climbed in at the slide top to (1211,612) on the roof, walked
  across the front of the lift and along the wall beside it and stayed on the
  roof, walked into the doors and was in the mall at (579.5,604.6), pushed at
  the mall's lift doors and stayed, walked out of the front door to
  (26.6,-36.4) in the park. No page errors.
- Not done: no chip or hint tells her the doors take her down. The hall was
  tested in vitest only. The slide's platform still starts nothing for her.
- **The hotel has the same hole, by a developer's link only**: a second child
  put beside player one on an upper corridor or in a room is left there when
  player one takes the lift, and the hotel's lift is player one's. Not fixed:
  it was not in the findings.

## Still player one's

- **Castle**: the lift's call, boarding, panel and every ride up (a second
  child has only the way down above), the giant slide (a second
  child on its platform rides nothing), the trampoline's bounce, the banquet
  seat and feast, the toilets' privacy roof, the shops' chips, the grown-up's
  "come with me", the kick-balls chip, the door's refusal bubble's place
  (one bubble, over the door, whoever was refused), `restoreOnto` and every
  deep link (`/castle`, `/slide`, `/slide-steps`, `/castle-door`).
- **Hotel**: the lift, check-in and the desk's words, chairs and breakfast,
  the nap, the window moment, the pictures, the telly, both wardrobes' chips
  and the walk into her wardrobe, bathrooms' routine, every deep link. The
  suite's lock is the one key flag, player one's save.
- `playerIsInside`, `playerInRoofedInterior`, `isNapping`, `doorsHere()`,
  `towerDoorBand()`, `showsParkOnTv`, `currentRoom()`: unchanged, player one's.

## Not solid, or not live, for a lone second child

- **Ball pit**: its balls' physics runs for player one's camera only. Looked
  at with player one in the mall: player two walked to the middle of the pit
  and out again. The balls did not move round her. Not a trap.
- **Trampoline**: a floor to her; no bounce.
- **Roof garden's wild pets and the crowd's roof riders**: drawn, bodies are
  player one's. Not walked into as player two.
- **Lift doors** (castle and hotel): drawn only, no collider, so they cannot
  shut her in. In the hotel, and on the castle's mall, a second child at
  them goes nowhere.
- **While player one looks out of a hotel window** the hotel is not drawn
  and its frame does not run, so a second child in a room is unseen and her
  doors wait until the look ends.
- **Her half's lighting indoors is the views track's** (`mp/s1-views`): in
  the look her mall and lobby were lit by the park's light, washed out.

## The walk through the castle door

Without the castle serving her, a second child stopped at the lobby's back
wall at z = -39.78 on park 5, which is inside the door's band
(-40.94 to -38.24), standing on the castle's own doorstep in the park: the
band was only ever asked of player one. Looked at on another build before
this one. On this branch the band takes her: two quarter-second strides from
the doormat and she is on the mall.

## Tests (shard 2, under the `// mp/s1-doors-big` line)

- `test/multiplayer/twoInTheCastle.test.ts` (10). Seen red: `exitToGarden`
  hiding the interior unconditionally, `5 failed | 5 passed`; `travelTo`
  showing one floor as the old `showOnly` did, `2 failed | 8 passed`.
- `test/multiplayer/twoInTheHotel.test.ts` (9). Seen red: `leaveToPark`
  hiding the hotel unconditionally, `3 failed | 6 passed`; the window moment
  leaving the hotel drawn while anyone is in, `2 failed | 7 passed`; disco
  lights for player one's room only, `1 failed | 8 passed`.
- The lift is tested as its portal alone (`Building.travelTo` with the lift
  said to hold her). The whole lift ride with two players was not looked at
  in a browser.

## Run, all exit 0

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities` (73 files, 797 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:tap-spacing`,
`check:undrawn-still`, `check:umbrella-arm`.

Not run: `check`, `check:exits`, `check:hotel`, `test:procgen` (by
instruction), `check:render-budget` (it wants its own server and browser).
Not measured: frame time. With one player every visitor loop is one turn.

`check:castle-floors` exits 1 with one failure, **the same on the base
commit with my file put back**: "by air, the south-east tower: she flew over
it and came down, and is in 'garden' 3.35 m over the castle's roof, not in
'castle.roof'". Not mine; not fixed.

## Looked at (built preview on port 4943, headless Chromium, park 5)

- `/spawn?pos=26.58,-33.5&facing=180&seed=5&perf=1&players=2&p2=keyboard`:
  ArrowUp+ArrowRight walks player two in. Her half is the mall, player one's
  the park. Player one taps the doorway and follows; player two walks out
  alone (ArrowDown+ArrowLeft) and player one's half stays the mall; player
  one walks out and player two's half stays the mall, and she walks on.
- `/spawn?pos=76.5,-46.7&facing=225&seed=5&perf=1&players=2&p2=keyboard`:
  ArrowUp walks player two into the hotel lobby alone; player one follows;
  player two walks out alone.
- One player, keyboard, the same two links without `players=2`: castle in
  and out, hotel in and out, as before. No page errors in any of it.
- Not looked at: the lift with two players, the roof by air, the suite's
  door, the window moment, player one's slide exit.

## Not mine, found on the way

- `check:castle-floors`' south-east tower failure, above.
- `HotelInterior.checkDoorways` makes one closure a frame (`walkedThrough`);
  it always did for player one, and now does for each child inside.
