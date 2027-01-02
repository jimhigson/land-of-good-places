# HANDOFF: two players, pause, controllers and the screens before the park

Branch `mp/s3-pause`, from `origin/claude/magical-meitner-2l7h1y` at
`3e15a1549`. 2 Jan 2027. Part of `HANDOFF-multiplayer.md`; the list this
comes from is "Still player one's" in `HANDOFF-mp-s2-join.md`. The model is
the session's own, chosen by the workflow that started it: ask the session.
Pushed after every commit. No pull request: the Overseer merges it.

`Game.ts`, `World.ts` and `main.ts` are untouched (not one line).

## Every item of this part, most-played first

1. [x] **Either child can pause wherever she is**, also while player one is
   on a ride, in a panel or in a curtain game.
2. [x] **One press never does two things.** Every device has a pause that is
   not also "leave".
3. [x] **The pause card says who paused and how each child carries on**, in
   her own device's words.
4. [x] **A pause in each child's own corner**, whatever she plays with.
5. [x] **The start screen, slot picker and creator hear every controller.**
6. [x] **Two pads that come back with swapped numbers keep their children.**
7. [x] **A pad-only child whose pad is gone for good** can be given the
   keyboard or her half of the glass from the pause card.
8. [x] **While one picture has the whole screen**, a finger belongs to the
   side it lands on.
