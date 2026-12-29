/**
 * **How fast the Space Ferris Wheel turns**: one pace, for the wheel she
 * watches from the grass and for the one that carries her up. No `three`.
 */

const TAU = Math.PI * 2;
/** One full turn while it is turning, seconds, and how long it takes to get going or to stop. */
const TURN_SECONDS = 40;
const RAMP_SECONDS = 3.5;
export const TURN_SPEED = TAU / TURN_SECONDS;
const SPEED = TURN_SPEED;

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

/** When it has come `by` radians round, seconds into a turn: past its getting going and before its stopping. */
export function turnedAt(by: number): number {
  return by / SPEED + RAMP_SECONDS / 2;
}

/** From 0 to 1 with nothing sudden at either end: neither the place, the speed nor the push jumps. */
export function eased(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/** A turn to bring a car to the launch pad: from this time to that one, and where the wheel is meanwhile. */
export interface Fetching {
  readonly from: number;
  readonly to: number;
  angleAt(time: number): number;
}

/** How hard a fetching turn may push, radians a second a second: the cars must not swing to their stops. */
const FETCH_PUSH = 0.26;

/** Turns the wheel `by` radians from `angle` at time `from`, where it was going `speed`; it comes to rest there. */
export function fetching(from: number, angle: number, by: number, speed: number): Fetching {
  // `eased` pushes hardest at 5.77 times its distance over its time squared; stopping, at 6 times the speed over the time.
  const long = Math.max(0.3, Math.sqrt((5.78 * Math.abs(by)) / FETCH_PUSH), (6 * Math.abs(speed)) / FETCH_PUSH);
  return {
    from,
    to: from + long,
    angleAt(time) {
      const x = Math.min(1, Math.max(0, (time - from) / long));
      // Its own speed dies away as the turn takes over.
      return angle + by * eased(x) + speed * long * x * (1 - x) ** 3;
    },
  };
}
