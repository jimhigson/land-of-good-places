# HANDOFF: two players, touch and controller completeness

Branch `mp/s2-touch`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md` and `HANDOFF-mp-s2-seam.md`; read those
first. The model is the session's own, chosen by the workflow that started
it: ask the session, it is not written here. Pushed after every commit. No
pull request: the integrator merges it.

Jim's words this answers: *"both players should be able to do everything in
their split"*, and from the first request: *"Phone with no controller: ask
to pair one, or share the screen by touch, and then it is always split"*,
*"Only the real pause stops both."*

## The list: every interaction in this area, and where it stands

| # | thing | before | now |
|---|---|---|---|
| 1 | A finger's tap, drag, pinch in a half | the child's whose half it is (w1) | the same, **only if she has the glass** (below) |
| 2 | Hop button, player two | hers, in her pane | the same; not shown for a child with none of the glass; put away under a panel that has her buttons |
| 3 | Hop held + other finger steers (jet pack), player two | **never steered**: `holds` knew player one's button only | steers her (`PlayerHalves.holds`) |
| 4 | Use / second action by finger | her chips are pressed (seam) | watched: player two's chip by finger, no keycap |
| 5 | Pause button | a mouse's only, top right of the whole screen (player two's half when split left and right) | in each child's own top right corner; for a finger too with two players |
| 6 | Player two's pause (Escape, her pad's RB, her button) | did nothing | the park's one pause, either child carries on (`pauseForAll.ts`) |
| 7 | Way out of a ride (the ✕) | player one's, whole screen's corner | player one's in her own corner; player two has her own, shown while her camera claim has a `vehicle` |
| 8 | Touch only, a half each | always split (s1-together) | the same rule, now `touchAlone`; `&p2=touch` link |
| 9 | Phone with one controller | a finger on the pad child's half walked the pad child | nobody's; she has no buttons on the glass |
| 10 | Controller goes away in play | nothing: her character just stopped | park stops, card says whose, hers again when it wakes |
| 11 | Two controllers back with each other's numbers | each child would drive the other | each goes to the child who had it |
| 12 | Controller hint on a phone ("Controller connected") | in each child's own pane (s1-halves) | unchanged, watched |
| 13 | Tap marker in her colour, in her half only | done (s1-halves) | unchanged, watched at 844x390 |
| 14 | Hints by device for a touch child | none (seam) | unchanged, watched |

## What is here

- **`game/session/deviceSplit.ts`**: `PlayerDevices.touch?: boolean`
  (absent: hers, as ever), `fingersAreHers(devices)`, `touchAlone(devices)`,
  `SecondPlayerAsks` gains `'touch'` (`&players=2&p2=touch`: a half of the
  glass each, player one keeps the desk). `playersFromSetup` carries the
  start screen's `touch` share; `splitForTwo` gives the keyboard or pad
  child `touch: false`.
- **`game/session/pointerViews.ts`**: `new PointerViews(canvas, views,
  touches?)`, `fingerAt(x, y)` (null over the half of a child without the
  glass), `options` (what `PointerControls` is given).
  **`PointerControlsOptions.fingerAt?`**: asked for each finger as it comes
  down; the mouse and the wheel still ask `viewAt` / `viewOf`.
- **`PlayerSessions.fingersOf(index)`**.
- **`ui/ScreenControls.ts`**: `fingers` (false: no buttons on the glass for
  her), `fingersPause` (a finger gets a pause button: set for both children
  by `PlayerHalves`, never with one player), `pausable` (what `setPause`
  was last told).
- **`game/hud/PlayerHalves.ts`**: a second child's `ScreenControls` now has
  her own pause and ✕ in her pane; `holds(target)` (any child's hop
  button); her pause press; `--own-corner-right/top/colour` on `#ui-root`
  put player one's pause and ✕ in her own corner (style.css reads them with
  0 as the default, so one player is as before). In one picture of both,
  beside a child with no buttons on the screen, her corner is the screen's.
- **`game/session/pauseForAll.ts`**: `mayPause(session, parkPausable)`.
- **`core/input`**: `GamepadSource.rebind(index)` (`which` is now a
  getter), `InputSystem.padSeat`, `InputSystem.givePad(index)`.
