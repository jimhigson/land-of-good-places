# HANDOFF: local two-player, split screen

Branch `claude/magical-meitner-2l7h1y`. Started 1 Jan 2027. The model is the
session's own: ask the session, it is not written here.

## What Jim asked for (1 Jan 2027)

Local two-player by split screen, with the door left open for network play
later (interfaces a remote server could implement; local and remote need not
share code paths; never at the cost of performance).

- The screen splits on its larger axis. Each half has an arrow at its edge
  towards the other player. Indoors the arrow points at the door of the
  building she is in.
- Time manipulation is off in two-player.
- Fireworks start only when both are ready to watch, then full screen.
- Both in the same vehicle: full screen, outside view of both. Ferris wheel:
  the same car type means the same car, and no first person.
- A player opening the map splits her own half again on the other axis.
- Mouse is always player one. The keyboard can be player two.
- A one-player / two-player start screen before character select, then
  device assignment (keyboard, mouse, controller). Character select has two
  markers; a new character's creation goes into that player's half.
- Phone with no controller: ask to pair one, or share the screen by touch,
  and then it is always split. Smart multi-tap in single player too: a stray
  second finger must not lose the real tap.
- Controls become interfaces with several implementations. Rationalise as we
  go. No file of 5,000 lines (`Game.ts` was 5,104, `style.css` 6,988).

## His answers to the questions (1 Jan 2027)

| question | answer |
|---|---|
| Saves | Each child picks her own saved character and keeps her own things, saved to her own slot. They play in player one's park and clock. |
| What one child's menu or mini-game does to the other | It runs in her own half and the other plays on. Only the real pause stops both. |
| Long tapped journey with fast-forward off | She runs there at normal speed. Nothing speeds up. |
| Touch-only device and the full-screen moments | Full screen where the moment is mostly not interactive, or minimally so. |
| Delivery | Stages, a draft pull request each. |
| Frame rate | 120 on a computer, 60 on phones, and some slippage is fine **so long as single player is not slowed**. Check that level of detail drops for the smaller picture. |
| Cat bus | If either character is new, both ride in together. |
| Same ride | The same vehicle only. |

Defaults taken without asking (say so if they turn out wrong): the keyboard
is one player's whole keyboard; each half shows only its own rainbow outline
and chips; first come, first served for one-child things; the two children
are solid to each other; always split on foot, however close they stand.

**One thing in the request does not match the code:** the game has no "skip
to night" for the fireworks. By day she is told to come back at night, and
the clock only stands still while the show plays.

## What the code assumes today (21 readers, 1 Jan)

One `Player`, `IsoCamera`, `InputSystem`, `gameStore`, HUD, `Selection`,
`TapNavigator`, `Parade`, `cameraOverride` and `paused` flag.
`World.attachPlayer` hands the one player to about 40 subsystems.
`FrameContext` has one `input` and one `playerPosition` (92 reads). Which
space is drawn, the light rig, the sky and the fog follow the one player's
space. The full reader reports are in the session's workflow journal, not in
the repo.

## Checked facts worth keeping (critic pass, 1 Jan)

- The menu's "Next day" pill was removed on 21 Dec 2026 and `World.nextDay`
  has no caller: there is nothing to decide about it.
- Pause writers are exactly: Cute-o-dex, what's new, dex prize, shop panel,
  face paint, book reader, shirt drawing, Escape, `/view`, and a curtain
  mini-game's `frozen`. The wardrobe does not pause.
- The claw machine is an in-park close-up, not a curtain game.
- Only one gamepad is read today, and it is the most recently connected one:
  waking a second controller steals player one.
- The renderer has no `preserveDrawingBuffer`, so holding one view's last
  picture while the other draws needs that picture kept or redrawn.
- Physics has no fixed step (`dt / slices`, no accumulator) and there are 56
  `Math.random` calls: the network door is state sync, never lockstep.
- The park camera is a `PerspectiveCamera`; ARCHITECTURE.md still says
  orthographic.
- The ink pass sizes its hidden picture from the whole drawing buffer and
  copies the window scissor onto it (`inkPass.ts` 159-175): under a viewport
  it must size and place from the view.
- "Press the keyboard in a second location" is real both ways: a second
  finger kills a tap (`PointerControls.ts` 391-399), and a held movement key
  cancels a tapped walk (`TapNavigator.ts` 596, 883, 892).
- The longest tapped route on the eight parks has not been measured.

## The shape being built

- **Controls**: hardware is read once a frame by shared devices
  (`core/input/devices/`). A `ControlSource` per assigned device writes a
  plain `ControlFrame`. `PlayerControls` is what every consumer reads, one
  per player. A remote player is a source filled from packets.
- **Profile**: `{ slot, character store, flags, autosave }` per player.
  Session state (pause, clock, debug) is separate. `gameStore` stays the
  name of player one's store, so old call sites and 61 scripts keep working.
- **Session**: one per local player: controls, `Player`, camera, selection,
  tap navigator, pets, HUD root, view.
- **Views**: one canvas, one renderer, `setViewport` + `setScissor` per
  view, render targets sized to the view. `ViewLayout` owns the rectangles:
  full, two halves on the long axis, a half divided again for the map.
- **Per-view world state** applied before each view's draw and put back:
  which spaces are drawn, light rig, fog, sky, culling, level of detail.
