/**
 * **How fast a Skyride car goes on its own**: the one owner, for the ride
 * (`Coaster.ts`) and for the rule that keeps the ride gentle (`comfort.ts`).
 */

/** Up the chain lift to the highest point, metres a second. */
export const CHAIN_SPEED = 3.4;
const MIN_SPEED = 4.2;
const MAX_SPEED = 15;
/** Gentler than earth: a cosy park has cosy physics. */
export const CRUISER_GRAVITY = 6.5;

/** A car's own speed on the energy it has fallen, `drop` metres below the highest point. */
export function cruiserFreeSpeed(drop: number): number {
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.sqrt(2 * CRUISER_GRAVITY * Math.max(0, drop) + CHAIN_SPEED ** 2)));
}

/**
 * A car's speed at each of `over`, the track's heights over the ground every
 * `step` metres round the loop: the chain's from the station to the highest of
 * them, its own from there home. The castle and the station's brakes only slow it.
 */
export function cruiserSpeeds(over: ArrayLike<number>, step: number, station: number): Float64Array {
  const n = over.length;
  const from = Math.round(station / step);
  let crest = 0;
  for (let i = 1; i < n; i += 1) if (over[(from + i) % n]! > over[(from + crest) % n]!) crest = i;
  const speed = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const k = (from + i) % n;
    speed[k] = i < crest ? CHAIN_SPEED : cruiserFreeSpeed(over[(from + crest) % n]! - over[k]!);
  }
  return speed;
}
