/**
 * **A standing hop beside a box, on her body, against the same hop with no
 * box** — the shared rig of `plumbBesideRadialHop.test.ts` and
 * `radialFallBesideLean.test.ts` (#891).
 *
 * The real `Player` (`scripts/realPlayer.mts`) on the planet's ground, stood
 * {@link GAP} clear of one face of a box — leaning with the planet (stood on
 * its own up, as every solid in the park is drawn since #832) or plumb (its
 * sides along world `y`) — hops straight up. A twin in a world with no box
 * hops at the same moment, so what the box did is exactly the difference.
 */
import { Quaternion, Vector3 } from 'three';
import { RealPlayer, layTerrainGround } from '../../scripts/realPlayer.mts';
import { plantBox } from '../../scripts/lib/plantedBox.mts';
import { CollisionWorld } from '../../src/world/Collision.ts';
import { GROUND_SPHERE_RADIUS, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import type { Collider } from '../../src/physics/Physics.ts';

/** How far from the face she stands, metres. */
export const GAP = 0.01;
/** 26 degrees out: `R sin 26°`. */
export const RIM = GROUND_SPHERE_RADIUS * Math.sin((26 * Math.PI) / 180);

export interface HopBeside {
  /** The furthest her twin with no box was ever from her, metres: what the box did. */
  push: number;
  /** Where she was set down against where her twin was, metres along the ground. */
  setDown: number;
  /** The deepest her capsule was into the box as a frame ended, metres. */
  wedged: number;
  /** Stood on the box at any frame's end. */
  perched: boolean;
  /** Frames she spent off the ground: the hop happened. */
  airborne: number;
  /** On her feet again at the end, and her twin too. */
  landed: boolean;
  /** Her twin set down where it took off, metres: the free hop is clean. */
  freeDrift: number;
}

export interface HopBesideOptions {
  /** Plan x of the box's middle's column, on z = 0. */
  readonly nearX: number;
  /** +1: she stands on the box's side further from the park's middle (its downhill face); −1: nearer. */
  readonly side: 1 | -1;
  readonly lean: 'planet' | 'plumb';
  readonly dt: number;
  readonly box?: { halfX: number; halfZ: number; height: number };
}

const SETTLE_SECONDS = 3;
const HOP_SECONDS = 1.5;

/** The box: planted on the planet's up, or plumb with its foot sunk under the ground. */
function buildBox(collision: CollisionWorld, x: number, box: { halfX: number; halfZ: number; height: number }, lean: 'planet' | 'plumb'): Collider {
  if (lean === 'planet') return plantBox(collision, x, 0, box, 'box');
  const ground = terrainHeight(x, 0);
  const physics = collision.physics;
  // Its foot a metre under the ground at its middle, so the planet curving
  // away under either face leaves no gap below it.
  const bottom = ground - 1;
  const top = ground + box.height;
  const collider = physics.addStatic(
    physics.R.ColliderDesc.cuboid(box.halfX, (top - bottom) / 2, box.halfZ).setTranslation(x, (top + bottom) / 2, 0),
    'box',
  );
  physics.stepWorld();
  return collider;
}

/** How far her capsule with feet at `feet` is from `box` (negative: into it). */
function clearance(collision: CollisionWorld, box: Collider, her: RealPlayer): number {
  void collision;
  const contact = box.contactCollider(her.insides.body.collider, 10);
  return contact ? contact.distance : Infinity;
}

export function hopBeside(options: HopBesideOptions): HopBeside {
  const { nearX, side, lean, dt } = options;
  const box = options.box ?? { halfX: 0.6, halfZ: 1.5, height: 2.5 };
  const worlds = [new CollisionWorld(), new CollisionWorld()] as const;
  for (const w of worlds) layTerrainGround(w, nearX - 6, nearX + 6, -4, 4, 0.25);
  const theBox = buildBox(worlds[0], nearX, box, lean);
  // Her spot: out from the box's middle along its own x, past its face by her
  // radius, then moved until her capsule is GAP clear of it as Rapier measures.
  const out = new Vector3(side, 0, 0);
  if (lean === 'planet') {
    const r = theBox.rotation();
    out.applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w));
  }
  const middle = theBox.translation();
  let along = box.halfX + PLAYER_RADIUS + GAP;
  const players = worlds.map((w) => new RealPlayer(w, nearX + side * along, 0));
  const [inIt, free] = players as [RealPlayer, RealPlayer];
  const place = (): void => {
    const x = middle.x + out.x * along;
    const z = middle.z + out.z * along;
    for (const p of players) p.teleportTo(x, terrainHeight(x, z), z);
  };
  for (let round = 0; round < 4; round += 1) {
    place();
    along += GAP - clearance(worlds[0], theBox, inIt);
  }
  place();
  for (let t = 0; t < SETTLE_SECONDS; t += dt) for (const p of players) p.step(dt, 0, 0, false);
  const fromX = free.position.x;
  const fromZ = free.position.z;
  const hop: HopBeside = { push: 0, setDown: 0, wedged: 0, perched: false, airborne: 0, landed: false, freeDrift: 0 };
  for (let frame = 0; frame < HOP_SECONDS / dt; frame += 1) {
    for (const p of players) p.step(dt, 0, 0, false, frame === 0);
    const body = inIt.insides.body;
    if (!body.grounded) hop.airborne += 1;
    hop.push = Math.max(hop.push, inIt.position.distanceTo(free.position));
    hop.wedged = Math.max(hop.wedged, -clearance(worlds[0], theBox, inIt));
    if (body.ground?.handle === theBox.handle) hop.perched = true;
  }
  hop.landed = inIt.insides.body.grounded && free.insides.body.grounded;
  hop.setDown = Math.hypot(inIt.position.x - free.position.x, inIt.position.z - free.position.z);
  hop.freeDrift = Math.hypot(free.position.x - fromX, free.position.z - fromZ);
  return hop;
}
