/**
 * **A box stood on the planet**, for the checks that walk and jump a child at
 * one solid on a bare world (#891): a cuboid collider in `collision.physics`,
 * its own up turned onto the planet's up at `(x, z)`, its top `height` metres
 * over the terrain there, its foot sunk under the ground so nothing passes
 * beneath it. `yaw` turns it about that up (radians; 0 lays `halfX` along
 * world x at the origin).
 *
 * The old engine's `addBox`/`addWall` registered footprints with a world-y top;
 * her body (`CharacterBody`) stands on and bumps only what is in the physics
 * world, so a check of her body builds its obstacle there.
 */
import { Quaternion, Vector3 } from 'three';
import type { CollisionWorld } from '../../src/world/Collision.ts';
import type { Collider } from '../../src/physics/Physics.ts';
import { planetRadiusAt, terrainHeight, upAt } from '../../src/world/terrain.ts';

// flat-ok: Rapier's cuboid stands along its own local +Y, turned onto the planet's up below.
const LOCAL_UP = new Vector3(0, 1, 0);
/** How far under the terrain the box's foot goes, metres. */
export const PLANT_SINK = 0.5;
const SINK = PLANT_SINK;

export interface PlantedBox {
  readonly halfX: number;
  readonly halfZ: number;
  /** Its top over the terrain at its centre, metres along up. */
  readonly height: number;
  readonly yaw?: number;
}

/** Plants the box and steps the world so queries see it; returns its collider. */
export function plantBox(collision: CollisionWorld, x: number, z: number, box: PlantedBox, what = 'box'): Collider {
  const physics = collision.physics;
  const ground = new Vector3(x, terrainHeight(x, z), z);
  const up = upAt(ground.x, ground.y, ground.z);
  const turn = new Quaternion().setFromUnitVectors(LOCAL_UP, up);
  if (box.yaw) turn.multiply(new Quaternion().setFromAxisAngle(LOCAL_UP, box.yaw));
  const halfY = (box.height + SINK) / 2;
  const centre = ground.clone().addScaledVector(up, (box.height - SINK) / 2);
  const desc = physics.R.ColliderDesc.cuboid(box.halfX, halfY, box.halfZ)
    .setTranslation(centre.x, centre.y, centre.z)
    .setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w });
  const collider = physics.addStatic(desc, what);
  physics.stepWorld();
  return collider;
}

/**
 * The height of `(x, y, z)` over the terrain, along the planet's up through
 * it, metres: her radius from the planet's centre less the ground's on the
 * same radial line (found in two passes, which is millimetre-exact at the
 * heights a child reaches).
 */
export function altitudeOverTerrain(x: number, y: number, z: number): number {
  const r = planetRadiusAt(x, y, z);
  let gx = x;
  let gz = z;
  let ground = r;
  for (let pass = 0; pass < 2; pass += 1) {
    ground = planetRadiusAt(gx, terrainHeight(gx, gz), gz);
    gx = (x * ground) / r;
    gz = (z * ground) / r;
  }
  return r - ground;
}

/** `(x, y, z)` in the box's own frame: `x` along its `halfX`, `y` along its up from its centre, `z` along its `halfZ`. */
export function inBoxFrame(box: Collider, x: number, y: number, z: number): Vector3 {
  const t = box.translation();
  const r = box.rotation();
  return new Vector3(x - t.x, y - t.y, z - t.z).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w).invert());
}

/** The world point at `(x, y, z)` in the box's own frame — the inverse of {@link inBoxFrame}. */
export function fromBoxFrame(box: Collider, x: number, y: number, z: number): Vector3 {
  const t = box.translation();
  const r = box.rotation();
  return new Vector3(x, y, z).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).add(new Vector3(t.x, t.y, t.z));
}
