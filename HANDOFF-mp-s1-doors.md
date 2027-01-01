# HANDOFF: two-player, doors for both children (the five smaller buildings)

Branch `mp/s1-doors`, from `origin/mp/s1-seam` (513d16b67). The plan is
`plan2b.json`'s track "mp/s1-doors". The model is the session's own: ask the
session, it is not written here. No pull request: the integrator merges it.

Either child now walks in and out of the arcade, the Penguin House, the
planetarium, the library and the Reptile House on her own, while the other
plays on. The castle and the hotel are the sister track's (`mp/s1-doors-big`),
on the mechanism below.

## The mechanism (for mp/s1-doors-big)

**`src/world/occupancy.ts`** (pure data)

- `interface Visitor { readonly index; readonly player; readonly controls; readonly spaces: SpaceManager; inside: boolean; doorRefused: boolean }`
- `class Occupancy { readonly all: Visitor[]; get first(); add(player, controls, beforeChange?); of(player); get any }`
- **`setFirst(player, controls, beforeChange?)`: not in the plan, and needed.**
  A building's `attachPlayer` must call `setFirst`, not `add`. The checks
  attach a stand-in and later a real child (`check:library` does,
  `check:exits` may): with `add` the second became visitor 1 and
  `check:library` went red (4 failures and a crash). `setFirst` gives visitor
  0 the new body in place and keeps her `inside` and her `SpaceManager`, which
  is what one `player` field did.
- `interface VisitorHost { attachVisitor(player, controls); releaseVisitor(player); readonly servesVisitors: true }`

**`src/world/World.ts`**

- `attachGuest` is now `attachVisitor(player, controls)`: what it did, then
  `attachVisitor?.(…)` on arcade, penguinHouse, planetarium, library,
  reptileHouse, **building and hotel**. Give `Building` and `Hotel` the three
  `VisitorHost` members and World needs no edit.
- `visitorServedIn(space)`: `buildingOf(space)` has `servesVisitors === true`.
- `releaseVisitor(player)`: every host's `releaseVisitor?.(player)`.

**`src/game/session/sessionDoors.ts`** (new)

- `cut(midpoint, ready?, opened?)`: a change of space with no iris. A `ready`
  function is called once, now, and waited on; then midpoint, then opened.
- `doorControlsFor(() => session)`: her `cancelWalk`, `snapCamera`, and `iris`
  = her `session.wipe` when set, else `cut`. No `throughDoor`. It takes a
  getter, not the session (the plan said the session): the controls are
  handed to the park before her session is built, because her line of pets is
  built over the ground the same call gives her.
- `doorWipe(first, whole)`: `first.wipe` or the whole screen's `irisWipe`.

**`PlayerSessions`**: `join(session, park?)` keeps the park
(`SessionPark`: `visitorServedIn`, `releaseVisitor`). `walkOthers` walks each
other child on `covered || session.wiping`, where `covered` is now the
whole-screen iris only (Game passes `this.transitions.wiping`), and puts her
beside player one only from a space no serving building owns. `standBeside`
releases her from her building first. `doorWipe(whole)` is for Game.

**`src/Game.ts`** (4,921 lines before and after): `interiorControls().iris`
and `throughDoor`'s inner wipe go through `this.sessions.doorWipe(this.transitions)`;
the `makeSecondPlayer` literal's `attach` takes `(player, doors)`;
`sessions.join(second, this.world)`; `walkOthers` is handed
`this.transitions.wiping`. With one player every call is the old one.

**Rules a converted building follows** (see `Arcade.ts`, the smallest)

- Every `root.visible = false` on a leave is `= occupancy.any`.
- `playerIsInside` and `isChanging` are player one's; `isInside(player)` is new;
  `leaveNow(then, player?)`.
- A second child found standing in the room without having come through the
  door (put there by `standBeside`) is taken for inside on the next frame:
  each building's update does this for `visitor.index > 0`. **The castle and
  hotel need the same**, or she is left in a room nobody thinks she is in.
- A fall rescue must test `visitor.inside` after the door check: a door with
  no iris has already put her out on the doormat, which can be lower than the
  room's floor (the Penguin House put her straight back in).
- **`scripts/` calls private members by name and is not typechecked.** Kept
  for player one, with their old arguments: `standOutside(facing)` on the
  arcade, Penguin House, planetarium and library, `leaveToOutside()` on the
  Reptile House (`check:undrawn-still`, `check:umbrella-arm`); the Reptile
  House's `spaces` and `inside` (`check:deep-links` waits on
  `spaces.isChanging` in the page; `scripts/physics/movers.mts` sets
  `inside`). Grep `scripts/` for the castle's and hotel's before renaming.

