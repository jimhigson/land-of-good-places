import { Vector3 } from 'three';
import type { CoasterRoute } from '../../coaster/route';
import { drawnOnSphere } from '../../rail/sweptRail';
import { CASTLE_INNER_X, CASTLE_OUTER_X, toCastleLocal } from '../cruiserWindow';

/**
 * **Where the Skyride's middle line runs through the castle**, in the castle's
 * own metres, as drawn: what the raised floor is laid along.
 */
export interface CastlePass {
  /** The line's z where it crosses `x`. */
  zAt(x: number): number;
  /** The way she goes: +1 from west to east, -1 the other way. */
  readonly along: 1 | -1;
}

const STEP = 0.25;

/**
 * The pass, or null where there is nothing to lay a floor along: a route that
 * misses the castle, or one that does not go in at one side and straight out
 * at the other.
 */
export function castlePass(route: CoasterRoute): CastlePass | null {
  const span = route.castleSpan;
  if (!span) return null;
  const drawn = drawnOnSphere(route);
  const point = new Vector3();
  const line: { x: number; z: number }[] = [];
  for (let d = span.from; d <= span.to; d += STEP) {
    const { lx, lz } = toCastleLocal(drawn.pointAt(d, point));
    if (Math.abs(lx) <= CASTLE_OUTER_X + STEP) line.push({ x: lx, z: lz });
  }
  const first = line[0];
  const last = line[line.length - 1];
  if (!first || !last || Math.min(Math.abs(first.x), Math.abs(last.x)) < CASTLE_INNER_X || first.x * last.x > 0) return null;
  const along = last.x > first.x ? 1 : -1;
  if (along < 0) line.reverse();
  for (let i = 1; i < line.length; i += 1) if ((line[i]?.x ?? 0) <= (line[i - 1]?.x ?? 0)) return null;
  return {
    along,
    zAt(x) {
      let i = 1;
      while (i < line.length - 1 && (line[i]?.x ?? 0) < x) i += 1;
      const a = line[i - 1]!;
      const b = line[i]!;
      const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
      return a.z + (b.z - a.z) * t;
    },
  };
}
