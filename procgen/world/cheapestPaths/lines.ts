/** The lines and spots the paths are worked out in, on the park's plan. */
import { drawnCurveOf, curvePoints, pathDivisions, type PathEdge, type RouteDefinition } from '../../../src/world/paths';

export type Spot = readonly [number, number];
export interface Place {
  readonly id: string; readonly x: number; readonly z: number;
  /** The ride this is the way in or the way out of, where they are two places. */
  readonly halfOf?: string;
  /** Which way she goes on from here to get in, where that is laid already: to a door, a counter, a platform. */
  readonly onTo?: readonly [number, number];
}
/** Two ways out of one spot at less than this angle make a sharp corner, radians. */
const SHARP = (80 * Math.PI) / 180;
/**
 * What the corner between two ways out of one spot costs, each a length of 1, in seconds: nothing from 80 degrees up,
 * 50 at 60, 150 at 45, 300 at 30. (Jim, 2 January 2027, of the Planetarium's: "we need a high cost on junctions at very
 * sharp angles, this looks un-natural".)
 */
export const sharpCosts = (u: readonly [number, number], v: readonly [number, number]): number => {
  const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
  return angle >= SHARP ? 0 : 400 * (SHARP - angle) ** 2;
};

/**
 * How many of the journeys between two places are made here: each way counts half. A ride with a way in and a way out
 * has only the journeys to it at the one and from it at the other (Jim, 2 January 2027), and none between the two.
 */
export const journeys = (a: Place, b: Place): number => (a.halfOf !== undefined && a.halfOf === b.halfOf ? 0 : (a.halfOf === undefined ? 1 : 0.5) * (b.halfOf === undefined ? 1 : 0.5));
/** Whether a path must come to it: to everywhere but the fountain, which stands in its own paving. */
export const wantsPath = ({ id }: Place): boolean => id !== 'plaza';

export const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a map of the park
export const lengthOf = (line: readonly Spot[]): number => line.reduce((sum, p, i) => sum + (i ? far(line[i - 1]!, p) : 0), 0);

/** The line with a point at least every `step` metres. */
export const along = (line: readonly Spot[], step: number): Spot[] => {
  const out: Spot[] = [line[0]!];
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const n = Math.max(1, Math.ceil(far(a, b) / step));
    for (let s = 1; s <= n; s += 1) out.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]);
  }
  return out;
};

const drawnOf = new WeakMap<RouteDefinition, Spot[]>();
/** A route's middle line as it is drawn. */
export function lineOf(route: RouteDefinition): Spot[] {
  let line = drawnOf.get(route);
  if (!line) {
    const curve = drawnCurveOf(route);
    const drawn = curve ? curvePoints(curve, pathDivisions(curve)).map(({ x, z }): Spot => [x, z]) : route.points.map(([x, z]): Spot => [x, z]);
    drawnOf.set(route, (line = along(drawn, 0.5)));
  }
  return line;
}

/** The nearest point of any of these lines, and how far it is. */
export function nearestOn(lines: readonly (readonly Spot[])[], p: Spot): { at: Spot; off: number } {
  let best: Spot = p;
  let off = Infinity;
  for (const line of lines) for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const d2 = dx * dx + dz * dz;
    const t = d2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / d2)) : 0;
    const q: Spot = [a[0] + dx * t, a[1] + dz * t];
    const d = far(p, q);
    if (d < off) [best, off] = [q, d];
  }
  return { at: best, off };
}

/** The same line with every point that is not a corner out. */
export function straightened(line: readonly Spot[], slack: number): Spot[] {
  if (line.length < 3) return [...line];
  const [a, b] = [line[0]!, line[line.length - 1]!];
  let worst = { i: 0, off: 0 };
  for (let i = 1; i < line.length - 1; i += 1) {
    const { off } = nearestOn([[a, b]], line[i]!);
    if (off > worst.off) worst = { i, off };
  }
  if (worst.off <= slack) return [a, b];
  return [...straightened(line.slice(0, worst.i + 1), slack), ...straightened(line.slice(worst.i), slack).slice(1)];
}

/** A path along these points, which joins the others at both its ends. */
export const pathOf = (name: string, points: readonly Spot[], width: number, from = 'ring', to = 'ring'): PathEdge => ({ from, to, paved: true, route: { name, width, closed: false, points: points.map(([x, z]) => [x, z]) } });