9. [x] **Map, Cute-o-dex and photo buttons** in a touch-only player two's
   row: already there from the join (the menus' row); watched here at
   844x390 by touch, each opened by her own tap.
10. [x] **`hopTakes`, `footIsTheirs`, `pictureStill`, `--foot-taken`** for
    player two, and her hop button's parachute face.

## What was built

### The pause (items 1 to 4)

- **`game/menus/pausePresses.ts`, `PausePresses`** (two players only): each
  child's own pause, heard straight after every child's controls are read
  and before anything else hears them (`PlayerSessions.afterRead`, set by
  `PlayerMenus`). **O** on the keyboard, **RB** on a pad, and the button in
  her corner. With two players RB is a pause and nothing else (`InputSystem
  .takePress('menu')`): B is the pad's way out of things. Escape is still
  the way out of things and pauses where there is nothing to leave, where
  it always was (`Game.parkControls`, `ChildMenus.parkKeys`).
- **While a pause button holds the park every press of every child is
  swallowed there**, and Escape or her own pause carries on. So Escape
  cannot also leave her wardrobe, a ride or a game.
- **`realPause.press(index)` / `pressable`**: the button's rule. Nothing
  over a park that something else holds still (`holder < 0`).
- **The real pause no longer shuts a child's map** (`ParkMap
  .staysThroughPause`, true only with two players).
- **Player one's book leaves a key alone while the park is stopped**
  (`CuteODex.onKeyDown`, half mode only): her Escape carried on *and* shut
  her book through the book's own window listener.
- **`game/menus/PauseCard.ts`**: now a layer over the whole page (on
  `document.body`, over a map beside the game too), so nothing under it is
  pressed; `PlayerMenus.holds` tells the park's own taps to leave it alone.
  A line for each child in her colour: "press Esc", "press RB", "click to
  carry on", "tap to carry on" (`carryOnBy`), and her own round button for a
  child with a mouse or the glass.
- **The button in her corner** (`ScreenControls.pauseForAll`,
  `namePauseKeys`, `PlayerHalves.givePause`): up for every child whatever
  she plays with, with her own key on it (O, RB; none for a mouse or a
  finger). Hidden while the park is stopped: the card has the ways to carry
  on. Player one's is in her own side's corner in one picture of both too.
  Her way off a ride (`.leave-x`) moves left of it (`playerPane.css`).
- `mayPause` no longer asks whether player one could pause: player two's
  Escape on foot pauses while player one rides.

### Controllers (5 to 7)

- **`GamepadSource` `'any'`**: every controller as one (buttons add up, the
  stick pushed furthest is heard). `screenLoop.ts` uses it, so the start
  screen, the slot picker and the creator hear them all. `DeviceScreen`'s
  own reading of "the other pads" is gone (it would have heard them twice).
- **`padWatch.ts`**: while two children wait for a controller of the same
  name, neither is handed back by number. The card names one child
  (`PadsInPlay`, unchanged) and the controller pressed next is hers, then
  the same for the other.
- **`game/session/otherDevice.ts`**: `stranded`, `offersFor`, `giveDevice`.
  A child whose only device is a controller that is away gets a line on the
  pause card ("your controller is asleep. Wake it up, or play with:") and a
  button for the keyboard and for the screen. The keyboard is never taken
  from a child who has only that. A keyboard nobody has is given by any key
  pressed on it while the card is up. `InputSystem.setKeyboard`,
  `PlayerSession.devices` (no longer readonly: ask it afresh).

### Touch and the foot of her half (8 to 10)

- **`GameViews.sideAt`, `PointerViews.fingerAt`**: with one view and two
  players, a finger on another child's side is hers, placed in the one
  picture. If she is not in that picture (`session.unseen`) it walks nobody
  and is not player one's press (`PlayerSessions.takesTap`, `PlayerSession
  .walk`).
- **`PlayerHalves.update`**: her chips' `footIsTheirs` and `pictureStill`
  from the stall she is looking into herself (`stallViewOf(world, by)`),
  `hopTakes` from her own hop button, `--foot-taken` on her own pane. Her
  hop button is her parachute up in the balloon and stays up then
  (`BalloonRide.mayJump`, `riderButtonOnScreen`: two small additions to a
  file of the rides' part).

## Decisions taken, say so if they are wrong

- **The keyboard's pause is O.** Escape could not be it without changing
  what every "Esc" hint in the game means. O was bound to nothing.
- **RB no longer leaves anything with two players.** B does.
- **The pause button is top right of her own part**, where it was for a
  mouse, not in the row of buttons top left: that row is put away on rides.
- **While the park is stopped the corner buttons are hidden** and the card
  is the one place to carry on.
- **Two of the same make**: the card's named child is asked to press. If
  the other child presses first, they have each other's, and nothing swaps
  them back but doing it again.

## Played (M4 MacBook Pro, headless Chromium on Metal, dev server 4951, seed 5)

Scripts and logs: `/private/tmp/claude-501/s/436451223254/scratchpad/s3pause/`.
No page error in any run.

| thing | what was seen |
|---|---|
| P2 Escape with P1's map open (`a2`) | before: map shut and paused. After: paused, map stays; W walks nobody; Escape carries on |
| P2 O, P1's button, on foot (`a2`) | each stops the park, the card names her; O or the card's button carries on |
| P1 on the Skyride (`a3`) | P2's O pauses, her Escape carries on; P1's corner button pauses, her card button carries on; P1 still riding; P2's Escape on foot pauses while P1 rides |
| Both in curtain games (`a4`) | P2's O pauses inside the dodgems, her Escape carries on and she is still in it; the next Escape leaves it. P1's button in the water fight the same |
| Wardrobes (`a5`) | P2's O while P1 dresses; P1's click on "All done" under the card does nothing; P2 in her wardrobe, P1 pauses, P2's Escape carries on and she is still in it; next Escape leaves |
| Two pads, `p2=pad1` (`p1`) | P2's RB pauses; B does nothing while stopped; P1's RB carries on. P2's pad unplugged, "Play without it", P1 pauses: the card offers the keyboard; given; P2 walks by keys, P1 by mouse; her pad back is still hers |
| P1 with the keyboard, her book open (`d1`) | O pauses, Escape carries on and the book stays, next Escape shuts it |
| Touch, 844x390, `p2=touch` (`t1`) | a pause in each corner, each child's own tap; the card has a button each; P2's map, book and photo by her own buttons |
| P2 at the chips stall by touch, 390x844 (`f1`) | `footIsTheirs` true for her, `--foot-taken` on her pane |
| Start screen, two stub pads, built preview (`s1`) | the older pad's A goes from the start screen to the creator; the newer one moves and presses too |
| **One player** (`o1`) | no layer, no pane, O does nothing, M then Escape shuts the map, Escape pauses and carries on, walks |

Kept pictures:
`/private/tmp/claude-501/s/436451223254/scratchpad/s3pause/a4-paused.png`,
`/private/tmp/claude-501/s/436451223254/scratchpad/s3pause/p1-offer.png`,
`/private/tmp/claude-501/s/436451223254/scratchpad/s3pause/t1-paused-844.png`.

**Frame cost**, built preview, 1280x720 at pixel ratio 2, standing at
`/spawn?pos=0,0&seed=5`: one player 7.0 to 8.0 ms CPU p50, two in one
picture 6.6 to 7.7 ms. **The Mac's load average was 7 to 10 while this was
measured** (other engineers' builds), so these do not compare with the
join's 5.3 to 5.7 ms and say nothing either way. With one player this
branch adds per frame: one null test in `readOthers`, one in
`ScreenControls.setPause`, and `GamepadSource.read` calling one method.

## Checks run, exit 0 at the last commit

`pnpm exec tsc --noEmit`, `pnpm run typecheck:test`, `pnpm exec vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities`
(113 files, 1,087 tests), `pnpm run check:cycle-tdz`, `pnpm run
check:hot-path-churn`, `pnpm run build` (the three park files restored,
`dist` removed). **Not run**: the full `check`, `check:exits`,
`check:hotel`, `test:procgen`, `check:labels`, `check:update-adoption`.

New tests, in shard 2 under this branch's name, each seen red once by
breaking its clause: `test/multiplayer/pausePresses.test.ts`,
`test/input/every-pad.test.ts`, `test/multiplayer/otherDevice.test.ts`,
`test/multiplayer/fingerSides.test.ts`; and two cases in
`test/multiplayer/padsInPlay.test.ts` (the old "come back by number" case
is replaced: that was the fault).

## Still player one's (this part, precisely)

- **A park held still by something that is not a pause button** cannot be
  paused or carried on by either child's pause: player one's book reader
  and T-shirt drawing where they still stop the park, the "what's new"
  card, a controller gone to sleep. Each has its own way on.
- **Keeb-Kerb's cabinet**: player one's RB there is the game's own pause
  (`ownsPadStartAndBack`), not the park's. Not played with two.
- **Nothing tells a keyboard child about O but the button in her corner.**
  While one picture has the whole screen her pane is away and so is that
  button; O and RB still work. A touch-only player two then has only player
  one's button on the screen (it stops the park for both, and names player
  one).
- **The corner button may lie over a corner that was not looked at**: a
  shop's list, the lift panels, the face paint picker, the feeding and the
  star show. Looked at: the park, the Skyride, curtain games, both
  wardrobes, player one's book, both maps.
- **The offers on the pause card are pressed by a mouse or a finger**, so a
  stranded child needs the other child to pause and press for her. "Play
  without it" on the controller card does not itself offer anything.
- **A child given the keyboard or the glass later**: a curtain game host
  made before keeps what it was told (`booths.ts`), and `Together
  .alwaysSplit` is not asked again.
- **Two of the same make that the wrong child wakes first** are swapped,
  with no button to swap them back.
- **A finger on a picture its child is not in** (player one's ride with the
  whole screen) does nothing at all for her.
- **Player two's parachute button** was typechecked, not watched: the
  balloon was not flown here.
- **Player one's own Escape** is as it was: the way out of a ride or a
  game, a pause only where there is nothing to leave.
- **No real phone and no real Bluetooth pad.** Everything is Chromium's
  touch emulation and a stub `navigator.getGamepads`.

## Found, not touched

- With player two's map open in a landscape phone's half (844x390), her hop
  button is under the map.
- `StallView`'s `hurry` listens to any key on the window, whoever's it is.
