import { Color, Vector3 } from 'three';
import { buildSparkMesh, type Plane, type Spark, type Sparks, spunBy } from '../../art/effects/flyingSparks';
import { Rng } from '../../core/mathUtils';
import { type BurstKind, isPicture, SET_PIECES, SHOTS, type Shell } from './programme';
import { type Drawing, drawPicture } from './pictures';
import { frameShot } from './shots';

export type { Sparks } from '../../art/effects/flyingSparks';

/**
 * **Every spark of the show**, written once as the show is built and drawn by
 * `art/effects/flyingSparks.ts` from the show's clock.
 * A shell is its rocket's climb, a soft glow as it opens (small
 * against the sky: nothing here lights up the whole screen), and its sparks.
 */

/** Seconds a rocket climbs before its shell bursts. */
export const CLIMB_SECONDS = 1.35;
/** Where the rockets go up from, under their burst: this far over the picnic area's level, metres. */
const LAUNCH_HEIGHT = -7;

/** A point on a ball, evenly spread. */
function onBall(rng: Rng, into: Vector3): Vector3 {
  const up = rng.range(-1, 1);
  const round = rng.range(0, Math.PI * 2);
  const flat = Math.sqrt(1 - up * up);
  return into.set(Math.cos(round) * flat, up, Math.sin(round) * flat);
}

/** Outlines a set piece is drawn in, 1 across, facing the children. */
function heart(t: number): [number, number] {
  const a = t * Math.PI * 2;
  return [(16 * Math.pow(Math.sin(a), 3)) / 17, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 17];
}
function star(t: number): [number, number] {
  const point = t * 10;
  const k = Math.floor(point);
  const f = point - k;
  const corner = (i: number): [number, number] => {
    const reach = i % 2 === 0 ? 1 : 0.42;
    const a = (i / 10) * Math.PI * 2;
    return [Math.sin(a) * reach, Math.cos(a) * reach];
  };
  const [ax, ay] = corner(k);
  const [bx, by] = corner(k + 1);
  return [ax + (bx - ax) * f, ay + (by - ay) * f];
}

/**
 * **A picture is thrown, not hung** (Jim, 29 Dec 2026: *"they should be like
 * real falling objects that don't hover in air before falling, ie never not
 * under gravity"*). Every spark of it leaves one point, and the air and its
 * weight have it from then to its last moment. Its throw is worked out
 * backwards ({@link throwTo}), so that they all reach their places together
 * {@link FORMED} seconds on, just over the top of the flight; and as they are
 * all nearly as heavy as each other the picture is there to be read a while
 * before and after, opening, rising, sinking and spreading.
 */
/** Seconds from the burst to the picture's best moment. */
export const FORMED = 1.4;
/** Seconds from the burst until it begins to go out. */
const SHINES = 2.3;
/** The air's hold on a picture's sparks, a second; and their weight, metres a second a second, for her and for her who has asked for less motion. */
const HOLD = 1;
const WEIGHT = 11;
const WEIGHT_CALM = 4;
/** When the middle of a picture is at the top of its flight, seconds from the burst. */
const TOP_AT = 1.15;
/** How fast the train is thrown along the way it is going, metres a second. */
const CHUG = 5;
/** How fast its wheels come to spin, radians a second. */
const SPIN = 11;
/** Jets on a wheel's rim, and seconds between two sparks of one. */
const JETS = 3;
const JET_EVERY = 0.1;
/** Seconds between two puffs of its funnel. */
const PUFF_EVERY = 0.24;

/** How far a throw of 1 has gone in `t`, against air of `drag`; and how far a weight of 1 has pulled it down. */
const gone = (drag: number, t: number): number => (1 - Math.exp(-drag * t)) / drag;
const fallen = (drag: number, t: number): number => (t - gone(drag, t)) / drag;

/** The throw that has a spark `to` metres from the burst {@link FORMED} seconds on. */
function throwTo(to: Vector3, drag: number, gravity: number): Vector3 {
  return to.setY(to.y + gravity * fallen(drag, FORMED)).divideScalar(gone(drag, FORMED));
}