## What is still player one's, building by building

- **Arcade**: the Keeb-Kerb cabinet, the claw machine (its chip, its close-up,
  its prize), the name pill's hiding. The claw machine's round runs whoever is
  in.
- **Penguin House**: everything the hall does with a child: the grip of the
  ice, the ice slide (a second child walks on the ice and does not slide),
  the fish thrown to her, feeding time, footprints, the zoo keeper's words,
  the lamp light. The penguins, snow and stall run while anyone is in.
  While only a second child is in, the hall still reads player one's
  position, out in the park; her grip is put back to 1 each frame, because
  the hall's floor is at the park's own height.
- **Planetarium**: the projector's chip, the walk to a place, the seat and the
  show. The audience runs while anyone is in and keeps clear of player one,
  or of the other child when she is in alone. While player one watches the
  show the lights go down and the audience is not drawn, in the other child's
  picture too.
- **Library**: the owl's welcome and card, the books, the cushions, the secret
  book's chip, the cat's and dragon's chips, story time (its clock counts
  only while player one is in; it ends if she leaves mid-story). The owl
  looks at and shushes player one, or the other child when she is in alone;
  her bubble is sized for player one's camera. The stacks fade for player
  one's camera only and stand solid with only a second child in. The den is
  drawn, lit, and its wall and leaf are out of the way while any child is in
  it; the shelf's guard opens for any child.
- **Reptile House**: the exhibits' chips and camera, the hidden babies, the
  stall, the tortoise ride, the keeper's words. The exhibits react to player
  one, or to the other child when she is in alone.

## Creatures that may not be solid for a lone second child

None found in these five. The penguins' bodies are switched on when the hall
is settled, which is now when the first child of either comes in. The
planetarium's audience switches its bodies by what each is doing, and runs
while anyone is in. The tortoise and the library's children were not checked
by walking into them as player two.

## Expected until other tracks merge

- **Her door is a hard cut** until mp/s1-halves sets `session.wipe`: a lazy
  room's build (131 ms measured for the library) and its first programs land
  on a frame both children see.
- **Player one's door still covers both halves** until then: `first.wipe` is
  null, so her doors use the whole-screen iris, and `walkOthers` stops the
  other child for it.
- **Her half indoors is lit by player one's rig** (the park's light in a room,
  or a dark park when player one is indoors): mp/s1-views. Seen in the look.
- `World.update`'s `arcade.playerIsInside ? arcadeWildlife.update` and the
  library's nap sky are the views track's.
- A second child in the castle or the hotel without player one is still put
  down at player one's side (`visitorServedIn` is false for them).

## Tests

- `test/multiplayer/occupancy.test.ts` (8): add, of, any, first, setFirst,
  each child's own `SpaceManager`.
- `test/multiplayer/twoInARoom.test.ts` (15, about 11 s): the headless park,
  two real `Player`s, all five buildings; `cut`; `doorControlsFor`;
  `walkOthers`. Seen red building by building: the counts are in its header.
- Both are under the `// mp/s1-doors` line in `test/procgenShards.ts`.

## Run, all exit 0

`tsc --noEmit`, `typecheck:test`, `vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities` (71 files, 777 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:tap-spacing`,
`check:library`, `check:reptile-house`, `check:penguin-house`,
`check:undrawn-still`, `check:umbrella-arm`.

Not run: `check`, `check:exits`, `check:hotel`, `test:procgen`,
`check:deep-links` (it reads `reptileHouse.spaces.isChanging`, kept).
Not measured: frame time. With one player each building's loops are one turn.

## Looked at (built preview, headless Chromium, park 5)

`/spawn?pos=53.14,9.2&facing=225&players=2&p2=keyboard&perf=1` puts player
two in line with the arcade's door; ArrowUp walks her in. Seen: she goes in
alone and player one stays in the park; player one goes in and comes out and
her room stays drawn; she walks out by her own door. She also walks into the
library, Penguin House, planetarium and Reptile House alone (spawn at each
doormat plus (0.4, 2.64)). One player through the arcade door and back: as
before, close-up included. No page errors.

## Not mine, found on the way

- `check:seed-coverage` fails on this branch's base:
  `test/collision/downBesideWall.test.ts is in no procgen shard`.
