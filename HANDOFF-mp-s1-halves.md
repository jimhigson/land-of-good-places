# HANDOFF: two players, what each has to herself on the screen

Branch `mp/s1-halves`, from `origin/mp/s1-seam` at `513d16b67`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md`; read that and `HANDOFF-mp-s1-seam.md`
first. The model is the session's own: ask the session, it is not written
here. Pushed after every commit. No pull request: the integrator merges it.

Jim's words this answers: *"give player 1 and 2 a distinct colour to show
their destination waypoints, name label, cursors etc in"*; *"if player 1
zooms, their name tag gets bigger or smaller in player 2's view - these
should not be real-world models but view-dependent labels, so both can show
them at their own size"*; *"Each half has an arrow at its edge towards the
other player. Indoors the arrow points at the door of the building she is
in"*; and one child's thing runs in her own half while the other plays on.

## What is built

All of it exists only with two players (`sessions.shared`). With one:
no pane, no view scope, no work in a frame, `#ui-root` byte for byte.

- **`game/hud/PlayerHalves.ts`**: the one owner, built in `Game` straight
  after `ParkRender` (`this.halves`, null with one player). `frame(dt)` is
  called once a frame after `updateHud`. `Game.ts` is 4,921 lines, as before.
- **`game/views/PlayerPanes.ts` + `ui/playerPane.css`**: a
  `.player-pane[data-player=n]` over each picture, a child of `#ui-root`,
  placed by inline left/top/width/height only when `GameViews.revision`
  changes (new; bumped in `lay()`). One picture: pane 0 is the whole screen
  and pane 1 is `hidden`. `paneBoxes.ts` is the pure part.
- **An iris for each half**: each pane has its own `Transitions`;
  `session.wipe` / `session.wipeUp` are set for both sessions
  (`session/sessionWipe.ts`: `giveWipe`, `takeWipe`). It waits for the same
  warm-up as the whole screen's (`Transitions.shareHoldWith`).
  **The doors tracks route a door through `session.wipe` when it is set**:
  nothing here does. Until they do, player one's doors are still the whole
  screen's iris.
- **Hop buttons**: player one's is the game's own, moved into her pane
  (`ScreenControls.moveHop`), so everything that shows, hides and re-skins it
  is unchanged. Player two has one of her own on her own controls, shown for
  a finger or a mouse of hers. The pause, the way out and the look hint stay
  in `#ui-root`, top right of the whole screen, on player one's controls.
- **Player two's own `Hud`** (`new Hud(container, store)`) in her pane: her
  purse (only in mayhem mode, as player one's) and her controller hint.
  Nothing is mounted in its row.
- **`session/playerColours.ts`**: the one owner of each player's colour
  (`PALETTE.markerPink`, `PALETTE.skyDayTop`), put on the page as
  `--player-0` / `--player-1` by `installCursors`. Read by: the pointer's
  "P1"/"P2" tag, the frames and tags on "Who's playing?" and the device
  screen (`--seat-0/1`, `playSetup.css`), each name's ring, the middle, star
  and sweets of her spot (`TapMarker.tint`; ring and beam washed half-way),
  the hover spot, the ring of the badge that points to her, the trim of her
  hop button and purse.
- **Labels per picture** (`game/hud/viewLabels.ts`, `ui/LabelManager.ts`):
  `LabelView.slot`; `resolve` keeps verdicts and hysteresis per slot and
  moves its clock on with slot 0 only; `apply(slot)` tells the labels a
  picture's verdict as it is drawn; `only(label, slot)` (player one's chips);
  `favour(label, slot)` (her own name wins in her own half). Two
  `playerName` labels need only the plain margin between them. Player two's
  name was never drawn because both were item `player`: hers is `player:1`.
  Sizes: a player's name by each picture's own follow camera
  (`NameLabel.fitView`, which leaves a withheld name withheld); every other
  sprite label scaled by that picture's metres-per-pixel over player one's.
- **One picture only** (`game/views/viewOnly.ts`): each child's tap marker,
  the hover spot and `Highlights.group` are drawn in their own picture.
  `lightUp(owner, targets, swell, view?)`: the rainbow is player one's
  picture's (`Highlights.view = 0`); `SuiteTv`'s stays every picture's.
