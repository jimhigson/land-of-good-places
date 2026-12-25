/**
 * **The fast coaster's circuit, as pure geometry** — Jim, 25 Dec 2026: *"A
 * genuinely fast rollercoaster with drops, banked corners, and a loop de
 * loop."*
 *
 * One fixed design in the ride's own frame: metres, +y up at the middle of the
 * plot, x along the station, z across towards its platform. The park chooses
 * where it stands and which way it faces, never its shape, so the ride she
 * gets is this one in every park and what is proved of it here is true of all.
 *
 * Speed comes from height: {@link runCircuit} lets gravity and drag run the
 * train, and each corner is banked for the speed the train really has there.
 *
 * A leaf: imports nothing, so the planner, the ride and the checks all read it.
 */

/** Real gravity: the Skyride's is two thirds of this, for a gentle ride. */
export const FAST_GRAVITY = 9.81;
export const FAST_STATION_HEIGHT = 3;
/** The top of the lift hill, over the ground at the middle of the plot. */
export const FAST_CREST = 24;
const LOWEST = 2.2;
/** The track's height at the foot of the lift. */
const LIFT_FOOT = 1.8;
/** How fast the chain pulls her up, and how fast she leaves and enters the station, m/s. */
export const FAST_CHAIN_SPEED = 5;
export const FAST_STATION_SPEED = 3;
/** Rolling resistance, as a share of gravity, and air drag per metre. */
const ROLLING = 0.012;
const DRAG = 0.0011;
/** How hard the brakes slow the train, m/s². */
const BRAKING = 7;

/** The lanes the circuit runs along, by z: a train's width and a child's reach apart, everywhere. */
export const FAST_STATION_LANE = 13;
const LANE_STATION = FAST_STATION_LANE;
const LANE_LIFT = -13;
const LANE_DROP = 0;
const LANE_LOOPED = 5;
const LANE_HOME = -7.5;
/** Where the station's lane turns for the lift, where the fast turn begins, and where the far ends turn. */
const RIGHT = 15;
const FAST_RIGHT = 21;
/** How high the train climbs out of the loop into the fast turn: well over the lift's lane, which it crosses. */
const FAST_TURN_HEIGHT = 12;
const LEFT = -17;

/** The drop: how steep, how sharply over the top and how gently out of it (4 g at the speed it has there). */
const DROP_ANGLE = (66 * Math.PI) / 180;
const DROP_OVER = 6;
const DROP_OUT = 14.5;
/** The loop's bend, per metre: gentle where the train is fast and tight at the top, as real loops are. */
const LOOP_FOOT_BEND = 0.07;
const LOOP_TOP_BEND = 0.195;
const LOOP_LENGTH = (4 * Math.PI) / (LOOP_FOOT_BEND + LOOP_TOP_BEND);

/** Metres between the samples the circuit is kept as. */
export const FAST_STEP = 0.25;
/** The least of her weight the banking reckons with, off the loop. */
const LIGHTEST = 0.6;
/** How far the joins between pieces are eased, metres. */
const EASE = 2.4;

type P3 = [number, number, number];
/** An authored point, and whether it is in the loop (1) or not (0). */
type P4 = [number, number, number, number];

/** Heights along the way, as (share of the run, height): eased between, level at each. */
function eased(knots: readonly (readonly [number, number])[], t: number): number {
  for (let i = 1; i < knots.length; i += 1) {
    const [t0, h0] = knots[i - 1]!;
    const [t1, h1] = knots[i]!;
    if (t <= t1) {
      const u = (t - t0) / (t1 - t0);
      return h0 + (h1 - h0) * u * u * (3 - 2 * u);
    }
  }
  return knots[knots.length - 1]![1];
}

