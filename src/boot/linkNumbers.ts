import { Vector3 } from 'three';

/**
 * **The numbers in a link a developer typed** (`/spawn?pos=`, `/view?camPos=`,
 * `facing=`, `timeOfDay=`), read for `main.ts`'s deep links. Typed by hand,
 * often off a screenshot: nothing here throws, and what cannot be read is
 * absent.
 */

/**
 * `"x,z"` or `"x,y,z"` -> a point, or null if missing/malformed.
 *
 * Two numbers is the horizontal pair with the height left to the ground; three
 * is `x,y,z` in the same order `/view`'s `camPos` takes, so a coordinate
 * copied from one URL to the other means the same thing in both.
 */
export function parseSpawnPoint(text: string | null): { x: number; y?: number; z: number } | null {
  if (!text) return null;
  const parts = text.split(',').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  // Destructured rather than indexed, because `noUncheckedIndexedAccess` is on:
  // `parts[0]` is `number | undefined` and a length check on its own does not
  // narrow it. Naming them makes one guard serve as both the runtime check and
  // the type one, rather than a cast asserting what the length already implies.
  const [first, second, third] = parts;
  if (first === undefined || second === undefined) return null;
  if (parts.length === 2) return { x: first, z: second };
  if (parts.length === 3 && third !== undefined) return { x: first, y: second, z: third };
  return null;
}

/** "90" -> the same angle in radians. Anything unreadable is treated as absent. */
export function parseDegrees(text: string | null): number | undefined {
  if (!text) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  return value * (Math.PI / 180);
}

/** "0.6" -> 0.6, clamped to 0..1. Anything else is treated as absent. */
export function parseUnitFraction(text: string | null): number | undefined {
  if (!text) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(1, Math.max(0, value));
}

/** "x,y,z" -> a Vector3, or null if missing/malformed — never throws on a hand-typed URL. */
export function parseVector3(text: string | null): Vector3 | null {
  if (!text) return null;
  const parts = text.split(',').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Vector3(parts[0], parts[1], parts[2]);
}

/** "HH:MM" -> a [0,1) fraction of a day, the same clock `DayNight` keeps. */
export function parseClockFraction(text: string | null): number | undefined {
  if (!text) return undefined;
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return (hours * 60 + minutes) / (24 * 60);
}
