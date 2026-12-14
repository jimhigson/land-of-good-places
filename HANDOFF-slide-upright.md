# Handoff: slide trackside cameras keep the park upright

Branch `fix/slide-cameras-upright`, worktree `.claude/worktrees/slide-upright`.

## The ask
Jim on park 2: "why does the camera go on its side at the end of that run?"
Every trackside picture must keep the planet's up (at the eye) near the top of
the picture, without #680's flip or a spinning picture.

## Cause (measured)
`SlideShotDirector.update` sets `camera.up = shot.up`, and `shot.up` is
`panAxisFor`'s normal to the fan of sight lines. When she moves down/away
across the frame (a vertical fan) that normal is horizontal, so the picture's
up is horizontal: on its side. `pnpm run measure:slide-upright` on main
(director's own camera, 60 Hz, all 16 checked-in parks): worst tilt 50-180
degrees on EVERY park (park 2: 178.5 deg on beat 7, the ball-pit shot), worst
roll 8.5-12.7 deg/s. Before-table: scratch `upright-before.txt`.

## Findings so far
- Upright pan axis (planet up) => tilt 0 by construction, but roll about the
  lens axis = azimuth rate x sin(depression). The current search's eyes are
  steep and broadside, so upright roll on the best visible eye is 40-90 deg/s
  (check:slide-rider gates 0.5 deg/frame = 30 deg/s).
- Widening the search (anchors past the beat ends, eyes swung +-60 deg off
  square, standoff to 16 m, elevation floor 40) finds upright eyes under
  24 deg/s on most beats; a few beats (park 5 beat 1, park 8 beats 1 & 7)
  have none (rail hides her at the beat start for every low-roll eye).
- Next: quantify a blended axis (upright -> fan normal, tilt measured in the
  image) to see what tilt ceiling makes every beat feasible.

## Scratch (not committed)
scripts/_explore-upright.mts, scripts/_explore2.mts, scripts/_why.mts,
scripts/_geom.mts, scripts/_cmp.mts