/** The circuit as authored, before its joins are eased: points about 0.1 m apart, from the middle of the station. */
function authored(): P4[] {
  const out: P4[] = [];
  const line = (x0: number, x1: number, z: number, h: (t: number) => number): void => {
    const n = Math.ceil(Math.abs(x1 - x0) / 0.1);
    for (let i = 0; i < n; i += 1) out.push([x0 + ((x1 - x0) * i) / n, h(i / n), z, 0]);
  };
  /** Half a turn from lane to lane at the end `x`, bulging the way `side` says. */
  const turn = (x: number, z0: number, z1: number, side: 1 | -1, h: (t: number) => number): void => {
    const r = Math.abs(z1 - z0) / 2;
    const mid = (z0 + z1) / 2;
    const n = Math.ceil((Math.PI * r) / 0.1);
    for (let i = 0; i < n; i += 1) {
      const a = (Math.PI * i) / n;
      out.push([x + side * r * Math.sin(a), h(i / n), mid + (z0 - mid) * Math.cos(a), 0]);
    }
  };
  const S = FAST_STATION_HEIGHT;
  line(0, RIGHT, LANE_STATION, () => S);
  // Down a little out of the station, so the fast turn passes well over this one.
  turn(RIGHT, LANE_STATION, LANE_LIFT, 1, (t) => eased([[0, S], [0.6, LIFT_FOOT], [1, LIFT_FOOT]], t));
  // The lift: a straight chain, its foot and its crest eased with the rest.
  line(RIGHT, LEFT, LANE_LIFT, (t) => LIFT_FOOT + (FAST_CREST - LIFT_FOOT) * Math.min(1, t / 0.94));
  turn(LEFT, LANE_LIFT, LANE_DROP, -1, () => FAST_CREST);

  // The drop and the loop, drawn by how sharply they bend.
  let x = LEFT;
  let y = FAST_CREST;
  let pitch = 0;
  const bendFor = (length: number, bend: (t: number) => number, z: (t: number) => number, loop: number): void => {
    const n = Math.ceil(length / 0.05);
    const step = length / n;
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.5) / n;
      if (i % 2 === 0) out.push([x, y, z(i / n), loop]);
      const turned = bend(t) * step;
      x += Math.cos(pitch + turned / 2) * step;
      y += Math.sin(pitch + turned / 2) * step;
      pitch += turned;
    }
  };
  const drop = (): number => LANE_DROP;
  const curved = (DROP_OVER + DROP_OUT) * (1 - Math.cos(DROP_ANGLE));
  bendFor(DROP_OVER * DROP_ANGLE, () => -1 / DROP_OVER, drop, 0);
  bendFor((FAST_CREST - LOWEST - curved) / Math.sin(DROP_ANGLE), () => 0, drop, 0);
  bendFor(DROP_OUT * DROP_ANGLE, () => 1 / DROP_OUT, drop, 0);
  const across = (t: number): number => LANE_DROP + (LANE_LOOPED - LANE_DROP) * t * t * (3 - 2 * t);
  const loopBend = (t: number): number => LOOP_FOOT_BEND + (LOOP_TOP_BEND - LOOP_FOOT_BEND) * Math.sin(Math.PI * t) ** 2;
  bendFor(LOOP_LENGTH, loopBend, across, 1);

  // Up out of the loop and round the fast turn in one climb, over the top, and one long swoop home.
  const after = y;
  const straight = FAST_RIGHT - x;
  const round = (Math.PI * (LANE_LOOPED - LANE_HOME)) / 2;
  const climb = (d: number): number => eased([[0, after], [straight + round * 0.78, FAST_TURN_HEIGHT]], d);
  line(x, FAST_RIGHT, LANE_LOOPED, (t) => climb(t * straight));
  turn(FAST_RIGHT, LANE_LOOPED, LANE_HOME, 1, (t) => climb(straight + t * round));
  line(FAST_RIGHT, LEFT, LANE_HOME, (t) => eased([[0, FAST_TURN_HEIGHT], [0.5, 2.6], [1, 5.5]], t));
  turn(LEFT, LANE_HOME, LANE_STATION, -1, (t) => eased([[0, 5.5], [1, S]], t));
  line(LEFT, 0, LANE_STATION, () => S);
  return out;
}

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

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: P3): number => Math.sqrt(dot(a, a));
const scale = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: P4, b: P4): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
const unit = (a: P3): P3 => scale(a, 1 / (len(a) || 1));

