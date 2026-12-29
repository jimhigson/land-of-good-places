import type { Vector3 } from 'three';
import type { FriendId } from './friends';
import { GONDOLA_EYE } from './carPlan';
import { SPACE_FROM } from './flight';

/**
 * **How each friend in space comes by**: from far off, right up to her front
 * window, there a good while, and on. Jim, 28 Dec 2026: *"Make sure space ri
 * pika and the turtles etc are large enough to see clearly and take up a lot of
 * the screen"*. One after another, so that none is ever before another; Space
 * RiPika, the first of them, then keeps her company to one side. A friend comes
 * nearer and goes: it never grows.
 *
 * `check:ferris-sights` measures them, looking straight ahead: at their nearest
 * seven tenths of the screen's shorter side across, for four seconds.
 */

/**
 * Seconds from when she is in space; degrees from straight ahead (left is more);
 * how high, as a share of the distance; how far from her eye, metres; and how far
 * it is turned from facing her, radians.
 */
type Key = readonly [at: number, bearing: number, up: number, away: number, turned: number];

/** A little under the middle of the picture as she sits, clear of the words at the top of it. */
const MID = -0.14;
/** RiPika is the tallest: lower by its ears. */
const RIPIKA_MID = -0.15;

/** The alien's saucer is under it, and not to be cut off. */
const ALIEN_MID = -0.115;

/**
 * Where RiPika waits while the others are by, and how far off: to the left of the
 * alien's head and over its hand on an upright screen, out beyond its hand on a
 * wide one, and never behind it.
 */
const UPRIGHT_REST = [17, 0.31, 22] as const;
const WIDE_REST = [35, 0.1, 16] as const;

const ripika = ([bearing, up, away]: readonly [number, number, number]): readonly Key[] => [
  [-1.5, -40, 0.25, 90, 0.5],
  [1.2, -2, RIPIKA_MID, 4.6, 0.1],
  [4, 0, RIPIKA_MID, 4.6, 0],
  [6.8, 1, RIPIKA_MID, 4.6, -0.1],
  [9.6, bearing, up, away, 0],
  // Aside a little more as the alien lifts both its arms to her.
  [12.6, bearing + 3, up, away, 0],
  [17, bearing + 1, up, away, 0],
  [30, bearing + 1, up, away, 0],
  [34, bearing + 45, up + 0.2, 22, 0.6],
  [40, bearing + 70, up + 0.3, 160, 0.6],
];
const OTHERS: Readonly<Record<Exclude<FriendId, 'ripika'>, readonly Key[]>> = {
  alien: [
    [6.6, -62, 0.2, 90, 0],
    [9.4, -2, ALIEN_MID, 4.95, 0],
    [12, 0, ALIEN_MID, 4.85, 0],
    [14.8, 1, ALIEN_MID, 4.95, 0],
    [17.6, -70, 0.1, 16, 0.5],
    [23, -110, 0.3, 170, 0],
  ],
  // From the left: the alien, still answering her, goes off to the right.
  nebula: [
    [13, 70, 0.2, 230, 0],
    [17.4, -1, MID, 15.6, 0],
    [20.2, 0, MID, 15.3, 0],
    [22.9, 0, MID, 15.6, 0],
    [26, 9, 0.16, 48, 0],
    [31, 12, 0.24, 130, 0],
    [36, 12, 0.24, 330, 0],
  ],
  turtles: [
    [22, -60, 0.1, 80, -0.9],
    [25.4, -2, MID, 5.6, -0.3],
    [28, 0, MID, 5.45, 0],
    [31, 2, MID, 5.6, 0.2],
    [33.6, -75, 0.05, 15, -1.9],
    [39, -115, 0.3, 160, -2.4],
  ],
};
/** An upright screen is narrow: there each stays this much further off, so that its sides are in the picture too. */
const UPRIGHT_FURTHER = 1.13;
/** The alien's arms are wide. */
const ALIEN_FURTHER = 1.19;
const UPRIGHT = ripika(UPRIGHT_REST);
const WIDE = ripika(WIDE_REST);

const keysOf = (id: FriendId, upright: boolean): readonly Key[] => (id === 'ripika' ? (upright ? UPRIGHT : WIDE) : OTHERS[id]);

/** Just before it comes up to her, on the ride's clock; null for a thing that is none of them. */
export function justBefore(id: string): number | null {
  return id === 'ripika' || Object.hasOwn(OTHERS, id) ? SPACE_FROM + keysOf(id as FriendId, false)[0]![0] + 0.5 : null;
}

/** It is out there. */
export function passing(id: FriendId, clock: number): boolean {
  const keys = keysOf(id, false);
  const t = clock - SPACE_FROM;
  return t > keys[0]![0] && t < keys[keys.length - 1]![0];
}

/** It has come right up, and is there still: what is newest of these is what everybody in the car looks at. */
export function closeBy(id: FriendId, clock: number): boolean {
  const t = clock - SPACE_FROM;
  const [, near, , last] = keysOf(id, false);
  return t > near![0] - 1.2 && t < last![0] + 1;
}

/** One part of the keys at `t`, through each key without a stop. */
function through(keys: readonly Key[], i: number, t: number, part: 1 | 2 | 3 | 4): number {
  const value = (k: Key): number => (part === 3 ? Math.log(k[3]) : k[part]);
  const [a, b] = [keys[i]!, keys[i + 1]!];
  const span = b[0] - a[0];
  const u = (t - a[0]) / span;
  const slope = (j: number): number => {
    const [p, q, r] = [keys[j - 1], keys[j]!, keys[j + 1]];
    if (!p || !r) return 0;
    const [before, after] = [(value(q) - value(p)) / (q[0] - p[0]), (value(r) - value(q)) / (r[0] - q[0])];
    // Never past a key and back: where it turns, it is still for a moment.
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const [u2, u3] = [u * u, u * u * u];
  const at = (2 * u3 - 3 * u2 + 1) * value(a) + (u3 - 2 * u2 + u) * span * slope(i) + (3 * u2 - 2 * u3) * value(b) + (u3 - u2) * span * slope(i + 1);
  return part === 3 ? Math.exp(at) : at;
}

/** Puts it `into` the car's own level space at `clock`; answers which way it faces, radians about up. `upright`: the screen is taller than wide. */
export function placeFriend(id: FriendId, clock: number, upright: boolean, into: Vector3): number {
  const keys = keysOf(id, upright);
  const t = Math.min(Math.max(clock - SPACE_FROM, keys[0]![0]), keys[keys.length - 1]![0]);
  let i = 0;
  while (i + 2 < keys.length && keys[i + 1]![0] <= t) i += 1;
  const bearing = (through(keys, i, t, 1) * Math.PI) / 180;
  const away = through(keys, i, t, 3) * (!upright ? 1 : id === 'alien' ? ALIEN_FURTHER : UPRIGHT_FURTHER);
  into.set(GONDOLA_EYE.x - Math.sin(bearing) * away, GONDOLA_EYE.y + through(keys, i, t, 2) * away, GONDOLA_EYE.z - Math.cos(bearing) * away);
  return bearing + through(keys, i, t, 4);
}
