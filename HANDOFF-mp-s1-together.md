# HANDOFF: two players, one picture when close

Branch `mp/s1-together`, from `origin/mp/s1-halves` at `8574ea769`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md`; read that, `HANDOFF-mp-s1-halves.md` and
`HANDOFF-mp-w2-bus.md` first. The model is the session's own: ask the
session, it is not written here. Pushed after every commit. No pull request:
the integrator merges it.

Jim's words this answers: *"One picture when close. Whenever the two children
are near enough to fit in one view, the screen is one full picture showing
both. It splits when they walk apart and joins again when they come back
together."* And for the zoom: *"we should be joint when close together, both
at the start and any time they become close enough. If just quite far away,
the view should zoom out until they can no longer fit at minimum zoom, and
then should split. When coming together, again, should start at minimum zoom,
and zoom in as the two get closer or further away, without automatically
going very close. If the user overrides zoom, that should be respected and
treated as fixed until the next split or join."*

## What is built

All of it exists only with two players. With one: no `Together`, no line,
`#ui-root` has its 31 children and no pane, as before.

- **`game/views/togetherRule.ts`** (pure): `fitZoom` (the closest zoom at
  which both are in one picture, from how far apart they are on the screen's
  own axes and what the picture shows, `cameraViewHalfHeight`), `decide` /
  `decideAfresh` (joined or split), `sharedZoom`, and the pixel scale sums.
  Split when they no longer fit at `CAMERA_ZOOM_MIN`; join when they fit at
  1.15 times it (`JOIN_SPARE`); 1 s least in each (`HOLD_SECONDS`);
  different spaces split at once. Room kept round each child: 3 m beside,
  3 m above and below. On 1280x720 that is a split at about 57 m apart
  across the screen and a join at about 49 m.
- **`game/views/Together.ts`**: the owner, built in `Game` beside
  `PlayerHalves` (`this.together`, null with one player). `frame(whole, dt)`
  once a frame where `views.arrange` was, before the cameras move. It says
  what the screen shows and answers with what player one's follow camera
  follows: the point between the children while joined, else null (her).
  - **Joined**: one picture through player one's follow camera
    (`GameViews` request `merged`, `views.joined`). Zoom: as close as holds
    both, no closer than 1 (`COMFORT_ZOOM`, the ordinary framing).
  - **A child's own zoom**: either child's (player two's own camera is the
    meter for hers). It becomes the closest the picture comes in, until the
    next split or join. **My reading of the last part of Jim's rule, for him
    to correct**: a chosen zoom gives way only as far as is needed to keep
    both in the picture, and the split is still only at the furthest-out
    zoom. Zooming in while the distance already holds the picture out
    changes nothing until they are nearer.
  - **After a split each camera has its own child's zoom again.**
  - **The change, 0.45 s** (`BLEND_SECONDS`): the screen is two halves from
    the first frame, each half's camera being the shared camera with its
    frame moved over (`IsoCamera.shiftFrame`) to its half of the picture, so
    the two halves are the one picture cut in two; then each eases to its
    own child and zoom. Joining is the same backwards, and the frame that
    becomes one picture is the two halves it already was.
  - **The line** (`ui/SplitLine.ts`, `ui/splitLine.css`): two bands in the
    players' colours, player one's on her side. It grows from the top (or
    the left, on a tall screen) as the screen splits and shrinks back as it
    joins. There was no line before this.
  - **Whole-screen things are untouched** (a ride's camera, a photo, a
    curtain game, a book, the cat bus while it holds them): the answer is
    asked afresh when the screen is given back, with no animation. After
    the bus they are 1.6 m apart, so it starts joined.
  - A shot that claims player one's camera (a stall, a story, the claw) is
    never the shared picture: the screen splits at once, her camera is left
    to the shot, and her own zoom is given back when the shot lets go.
- **`GameViews`**: `AfterArrival`, `AFTER_ARRIVAL`, `?afterArrival=`,
  `TOGETHER_WITHIN` and `afterArrival()` are gone. `arrange(whole, joined)`,
  `joined`, and `panes`: each player's own part of the screen, which is a
  half each while joined. `PlayerPanes` places by `panes`, so each child's
  buttons stay on her side over the one picture.
- **`IsoCamera`**: two small members, `claimed` and `aimFor(feet, out)`.
- **`Game.ts`**: 4,906 lines (was 4,921). `ridingInTogether`, the
  `afterArrival` option and field are gone. `?perf=1`'s `context().together`
  is `{ mode, fit, zoom, chosen, closest }`.

## Decisions taken, say so if they are wrong

