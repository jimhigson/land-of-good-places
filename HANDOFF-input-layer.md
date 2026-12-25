# HANDOFF: input layer (#1067)

Agent: Opus 5.6 (chosen by the Overseer; Jim asked for Opus). Branch `feat/input-layer-1`, part 1 of 4 (merged, #1088). Part 2a, starting a game, is `feat/input-layer-2`; 2b, shops to Spooky House, is `feat/input-layer-3`.

- `core/input/Controls.ts`: ordered owners; the first to say yes has the frame's controls, then `InputSystem.silence()`. List: `Game.controlOwners`. Nobody: `Game.parkControls`.
- `core/input/HoldZoom.ts`: the one speed for held zoom, read through `InputSystem.zoomStep(dt)` (real seconds).
- `ParkMap.press/control/pressedOn/pickPointed`: focus, and the pointer for sticks and arrows.
- `core/input/Screens.ts`: everything made of buttons; a panel does `screens.add({...})` once. `screenLoop.ts` reads the controls until `Game.start`. `ui/NameKeyboard.ts` spells a name.
- `InputSystem.mouseInUse`: a mouse was the last thing used; on-screen buttons only a mouse needs show then (`ScreenControls.setRideEndVisible`).
- F is the second chip, R the third (`takeOtherChipPress`).
- 2c, `feat/input-layer-4`: hop, pause and leave buttons for a mouse (`ScreenControls`), Keeb-Kerb by mouse (`comeToMouse`), waving on the Ferris Wheel by Space or A, Escape at the telly. Part 3, `feat/input-layer-5`: `core/input/mouseLook.ts` (pointer lock), `heldStick.ts` (one stick for looking and dodgems), `ui/TiltQuestion.ts`, right stick or J L U K in the park.
- Next: 4, the check; Water Fight and Keeb-Kerb still listen for themselves. The brief is in the issue's comments.
