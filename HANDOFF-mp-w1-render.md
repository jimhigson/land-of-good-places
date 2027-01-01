# HANDOFF: two-player, wave 1, track B (more than one view on one canvas)

Branch `mp/w1-render`, from `1be0869`. Part of `HANDOFF-multiplayer.md`: read
that first. The model is the session's own: ask the session, it is not
written here.

## What is built

- **`src/game/render/`**: the render tail, out of `Game.ts` (5,104 lines to
  about 4,960). `ParkRender` (the frame: `render`, `draw`, `drawBetweenBands`,
  `redraw`), `viewNotes.ts` (`noteView`, `aloft`), `warmPasses.ts`,
  `clearBlack.ts`, and `RenderHost.ts`, the one interface `Game` hands over.
  `Game.render`, `Game.draw` and `Game.noteView` stay as one-line delegates:
  the checks in `scripts/` call them.
- **`src/game/views/`**: `ViewLayout.ts` (pure rectangles), `RenderView.ts`
  (a rectangle, a follow camera, what it is drawn through), `GameViews.ts`
  (how many views the frame draws; `game.views`).
- **`src/core/pictureView.ts`**: `drawing.view` (which view is being drawn)
  and `pictureSize` (the size of the picture being drawn: the target's, or
  this view's part of the screen).
- **One view is the old path.** `ParkRender.render` takes the split path only
  when `views.split`. Measured, frozen `/view`, 1280x720: 722 draw calls and
  1,040,6xx triangles a frame before and after.
- **`?views=2`**: two views of the one park through two follow cameras, the
  second at zoom 0.6. One view again while a ride's camera, a selfie, a
  curtain game, a book or the shirt drawing has the screen.
- **`?viewDetail=canvas`**: the control for level of detail (below).
- **`?perf=1`**: `__perf.context().views` gives each view's rectangle, draw
  calls and triangles.

## How a split frame is drawn

`ParkRender.drawViews`: the hotel telly once, then each view, **player one's
last** so what a draw leaves written in the scene is hers. For each view
(`enter`): `drawing.view`, viewport and scissor on its rectangle, the picture's
height for level of detail, the sky's aspect, parallax, view and sun and moon;
then `noteViewThrough` (castle shut-in, fireworks, bridges, far scenery, ball
pit, haze, shadow box, crowd); then `park`. `leave` puts the whole canvas and
player one's sky back.

Per view, by `drawing.view`: the ink line's hidden picture and the rainbow's
two (`InkPass.targets`, `RainbowBand.shapes`/`nears`), the mist's small
picture and the sun rays' (`Mist.pictures`), the culler's eye view
(`ItemCull.eyeViews`: verdicts, levels and their slack). Shared: every
shader and material, the governor, the telly, the mist's flow, the park
warm-up, the culler's filing and hinge watch (`ItemCull.apply(…, again)`).

## Measured (SwiftShader, counts only: see "Slow here")

`/spawn?pos=0,0`, the same instant drawn each way on the dev server:

| canvas | one view | two views | her half | the zoomed-out half |
|---|---|---|---|---|
| 1280x720 | 265 draws, 286,674 tris | 582, 583,691 | 226, 218,450 | 356, 365,241 |
| 720x1280 | 218 draws, 256,199 tris | 626, 642,238 | 237, 246,455 | 389, 395,783 |

The second view is at zoom 0.6 and sees far more park than a player's would.
Two players at her zoom would be about twice "her half".

**Level of detail does follow the smaller picture, and it saves little.**
720x1280, halves 640 tall: by the view's height 642,238 triangles, by the
canvas's (`?viewDetail=canvas`) 651,998: 1.5% fewer, all of it in the
zoomed-out view, none in hers. 1280x720, left and right: the height is the
same, so nothing is due and nothing changes (583,691 both ways). The cost of
a second view is its three passes (sun shadow, hidden picture, screen), not
detail.

## Looked at (headless Chromium, SwiftShader, built preview)

1280x720 and 720x1280, `/spawn?pos=0,0` with and without `views=2`:

- One view is the picture it was, beside the same shot of `1be0869`.
- Two views are each whole: ink lines, water and its rainbow, sun shadows,
  the crowd, mist. Left and right on landscape, top and bottom on portrait,
  player one first, no gap and no smear at the join.
- `/library?views=2`: the room in both halves. `/selfie` on portrait: black
  bands and the picture between them, as before. `/arrive?views=2`: one
  whole picture (the bus's camera has the screen).
- The follow camera never sees the sky (a narrow lens looking down), so on
  the dev server the second view's camera was tipped up to the horizon: the
  sky, and by night the stars, are drawn in that half only and end at its
  edge.

## Slow here

This sandbox draws through SwiftShader: a boot is 1 to 5 minutes and a frame
0.5 to 3 seconds. Draw calls and triangles are counts and are right. **No
frame time here means anything**: the 120/60 question needs a real GPU.

## Not done

- A second player, sessions, a HUD per half, the arrows.
- Per-view light rig and which space is drawn: both views show the one
  player's space.
- `RevealHold` per view: a hold stops **every** view's drawing, as it stops
  the one today. Both are warmed behind the one cover.
- Rides' cameras in a half: under `?views=2` a ride takes the whole screen.
- The pointer: taps are still projected over the whole canvas, so under
  `?views=2` a tap lands in the wrong place. `game.views.layout` and
  `game.views.at(n).rect` are there for it. Keys and pad are right.
- Labels and her name are placed for player one's camera and drawn in both.
- `ParkWater`: one mirror holder and one fade between the views; two views
  that choose different pools reset each other's fade.
- NPC simulation detail goes by player one's camera only.
- One sun shadow box, round the one player; a shadow pass per view.
- A view's own pictures (slot 1 and up) are kept until the pass is disposed.
- No line between the halves. No cover for the change between split and whole.
- `ParkMap` still shrinks `#app` by CSS; `layoutViews` has the map's
  rectangle but nothing draws a map in it.

## Found on the way

- `test/collision/downBesideWall.test.ts` is in no shard of
  `test/procgenShards.ts` on `1be0869`, so `LGP_PROCGEN_SHARD=N` refuses to
  run. Not from this branch.

- `pnpm run check:ink` fails on `1be0869` itself: `kerb-strip has no line
  ("ground"), and is not on this check's list`. Not from this branch.
- `window.game` exists only on the dev server; a built preview is measured
  through `?perf=1`.
- The culler files for about a hundred frames after boot; until
  `__perf.context().itemCull.queued` is 0 the park is drawn nearly whole
  (2.4 million triangles at the fountain against 266,000).