/** The way a picture is held: square to the camera of its own shot, never mirrored. */
export function facingOf(kind: BurstKind, burst: Vector3): { readonly right: Vector3; readonly up: Vector3 } {
  const piece = SET_PIECES.find((one) => one.kind === kind);
  if (!piece) throw new Error(`fireworks: the ${kind} is in no shot`);
  const eye = new Vector3();
  frameShot(SHOTS[piece.shot]!, 0.5, eye, new Vector3(), new Vector3());
  const back = eye.sub(burst).normalize();
  const right = new Vector3(0, 1, 0).cross(back).normalize(); // flat-ok: the area's own frame
  return { right, up: back.cross(right) };
}

/** The upward throw of a picture's middle: the rocket's own speed, and enough that no spark of it is thrown down faster than it would fall. */
function liftOf(lowest: number, weight: number): number {
  return Math.max((weight / HOLD) * (Math.exp(HOLD * TOP_AT) - 1), (1.2 * lowest) / gone(HOLD, FORMED) - (0.8 * weight) / HOLD);
}

/** A picture, formed round `shell`'s own place. Returns where its rocket has to burst, and how its wheels are held. */
function pictureOf(kind: BurstKind, drawing: Drawing, shell: Shell, rng: Rng, calm: boolean, out: Spark[]): { readonly burst: Vector3; readonly plane: Plane } {
  const middle = new Vector3(shell.x, shell.y, shell.z);
  const { right, up } = facingOf(kind, middle);
  const place = (x: number, y: number): Vector3 => new Vector3().addScaledVector(right, x * shell.size).addScaledVector(up, y * shell.size);
  const weight = calm ? WEIGHT_CALM : WEIGHT;
  const turn = calm ? SPIN / 4 : SPIN;
  const lift = liftOf(Math.max(...drawing.points.map((p) => -place(p.x, p.y).y)), weight);
  const from = new Vector3(0, fallen(HOLD, FORMED) * weight - lift * gone(HOLD, FORMED), 0);
  if (drawing.wheel > 0) from.addScaledVector(right, -(calm ? CHUG / 2 : CHUG) * gone(HOLD, FORMED));
  const burst = middle.clone().add(from);
  const throwing = (x: number, y: number, drag: number, gravity: number): Vector3 => throwTo(place(x, y).sub(from), drag, gravity);
  const gold = new Color(0xffb45a);
  const wheels = new Map<string, readonly [number, number]>();
  for (const point of drawing.points) {
    // A wheel keeps its shape: all of it is as heavy as the next. Of the rest, no two quite are.
    const drag = HOLD * (point.spoke ? 1 : rng.range(0.92, 1.08));
    const gravity = weight * (point.spoke ? 1 : rng.range(0.86, 1.14));
    if (point.spoke) wheels.set(`${point.x},${point.y}`, [point.x, point.y]);
    const colour = new Color(point.colour);
    out.push({
      origin: burst,
      velocity: throwing(point.x, point.y, drag, gravity),
      birth: shell.at,
      life: SHINES + rng.range(0.9, 1.8),
      drag,
      gravity,
      colour,
      second: gold,
      width: (point.dot ?? 1) * 0.6,
      tail: 0.12,
      twinkle: calm ? 0 : rng.range(0.1, 1),
      // As far with the wind by then as the rest: what the air holds less goes less far with it.
      wind: (FORMED - gone(HOLD, FORMED)) / (FORMED - gone(drag, FORMED)),
      piece: { shines: SHINES + rng.range(-0.25, 0.25), spoke: point.spoke ? [(point.spoke[0] * shell.size) / gone(HOLD, FORMED), (point.spoke[1] * shell.size) / gone(HOLD, FORMED)] : [0, 0] },
    });
  }
  /** Where a part of the picture is `t` seconds on, and how fast it goes. */
  const flying = (thrown: Vector3, t: number): { at: Vector3; velocity: Vector3 } => {
    const at = burst.clone().addScaledVector(thrown, gone(HOLD, t));
    at.y -= weight * fallen(HOLD, t);
    const velocity = thrown.clone().multiplyScalar(Math.exp(-HOLD * t));
    velocity.y -= weight * gone(HOLD, t);
    return { at, velocity };
  };
  // **The wheels turn by their own jets**: sparks thrown off the rim, back against the way it goes round.
  for (const [x, y] of wheels.values()) {
    const thrown = throwing(x, y, HOLD, weight);
    const rim = (drawing.wheel * shell.size) / gone(HOLD, FORMED);
    for (let t = 0.45; t < SHINES + 0.4; t += calm ? JET_EVERY * 2 : JET_EVERY) {
      const hub = flying(thrown, t);
      for (let jet = 0; jet < JETS; jet += 1) {
        const a = (jet / JETS) * Math.PI * 2 - spunBy(turn, t);
        const outward = new Vector3().addScaledVector(right, Math.cos(a)).addScaledVector(up, Math.sin(a));
        const back = new Vector3().addScaledVector(right, -Math.sin(a)).addScaledVector(up, Math.cos(a));
        const push = 0.35 + 0.65 * Math.min(1, t / 1.6);
        out.push({
          origin: hub.at.clone().addScaledVector(outward, rim * gone(HOLD, t)),
          velocity: hub.velocity.clone().addScaledVector(outward, 4.5 * push).addScaledVector(back, rng.range(3, 6) * push),
          birth: shell.at + t,
          life: rng.range(0.45, 0.85),
          drag: 0.5,
          gravity: 11,
          colour: new Color(0xffd98a),
          second: gold,
          width: 0.26,
          tail: 0.1,
          twinkle: 0,
          wind: 1,
        });
      }
    }
  }
  const { funnel } = drawing;
  if (funnel) {
    const thrown = throwing(funnel[0], funnel[1], HOLD, weight);
    for (let t = 0.5; t < SHINES + 0.3; t += PUFF_EVERY) {
      const { at } = flying(thrown, t);
      for (let i = 0; i < 7; i += 1) {
        const velocity = new Vector3(0, rng.range(4, 10), 0).addScaledVector(right, rng.range(-4, 3));
        out.push({ origin: at, velocity, birth: shell.at + t + rng.range(0, 0.1), life: rng.range(1.0, 1.7), drag: 1.7, gravity: 0.6, colour: new Color(0xffc98a), second: gold, width: 0.8, tail: 0, twinkle: 0, wind: 2 });
      }
    }
  }
  return { burst, plane: { right, up, turn } };
}

