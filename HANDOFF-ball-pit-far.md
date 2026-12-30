# perf/ball-pit-far

Jim, 30 December 2026: far off, the pit is one modelled solid with a ball-like texture, and its balls' physics stops at the same distance.

- `world/building/ballPitFar.ts`: the dome (since 26 December). `BallPit.chooseFor` picks it by a ball's size on the screen.
- `BallPit.stopPhysics` / `startPhysics`: people stop meeting the balls (`Physics.meetLoose`), the balls sleep; a tumbling heap is laid again as the park opened, a lot a frame. Also with the pit off the screen, or her indoors.
- `check:ball-pit-far` proves it; its header says how it was shown red.
- In the castle's hall the pit is out of sight unless it is through an open door in the picture (`CastleShow.hides`).
- The dome dips round whoever stands in it (`FarHeap.partFor`).
- Not done: near, solver iterations 4 to 1 saves 1.3 ms of 4.2 but a kick then sends the balls lower and further.