- **`game/session/padWatch.ts`**: `PadWatch`, the rule with no browser in
  it (its header has it in full). **`game/session/padsInPlay.ts`**:
  `PadsInPlay`, the pause and the card. **`ui/PadLostCard.ts`**,
  **`ui/padLost.css`**.
- `Together.alwaysSplit` is `touchAlone(hers)`.

`Game.ts`: three lines changed in place, none added (4,894 lines): the
`PointerViews` constructor's third argument, `...(pointerViews?.options ??
{})`, and `holds: (target) => this.halves?.holds(target) ?? ...`.
`World.ts` and `main.ts`: untouched.

## Decisions taken, say so if they are wrong

- **The glass is one child's or shared in halves, never both.** Beside a
  keyboard or pad child, a finger on her half does nothing (as the mouse
  there does nothing). Before, it walked her.
- **A second child may pause only where player one could** (`ScreenControls
  .pausable`, which `Game.updateHud` sets): several of player one's panels
  hold the park still through the same pause, and her press must not start
  the park under them. So while player one is on a ride or has a panel up,
  player two's Escape does nothing.
- **With two players a finger gets a pause button** in each child's corner.
  One player by touch has none, as before.
- **A controller asleep stops the park only if it was what she was playing
  with** (`lastDevice === 'gamepad'`): one lying on the sofa while she uses
  the mouse stops nothing. It is still found again when it wakes.
- **Carrying on without it** is the card's button, either child's pause, or
  (after 0.6 s) anybody's hop or pause. A pad-only child then stands still
  until hers wakes; the other child is not kept waiting.
- **Which controller is whose when two come back**: the one she had, at its
  old number, by the name the browser gives it (`Gamepad.id`); else a spare
  one that presses a button, never one another waiting child had by name.
  Two of the same make cannot be told apart and come back by number.
- **Player two's ✕ shows while her camera claim has a `vehicle`.** It
  presses her `cancel`. A ride that claims with a vehicle must end on
  `by.controls.justPressed('cancel')`; none does yet (the rides are other
  tracks').
- Player one's pause and ✕ stay children of `#ui-root` (the ✕ has to be
  over a curtain game's layer), moved by custom properties, not into her
  pane.

## Watched (M4 MacBook Pro, headless Chromium on Metal, dev server, seed 5)

Scripts in `/private/tmp/claude-501/s/436451223254/scratchpad/s2touch/`.

- **A half each** (`touch.mjs`, `/spawn?pos=0,0&seed=5&players=2&p2=touch`,
  touch emulation) at **390x844** and **844x390**: always split; a tap in
  each half walks that child and only her, each with a marker of her own
  colour in her own half; each hop button hops its own child (y 0.74 ->
  1.68, the other still); player two's pause button stops the park, player
  one's carries it on. No page errors.
- **Hop held, second finger on her park** (`steer.mjs`, two CDP touch
  points): player two `steerPoint` set and `jump` held; player one neither.
- **Her chip by finger** (`chip.mjs`, 844x390): "Pick the flower!", no
  keycap; tapped: her store 1 flower, player one's 0.
- **Phone with one controller** (`phonepad.mjs`, 390x844, a stub pad):
  one picture while close, player one's pause in the screen's corner; pad
  child walks off, screen splits; a finger on her half moves nobody; a
  finger on player one's half walks player one; pad RB pauses and carries
  on; pad child's pane says `gamepad`.
- **Controller away** (`pad.mjs`, 1280x720, two stub pads, `&p2=pad1`):
  unplug player two's: paused, card "Player 2's controller has gone to
  sleep"; back: running, card gone. Both away and back with each other's
  numbers: card stays until each presses a button, then seats `[1, 0]`.
  "Play without it": running, no card.