- **The find-arrow** (`ui/FindArrows.ts`, `game/views/findArrow.ts`,
  `game/session/findTarget.ts`, `world/doorToward.ts`): one badge a pane,
  the other child's face ringed in her colour. Same space: points at her.
  I am outside, she is in a room: the building's own `wayOut()`. I am in a
  room: `doorToward(mine, hers)`, the middle of a band its room already
  publishes (or the castle lift's stand spot). No door known: no badge. A
  door that is in the picture has the badge over it, pointing down.

## Measured and watched (M4 MacBook Pro, headless Chromium on Metal)

- **Jim's name-tag fault**, dev server, 1280x720, player one's zoom 1, then
  0.55, then 1.925: her name in player two's half was 74.82 x 33.81 px,
  74.85 x 33.82, 74.82 x 33.81. In the unit test the control (no fitting)
  is 33 px to 66 px for a crowd name, 34.9 to 17.5 for player two's own.
- One player, built preview against the seam commit's, interleaved, 6 s
  each: `#ui-root`'s tree the same (hash `650a8abf`, 31 children, no pane);
  draws p50 327 against 326 to 328; CPU p50 10.6, 7.9, 6.0 ms against 9.4,
  7.0, 6.6. The machine's load was 8 to 11 throughout: no difference that
  stands out of that noise, and nothing better can be said from these runs.
- Two players: CPU p50 9.2 and 9.9 ms against 9.1 and 9.2; draws 543
  against 540 (player two's name is drawn now).
- Chromium 1280x720 and WebKit 720x1280: `.iris-eye` is 1872 px under the
  container units and 0 shut; `session.wipe` shut player one's half only
  (midpoint at 332 / 304 ms), player two's stayed open, her chips hid, the
  whole screen's iris never ran. A wipe in a put-away pane runs its midpoint
  at 284 ms (`Transitions.whenShut` no longer waits for an eye that is not
  laid out).
- Player one's spot, hover spot and rainbow: visible in her picture's draw,
  not in the other's (read inside each view's pass).
- Arrows: walked apart, each half's badge on the edge the other is past;
  player one in the hotel lobby, player two outside: player one's badge
  over the lobby's front door, player two's over the hotel's door in the
  park.

Checks run, all exit 0: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities`,
`check:cycle-tdz`, `check:hot-path-churn`, `check:labels`.
`check:seed-coverage` fails on `test/collision/downBesideWall.test.ts` only,
which is main's. **Not run**: `check:map-indoors` (it opens its own browser,
outside the queue this Mac's test browsers go through; its rule, chips
hidden under a shut iris, was watched by hand for the pane's iris) and
`check:model-icons` (no script of that name exists here).

New tests, all in shard 2 under the `mp/s1-halves` line, each seen red by
breaking what it holds: `findArrow`, `findTarget`, `doorToward`, `paneBoxes`,
`labelsPerView` (with `labelScenario.ts`), `viewOnly`, `rainbowPerView`,
`sessionWipe`. The one-picture guarantee: 9,612 `grant` calls over 240
frames of forty labels, digest `9612:4634a9d3`, the same from the manager
as it was at the seam commit.

## Decisions taken, say so if they are wrong

- Player one's hop button is moved, not doubled, and the whole-screen one is
  therefore not "hidden while shared": there is one.
- A pane put away is `hidden`, not laid over the whole picture: while one
  picture has the screen a second child's iris is not seen.
- Player two's colour is `skyDayTop` (0x4aa9f0), not the cursor tag's old
  pale `markerSky`: it has to read on grass and paving.
- The face on the badge is the model picture `thingIcon` makes, whole.
- `TapMarker` keeps a reference to itself on its root's `userData`, so the
  marker a navigator keeps private can be tinted (`tintMarker`).
- Files touched outside the plan's list, each a few lines: `cursors.ts`,
  `twoPlayerSelect.css`, `playSetup.css` (read the colours' owner),
  `art/models/tapMarker.ts` (`tint`). `core/icons.ts` was not needed.

## Not in this stage

- Player two's chips, outline and interact key (she has no `Selection`).
- **Which** crowd names and bubbles are up is still chosen for player one's
  camera (the ten nearest her focus; a bubble only where its speaker is in
  her picture, and placed by her frustum). Their **size** is each half's own.
- A speech bubble's position is clamped to player one's picture.
- The map's second split, panels in a half, keycaps by pane (`data-input` is
  written on each pane; no rule reads it yet).
- Until each view is warmed by itself, a pane iris's warm-up holds both
  pictures still for its length.
- Joining and splitting by distance (`mp/s1-together`). With one picture
  both names are sized for its camera and both are up.

## Found on the way, not touched

- `TwoPlayerPicker`'s "pick a card" strips use the drawn `kid` and `ok`
  icons already: no emoji there.
- The way out button's glyph is the plain text "✕" (as its comment says).

## Three pictures

`/private/tmp/claude-501/s/436451223254/scratchpad/halves/halves-landscape.png`,
`.../halves-portrait-webkit.png`, `.../halves-door.png`.

## After the review by running it (1 Jan 2027)

**Player one's chips went over the line into player two's half: fixed.**
`ActionChips` placed and clamped its row against the whole `#ui-root`, and
multiplied her half's projection by the whole window's width, so with two
pictures the row was at twice the distance across that its thing was (not over
its thing at all) and could sit on the line. It now has `bounds`
(`ActionChips.bounds`, set each frame by `PlayerHalves.place` to her pane's
rectangle, `null` with one picture's pane put away and on dispose): the row is
projected into it, clamped inside it, and the rectangle it gives the label
manager is in her own picture's pixels, as every other label's is. With one
player `bounds` is never set and the sums are the ones they were.

- Measured, built preview, Chromium 1280x720, same steps as the review
  (`/spawn?pos=0,0&seed=5&players=2&p2=keyboard`, click (120,400), hold D 3 s),
  line at x=640: before, the row was 590..824 then 513..747; after, 233..468
  then 196..430, over the pet it is for. WebKit 720x1280 (stacked): row
  331..566 across, 129..183 down, in the top half. One player: row at 762..996
  against 763..997 on the old build.
- `test/multiplayer/chipsInHalf.test.ts` (shard 2): the real `ActionChips`.
  Seen red with `bounds` ignored: 4 of its 5 fail ("expected 1141 to be less
  than or equal to 640").

Seen and not touched: player one, on the mouse, is shown the `E` keycap on her
chip (Jim has asked for none on the mouse; not this track's).