- **Compatibility**: `game.player`, `game.camera`, `game.input`,
  `world.attachPlayer`, `X.playerIsInside` keep meaning player one.
  `FrameContext` additions are optional.

## Added by Jim, 1 Jan, on the Mac: mouse cursors

- "if the mouse player moves their cursor to the other player's split, make
  it show a 'no action' cursor."
- "Let's also implement novelty/interesting cursors that show thing that will
  happen on click, ie if a click will make the user walk to a spot, show a
  legs walking icon, and also pre-highlight the spot they will walk to under
  the cursor on click"
- "if hovering on a door, show a door mouse cursor with an arrow pointing
  into the door etc"

So: the cursor says what a click will do (walk, go in a door, and the other
things a click can do), the walk spot is marked under the cursor before the
click, and the other child's half shows "no action". Single player gets the
cursors too. Icons are drawn in the family of `src/core/icons.ts`, never
emoji. The pointer already reports owner 0 with |ndc| > 1 over the other
half when `viewOf` is wired (see `HANDOFF-mp-w1-pointers.md`).


## Stages

1. **Foundations and two children on foot.** Wave 1 (single player
   unchanged): the input split, the render split with a `?views=2`
   developer flag, per-view pointers with smart multi-tap, the store split.
   Wave 2: sessions and a second player, per-view world state, a HUD per
   half, the arrows. Wave 3: start and device screens, two markers on
   character select, creation in a half.
2. Shared vehicles full screen, the ferris wheel's shared car, the cat bus.
3. Fireworks ready gate. The map's second split. Time manipulation off.
4. Mini-games and panels in a half. Pause for two.
5. Touch-only two-player, controller prompt, real-device frame times.

## State

- [x] Familiarised, questions answered.
- [x] Wave 1, merged into `claude/magical-meitner-2l7h1y` at `a4ffab5`
  (1 Jan): `mp/w1-input`, `mp/w1-render`, `mp/w1-pointers-fix`,
  `mp/w1-store-fix`, no conflicts. `tsc`, `typecheck:test` and
  `vitest run test/input test/store test/multiplayer test/ui` (47 files, 432
  tests) pass on the merge. Each track's own notes are in
  `HANDOFF-mp-w1-*.md`. Every branch is pushed.
- [ ] `mp/remove-next-day` (`ada9f59`, pushed): built, NOT reviewed and NOT
  merged. Its review was stopped unfinished in the cloud (it was waiting on
  `check:hotel`, which never finished there) and reached no verdict. Review
  it on real hardware, then merge. The engineer's own report:
  - `package.json` has no diff: 393 script names and the same 190 `check`
    steps before and after (parsed).
  - `check:exits` exits 1 on the branch and on its base `94b2ae5` with the
    same four Penguin House ice-chair problems ("1 of her line still riding
    after she got off"). Not from this change, not investigated.
  - `check:hotel` has no verdict: it did not finish in 25 minutes there.
    Run it.
  - Cover that went with `check:exits` clause 5 and is not replaced: her
    pets getting up and following her to the suite door after waking, and a
    pet called back from a pets'-wardrobe errand when she walks off.
  - Also removed as having no caller anywhere: `Shopping.closeAll`,
    `FacePaintStall.closeUi`, `MiniGameHost.abandon`, and the `asleep`
    argument of `Parade.sendPetToBed`. Kept, because checks and tests call
    them: `Player.letGo`, every building's `releasePlayer`.
- [ ] Not yet looked at running after the merge: single player at
  `/spawn?pos=0,0` and two views at `/spawn?pos=0,0&views=2`. Nobody has
  judged anything by eye or measured a frame time: the container draws in
  software at about 4 frames a second. That is the first job on real
  hardware.
- [ ] Wave 2: sessions and the second player (use `guestProfile(slot)`,
  `new InputSystem({ devices, keyboard, mouse, gamepad })`,
  `GameViews.show(request)`, and `viewAt`/`viewOf` on `PointerControls` fed
  from `game.views.layout`), which space and light rig each view draws, a
  HUD per half, the arrows.

Left open by wave 1, for a real phone: a very small quick pinch, and a quick
pinch with one finger anchored, now read as taps and not a zoom (one line in
`lookForPinch` puts the zoom first; see `HANDOFF-mp-w1-pointers.md`).

Red on `main` itself, not ours: `check:seed-coverage`
(`test/collision/downBesideWall.test.ts` is in no shard), `check:pow-operator`
(7 uses in `src/world`), `check:flat-primitives` (5), `check:ink` (kerb-strip),
one snowballs test.

## Working notes

- Node 26 here is `/opt/nvm/versions/node/v26.15.1/bin`; put it first on
  `PATH`. `pnpm` then self-switches to 12.1.0.
- `pnpm run build` rewrites `parks/5.json`, `parks/manifest.json` and
  `src/art/farShapes.json` on this Linux container. Restore them
  (`git checkout --`) and never commit them from here.
- Headless look: `pnpm exec vite preview --port <own> --strictPort`, then
  Playwright Chromium with `--use-angle=swiftshader
  --enable-unsafe-swiftshader`. A boot takes up to a minute in software.
- `scripts/` is not typechecked: a renamed member of `Game`, `Player` or
  `World` breaks checks only at run time.
