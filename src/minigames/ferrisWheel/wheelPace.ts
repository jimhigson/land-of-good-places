/**
 * **How fast the Space Ferris Wheel turns**: one pace, for the wheel she
 * watches from the grass and for the one that carries her up. No `three`.
 */

const TAU = Math.PI * 2;
/** One full turn while it is turning, seconds, and how long it takes to get going or to stop. */
const TURN_SECONDS = 40;
const RAMP_SECONDS = 3.5;
const SPEED = TAU / TURN_SECONDS;

/** How long the wheel takes to go `by` radians round, from standing to standing. */
export function turnSeconds(by: number): number {
  return by / SPEED + RAMP_SECONDS;
}

/** How far it has come `t` seconds into a turn of `by` radians. */
export function turned(t: number, by: number): number {
  const whole = turnSeconds(by);
  if (t <= 0) return 0;
  if (t >= whole) return by;
  if (t < RAMP_SECONDS) return (SPEED * t * t) / (2 * RAMP_SECONDS);
  if (t < whole - RAMP_SECONDS) return SPEED * (t - RAMP_SECONDS / 2);
  return by - (SPEED * (whole - t) ** 2) / (2 * RAMP_SECONDS);
}

/** From 0 to 1 with nothing sudden at either end: neither the place, the speed nor the push jumps. */
export function eased(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}
