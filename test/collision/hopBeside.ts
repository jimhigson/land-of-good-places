import type { Vector3 } from 'three';
import { Physics, SKIN } from '../../src/physics/Physics';
import { JUMP_SPEED, PLAYER_RADIUS } from '../../src/core/constants';
import { GROUND_SPHERE_RADIUS } from '../../src/world/parkSize';
import { HER, bench, depthInto, groundAt, idleFrame, herBody, plantBox, plumbBox, stand } from './physicsBench';

/**
 * **A standing hop beside a box, on her body, against the same hop with no
 * box** — the shared rig of `plumbBesideRadialHop.test.ts` and
 * `radialFallBesideLean.test.ts` (#891).
 *
 * Her body (`CharacterBody`, on the bare planet of `physicsBench.ts`) is stood
 * {@link GAP} clear of one face of a box — leaning with the planet (stood on
 * its own up, as every solid in the park is drawn since #832) or plumb (its
 * sides along world `y`) — and hops straight up. A twin in a world with no box
 * hops at the same moment, so what the box did is exactly the difference.
 */

/** How far from the face she stands, metres. */
export const GAP = 0.01;
/** 26 degrees out: `R sin 26°`. */
export const RIM = GROUND_SPHERE_RADIUS * Math.sin((26 * Math.PI) / 180);

export interface HopBeside {
  /** The furthest her hop ever was from her twin's, metres: what the box did to the hop (both measured from where each stood to hop). */
  push: number;
  /** Where she was set down against where her twin was, metres, both as displacements from where each stood to hop. */
  setDown: number;
  /** The deepest she was into anything as a frame ended, metres. */
  wedged: number;
  /** Stood on the box at any frame's end. */
  perched: boolean;
  /** Frames she spent off the ground: the hop happened. */
  airborne: number;
  /** Frames her twin spent off the ground: the hop with no box. */
  twinAirborne: number;
  /** On her feet again at the end, and her twin too. */
  landed: boolean;
  /** Her twin set down where it took off, metres: the free hop is clean. */
  freeDrift: number;
  /** How far from her twin the box left her after standing 3 s beside it, before she hops, metres. */
  settled: number;
}

export interface HopBesideOptions {
  /** Plan x she stands near, on z = 0. */
  readonly nearX: number;
  /** +1: the box is on her side further from the park's middle (she stands on its inner, uphill face); −1: nearer. */
  readonly side: 1 | -1;
  readonly lean: 'planet' | 'plumb';
  readonly dt: number;
  readonly box?: { halfX: number; halfZ: number; height: number };
}

const SETTLE_SECONDS = 3;
const HOP_SECONDS = 1.5;

/** The world: the planet, and the box if there is one. Returns it and what to ask whether she is stood on it. */
function world(options: HopBesideOptions, boxMiddleX: number | null): { physics: Physics; boxHandle: () => number | null } {
  const { physics } = bench();
  const box = options.box ?? { halfX: 0.6, halfZ: 1.5, height: 2.5 };
  if (boxMiddleX === null) return { physics, boxHandle: () => null };
  const solid =
    options.lean === 'planet'
      ? plantBox(physics, boxMiddleX, 0, box, 'box')
      : plumbBox(
          physics,
          boxMiddleX - box.halfX,
          boxMiddleX + box.halfX,
          -box.halfZ,
          box.halfZ,
          groundAt(boxMiddleX, 0) - 2,
          groundAt(boxMiddleX, 0) + box.height,
          'box',
        );
  physics.flush();
  return { physics, boxHandle: () => solid.collider?.handle ?? null };
}

/** How far apart `a` and `b` have gone since `a0` and `b0`: the distance between their displacements. */
function displacement(a: Vector3, a0: Vector3, b: Vector3, b0: Vector3): number {
  // flat-ok: a 3-D displacement of one body against another's, not a height difference between columns
  return Math.hypot(a.x - a0.x - (b.x - b0.x), a.y - a0.y - (b.y - b0.y), a.z - a0.z - (b.z - b0.z));
}

export function hopBeside(options: HopBesideOptions): HopBeside {
  const { nearX, side, dt } = options;
  const box = options.box ?? { halfX: 0.6, halfZ: 1.5, height: 2.5 };
  const middleX = nearX + side * (PLAYER_RADIUS + box.halfX);
  // Her spot: where her body just touches the box standing on the grass,
  // found on the solver's own answer and then GAP back out. Asked a skin and
  // a bit up, for the same reason a body is put down a skin up: a body asked
  // while touching the ground is not clear of it.
  const asker = world(options, middleX).physics;
  const clear = (x: number): boolean => asker.standsClear(HER, x, groundAt(x, 0) + 2 * SKIN, 0);
  let near = middleX;
  let far = middleX - side * (box.halfX + PLAYER_RADIUS + 3);
  if (clear(near) || !clear(far)) throw new Error(`hopBeside: no bracket (${near}: ${clear(near)}, ${far}: ${clear(far)})`);
  for (let i = 0; i < 60; i += 1) {
    const mid = (near + far) / 2;
    if (clear(mid)) far = mid;
    else near = mid;
  }
  const atX = far - side * GAP;
  asker.dispose();

  const withBox = world(options, middleX);
  const free = world(options, null);
  const inIt = herBody(withBox.physics);
  const twin = herBody(free.physics);
  // Settled for a while before anything is measured: placement creeps.
  stand(withBox.physics, inIt, atX, groundAt(atX, 0) + 2 * SKIN, 0, SETTLE_SECONDS, dt);
  stand(free.physics, twin, atX, groundAt(atX, 0) + 2 * SKIN, 0, SETTLE_SECONDS, dt);
  const fromX = twin.feet.x;
  const fromY = twin.feet.y;
  const fromZ = twin.feet.z;
  // flat-ok: a 3-D distance between two bodies standing at the same spot, not a height difference between columns
  const settled = Math.hypot(inIt.feet.x - twin.feet.x, inIt.feet.y - twin.feet.y, inIt.feet.z - twin.feet.z);
  const hop: HopBeside = { push: 0, setDown: 0, wedged: 0, perched: false, airborne: 0, twinAirborne: 0, landed: false, freeDrift: 0, settled };
  const startIn = inIt.feet.clone();
  const startTwin = twin.feet.clone();
  inIt.vUp = JUMP_SPEED;
  twin.vUp = JUMP_SPEED;
  for (let f = 0; f < HOP_SECONDS / dt; f += 1) {
    idleFrame(withBox.physics, inIt, dt);
    idleFrame(free.physics, twin, dt);
    if (!inIt.grounded) hop.airborne += 1;
    if (!twin.grounded) hop.twinAirborne += 1;
    hop.push = Math.max(hop.push, displacement(inIt.feet, startIn, twin.feet, startTwin));
    hop.wedged = Math.max(hop.wedged, depthInto(withBox.physics, inIt));
    const on = withBox.boxHandle();
    if (on !== null && inIt.ground?.handle === on) hop.perched = true;
  }
  hop.landed = inIt.grounded && twin.grounded;
  hop.setDown = displacement(inIt.feet, startIn, twin.feet, startTwin);
  // flat-ok: a 3-D distance between where one body stood and where it landed, not a height difference between columns
  hop.freeDrift = Math.hypot(twin.feet.x - fromX, twin.feet.y - fromY, twin.feet.z - fromZ);
  withBox.physics.dispose();
  free.physics.dispose();
  return hop;
}
