import { CRUISER_COMFORT } from '../../../src/world/coaster/comfort';
import { cruiserFreeSpeed, cruiserSpeeds } from '../../../src/world/coaster/cruiserSpeed';

/**
 * **One gentle line of heights round a closed loop**, or the news that there is
 * none: the smoothest line through the heights that are fixed (the station, the
 * castle's windows) that keeps over the floor everywhere and inside
 * {@link CRUISER_COMFORT}, drawn towards the long soft waves it is given.
 *
 * Heights are metres from the planet's surface without its hills, so level means
 * level to a rider whatever the ground under her does. Pure arithmetic, no
 * chance in it. Build-time only.
 */
export interface GentleLineAsk {
  /** Metres of track between one height and the next. */
  readonly spacing: number;
  /** The least each height may be. */
  readonly floor: Float64Array;
  /** The heights that are fixed; NaN where the line is free. */
  readonly pinned: Float64Array;
  /** Where the line would go if it could. */
  readonly wanted: Float64Array;
  /** Metres along to the station's stop. */
  readonly station: number;
  /** The ground under each height, for how fast the cars are there. */
  readonly ground: Float64Array;
}

/** What the line is drawn to, of what a rider may feel: the curve through its points, and the ground as finished, take a little. */
const MARGIN = 0.88;
/** How hard the line is drawn to what is wanted, against staying straight. */
const PULL = 0.35;
/** Times the limits are set again for the speeds the last line gives. */
const SPEED_ROUNDS = 5;
const STEPS = 3000;
/** How far out of its limits a line may end and still be one, metres and shares of a limit. */
const SETTLED = 0.004;

export function gentleLine(ask: GentleLineAsk): Float64Array | null {
  let line: Float64Array = ask.wanted.map((w, i) => (Number.isNaN(ask.pinned[i]!) ? Math.max(w, ask.floor[i]!) : ask.pinned[i]!));
  let settled = false;
  for (let round = 0; round < SPEED_ROUNDS; round += 1) {
    const speed = cruiserSpeeds(line.map((h, i) => h - ask.ground[i]!), ask.spacing, ask.station);
    const bend = speed.map((v) => MARGIN * Math.min(CRUISER_COMFORT.bend, CRUISER_COMFORT.push / v ** 2));
    const twist = speed.map((v) => (MARGIN * CRUISER_COMFORT.jerk) / v ** 3);
    const next = smoothest(ask, bend, twist, line);
    line = next.line;
    settled = next.off <= SETTLED;
  }
  return settled ? line : null;
}

