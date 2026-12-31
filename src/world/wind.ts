import { smoothstep } from '../core/mathUtils';
import { WIND_ALONG } from './bowColour';

/**
 * **The wind over the park**: what it is at a place and a time, for anything
 * that moves in it — Jim, 26 Dec 2026: *"I think we need some simulated wind
 * with mild gusts."*
 *
 * A breeze the way the mist and the rain already drift ({@link WIND_ALONG}, the
 * one owner of that), that freshens and falls and veers a little and never drops
 * to nothing; and gusts on it, as Jim asked again on 29 December: *"a variable
 * wind which varies but never goes to zero with stochastic gusts"*. A gust comes
 * after two seconds or after twenty, mostly mild and now and then a good one, up
 * quickly and away slowly, from a little to one side. All of it crosses the park
 * with the wind, so it comes to things upwind first. The same place and moment
 * always have the same wind: it is as irregular as chance, and none of it is
 * drawn from chance or kept between calls.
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

/** The breeze, metres a second, on the whole; the share of that it rises and falls by, slowly and less slowly; and how far it veers, radians. */
export const BREEZE = 1.5;
const BREEZE_VARIES = [0.4, 0.18] as const;
const BREEZE_VEERS = 0.45;
/** How long each of those takes to change its mind, seconds. */
const BREEZE_TAKES = [9.7, 3.9, 14.3] as const;
/** There may be a gust in every one of these, seconds, starting anywhere in it; this share of them have one. */
const GUST_EVERY = 4.7;
const GUST_SHARE = 0.6;
/** How long it lasts, seconds, from and to. */
const GUST_LASTS = [1.8, 6] as const;
/** The gusts that began this many before the present one may still be blowing. */
const GUST_LOOKS_BACK = Math.ceil(GUST_LASTS[1] / GUST_EVERY);
/** How much a gust adds, metres a second, from and to: most are nearer the first. The most of any two together. */
const GUST_ADDS = [0.8, 3.4] as const;
const GUST_MOST = 3.4;
/** How far to one side it may come from, radians. */
const GUST_TURNS = 0.7;
/** How fast a gust crosses the park, metres a second. */
export const GUST_CROSSES = 9;

/**
 * How hard it blows on whatever grows, beside a fair day's: a light breeze then, livelier in rain, and still once snow
 * falls or lies. `World` keeps it. What flies has the fair day's wind in any weather.
 */
export const windBlows = { now: 1 };
export function windInWeather({ rain, snow, lying }: { readonly rain: number; readonly snow: number; readonly lying: number }): void {
  windBlows.now = (1 + 0.7 * rain) * (1 - Math.max(snow, lying));
}

/** A number from 0 to 1 that is always the same for the same two. */
function chance(gust: number, which: number): number {
  const n = Math.sin(gust * 127.1 + which * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Somewhere from -1 to 1, changing smoothly, with a new place to go to every `takes` seconds. */
function wander(seconds: number, takes: number, which: number): number {
  const from = Math.floor(seconds / takes);
  const a = chance(from, which);
  return (a + (chance(from + 1, which) - a) * smoothstep(0, 1, seconds / takes - from)) * 2 - 1;
}

/** The gusts alone, over the breeze, at `(x, z)` and `seconds`. */
export function gustAt(x: number, z: number, seconds: number, into: Wind): Wind {
  const here = seconds - (x * ALONG_X + z * ALONG_Z) / GUST_CROSSES;
  const now = Math.floor(here / GUST_EVERY);
  into.x = 0;
  into.z = 0;
  for (let gust = now - GUST_LOOKS_BACK; gust <= now; gust += 1) {
    if (chance(gust, 5) > GUST_SHARE) continue;
    const lasts = GUST_LASTS[0] + (GUST_LASTS[1] - GUST_LASTS[0]) * chance(gust, 1);
    const u = (here - (gust + chance(gust, 2)) * GUST_EVERY) / lasts;
    if (u <= 0 || u >= 1) continue;
    const strong = chance(gust, 3);
    const adds = (GUST_ADDS[0] + (GUST_ADDS[1] - GUST_ADDS[0]) * strong * strong) * smoothstep(0, 0.3, u) * (1 - smoothstep(0.45, 1, u));
    const turn = (chance(gust, 4) * 2 - 1) * GUST_TURNS;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    into.x += (ALONG_X * c - ALONG_Z * s) * adds;
    into.z += (ALONG_X * s + ALONG_Z * c) * adds;
  }
  const much = Math.hypot(into.x, into.z);
  if (much > GUST_MOST) {
    into.x *= GUST_MOST / much;
    into.z *= GUST_MOST / much;
  }
  return into;
}

/** The wind, breeze and gusts, at `(x, z)` and `seconds`. */
export function windAt(x: number, z: number, seconds: number, into: Wind): Wind {
  gustAt(x, z, seconds, into);
  const here = seconds - (x * ALONG_X + z * ALONG_Z) / GUST_CROSSES;
  const blows = BREEZE * (1 + BREEZE_VARIES[0] * wander(here, BREEZE_TAKES[0], 6) + BREEZE_VARIES[1] * wander(here, BREEZE_TAKES[1], 7));
  const veers = BREEZE_VEERS * wander(here, BREEZE_TAKES[2], 8);
  const c = Math.cos(veers);
  const s = Math.sin(veers);
  into.x += (ALONG_X * c - ALONG_Z * s) * blows;
  into.z += (ALONG_X * s + ALONG_Z * c) * blows;
  return into;
}

/** The air in a room, metres a second at the most: nothing blows there, and nothing that floats is ever quite still. */
const DRAUGHT = 0.5;
export function draughtAt(seconds: number, which: number, into: Wind): Wind {
  into.x = Math.sin(seconds * 0.7 + which * 2) * DRAUGHT;
  into.z = Math.sin(seconds * 0.43 + which) * DRAUGHT;
  return into;
}
