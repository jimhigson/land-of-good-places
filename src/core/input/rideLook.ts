/**
 * Look-around control for a **first-person ride**: drag anywhere to turn, or use
 * the keyboard.
 *
 * This is the ferris wheel's control, moved here **verbatim** — same deadzone,
 * same range, same signs — because ARCHITECTURE-DECISIONS Decision 4 §8 says
 * extract, never rewrite: its directions are family-confirmed and the train and
 * the coaster get *this* one rather than a second opinion. What reads it is
 * {@link RideCamera} in `core/RideCamera.ts`, which is what a ride should
 * actually reach for; this file is only the reading. `check:ride-camera` hashes
 * the result of the two together.
 *
 * The same stick as the dodgems' (`heldStick.ts`) — a child who has already
 * driven the dodgems should not have to learn a new way of holding the screen. The differences are only in what the reading *means*:
 * a dodgem's stick is a *direction to travel*; here it sets a **turn rate**,
 * so the further from where the finger went down, the faster the view spins,
 * and letting go — or bringing the finger back to the middle — lets it drift
 * to a stop rather than snapping back.
 *
 * **This is the one kind of control the CONTROL RULE carves out.** Turning by
 * holding a direction is banned everywhere in the game (GAME_DESIGN.md; the
 * reasoning and the shared movement basis live in `core/screenBasis.ts`) —
 * *except* in first person, which is exactly what this ride is. Nothing here
 * moves the gondola; it only points the child's eyes. The same carve-out
 * covers the first-person train and the coaster, and nothing else. If you are
 * copying this file for a ride the player looks *at* rather than *out of*, you
 * want the dodgems' reading of the stick instead.
 *
 * **Why `dragging` matters.** The framework's hold gesture — press anywhere,
 * and after {@link HOLD_SECONDS} you go home — is *also* "press anywhere",
 * and a child dragging their view around is pressing the whole time they do
 * it. Without a way to tell the two gestures apart, looking around for a
 * second and a half would send you home by accident. So this module tracks
 * whether the finger has actually travelled past a small deadzone since it
 * touched down, and the ride only counts held time towards going home while
 * it has not — resting a thumb still leaves early; sliding it looks around.
 *
 * **And a gamepad's right stick**, the way a pad looks round in every
 * first-person game (Jim, 21 Dec 2026, in the hot air balloon: *"can't even
 * look down"*). A right stick means nothing else anywhere in the park. The
 * d-pad is left alone. Through the park's own radial dead-zone, so a gentle
 * push is a gentle turn.
 *
 * **The left stick looks too** (Jim, 25 Dec 2026), because it is the one a
 * child reaches for first. It stays free on every ride that reads this file:
 * these are first-person or chase views, where nothing steers with it — and
 * the keyboard's A/D and W/S, which the left stick stands in for, already look.
 *
 * **A mouse does not drag**: it turns her head directly (`mouseLook.ts`), and
 * drags only in a browser that will not let the pointer go.
 */

import { createHeldStick, type HeldStick, type PlayerHands, type StickReading } from './heldStick';
import { mouseLook } from './mouseLook';

/** Turn rate: `x` is drag-right, `y` is drag-up. */
export type LookReading = StickReading;
export type LookControl = HeldStick;

/** `hands`: with two players, whose drag it is and where on the page (`PlayerHands`). */
export function createLookControl(hands?: PlayerHands): LookControl {
  return createHeldStick({
    pad: 'sticks',
    range: 70,
    deadzone: 10,
    ignore: (event) => event.pointerType === 'mouse' && mouseLook.works,
    ...(hands ? { hands } : {}),
  });
}
