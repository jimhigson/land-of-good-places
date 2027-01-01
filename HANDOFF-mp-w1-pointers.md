# HANDOFF: two-player wave 1, track C (pointers per view, smart multi-tap)

Branch `mp/w1-pointers`, from `1be0869`. Part of `HANDOFF-multiplayer.md`; read
that first. The model is the session's own: ask the session, it is not written
here. Not pushed, no pull request: the integrator merges it.

## What is here

- `src/core/input/pinchGesture.ts` owns **when two fingers are a pinch**:
  one has left a tap's slop (18 px), the other has left its rest (6 px), and
  the gap between them has changed by more than the slop. All measured from
  where each was when the later one came down.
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
- A pinch with one finger kept within 6 px of where it was looks around
  instead of zooming.
- Nothing here was tried on a real phone. The numbers are reasoned, not felt.
- `ui/ParkMap.ts` keeps its own pinch (on contact, `hadTwo`). Not moved onto
  `pinchGesture.ts`.
