/**
 * **The log flume's circuit, as pure geometry** — Jim, 25 Dec 2026: *"a log
 * flume with a drop, and a fixed circuit back around to the start."*
 *
 * One fixed design in the ride's own frame: metres, +y up from the ground at
 * the middle of the plot, x along the station, z across towards the path. It
 * winds inwards and never crosses itself: out of the station and round the
 * outside to the lift, up along the back, a winding float along the top, one
 * drop down the middle into the pool, and round the pool to the station.
 *
 * The water carries the logs, so their speed is the water's
 * ({@link FlumePoint.v}); only the drop is gravity's, and the pool takes that
 * speed off again.
 */

/** The water in the pool, the station and round to the lift, over the ground; and along the top. */
export const FLUME_WATER = 0.8;
export const FLUME_TOP = 12;
const GRAVITY = 9.81;
/** How much of its fall the drop's wet slope takes back. */
const SLOPE_DRAG = 0.05;
/** How fast the water runs: past the platform, round to the lift, up it, along the top, and out of the pool, m/s. */
export const FLUME_STATION_SPEED = 1.3;
const DRIFT_SPEED = 2.2;
export const FLUME_LIFT_SPEED = 2.4;
const TOP_SPEED = 2.6;
const POOL_SPEED = 2;
/** How hard the pool's water slows a log, m/s²: as it hits, and the more gently the slower it goes. */
const POOL_BRAKING = 9.5;

/** The lanes the circuit runs along, by z. */
export const FLUME_STATION_LANE = 7;
export const FLUME_LIFT_LANE = -12;
const LANE_TOP = -7.5;
export const FLUME_DROP_LANE = -3;
/** Where the lanes turn. */
const LIFT_FROM = 8;
const LIFT_TO = -11.5;
const TOP_RIGHT = 14.9;
export const FLUME_POOL_TURN = -12;
/** How far the winding stretch along the top swings to each side. */
const WIND = 0.7;

/** The drop: how steep, how sharply over the top and how gently out of it. */
const DROP_ANGLE = (50 * Math.PI) / 180;
const DROP_OVER = 3.6;
const DROP_OUT = 8.5;

export const FLUME_STEP = 0.25;
/** How far the joins between pieces are eased, metres. */
const EASE = 1;

type P3 = [number, number, number];

/** What the channel is there. */
export type FlumePart = 'channel' | 'lift' | 'drop' | 'pool';

/** One place on the circuit: where the water's surface is, which way it runs, how fast, and when a log is there. */
export interface FlumePoint {
  readonly s: number;
  readonly p: P3;
  readonly t: P3;
  readonly v: number;
  readonly time: number;
}

/** The circuit as authored, before its joins are eased: points about 0.1 m apart, from the middle of the station. */
function authored(): P3[] {
  const out: P3[] = [];
  const line = (x0: number, x1: number, z: (t: number) => number, y: (t: number) => number): void => {
    const n = Math.ceil(Math.abs(x1 - x0) / 0.1);
    for (let i = 0; i < n; i += 1) out.push([x0 + ((x1 - x0) * i) / n, y(i / n), z(i / n)]);
  };
  /** Half a turn from lane to lane at the end `x`, bulging the way `side` says. */
  const turn = (x: number, z0: number, z1: number, side: 1 | -1, y: number): void => {
    const r = Math.abs(z1 - z0) / 2;
    const mid = (z0 + z1) / 2;
    const n = Math.ceil((Math.PI * r) / 0.1);
    for (let i = 0; i < n; i += 1) {
      const a = (Math.PI * i) / n;
      out.push([x + side * r * Math.sin(a), y, mid + (z0 - mid) * Math.cos(a)]);
    }
  };
  const W = FLUME_WATER;
  line(0, LIFT_FROM, () => FLUME_STATION_LANE, () => W);
  turn(LIFT_FROM, FLUME_STATION_LANE, FLUME_LIFT_LANE, 1, W);
  line(LIFT_FROM, LIFT_TO, () => FLUME_LIFT_LANE, (t) => W + (FLUME_TOP - W) * Math.min(1, Math.max(0, (t - 0.05) / 0.9)));
  turn(LIFT_TO, FLUME_LIFT_LANE, LANE_TOP, -1, FLUME_TOP);
  line(LIFT_TO, TOP_RIGHT, (t) => LANE_TOP + WIND * Math.sin(4 * Math.PI * t) * Math.sin(Math.PI * t), () => FLUME_TOP);
  turn(TOP_RIGHT, LANE_TOP, FLUME_DROP_LANE, 1, FLUME_TOP);

  let x = TOP_RIGHT;
  let y = FLUME_TOP;
  let pitch = 0;
  const bend = (length: number, per: number): void => {
    const n = Math.ceil(length / 0.05);
    const step = length / n;
    for (let i = 0; i < n; i += 1) {
      if (i % 2 === 0) out.push([x, y, FLUME_DROP_LANE]);
      x -= Math.cos(pitch + (per * step) / 2) * step;
      y -= Math.sin(pitch + (per * step) / 2) * step;
      pitch += per * step;
    }
  };
  bend(0.6, 0);
  bend(DROP_OVER * DROP_ANGLE, 1 / DROP_OVER);
  bend((FLUME_TOP - W - (DROP_OVER + DROP_OUT) * (1 - Math.cos(DROP_ANGLE))) / Math.sin(DROP_ANGLE), 0);
  bend(DROP_OUT * DROP_ANGLE, -1 / DROP_OUT);
  line(x, FLUME_POOL_TURN, () => FLUME_DROP_LANE, () => W);
  turn(FLUME_POOL_TURN, FLUME_DROP_LANE, FLUME_STATION_LANE, -1, W);
  line(FLUME_POOL_TURN, 0, () => FLUME_STATION_LANE, () => W);
  return out;
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: P3): number => Math.hypot(a[0], a[1], a[2]);