/** A closed run of points, evenly `step` apart along itself. */
function evenly(points: readonly P4[], count: number): P4[] {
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
function smoothed(points: readonly P4[], step: number, sigma: number): P4[] {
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

/** Runs the train round the circuit and banks the track for the speeds it finds. */
function runCircuit(): readonly CircuitPoint[] {
  let raw = authored();
  let total = 0;
  for (let i = 0; i < raw.length; i += 1) total += apart(raw[(i + 1) % raw.length]!, raw[i]!);
  raw = smoothed(evenly(raw, Math.round(total / 0.1)), 0.1, EASE);
  total = 0;
  for (let i = 0; i < raw.length; i += 1) total += apart(raw[(i + 1) % raw.length]!, raw[i]!);
  const n = Math.round(total / FAST_STEP);
  const step = total / n;
  const spots = evenly(raw, n);
  const p = spots.map((q): P3 => [q[0], q[1], q[2]]);
  const at = <T>(list: readonly T[], i: number): T => list[((i % n) + n) % n]!;
  const t = p.map((_, i) => unit(sub(at(p, i + 1), at(p, i - 1))));
  const bend = p.map((_, i) => scale(sub(at(t, i + 1), at(t, i - 1)), 1 / (2 * step)));
  // The chain lets go where the crest begins to fall away.
  let crest = 0;
  for (let i = 0; i < n; i += 1) if (p[i]![1] > FAST_CREST - 0.05) crest = i;
  const v: number[] = [];
  const out = 6 / step;
  let speed = FAST_STATION_SPEED;
  for (let i = 0; i < n; i += 1) {
    if (i <= crest) speed = Math.min(FAST_CHAIN_SPEED, FAST_STATION_SPEED + (i / out) * 2);
    else {
      const g = FAST_GRAVITY;
      const e = speed * speed - 2 * g * (p[i]![1] - p[i - 1]![1]) - 2 * step * (ROLLING * g + DRAG * speed * speed);
      speed = Math.sqrt(Math.max(1, e));
      const left = (n - i) * step;
      speed = Math.min(speed, Math.sqrt(FAST_STATION_SPEED ** 2 + 2 * BRAKING * Math.max(0, left - 4)));
    }
    v.push(speed);
  }
  // Up: against everything she feels. The loop's own bend does the rest.
  const felt = p.map((_, i): P4 => {
    const a = scale(bend[i]!, v[i]! * v[i]!);
    // Off the loop only the sideways part tips the track; in the loop, all of it.
    const inLoop = spots[i]![3];
    const flat = unit([t[i]![0], 0, t[i]![2]]);
    const right: P3 = [-flat[2], 0, flat[0]];
    const sideways = scale(right, dot(a, right));
    return [
      sideways[0] + (a[0] - sideways[0]) * inLoop,
      // Over a crest she feels lighter, so the same corner leans further; never so light that a straight tips.
      Math.max(FAST_GRAVITY * LIGHTEST * (1 - inLoop) - 1e9 * inLoop, FAST_GRAVITY + a[1]),
      sideways[2] + (a[2] - sideways[2]) * inLoop,
      0,
    ];
  });
  const leant = smoothed(felt, step, 1.6);
  const list: CircuitPoint[] = [];
  let time = 0;
  for (let i = 0; i < n; i += 1) {
    const T = t[i]!;
    const f: P3 = [leant[i]![0], leant[i]![1], leant[i]![2]];
    const up = unit(sub(f, scale(T, dot(f, T))));
    const a = scale(bend[i]!, v[i]! * v[i]!);
    const real: P3 = [a[0], a[1] + FAST_GRAVITY, a[2]];
    const across = cross(T, up);
    list.push({ s: i * step, p: p[i]!, t: T, up, v: v[i]!, time, pull: dot(real, up) / FAST_GRAVITY, side: dot(real, across) / FAST_GRAVITY });
    time += step / v[i]!;
  }
  return list;
}

/** **The circuit, run**: every {@link FAST_STEP} metres round it from the middle of the station. */
export const FAST_CIRCUIT: readonly CircuitPoint[] = /* @__PURE__ */ runCircuit();
export const FAST_LENGTH = FAST_CIRCUIT.length * (FAST_CIRCUIT[1]!.s - FAST_CIRCUIT[0]!.s);
