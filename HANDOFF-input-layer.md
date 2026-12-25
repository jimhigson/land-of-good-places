# HANDOFF: input layer (#1067)

Agent: Opus 5.6 (chosen by the Overseer; Jim asked for Opus). Branch `feat/input-layer-1`, part 1 of 4.

- `core/input/Controls.ts`: ordered owners; the first to say yes has the frame's controls, then `InputSystem.silence()`. List: `Game.controlOwners`. Nobody: `Game.parkControls`.
- `core/input/HoldZoom.ts`: the one speed for held zoom, read through `InputSystem.zoomStep(dt)` (real seconds).
- `ParkMap.press/control/pressedOn/pickPointed`: focus, and the pointer for sticks and arrows.
- Next: part 2 (audit rows, controller start-of-game first), 3 (looking around), 4 (the check). The brief is in the issue's comments.
