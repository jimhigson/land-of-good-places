/**
 * **A big ride's circuit as a closed run of points**, and the two things done
 * to any such run: spaced out evenly, and smoothed. Shared by the
 * rollercoaster's and the log flume's. A leaf: imports nothing.
 */
export type P3 = [number, number, number];
/** A point and a share, 0 to 1, that travels with it (the coaster's is how far into its loop it is). */
export type P4 = [number, number, number, number];

/** One place on the circuit: where, which way, and which way is up for whoever is in the train. */
export interface CircuitPoint {
  readonly s: number;
  readonly p: P3;
  readonly t: P3;
  /** Up for the riders: square to the track, and leant so the turn presses her into her seat. */
  readonly up: P3;
  /** The train's speed here, m/s. */
  readonly v: number;
  /** Seconds since the train left the station. */
  readonly time: number;
  /** What she feels: the pull through her seat, and what is left sideways, in gravities. */
  readonly pull: number;
  readonly side: number;
}

export const apart = (a: P4, b: P4): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** A closed run of points, evenly `step` apart along itself. */
export function evenly(points: readonly P4[], count: number): P4[] {
  const run = [0];
  for (let i = 0; i < points.length; i += 1) run.push(run[i]! + apart(points[(i + 1) % points.length]!, points[i]!));
  const total = run[points.length]!;
  const out: P4[] = [];
  let k = 0;
  for (let i = 0; i < count; i += 1) {
    const want = (i / count) * total;
    while (run[k + 1]! < want) k += 1;
    const a = points[k]!;
    const b = points[(k + 1) % points.length]!;
    const u = (want - run[k]!) / (run[k + 1]! - run[k]! || 1);
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
  }
  return out;
}

/** Points smoothed round the closed run by a bell `sigma` metres wide. */
export function smoothed(points: readonly P4[], step: number, sigma: number): P4[] {
  const reach = Math.ceil((3 * sigma) / step);
  const w: number[] = [];
  let sum = 0;
  for (let k = -reach; k <= reach; k += 1) {
    const g = Math.exp(-((k * step) ** 2) / (2 * sigma * sigma));
    w.push(g);
    sum += g;
  }
  const n = points.length;
  return points.map((_, i) => {
    const at: P4 = [0, 0, 0, 0];
    for (let k = -reach; k <= reach; k += 1) {
      const p = points[(((i + k) % n) + n) % n]!;
      const g = w[k + reach]! / sum;
      at[0] += p[0] * g;
      at[1] += p[1] * g;
      at[2] += p[2] * g;
      at[3] += p[3] * g;
    }
    return at;
  });
}
