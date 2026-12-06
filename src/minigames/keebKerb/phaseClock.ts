/**
 * **When a moment in a phase is reached**: the one test Keeb-Kerb's cards use
 * to come up exactly once ("Hooray!", "You did it!", `KeebKerb.ts`).
 *
 * It keeps the clock's own value from before the frame and asks whether the
 * moment lies between the two. It used to take the frame's `dt` back off the
 * clock instead (`t > at && t - dt <= at`), and in floating point `t - dt` is
 * not always the value the clock had: on a 60 Hz vsync with the browser's
 * coarsened stamps the clock often reaches 0.6 s within a rounding of it, and
 * then no frame "crossed" and the card never came (#855; the claw machine's
 * capsule had the same fault, #851).
 */
export function crossed(before: number, now: number, at: number): boolean {
  return before < at && now >= at;
}

/** Longest frame the game catches up on: a stall should not become a teleport. */
export const KEEB_MAX_FRAME = 0.1;
