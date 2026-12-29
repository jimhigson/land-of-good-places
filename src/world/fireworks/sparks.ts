import { Color, Vector3 } from 'three';
import { buildSparkMesh, type Plane, type Spark, type Sparks } from '../../art/effects/flyingSparks';
import { Rng } from '../../core/mathUtils';
import { type PictureKind, SET_PIECES, SHOTS, type Shell } from './programme';
import { drawPicture } from './pictures';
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

/** How long a picture is in the sky before it lets go and falls, seconds: a second to fly out, three to be seen. */
export const HANG_SECONDS = 4;
/** The train's way across the sky, metres a second. */
const CHUG = 1.7;
/** Seconds between two puffs of its funnel. */
const PUFF_EVERY = 0.34;

/** The way a picture is held: square to the camera of its own shot, never mirrored. */
export function facingOf(kind: PictureKind, burst: Vector3): { readonly right: Vector3; readonly up: Vector3 } {
  const piece = SET_PIECES.find((one) => one.kind === kind);
  if (!piece) throw new Error(`fireworks: the ${kind} is in no shot`);
  const eye = new Vector3();
  frameShot(SHOTS[piece.shot]!, 0.5, eye, new Vector3(), new Vector3());
  const back = eye.sub(burst).normalize();
  const right = new Vector3(0, 1, 0).cross(back).normalize(); // flat-ok: the area's own frame
  return { right, up: back.cross(right) };
}

/** A picture: every spark flies out to its own place in the drawing, hangs, and falls. */
function pictureOf(kind: PictureKind, shell: Shell, rng: Rng, calm: boolean, out: Spark[]): Plane {
  const burst = new Vector3(shell.x, shell.y, shell.z);
  const { right, up } = facingOf(kind, burst);
  const drawing = drawPicture(kind);
  const drift = drawing.wheel > 0 && !calm ? CHUG : 0;
  // Half its journey before the middle, half after.
  const start = (x: number, rides: boolean): number => x * shell.size - (rides ? (drift * HANG_SECONDS) / 2 : 0);
  const drag = 4.5;
  const gold = new Color(0xffb45a);
  const place = (x: number, y: number): Vector3 => new Vector3().addScaledVector(right, x).addScaledVector(up, y);
  for (const point of drawing.points) {
    const colour = new Color(point.colour);
    const rides = point.still !== true;
    out.push({
      origin: burst,
      velocity: place(start(point.x, rides), point.y * shell.size).multiplyScalar(drag),
      birth: shell.at,
      life: HANG_SECONDS + rng.range(1.1, 1.7),
      drag,
      gravity: rng.range(14, 34),
      colour,
      second: gold,
      width: (point.dot ?? 1) * 0.62,
      tail: 0.09,
      twinkle: calm ? 0 : rng.range(0.1, 1),
      hang: { seconds: HANG_SECONDS + rng.range(-0.25, 0.25), drift: rides ? drift : 0, spoke: point.spoke ? [point.spoke[0] * shell.size, point.spoke[1] * shell.size] : [0, 0] },
    });
  }
  const { funnel } = drawing;
  if (funnel) {
    for (let t = 0.8; t < HANG_SECONDS; t += PUFF_EVERY) {
      const from = burst.clone().add(place(start(funnel[0], true) + drift * t, funnel[1] * shell.size));
      for (let i = 0; i < 8; i += 1) {
        const velocity = place(rng.range(-9, -1), rng.range(4, 11));
        out.push({ origin: from, velocity, birth: shell.at + t + rng.range(0, 0.1), life: rng.range(1.1, 1.8), drag: 1.7, gravity: 0.6, colour: new Color(0xffc98a), second: gold, width: 0.8, tail: 0, twinkle: 0 });
      }
    }
  }
  return { right, up, turn: drawing.wheel > 0 ? drift / (drawing.wheel * shell.size) : 0 };
}

function sparksOf(shell: Shell, rng: Rng, calm: boolean, out: Spark[]): Plane | null {
  const burst = new Vector3(shell.x, shell.y, shell.z);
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

  switch (shell.kind) {
    case 'keeb':
    case 'ripika':
    case 'train':
      return pictureOf(shell.kind, shell, rng, calm, out);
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
    case 'heart':
    case 'star': {
      const outline = shell.kind === 'heart' ? heart : star;
      const count = 120;
      for (let i = 0; i < count; i += 1) {
        const [x, y] = outline(i / count);
        // Barely falling, and every spark as long-lived as the next, so the shape hangs there to be seen.
        // Seen from the benches, right is the area's own left: the shapes are both the same either way.
        spark(new Vector3(x, y, rng.range(-0.04, 0.04)).multiplyScalar(flying(shell.size, 1.9)), { life: rng.range(2.9, 3.3), drag: 1.9, gravity: 1.4, second: colour, width: 0.42, tail: 0.1 });
      }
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

/** `calm`: she has asked for less motion, so the pictures hang still. */
export function buildSparks(shells: readonly Shell[], calm = false): Sparks {
  const rng = new Rng(0x5baa);
  const sparks: Spark[] = [];
  let moving: Plane | undefined;
  for (const shell of shells) {
    const plane = sparksOf(shell, rng, calm, sparks);
    if (plane && plane.turn > 0) moving = plane;
  }
  return buildSparkMesh(sparks, 'fireworks:sparks', undefined, moving);
}