/** A closed run of points, evenly spaced along itself. */
function evenly(points: readonly P3[], step: number): { readonly points: P3[]; readonly step: number } {
  const run = [0];
  for (let i = 0; i < points.length; i += 1) run.push(run[i]! + len(sub(points[(i + 1) % points.length]!, points[i]!)));
  const total = run[points.length]!;
  const count = Math.round(total / step);
  const out: P3[] = [];
  let k = 0;
  for (let i = 0; i < count; i += 1) {
    const want = (i / count) * total;
    while (run[k + 1]! < want) k += 1;
    const a = points[k]!;
    const b = points[(k + 1) % points.length]!;
    const u = (want - run[k]!) / (run[k + 1]! - run[k]! || 1);
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
  }
  return { points: out, step: total / count };
}

/** Points smoothed round the closed run by a bell `sigma` metres wide. */
function smoothed(points: readonly P3[], step: number, sigma: number): P3[] {
  const reach = Math.ceil((3 * sigma) / step);
  const w: number[] = [];
  for (let k = -reach; k <= reach; k += 1) w.push(Math.exp(-((k * step) ** 2) / (2 * sigma * sigma)));
  const sum = w.reduce((a, b) => a + b, 0);
  const n = points.length;
  return points.map((_, i) => {
    const at: P3 = [0, 0, 0];
    for (let k = -reach; k <= reach; k += 1) {
      const p = points[(((i + k) % n) + n) % n]!;
      for (let c = 0; c < 3; c += 1) at[c]! += (p[c]! * w[k + reach]!) / sum;
    }
    return at;
  });
}

/** Where along the circuit each part of it begins, metres. */
export interface FlumeMarks {
  readonly liftFoot: number;
  readonly liftTop: number;
  /** Where the channel tips over the top of the drop. */
  readonly lip: number;
  /** Where the log meets the pool's water, and where the pool lets it out into the channel. */
  readonly splash: number;
  readonly poolOut: number;
}

function run(): { readonly points: readonly FlumePoint[]; readonly marks: FlumeMarks } {
  const first = evenly(authored(), 0.1);
  const { points: p, step } = evenly(smoothed(first.points, first.step, EASE), FLUME_STEP);
  const n = p.length;
  const find = (from: number, ok: (q: P3) => boolean): number => {
    for (let i = from; i < n; i += 1) if (ok(p[i]!)) return i;
    throw new Error('flume: its circuit has no such place');
  };
  const liftFoot = find(0, (q) => q[1] > FLUME_WATER + 0.06);
  const liftTop = find(liftFoot, (q) => q[1] > FLUME_TOP - 0.06);
  const lip = find(liftTop, (q) => q[1] < FLUME_TOP - 0.06);
  const splash = find(lip, (q) => q[1] < FLUME_WATER + 0.25);
  const poolOut = find(splash, (q) => q[2] > 0 && q[0] > FLUME_POOL_TURN + 1);
  const v: number[] = [];
  let speed = FLUME_STATION_SPEED;
  const towards = (want: number, rate: number): void => {
    speed += Math.min(rate * step, Math.max(-rate * step, want - speed));
  };
  for (let i = 0; i < n; i += 1) {
    if (i < liftFoot) towards(DRIFT_SPEED, 0.25);
    else if (i < liftTop) towards(FLUME_LIFT_SPEED, 0.3);
    else if (i < lip) towards(TOP_SPEED, 0.2);
    else if (i < splash) speed = Math.sqrt(speed * speed + 2 * GRAVITY * (1 - SLOPE_DRAG) * (p[i - 1]![1] - p[i]![1]));
    else if (i < poolOut) speed = Math.max(POOL_SPEED, Math.sqrt(Math.max(0, speed * speed - 2 * step * POOL_BRAKING * Math.min(1, 0.3 + speed / 11))));
    else towards((n - i) * step < 5 ? FLUME_STATION_SPEED : POOL_SPEED, 0.3);
    v.push(speed);
  }
  let time = 0;
  const points = p.map((q, i): FlumePoint => {
    const d = sub(p[(i + 1) % n]!, p[(i - 1 + n) % n]!);
    const l = len(d);
    const point: FlumePoint = { s: i * step, p: q, t: [d[0] / l, d[1] / l, d[2] / l], v: v[i]!, time };
    time += (2 * step) / (v[i]! + v[(i + 1) % n]!);
    return point;
  });
  return {
    points,
    marks: { liftFoot: liftFoot * step, liftTop: liftTop * step, lip: lip * step, splash: splash * step, poolOut: poolOut * step },
  };
}

const RUN = /* @__PURE__ */ run();
/** **The circuit, run**: about every {@link FLUME_STEP} metres round it from the middle of the station. */
export const FLUME_CIRCUIT = RUN.points;
export const FLUME_MARKS = RUN.marks;
const STEP = FLUME_CIRCUIT[1]!.s;
export const FLUME_LENGTH = FLUME_CIRCUIT.length * STEP;
export const FLUME_SECONDS =
  FLUME_CIRCUIT[FLUME_CIRCUIT.length - 1]!.time + (2 * STEP) / (FLUME_CIRCUIT[FLUME_CIRCUIT.length - 1]!.v + FLUME_CIRCUIT[0]!.v);

/** What the channel is `s` metres round. */
export function flumePartAt(s: number): FlumePart {
  const m = FLUME_MARKS;
  if (s >= m.liftFoot && s < m.liftTop) return 'lift';
  if (s >= m.lip && s < m.splash) return 'drop';
  if (s >= m.splash && s < m.poolOut) return 'pool';
  return 'channel';
}
