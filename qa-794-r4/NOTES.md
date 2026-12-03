# QA round 4 of #794, at 78126cbb (HALTED part-way by the coordinator)

All taps are real input (Playwright mouse / touchscreen), on the PR head's own dev server, seed 5, 3 pets.

## Checked, and passed
- **Own-building grid, from inside** (hotel, library, Reptile House, castle roof, castle hall) on Chromium desktop,
  Chromium 390x844 and WebKit 390x844: 2,921 taps on the building as drawn (painted picture + worn-grass plot).
  **2,921 refused "You're already here!", 0 taken, 0 unanswered**, she never moved. This includes the castle tower
  roofs and the hotel canopy and flag (taken in round 3), and round 3's WebKit plot-edge column.
  Taps on the picture's shadow in front of the castle/hotel door: about half are now refused (plot slop), the rest still walk
  her out to the lawn in front of the door — same as round 3, not on the building.
- **From the park, dense sweep of all 4 buildings, all 3 browsers**: every tap on the building went to its doormat or
  its entrance; 0 went anywhere else (round 3: 5-21 per browser). Walked to the end: the castle middle, back and
  tower roof all ended 0.33-0.35 m from the castle door; the hotel roof ended 0.33-0.35 m from the hotel door.
- **Just outside the picture, from the castle roof (desktop)**: 10 taps 3.0-5.8 px off the castle's roof line were
  all taken and walked her to the tapped lawn (behind the castle, which is where the tap was) — none swallowed by the
  2 px slop as "already here".

## NOT checked (halted)
- The 3-6 px ring from the hotel lobby and from the park, and on both phones.
- From inside another building, taps on the tower roofs and hotel roof (the park walks above cover the same hit test).
- Spot checks: iris then walk, pets, keyring, the chip behind the iris, console, and the production preview replay.
  (All passed in round 3 at 05d54e2d; this round's src diff touches ParkMap, parkMapArt, canvasSilhouette and,
  via main's #793 merge, IsoCamera.)

Library entrance leaving her in its doorway: unchanged and pre-existing on live (round 3).