- **Nobody looks about the park by dragging while joined**: it would take
  the other child out of the picture. The zoom is the only hand on the view.
- **The mouse has the whole joined picture** (no "no action" half): there is
  one view, so it falls out of `PointerViews` as it is.
- **Player two on the touch screen alone is always split** (Jim's earlier
  words: *"share the screen by touch, and then it is always split"*):
  `Together` never joins when her devices are neither keyboard nor
  controller. So "touch goes by side" is the split layout's, as it was.
- The shared camera follows the point between them with no look-ahead.
- Player one's chips have the whole picture while joined
  (`ActionChips.bounds` null).

## Measured and watched (M4 MacBook Pro, headless Chromium on Metal, built preview, device pixel ratio 1)

`/spawn?pos=0,0&seed=5&players=2&p2=keyboard&perf=1`, player two walked off
with a held key and back:

- 1280x720: joined at the start, zoom 1; zoom 0.99 at 24 m, 0.56 at 45 m;
  split at 57 m at zoom 0.43; split finished 0.4 s later, each at zoom 1;
  walking back, joining at 49 m, one picture 0.4 s later at zoom 0.51;
  zoom 1 again when near. Player one's wheel two notches out: zoom 0.68,
  `chosen`. No console errors.
- 720x1280: the same, split top and bottom, the line growing from the left.
- The frames taken during the change show the two halves as one picture at
  its first frame (the slide's chute runs straight across the line).
- Find-arrows: `data-show` false while joined, true when split.
- Cat bus, `/arrive?at=stepping-down&players=2`: one picture while it holds
  them, `joined` from the hand-over, zoom 1.
- One player, same link without `players=2`: `together` null, no pane, no
  line, 31 children of `#ui-root`.
- Frames, 5 s each, standing still, 1280x720 (the probe's own numbers):

  | | draws p50 | triangles p50 | CPU p50 | CPU p99 | interval p50 / p99 |
  |---|---|---|---|---|---|
  | one player | 331 | 312,291 | 6.2 ms | 7.5 ms | 8.3 / 9.4 ms |
  | two, joined | 369 | 320,304 | 6.2 ms | 7.5 ms | 8.3 / 9.4 ms |
  | two, split (player two 70 m off, by the wall) | 298 | 216,027 | 6.6 ms | 8.2 ms | 8.3 / 9.3 ms |

  The split row is lower in draws than the others because of where player
  two had walked to; it is not a like-for-like place. An earlier run under
  more load gave joined 7.6 ms and split 7.7 ms CPU p50.

Checks run, all exit 0: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities`
(80 files, 835 tests), `check:cycle-tdz`, `check:hot-path-churn`. Not run:
the full `check`, `check:exits`, `check:hotel`, `test:procgen`,
`check:arrival-camera`, `check:cat-bus`.

## Tests (shard 2, under the `mp/s1-together` line)

- `test/multiplayer/togetherRule.test.ts` (11): fit, join, split, the spare,
  no flicker, the hold, different spaces, the zoom, a chosen zoom.
- `test/multiplayer/together.test.ts` (8): the real `Together`, `GameViews`
  and two real `IsoCamera`s, run as the game's frame runs them. Each child
  is within 6 px of where she was on the frame the screen splits, and no
  frame of either change moves her 40 px.
- Seen red: no frame shift at the split ("expected 319.8 to be less than
  6"); `JOIN_SPARE` 1 and `HOLD_SECONDS` 0 (2 failed: "expected 59.49 to be
  less than 56.49", "expected 0 to be greater than 0"); a chosen zoom
  ignored ("expected 1.0000002 to be close to 0.7").

## Not done

- The find-arrows stay up for the 0.45 s of joining and fade after it.
- Each pane's own iris, while joined, covers half of the shared picture.
- `mp/s1-views` is not in this branch's base: nothing here was looked at
  with each half lighting its own space.
- A tall thing between them and the camera is not considered; only where
  the two children are.
- Touch-only two-player was not run (always split, by the devices).
- `PlayerSessions.near` and `lookAtOthers` have no caller now.

## Found on the way, not touched

- From `/spawn?pos=0,0` a second child at (2, 0) does not move when `W` is
  held (up the screen, towards the fountain). `S`, `A` and `D` walk her.

## Three pictures

`/private/tmp/claude-501/s/436451223254/scratchpad/together/land-joined.png`,
`/private/tmp/claude-501/s/436451223254/scratchpad/together/land-splitting1.png`,
`/private/tmp/claude-501/s/436451223254/scratchpad/together/port-splitting1.png`.
