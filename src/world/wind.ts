import { smoothstep } from '../core/mathUtils';
import { WIND_ALONG } from './bowColour';

/**
 * **The wind over the park**: what it is at a place and a time, for anything
 * that moves in it — Jim, 26 Dec 2026: *"I think we need some simulated wind
 * with mild gusts."*
 *
 * A steady breeze, the way the mist and the rain already drift
 * ({@link WIND_ALONG}, the one owner of that), and mild gusts on it: one every
 * several seconds, up quickly and away slowly, each a little stronger or weaker
 * and from a little to one side. A gust crosses the park with the wind, so it
 * comes to things upwind first. The same place and moment always have the same
 * wind: nothing here is drawn from chance or kept between calls.
 *
 * In plan: `x` and `z` in metres a second, along the ground wherever it is asked
 * for. Whoever uses it lays it on their own piece of the planet.
 */
export interface Wind {
  x: number;
  z: number;
}

const [ALONG_X, ALONG_Z] = ((): readonly [number, number] => {
  const [x = 1, z = 0] = (WIND_ALONG.match(/-?\d+(?:\.\d+)?/g) ?? []).slice(1).map(Number);
  const long = Math.hypot(x, z) || 1;
  return [x / long, z / long];
})();
/** The way the breeze blows, one metre of it,. */
export const BREEZE_WAY = { x: ALONG_X, z: ALONG_Z } as const;

/** The breeze, metres a second. */
export const BREEZE = 1.5;
/** A gust comes about this often, seconds, and lasts from the first of these to the second. */
const GUST_EVERY = 8;
const GUST_LASTS = [3.6, 6] as const;
/** How much a gust adds, metres a second, from and to; and how far to one side it may come from, radians. */
const GUST_ADDS = [1.3, 3] as const;
const GUST_TURNS = 0.7;
/** How fast a gust crosses the park, metres a second. */
const GUST_CROSSES = 9;

/** A number from 0 to 1 that is always the same for the same two. */
function chance(gust: number, which: number): number {
  const n = Math.sin(gust * 127.1 + which * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** The gusts alone, over the breeze, at `(x, z)` and `seconds`. */
export function gustAt(x: number, z: number, seconds: number, into: Wind): Wind {
  const here = seconds - (x * ALONG_X + z * ALONG_Z) / GUST_CROSSES;
  const now = Math.floor(here / GUST_EVERY);
  into.x = 0;
  into.z = 0;
  // The one that began last, and this one.
  for (let gust = now - 1; gust <= now; gust += 1) {
    const lasts = GUST_LASTS[0] + (GUST_LASTS[1] - GUST_LASTS[0]) * chance(gust, 1);
    const u = (here - gust * GUST_EVERY - chance(gust, 2) * 3) / lasts;
    if (u <= 0 || u >= 1) continue;
    const adds = (GUST_ADDS[0] + (GUST_ADDS[1] - GUST_ADDS[0]) * chance(gust, 3)) * smoothstep(0, 0.3, u) * (1 - smoothstep(0.45, 1, u));
    const turn = (chance(gust, 4) * 2 - 1) * GUST_TURNS;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    into.x += (ALONG_X * c - ALONG_Z * s) * adds;
    into.z += (ALONG_X * s + ALONG_Z * c) * adds;
  }
  return into;
}

/** The wind, breeze and gusts, at `(x, z)` and `seconds`. */
export function windAt(x: number, z: number, seconds: number, into: Wind): Wind {
  gustAt(x, z, seconds, into);
  into.x += ALONG_X * BREEZE;
  into.z += ALONG_Z * BREEZE;
  return into;
}