/** The heart and the star, as pictures. */
function outlined(outline: (t: number) => [number, number], colour: number): Drawing {
  const points = Array.from({ length: 120 }, (_, i) => outline(i / 120)).map(([x, y]) => ({ x, y, colour }));
  return { points, wheel: 0 };
}

function drawingOf(shell: Shell): Drawing | null {
  if (isPicture(shell.kind)) return drawPicture(shell.kind);
  return shell.kind === 'heart' ? outlined(heart, shell.colour) : shell.kind === 'star' ? outlined(star, shell.colour) : null;
}

function sparksOf(shell: Shell, rng: Rng, calm: boolean, out: Spark[]): Plane | null {
  const drawing = drawingOf(shell);
  const picture = drawing && pictureOf(shell.kind, drawing, shell, rng, calm, out);
  const burst = picture?.burst ?? new Vector3(shell.x, shell.y, shell.z);
  const colour = new Color(shell.colour);
  const second = new Color(shell.second);
  const gold = new Color(0xffc878);
  const way = new Vector3();

  // The rocket: up fast and slowing, a streak with sparks falling off it.
  const from = new Vector3(shell.x * 0.75, LAUNCH_HEIGHT, shell.z);
  const drag = 1.1;
  const climb = new Vector3().subVectors(burst, from).multiplyScalar(drag / (1 - Math.exp(-drag * CLIMB_SECONDS)));
  const lit = shell.at - CLIMB_SECONDS;
  out.push({ origin: from, velocity: climb, birth: lit, life: CLIMB_SECONDS * 1.02, drag, gravity: 0, colour: gold, second: gold, width: 0.42, tail: 0.16, twinkle: 0 });
  for (let i = 0; i < 16; i += 1) {
    const t = (i / 16) * CLIMB_SECONDS * 0.95;
    const at = from.clone().addScaledVector(climb, (1 - Math.exp(-drag * t)) / drag);
    out.push({
      origin: at,
      velocity: onBall(rng, new Vector3()).multiplyScalar(0.8),
      birth: lit + t,
      life: rng.range(0.4, 0.8),
      drag: 1.5,
      gravity: 5,
      colour: gold,
      second: gold,
      width: 0.16,
      tail: 0.08,
      twinkle: rng.range(0.1, 1),
    });
  }

  // The glow it opens with: a third of its own size, fading as the sparks fly.
  out.push({ origin: burst, velocity: way.clone(), birth: shell.at - 0.02, life: 0.7, drag: 1, gravity: 0, colour: colour.clone().multiplyScalar(0.32), second: colour.clone().multiplyScalar(0.2), width: shell.size * 0.42, tail: 0, twinkle: 0 });

  const spark = (velocity: Vector3, given: Partial<Spark> = {}): void => {
    out.push({ origin: burst, velocity, birth: shell.at, life: rng.range(1.5, 2.1), drag: 1.7, gravity: 4.2, colour, second, width: 0.4, tail: 0.15, twinkle: 0, ...given });
  };
  const flying = (reach: number, k: number): number => reach * k;

  if (picture) return drawing.wheel > 0 ? picture.plane : null;

  switch (shell.kind) {
    case 'peony':
      for (let i = 0; i < 150; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.9, 1.04)));
      break;
    case 'double':
      for (let i = 0; i < 110; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.95, 1.03)), { second: colour });
      for (let i = 0; i < 70; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.42, 0.5)), { colour: second, second });
      break;
    case 'ring': {
      const tilt = rng.range(-0.9, 0.9);
      const lean = rng.range(-0.5, 0.5);
      for (let i = 0; i < 72; i += 1) {
        const a = (i / 72) * Math.PI * 2;
        const v = new Vector3(Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
        v.applyAxisAngle(new Vector3(0, 0, 1), lean).multiplyScalar(flying(shell.size, 1.7));
        spark(v, { width: 0.36 });
      }
      for (let i = 0; i < 40; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * 0.4), { colour: second });
      break;
    }
    case 'willow':
      for (let i = 0; i < 120; i += 1) {
        spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.25) * rng.range(0.55, 1)), {
          life: rng.range(2.9, 4.1),
          drag: 1.25,
          gravity: 6.2,
          colour: gold,
          second: gold,
          width: 0.26,
          tail: 0.55,
          twinkle: rng.range(0.1, 1),
        });
      }
      break;
    case 'palm':
      for (let i = 0; i < 26; i += 1) {
        const a = (i / 26) * Math.PI * 2;
        const v = new Vector3(Math.cos(a), rng.range(0.25, 0.75), Math.sin(a)).normalize().multiplyScalar(flying(shell.size, 1.5));
        for (let j = 0; j < 4; j += 1) spark(v.clone().multiplyScalar(1 - j * 0.05), { life: rng.range(2.1, 2.5), drag: 1.5, gravity: 6.5, width: 0.42 - j * 0.06, tail: 0.42 });
      }
      break;
    case 'crackle':
      for (let i = 0; i < 80; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.6, 1)), { life: rng.range(1.1, 1.5) });
      for (let i = 0; i < 90; i += 1) {
        // Little pops where the first sparks have got to.
        const at = burst.clone().add(onBall(rng, way).multiplyScalar(shell.size * rng.range(0.5, 0.95)));
        at.y -= 1.2;
        out.push({ origin: at, velocity: new Vector3(0, -0.6, 0), birth: shell.at + rng.range(0.75, 1.9), life: rng.range(0.22, 0.4), drag: 1, gravity: 2, colour: second, second, width: 0.55, tail: 0.02, twinkle: 0 });
      }
      break;
  }
  return null;
}

/** `calm`: she has asked for less motion, so the pictures fly slower and their wheels turn slower. */
export function buildSparks(shells: readonly Shell[], calm = false): Sparks {
  const rng = new Rng(0x5baa);
  const sparks: Spark[] = [];
  let moving: Plane | undefined;
  for (const shell of shells) {
    moving = sparksOf(shell, rng, calm, sparks) ?? moving;
  }
  return buildSparkMesh(sparks, 'fireworks:sparks', undefined, moving);
}
