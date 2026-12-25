import { BoxGeometry, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { Physics, type Solid } from '../../src/physics/Physics';
import { CharacterBody } from '../../src/physics/CharacterBody';
import { PLAYER_RADIUS } from '../../src/core/constants';
import { GROUND_SPHERE_RADIUS } from '../../src/world/parkSize';
import { KID_HEIGHT } from '../../src/art/models/kidHeight';
import { upAt, yAtRadius } from '../../src/world/terrain';

/**
 * **A bench for the physics world, without a park**: the planet itself (a ball
 * of {@link GROUND_SPHERE_RADIUS} with its top at the origin, which is exactly
 * what `upAt` and `yAtRadius` take the ground to be) and her body, built the
 * way `Player` builds it. A test puts its own solids on the planet, steps the
 * world as the game does, and asks where she ended up.
 *
 * The planet is a ball and not a flat floor on purpose: her up and every
 * question `Physics` answers use the same radial up the park does, so a flat
 * floor would have them disagree by the planet's own lean — and a test 55 m
 * out is a test on the lean the park is actually played on.
 */
export interface Bench {
  readonly physics: Physics;
}

export function bench(): Bench {
  const physics = new Physics();
  physics.addStatic(physics.R.ColliderDesc.ball(GROUND_SPHERE_RADIUS).setTranslation(0, -GROUND_SPHERE_RADIUS, 0), 'planet');
  return { physics };
}

/** World `y` of the planet's surface over `(x, z)`. */
export function groundAt(x: number, z: number): number {
  return yAtRadius(x, z, GROUND_SPHERE_RADIUS);
}

/** How far over the planet's surface (the ball a bench stands on) a point is, metres, along the line to its centre. */
export function altitudeOver(x: number, y: number, z: number): number {
  return Math.hypot(x, y + GROUND_SPHERE_RADIUS, z) - GROUND_SPHERE_RADIUS;
}

/** Her size, as `Player` makes her: a capsule {@link PLAYER_RADIUS} round and {@link KID_HEIGHT} tall. */
export const HER = { radius: PLAYER_RADIUS, height: KID_HEIGHT } as const;

export function herBody(physics: Physics): CharacterBody {
  return new CharacterBody(physics, HER, 'her');
}

export interface PlantedBox {
  /** Half its width along the planet's x at its middle, metres. */
  readonly halfX: number;
  /** Half its depth along z, metres. */
  readonly halfZ: number;
  /** Its top over the ground at its middle, along the up there, metres. */
  readonly height: number;
  /** How far under the ground its foot goes, so the planet curving away leaves no gap under it. Default 2. */
  readonly sink?: number;
}

const _up = new Vector3();
const _turn = new Quaternion();
// flat-ok: a mesh's own local +Y in its own frame, turned onto the planet's up below
const _Y = new Vector3(0, 1, 0);

/**
 * **A box drawn as the park draws its solids**: stood on the planet's own up
 * at `(x, z)`, its foot there and its top {@link PlantedBox.height} over the
 * ground, built into a solid from the mesh the way a builder does it.
 */
export function plantBox(physics: Physics, x: number, z: number, box: PlantedBox, what: string): Solid {
  const sink = box.sink ?? 2;
  const ground = groundAt(x, z);
  const mesh = new Mesh(new BoxGeometry(2 * box.halfX, box.height + sink, 2 * box.halfZ), new MeshBasicMaterial());
  // Its foot (local y = 0) at the origin, its top at `height`: the geometry
  // is drawn about its middle, so shift it up.
  mesh.geometry.translate(0, (box.height - sink) / 2, 0);
  upAt(x, ground, z, _up);
  mesh.quaternion.copy(_turn.setFromUnitVectors(_Y, _up));
  mesh.position.set(x, ground, z);
  mesh.updateMatrixWorld(true);
  return physics.solid(mesh, 'box', what);
}

/** A plumb box: its sides along world `y`, its top flat at `top`, from `bottom` up. Plan `x0..x1` by `z0..z1`. */
export function plumbBox(physics: Physics, x0: number, x1: number, z0: number, z1: number, bottom: number, top: number, what: string): Solid {
  const mesh = new Mesh(new BoxGeometry(x1 - x0, top - bottom, z1 - z0), new MeshBasicMaterial());
  mesh.position.set((x0 + x1) / 2, (top + bottom) / 2, (z0 + z1) / 2);
  mesh.updateMatrixWorld(true);
  return physics.solid(mesh, 'box', what);
}

/** One frame the way the game runs it: her move, then the world's step. Her walk is whatever {@link CharacterBody.velocity} holds. */
export function frame(physics: Physics, body: CharacterBody, dt: number): void {
  body.move(dt);
  physics.step(dt);
}

/**
 * One frame with no input, as `Player` runs one: her walk is set to nothing
 * first. The body writes back what it actually moved as its velocity, so a
 * frame that was pushed would otherwise carry on walking the push.
 */
export function idleFrame(physics: Physics, body: CharacterBody, dt: number): void {
  body.velocity.set(0, 0, 0);
  frame(physics, body, dt);
}

/**
 * Walks her along `(dirX, dirZ)` at `speed` metres a second for `seconds`, at
 * `dt` a frame, calling `each` after every frame.
 */
export function walk(
  physics: Physics,
  body: CharacterBody,
  dirX: number,
  dirZ: number,
  speed: number,
  seconds: number,
  each?: (body: CharacterBody) => void,
  dt = 1 / 60,
): void {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    body.velocity.set(dirX * speed, 0, dirZ * speed);
    frame(physics, body, dt);
    each?.(body);
  }
  body.velocity.set(0, 0, 0);
}

/** Stands her at `(x, y, z)` and lets the world settle her for `seconds`. */
export function stand(physics: Physics, body: CharacterBody, x: number, y: number, z: number, seconds = 0.5, dt = 1 / 60): void {
  physics.flush();
  body.place(x, y, z);
  for (let t = 0; t < seconds - 1e-9; t += dt) frame(physics, body, dt);
}

/**
 * **How far into anything her capsule is**, metres: the deepest overlap with
 * any solid but her own body, as Rapier measures it (0 when she is clear or
 * only touching). The controller leaves her a skin clear of what she presses
 * against, so this is 0 on every frame she is where the game would put her;
 * a move that carried her into something shows as the depth it went.
 */
export function depthInto(physics: Physics, body: CharacterBody): number {
  let deepest = 0;
  physics.world.forEachCollider((other) => {
    if (other.handle === body.collider.handle || other.isSensor()) return;
    const contact = other.contactCollider(body.collider, 0.05);
    if (contact && -contact.distance > deepest) deepest = -contact.distance;
  });
  return deepest;
}
