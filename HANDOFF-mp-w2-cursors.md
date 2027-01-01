# HANDOFF: two-player wave 2, mouse cursors that say what a click will do

Branch `mp/w2-cursors`, from `claude/magical-meitner-2l7h1y` at `ca04bd26d`.
Part of `HANDOFF-multiplayer.md` (its section "Added by Jim, 1 Jan, on the
Mac: mouse cursors" has his words); read that first. The model is the
session's own: ask the session, it is not written here. Pushed after every
commit. No pull request: the integrator merges it.

## What is here

- `src/game/pointer/clickIntent.ts` owns **"what would a click here do?"**.
  `resolveClick` answers and changes nothing; `performClick` does what an
  answer says. `Game`'s `onTap` is `performClick(resolveClick(...))` and
  nothing else, and the cursor resolves the same way, so they cannot disagree.
  The cases and their order are the `ClickDoes` type.
- `src/game/pointer/parkClicks.ts`: the park's side of it (`ClickDeps`), the
  list that used to be the body of `onTap`. `Game.ts` went 4,962 to 4,927.
- `src/game/pointer/clickDoors.ts`: is a click on a door, and where she is
  walked to go in. Asked of each building's own trigger band
  (`World.walkThroughDoors`).
- `src/game/pointer/cursors.ts`: the drawings (icons family), the style sheet
  (`canvas#game-canvas[data-click='walk']`, picture at 32 and 64 px in an
  `image-set`, hot spot, keyword fallback) and `MouseCursor`, which writes
  `data-click` only on a change.
- `src/game/pointer/HoverIntent.ts`: the frame's side. Resolves for where the
  mouse is, shows the cursor and the preview spot (`TapMarker(true)`: the
  ring and its middle at 0.7 of their strength, no beam, star or sweets).
- `src/game/pointer/pointerViews.ts`: `viewAt`/`viewOf` from
  `GameViews.layout`. **Wired only under `?views=2`** (see below).
- Split into question and doing, behaviour unchanged: `Selection.zoneClicked`
  / `click`, `zoneTapped` / `tap`, `hoveredZone`, `pointerIdle`, `primaryOf`;
  `TapNavigator.tapDestination` (shares `destinationWith` with `handleTap`),
  `takesTaps`, `floorAt`; `Parade.memberAt`; `Hotel.doorsHere`.
- Tests: `test/input/click-intent.test.ts` (62), in shard 2. Each of seven
  breaks (no other-half case, a write every frame, a drawn door a bare tap,
  the click ignoring the thing, asking every frame, no talk cursor, ground
  in front of a door read as the door) turned it red.

## Second ask, 1 Jan: no browser pointers anywhere, and whose pointer it is

Jim: *"We should never use the standard browser pointers, but stylised ones
with often showing extra info drawn in our standard art style"*, and on the
character select screen *"show 'player 1' or 'player 2' ... also on the mouse
pointer"*. The two-player branch was merged in first (`cc64e9bab`).

- **One owner, `game/pointer/cursors.ts`**: 16 drawings. The page's: `arrow`,
  `press` (a pointing hand, for anything pressed; it still arrives with the
  rainbow outline), `text`, `grab`, `grabbing`, `aim`, `none`. The park's: as
  below. Each is a custom property on `:root` (`--cursor-press`,
  `--cursor-come-down`), put there by `installCursors()`, which `bootstrap.ts`
  calls before anything is on the page: at once as the SVG drawings, then as
  PNGs at 32 and 64 px in an `image-set`.
- **Every rule names the property with the keyword behind it**:
  `cursor: var(--cursor-press, pointer)`. All 49 cursor declarations in the
  eight CSS files were changed, plus `DexShelfView.ts` and the Spooky House's
  hotspots. `style.css` has a new block, "THE CURSORS": the arrow on `html`
  (inherited), `inherit` on the elements a browser gives its own (button,
  select, label, summary, input), press on links, the caret on text fields.
- **`setPointerBadge(playerBadge(0 | 1))`, `setPointerBadge(null)`**: every
  cursor is drawn again, smaller about its hot spot (so it points at the same
  place), with a pill under it: "P1" in the marker's pink, "P2" in its sky,
  in the game's own lettering. `Game` sets player one's when there are two
  players and clears it for one. **The character select screen does not call
  it yet**: that is the other engineer's.
- The sessions engineer's `canvas.style.cursor = 'not-allowed'` over the
  other half is gone; `data-click="none"` does it. `game/pointer/pointerViews.ts`
  is gone too: `game/session/pointerViews.ts` is used, and also under `?views=2`.
- `scripts/check-mouse-hover.mts` asked for a computed cursor of exactly
  `pointer`; it now asks that it ends in `pointer`. Not run.
- Start cost: `installCursors` is on the boot path now, 6.4 KB of script
  before compression (the entry already loaded the icons).

**Where a browser's cursor is still seen, and why:**
- Scrollbars, a native `<select>`'s list, the context menu, a drag's own
  picture: the browser draws these and CSS does not reach them.
- The moment before `bootstrap.ts` runs, and any browser that refuses the
  picture: the keyword in each `var(...)` shows.
- `drawShirt.css` keeps `cursor: none` over the shirt: the brush is the cursor.
- While the mouse looks round the pointer is locked: there is none.
- The developer pages (`art-samples.html`, `gate-arch.html`, `hat-samples.html`,
  `outline-samples.html`, `pet-samples.html`) were not touched.

Watched, built and served by `vite preview`: every visible element's computed
cursor on the start screen (66 elements) and in the park with one player and
with two (353 each) is one of ours, none a browser's; with two players the
sheet is the "P1" one, her half is `walk` and the other `none`.

## Outcomes and cursors

| a click | cursor |
|---|---|
| open ground: she walks there (or flies, if she can and it is above her) | legs, and the spot marked |
| the slide on the castle roof: up its steps | legs, and the spot marked |
| a doorway, park side or a room's way out | door with an arrow into it |
| a thing whose chip says Enter / Go in / Come in | door |
| somebody (Talk, Ask, Say hi, Hello, Check in) | speech bubble |
| a ride (Ride, Call the lift, or a ride's drawing on the chip) | ticket |
| any other thing, a pet, a button of the telly remote | hand |
| asleep, on the tortoise, on a story cushion: anywhere gets her up | up arrow |
| up a tree: anywhere comes down | down arrow |
| a baby snake's close-up: anywhere skips it | chevron |
| under a parachute: steer for there | parachute |
| the other player's half; sky or a roof she cannot reach; an invite or a photo up | no action |
| on a ride or being walked; the telly picture | the browser's own arrow |

## Decisions taken, and why

- **A click in the other player's half now does nothing.** It used to be
  impossible (one view). With `viewOf` wired the point lies outside her own
  picture, and a ray through it would have walked her somewhere off screen.
- **A door in the park is walked into, not to.** Pointing at a door as drawn
  lands the tap's ray on the floor of its porch or recess, behind the band,
  so the old click already went in "by accident" or stopped at the step. Now
  the doorway itself is what is pointed at (a box 2.4 m tall over the band),
  and she is walked far enough into the band to be sure of crossing it
  (`doorWalk`; the Library and the castle each settled one half of that
  rule, see the comment). **This is the one change to what a click does in
  single player.** Indoors nothing changed: `doorwayTap.ts` already does it.
- **On a ride the cursor is the plain arrow, not "no action".** A click does
  nothing there, but a "no" sign parked on the picture for a whole ride reads
  as something being wrong. Say if it should be the sign.
- **The ground is looked for 30 times a second, not every frame.** See cost.
- **The spot is the tap's own pick**, after the doorway steering, but before
  two things a tap settles only as she sets off: the nearest reachable place
  when the route is planned, and a wheelchair's way round by a lift
  (`byLift` keeps a trip, so it cannot be asked without doing).
- **Which cursor a thing gets is read off its chip** (words, drawing, verb) in
  one function, `cursorForZone`. A thing it reads wrongly is a hand.
- **The mouse at rest while she uses a pad or walks with the keys shows the
  plain arrow**, as the outline on what it is over also goes
  (`Selection.pointerIdle`). With the keys and the mouse moving, the cursor
  stays and only the spot goes.
- The hover's thing is `Selection`'s one pick of the frame, and the click's
  is the same pick asked at the click (`pointedAt`), not a second ray a frame.

## For whoever wires `viewAt` / `viewOf` (`mp/w2-sessions`)

`Game`'s `PointerControls` options end with
`...(viewsAsked() === 2 ? pointerViews(canvas, () => this.views.layout) : {})`.
That is there so the other half can be looked at today. Replace it with the
real wiring, or make it unconditional; `pointerViews.ts` may be all you need.
Nothing else here depends on it: the "other half" is any point with
`|ndc| > 1`.

## Cost

M4 MacBook Pro, dev server, `/spawn?pos=0,0&seed=5`, 2,000 calls each:
one resolve is **0.44 ms**, of which 0.43 ms is the tap's own ground pick
(a march down the ray from the camera, about 90 m). The rest: the zone is the
frame's existing pick (0), pets 0.0007 ms, doors and the slide under 0.0001.
A mouse event costs nothing: it stores two numbers. In the frame it is asked
every 33 ms of the real clock while the mouse or the camera moves (30 times
a second at any frame rate: 0.11 ms a frame on average at 120, in single
0.44 ms frames) and every 240 ms while both are still. Nothing while the mouse is off the park, and never for touch or a pad.
No allocation in asking, but for the doorway steering's small object when the
mouse is in a room's way out, and the slide's vector on the castle roof.

## Watched (1 Jan 2027, M4 MacBook Pro, headless Chromium on Metal)

- Built and served by `vite preview`: `data-click` and the computed cursor
  over ground (`walk`, `image-set(...) 2 2, default`), a thing (`use`), the
  Library's door (`door`), a HUD button (its own `pointer`, no `data-click`),
  with D held (none), and under `?views=2` her half (`walk`) and the other
  (`none`, `16 16, not-allowed`). A click on the Library's door took her in.
- Dev server, all eight park doors on seed 5, stood 8 m out, mouse on the
  door as drawn, one click: seven showed `door` and went in (Reptile House,
  Library, arcade, planetarium, Penguin House, Spooky House, hotel).
- **The castle's front door on seed 5 shows `walk`, and a click leaves her at
  its step.** Her route map ends at z = -41.0 and the band starts at -40.94,
  so no tap walks her in, before this branch or after. Not fixed here (not
  asked); the cursor does not claim a door her route cannot reach.

## Not done, known

- Hotel rooms' doors (suite door, lift alcove) are `door` only when the
  ground clicked is in their band. Not looked at in a browser.
- The hotel's front door stands deep in a recess: from straight in front the
  lower door is hidden by the tower's shell and reads as a walk; the upper
  part and the paving in the doorway read as a door.
- `ParkMap`, mini-game layers and panels are DOM over the canvas and keep
  their own cursors.
- Safari and Firefox were not tried. The rule carries a plain `url()` cursor
  before the `image-set` one for a browser that will not take the second.
