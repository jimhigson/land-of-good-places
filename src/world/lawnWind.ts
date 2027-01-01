import { Vector2, Vector3 } from 'three';
import { CAMERA_YAW_DEGREES } from '../core/constants';
import { BREEZE_WAY, GUST_CROSSES, windAt, windBlows, type Wind } from './wind';

/**
 * **The park's wind (`wind.ts`), for the grass drawn on the lawn** (Jim, 31 December 2026: *"make it sway in the wind …
 * under a light breeze"*). The wind crosses the park as it is, so all of it at a moment is one line of numbers: what blows
 * a second further upwind is here a second later. The shader has that line, a number to a second, and looks up its own place.
 */
/** Seconds of it upwind of the park's middle, and as many downwind: 9 m each. */
const REACH = 13;
/** Numbers in the line. */
export const LAWN_GUSTS = 2 * REACH + 2;

export const lawnWind = {
  /** x: how hard it blows to the right on her screen; y: how hard, either way. Metres a second. */
  gusts: { value: Array.from({ length: LAWN_GUSTS }, () => new Vector2()) },
  /** From metres across and up her screen on the ground to a place in the line: `dot(at, xy) + z`. */
  way: { value: new Vector3() },
  /** Seconds, for what each blade does of its own. It stands still when the park does. */
  clock: { value: 0 },
};
export const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const yaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
lawnWind.way.value.set((cos * BREEZE_WAY.x - sin * BREEZE_WAY.z) / GUST_CROSSES, (-sin * BREEZE_WAY.x - cos * BREEZE_WAY.z) / GUST_CROSSES, REACH);

const _wind: Wind = { x: 0, z: 0 };
let second = Number.NaN;
let blew = Number.NaN;

/** A frame of `dt` seconds: none while the game is paused. */
export function blowLawn(dt: number): void {
  if (still || dt <= 0) return;
  lawnWind.clock.value += dt;
  const now = Math.floor(lawnWind.clock.value);
  lawnWind.way.value.z = REACH - (lawnWind.clock.value - now);
  if (now === second && windBlows.now === blew) return;
  second = now;
  blew = windBlows.now;
  lawnWind.gusts.value.forEach((gust, i) => {
    windAt(0, 0, now + REACH - i, _wind);
    gust.set(cos * _wind.x - sin * _wind.z, Math.hypot(_wind.x, _wind.z)).multiplyScalar(blew);
  });
}
