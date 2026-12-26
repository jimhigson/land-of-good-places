import { Matrix3, Vector3 } from 'three';
import { DEG, TAU } from '../../core/mathUtils';
import { underTest } from '../../core/season';
import { PARK_LATITUDE } from './compass';

/**
 * **Which way the sky is turned**: the real date and the park's clock in, one
 * rotation out. Good to about a degree, which is all a child or a telescopeless
 * father can tell; precession since the year 2000 (a third of a degree) and the
 * equation of time are left out.
 */

/** What the sky is dated under a check, so no check depends on the day it runs. */
const CHECK_DATE = '2026-12-26';

/** The date the sky is drawn for: today, or `?date=2027-06-21`. Read once, as the season is. */
const ASKED_DATE: Date | null = (() => {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search ?? '').get('date');
  const date = asked ? new Date(`${asked}T12:00:00Z`) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
})();
export const SKY_DATE: Date = ASKED_DATE ?? (underTest() ? new Date(`${CHECK_DATE}T12:00:00Z`) : new Date());

/** The moment it really is; `null` where the date is asked for or a check is running, and the time of day means nothing. */
export const realMoment = (): Date | null => (ASKED_DATE || underTest() ? null : new Date());

/** How far the Earth's axis leans, radians. */
const TILT = 23.44 * DEG;

/** Days from 1 January 2000, noon. */
const daysSince2000 = (date: Date): number => (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 86_400_000;

/** Where the sun is among the stars: right ascension and declination, radians. */
export function sunAmongStars(date: Date): { readonly ra: number; readonly dec: number } {
  const d = daysSince2000(date);
  const mean = (357.529 + 0.98560028 * d) * DEG;
  const longitude = (280.459 + 0.98564736 * d + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean)) * DEG;
  return {
    ra: (Math.atan2(Math.cos(TILT) * Math.sin(longitude), Math.cos(longitude)) + TAU) % TAU,
    dec: Math.asin(Math.sin(TILT) * Math.sin(longitude)),
  };
}

/**
 * The right ascension that is due south (or due north, under the pole) now,
 * radians. `clock` is the park's day, 0 to 1 from midnight: the sun's own at
 * noon, the opposite at midnight, and once round in a park day.
 */
export function meridianRa(date: Date, clock: number): number {
  return sunAmongStars(date).ra + (clock - 0.5) * TAU;
}

/** The right ascension overhead's line, due north and south, at a real moment and a real longitude (degrees east), radians. */
export function meridianAt(moment: Date, longitude: number): number {
  return ((((280.46062 + 360.98564736629 * daysSince2000(moment) + longitude) * DEG) % TAU) + TAU) % TAU;
}

/** How high the sun stands, radians, with `meridian` due south, seen from `latitude` degrees north. */
export function sunHeight(date: Date, meridian: number, latitude: number): number {
  const { ra, dec } = sunAmongStars(date);
  return Math.asin(Math.sin(latitude * DEG) * Math.sin(dec) + Math.cos(latitude * DEG) * Math.cos(dec) * Math.cos(meridian - ra));
}

/** A star's place on the sky (degrees, as catalogues give it) as a unit vector: +X the March equinox, +Z the pole. */
export function equatorial(raDegrees: number, decDegrees: number, into = new Vector3()): Vector3 {
  const ra = raDegrees * DEG;
  const dec = decDegrees * DEG;
  return into.set(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec));
}

/** Turns an {@link equatorial} direction into a world one, for the sky at `meridian` seen from the park, or from another `latitude` (degrees north). */
export function starsToWorld(meridian: number, into: Matrix3, latitude = PARK_LATITUDE): Matrix3 {
  const s = Math.sin(meridian);
  const c = Math.cos(meridian);
  const sinLat = Math.sin(latitude * DEG);
  const cosLat = Math.cos(latitude * DEG);
  // Rows: east (+X), up (+Y), south (+Z) — `compass.ts`.
  return into.set(
    -s, c, 0,
    cosLat * c, cosLat * s, sinLat,
    sinLat * c, sinLat * s, -cosLat,
  );
}