- **Desktop** (`desk.mjs`, 1280x720): `&p2=keyboard`: Escape (player
  two's) pauses and carries on; the mouse's pause button does too. One
  player: no pane, no card, pause button at the window's corner as before.

Layout on a phone-sized half, every HUD element the branch has: player
one's row (dex, map, photo), her pause, her chips, her hop; player two's
pause, hop, find-arrow, name. Nothing overlaps at 390x422 or 422x390. The
red "DEV" mark lies over player two's hop button on a dev server only.

## Checks run

Exit 0 at the last commit: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities`
(92 files, 940 tests), `check:cycle-tdz`, `check:hot-path-churn`. Not run:
the full `check`, `check:exits`, `check:hotel`, `test:procgen`, and
`check:walking` / `check:look-around` (browser checks of the pointer; they
build `PointerControls` with no views, which is unchanged).

New tests, each seen red by breaking its clause (messages in each file's
header): `test/multiplayer/touchHalves.test.ts` (9),
`test/multiplayer/padsInPlay.test.ts` (13). `deviceSplit.test.ts` expects
the new `touch` field. Both new files are in shard 2.

## After the review by playing (1 Jan 2027, evening)

Two findings, both seen again first, both fixed:

1. **The controller card over a running park.** Park paused, then a pad
   goes (card up), then the pause is taken off: the card stayed up and
   player one walked under it. `PadsInPlay.update` put the card away on an
   unpause only when the card itself had stopped the park. Now any unpause
   with the card up puts it away (and plays on without that pad until it
   wakes). Test: `padsInPlay.test.ts`, "a park that was already stopped,
   then carried on by a child's pause…", red before ("expected false to be
   true"). Watched: Escape, unplug, Escape: card gone, park running; pad
   back drives player two.
2. **The stall keeper's talk over player two's hop button.** The talk's
   layer (every press on it is "next") was the whole screen's. It now keeps
   to player one's own part of the screen while each has a picture:
   `game/hud/ownPart.ts` (`ownInsets`, `setOwnPart`), set by
   `PlayerHalves.place` as `--own-part-top/right/bottom/left` on
   `#ui-root`, read by `.keeper-talk` in style.css. Unset with one player
   and zero in one joined picture, so nothing moves there. Test:
   `test/multiplayer/ownPart.test.ts` (shard 2), red both ways. Watched at
   844x390 and 390x844 with `/ferris?seed=5&players=2&p2=touch`: layer is
   [0,0,422,390]; player two's hop button is under her own finger.

This worktree could not check out `mp/s2-touch` by name (the first
engineer's worktree holds it): the work was done on a local
`mp/s2-touch-fix` and pushed to `origin/mp/s2-touch`.

## Found on the way, not touched

- One player, mouse: after a key press the pause button is put away until
  the mouse is used again, so the first click after Escape is a walk.
- Two players in one picture: player one's hop button is in the middle of
  the foot of the screen (her half of the joined picture), by s1-halves'
  design.
- A link gives player one the keyboard on a phone, so her hints say
  `keyboard` there; the start screen does not.

## Still player one's (this area, precisely)

- **The hop button's other faces for player two**: the parachute ("jump
  out!" up in the balloon) and `BalloonRide.jumpButtonOnScreen` are set
  for player one's button only. The jet pack face is hers already.
- **`ActionChips.hopTakes`, `footIsTheirs`, `pictureStill`** and the page's
  `--foot-taken` (words at the foot stand over the hop button): player
  one's chips and button only.
- **The look hint** ("Click, then move the mouse to look around!") is the
  mouse's, so player one's.
- **Player two's ✕ ends nothing yet**: no ride claims a camera for her. It
  shows only for a claim with a `vehicle`, and presses her `cancel`.
- **Player two cannot pause while player one is on a ride, in a panel or a
  curtain game** (see the decision above). Nor can player one there.
- **While one picture has the whole screen** (player one's ride, selfie,
  book), every finger is player one's: there is one view.
- **The map, the Cute-o-dex and the photo buttons** are in player one's
  row only: a touch child who is player two has no button for them (they
  are `Game`'s own, another track's).
- **The start screen, the slot picker and the creator** hear only the
  newest controller (w3's open item); not looked at here.
- **A real phone**: everything above is Chromium's touch emulation on the
  Mac. No real device, no real Bluetooth pad going to sleep (the stub pad
  says `gamepaddisconnected` at once; a real one may only stop answering).
- **Two pads of the same make** that swap numbers cannot be told apart.
- **The Space Ferris Wheel's booth is player one's** (a ride, another
  track's): only her walk up starts the talk; the cars' card
  (`.picture-choice`) is still laid out on the whole screen; and the talk
  hears "next" and "never mind" from `screens`, which is not yet one
  child's. What changed here is only that the talk's own layer no longer
  lies over the other child's half.
