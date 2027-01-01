import { createHeldStick, type HeldStick, type PlayerHands } from '../../core/input/heldStick';

/**
 * Steering for the dodgems.
 *
 * The mini-game framework hands every game exactly one button, because one
 * button is the only control that works the same on a keyboard, a gamepad and a
 * small thumb (`minigames/types.ts`). A dodgem needs one thing more — *which
 * way* — so it reads the layer's held stick (`core/input/heldStick.ts`) besides.
 *
 * Four sources, merged into one screen-space direction:
 *
 * - **Touch/mouse**: a virtual stick anchored wherever the finger went down.
 *   Press and the car goes; slide your thumb and the car goes that way. Chosen
 *   over "drive towards where you are touching" because a thumb parked at the
 *   bottom of a phone would mean "reverse", and over on-screen arrow buttons
 *   because a six-year-old's thumb does not find a 44-pixel target while a car
 *   is being rammed.
 * - **Keys**: arrows or WASD.
 * - **Gamepad**: left stick, through the same radial dead-zone the park walks
 *   on (`core/input/InputSystem.ts`), so a gentle push is a gentle drive and
 *   the analogue range past the dead-zone is the full 0..1 either side of it.
 * - **Gamepad d-pad**: the same four directions as the keys.
 *
 * All four agree by construction: every one of them ends up adding to the same
 * `x`/`y` pair, which is then clipped to a unit circle — so a diagonal is a
 * diagonal whichever pair of things is pressed to make it, and no combination
 * drives faster than one direction alone.
 *
 * Pressing a direction also counts as "go", so a child who only ever presses
 * left still drives. Holding the button with no direction drives straight on.
 *
 * Screen axes: `x` right, `y` **up**. The game turns those into world metres
 * through `core/screenBasis.ts`, because only it knows where its camera is —
 * and this module knows nothing whatever about the car, which is the CONTROL
 * RULE holding: a direction is a direction, not a turn.
 */

export const createSteering = (hands?: PlayerHands): HeldStick => createHeldStick({ pad: 'drive', range: 62, deadzone: 9, ...(hands && { hands }) });
