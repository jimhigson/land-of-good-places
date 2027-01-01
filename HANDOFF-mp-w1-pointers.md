# HANDOFF: two-player wave 1, track C (pointers per view, smart multi-tap)

Branch `mp/w1-pointers`, from `1be0869`, and on top of it `mp/w1-pointers-fix`,
which answers the review (see "After review" below) and is the one to merge.
Part of `HANDOFF-multiplayer.md`; read that first. The model is the session's
own: ask the session, it is not written here. Not pushed, no pull request: the
integrator merges it.

## What is here

- `src/core/input/pinchGesture.ts` owns **when two fingers are a pinch**:
  one has left a tap's slop (18 px), the other has left its rest (6 px), and
  the gap between them has changed by more than the slop. All measured from
  where each was when the later one came down. It also owns **which fingers
  came down together** (`cameDownTogether`): the earlier one could still have
  been a tap when the later one landed.
- `src/core/input/PointerControls.ts`: a second finger no longer disqualifies
  the first on contact. Gesture state (double-tap memory, holding, steering,
  the pinch) is kept per owner. A pointer is owned by the view it came down in
  (`viewAt`), and its view is copied onto it. The mouse is owner 0
  (`viewOf(0)` says where her view is). The canvas rectangle is cached.
- Tests: `test/input/smart-multi-tap.test.ts`, `test/input/pointer-views.test.ts`,
  the rig `test/input/pointerRig.ts`. Both test files are in shard 2.

## Decisions taken, and why

- **A finger on a HUD button still counts towards a pinch if it moves** (#282
  stays fixed). Still, it is ignored, like any resting finger.
- **While one finger steers (hop held), another on the same view's park is no
  tap and no look-around**, and the first keeps the steering. A stray finger
  used to end the steering on contact.
- **Two fingers dragged side by side do nothing**, as before (it was a pinch by
  zero).
- **`viewOf` was added beside `viewAt`.** The mouse is owner 0 wherever it is
  and its NDC is relative to the owner's rectangle, and `viewAt(x, y)` cannot
  say where player one's rectangle is when the mouse is over player two's.
  Without `viewOf`, a mouse outside player one's view points at nothing.
- **A pinch zooms from where the pair came to rest**, so the spread it took
  to recognise it is not lost (it was a quarter of a child's pinch). Not when
  one finger was already looking around: that gap has panned the park.

## After review (`mp/w1-pointers-fix`)

The review found that a pinch one finger leads panned the park, then zoomed by
less, and that a pinch on a still thumb did not zoom and could walk her to the
thumb. Before this track no two fingers ever panned. What changed:

- **Two fingers that came down together never pan.** Each pointer has a
  `landing` number, shared with a finger of its view that could still be a tap
  when it came down (on the park, not yet dragged, down no longer than
  `TAP_MAX_MILLISECONDS`). `mayLook` refuses a finger while another of its
  landing is down. So a pinch that one finger leads is a zoom from rest, by
  the whole spread, as it was before the track.
- **A resting finger is one that was there longer than a tap lasts** before
  the next came down. Beside that one a finger looks around at once, as the
  track had it. Two tests gave their resting finger one millisecond; they now
  give it longer than a tap.
- **The thumb a pinch is anchored on.** Of two that came down together, the
  one that stays within its rest while the other drags away may be a tap for
  as long as a tap lasts. After that it is the anchor and the pair zooms
  (`pinchBegins`'s `anchored`).

The same event sequences through the original, the track and the fix
(callbacks counted; the second finger 10 ms after the first):

| gesture | original | track | fix |
|---|---|---|---|
| index leads by 24 px, then both spread | zoom x2.02 | 2 looks, x1.56 | zoom x2.02 |
| index 10 px a move, thumb 2 px | zoom x2.02 | 3 looks, x1.51 | zoom x2.02 |
| thumb rolls 3 px, index 120 px, over a second | zoom x1.86 | 11 looks | zoom x1.86 |
| the same in a quarter of a second, thumb lifts | zoom x1.86 | 11 looks, 1 tap | 1 tap |

`check:look-around` now has a pinch that one finger leads beside its even
one, which stayed green through all of this.

The fix in headless Chromium (software GL, CDP touch, the dev server at
`/spawn?pos=0,0&seed=5`), the review's own gestures, counted at the callbacks:

| gesture | the track (the review's run, and the table above) | fix |
|---|---|---|
| index leads, then both spread | 2 looks, 18 zooms | 19 zooms, target zoom 2.41 to 3.33 |
| anchored thumb, quarter of a second | 11 looks, 1 tap, no zoom | 1 tap, no zoom |
| anchored thumb, over a second | not tried | 7 zooms, 3.33 to 4.04, no tap |
| even pinch | 14 zooms | 14 zooms |
| thumb resting 900 ms, then a tap | 1 tap | 1 tap |
| thumb still resting, then a drag | 9 looks | 9 looks |
| two fingers tap at once | 2 taps | 2 taps |

## Seen in a real browser (headless Chromium, software GL, dev server)

Real mouse and CDP touch events at `/spawn?pos=0,0&seed=5`, counted at the
callbacks, this branch against the original `PointerControls.ts`:

| gesture | original | this branch |
|---|---|---|
| mouse click | 1 tap | 1 tap, same place |
| one finger tap | 1 tap | 1 tap, same place |
| thumb resting, then a tap | nothing | 1 tap |
| thumb resting, then a drag | 10 zooms | 9 look-arounds |
| two fingers spread | 20 zooms | 16 zooms |
| two fingers tap at once | nothing | 2 taps |

`check:walking`'s tap-to-move fails in this container **with the original
code too**: it waits only for `window.game`, and under software GL the loading
card is still over the canvas two minutes later, so its click lands on the
card. It says nothing either way about this branch here.

## Known limits

- A resting thumb that slips more than 6 px after the second finger lands
  makes that finger's drag a zoom (or nothing, until the gap changes by 18 px)
  where she meant to look around. That is what every second finger did before.
  There is no "still again after a while" rule.
- **A quick pinch on a thumb that stays within 6 px and lifts inside a tap's
  time is a tap at the thumb, and no zoom** (the last row above). Those are
  the events of a tap with the edge of a hand sliding beside it, which is the
  tap Jim asked not to lose; nothing in the events tells them apart. To put
  the zoom first instead, pass `anchored` for every pair that shares a
  landing: one line in `lookForPinch`, and the test "a finger sliding away
  from the tap it came down with" says what it costs.
- A finger that comes down within a tap's time of a still one and drags does
  nothing until the still one has outstayed a tap, then zooms. Before the
  track that drag zoomed from the start; on the track it looked around.
- Beside a finger that had been down longer than a tap, a lopsided pinch
  still pans first and zooms from there (x1.56 for the first row above). It
  cannot be told from a look-around whose resting thumb then slips, and the
  look-around is kept.
- Nothing here was tried on a real phone. The numbers are reasoned, not felt.
- `ui/ParkMap.ts` keeps its own pinch (on contact, `hadTwo`). Not moved onto
  `pinchGesture.ts`.