/** One round: the smoothest line within these limits, by ADMM on the quadratic it is. */
function smoothest(
  ask: GentleLineAsk,
  bend: Float64Array,
  twist: Float64Array,
  from: Float64Array,
): { readonly line: Float64Array; readonly off: number } {
  const { spacing: d, floor, pinned, wanted } = ask;
  const n = floor.length;
  const at = (i: number): number => ((i % n) + n) % n;
  // Four kinds of row, each scaled so its limit is one: height, slope, bend, twist.
  const rows = 4 * n;
  const slope = MARGIN * CRUISER_COMFORT.slope;
  const cells = (r: number): readonly (readonly [number, number])[] => {
    const i = r % n;
    switch (Math.floor(r / n)) {
      case 0:
        return [[i, 1]];
      case 1:
        return [[i, -1 / (d * slope)], [at(i + 1), 1 / (d * slope)]];
      case 2: {
        const k = 1 / (d * d * bend[i]!);
        return [[at(i - 1), k], [i, -2 * k], [at(i + 1), k]];
      }
      default: {
        const k = 1 / (d ** 3 * twist[i]!);
        return [[at(i - 1), -k], [i, 3 * k], [at(i + 1), -3 * k], [at(i + 2), k]];
      }
    }
  };
  const row = Array.from({ length: rows }, (_, r) => cells(r));
  const low = new Float64Array(rows).fill(-1);
  const high = new Float64Array(rows).fill(1);
  const weight = new Float64Array(rows).fill(4);
  for (let i = 0; i < n; i += 1) {
    const pin = pinned[i]!;
    low[i] = Number.isNaN(pin) ? floor[i]! : pin;
    high[i] = Number.isNaN(pin) ? Infinity : pin;
    weight[i] = Number.isNaN(pin) ? 20 : 4000;
  }
  // The cost: bend, each in its own limit, and the pull to what is wanted.
  const solve = new Float64Array(n * n);
  const add = (cs: readonly (readonly [number, number])[], w: number): void => {
    for (const [i, a] of cs) for (const [j, b] of cs) solve[i * n + j] = solve[i * n + j]! + w * a * b;
  };
  for (let i = 0; i < n; i += 1) {
    add(row[2 * n + i]!, 1);
    solve[i * n + i] = solve[i * n + i]! + PULL;
  }
  for (let r = 0; r < rows; r += 1) add(row[r]!, weight[r]!);
  factor(solve, n);

  const line = Float64Array.from(from);
  const held = new Float64Array(rows);
  const push = new Float64Array(rows);
  const read = (r: number): number => {
    let sum = 0;
    for (const [i, a] of row[r]!) sum += a * line[i]!;
    return sum;
  };
  for (let r = 0; r < rows; r += 1) held[r] = Math.min(high[r]!, Math.max(low[r]!, read(r)));
  const right = new Float64Array(n);
  let off = Infinity;
  for (let step = 0; step < STEPS; step += 1) {
    for (let i = 0; i < n; i += 1) right[i] = PULL * wanted[i]!;
    for (let r = 0; r < rows; r += 1) {
      const k = weight[r]! * held[r]! - push[r]!;
      for (const [i, a] of row[r]!) right[i] = right[i]! + a * k;
    }
    backSolve(solve, n, right);
    line.set(right);
    off = 0;
    for (let r = 0; r < rows; r += 1) {
      const is = read(r);
      const now = Math.min(high[r]!, Math.max(low[r]!, is + push[r]! / weight[r]!));
      push[r] = push[r]! + weight[r]! * (is - now);
      off = Math.max(off, Math.abs(is - now), Math.abs(now - held[r]!));
      held[r] = now;
    }
    if (off < SETTLED / 4) break;
  }
  return { line, off };
}

/** Cholesky, in place, lower half. */
function factor(m: Float64Array, n: number): void {
  for (let j = 0; j < n; j += 1) {
    for (let i = j; i < n; i += 1) {
      let sum = m[i * n + j]!;
      for (let k = 0; k < j; k += 1) sum -= m[i * n + k]! * m[j * n + k]!;
      m[i * n + j] = i === j ? Math.sqrt(sum) : sum / m[j * n + j]!;
    }
  }
}

function backSolve(m: Float64Array, n: number, x: Float64Array): void {
  for (let i = 0; i < n; i += 1) {
    let sum = x[i]!;
    for (let k = 0; k < i; k += 1) sum -= m[i * n + k]! * x[k]!;
    x[i] = sum / m[i * n + i]!;
  }
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = x[i]!;
    for (let k = i + 1; k < n; k += 1) sum -= m[k * n + i]! * x[k]!;
    x[i] = sum / m[i * n + i]!;
  }
}

/**
 * **How high over a fixed level the line can be `along` metres past it**, begun
 * level, staying gentle at the fastest a car goes: where the floor of the ride
 * begins, and how long the ground under a ramp must be kept clear.
 */
export function gentleRise(along: number): number {
  const speed = RAMP_SPEED;
  const most = MARGIN * MARGIN * Math.min(CRUISER_COMFORT.bend, CRUISER_COMFORT.push / speed ** 2);
  const quicker = (MARGIN * MARGIN * CRUISER_COMFORT.jerk) / speed ** 3;
  const steepest = MARGIN * MARGIN * CRUISER_COMFORT.slope;
  const step = 0.1;
  let rise = 0;
  let slope = 0;
  let bend = 0;
  for (let s = 0; s < along; s += step) {
    // Ease off in time to reach the steepest slope with no bend left.
    if (slope + bend ** 2 / (2 * quicker) >= steepest) bend = Math.max(0, bend - quicker * step);
    else bend = Math.min(most, bend + quicker * step);
    slope = Math.min(steepest, slope + bend * step);
    rise += slope * step;
  }
  return rise;
}

/** Metres of track a gentle climb of `rise` metres takes from level: {@link gentleRise} the other way round. */
export function gentleRamp(rise: number): number {
  let along = 0;
  while (gentleRise(along) < rise) along += 0.5;
  return along;
}

/** As fast as a car is beside its low stretches: seven metres under the highest point. */
const RAMP_SPEED = cruiserFreeSpeed(6.5);
