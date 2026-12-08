/**
 * **Her body, asked of the physics world** (#891): the two instruments the
 * room checks measure with, now the old engine's `isClearCircle` and
 * `resolveMovement` are gone.
 *
 * - {@link roomFor}: is there room for a body stood on the floor here? A
 *   column her size, feet {@link FEET_LIFT} over the floor — over a drawn
 *   floor's own few centimetres, under any kerb — clear of every solid.
 * - {@link Walker}: her own `CharacterBody`, walked a stride a frame with the
 *   world stepped after it, as `Game.tick` steps it. Steps up what she steps
 *   up, stops where she stops, falls where she falls — and jumps, when asked,
 *   at her own jump speed.
 *
 * Scripts run on Node with no bundler, so this imports with `.ts` suffixes.
 */
import { Vector3 } from 'three';
import type { BodyShape, Physics } from '../../src/physics/Physics.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, MAX_FRAME_DELTA, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';

/** Her size, as the game makes her body. */
export const HER: BodyShape = { radius: PLAYER_RADIUS, height: KID_HEIGHT };

/** How far over the floor a body is stood to ask whether it fits there, in metres. */
export const FEET_LIFT = 0.1;

/**
 * **Room for a body `radius` round stood on the floor at `floorY`**: a column
 * `height` tall (never squatter than it is round, or it would reach under its
 * own feet) clear of every solid. People are not in the way.
 */
export function roomFor(physics: Physics, x: number, z: number, floorY: number, radius = PLAYER_RADIUS, height = KID_HEIGHT): boolean {
  return physics.standsClear({ radius, height: Math.max(height, 2 * radius) }, x, floorY + FEET_LIFT, z, { people: false });
}

/**
 * **She could stand at `(x, y, z)`**: her body, dropped from half a metre
 * over it, lands on something within `slack` of `y` — clear where it starts,
 * so not inside anything.
 */
export function standsAt(physics: Physics, x: number, y: number, z: number, slack = 0.3): boolean {
  const landed = physics.floorBelow(HER, x, y + 0.5, z, 0.5 + slack, { people: false });
  return landed !== null && Math.abs(landed.y - y) <= slack;
}

export interface StepOptions {
  /** Jump every frame she is on the ground. */
  readonly jump?: boolean;
  /** Metres per second per second; omitted, her own. */
  readonly gravity?: number;
}

export class Walker {
  readonly body: CharacterBody;
  private readonly physics: Physics;

  constructor(physics: Physics, what = 'a probe body', shape: BodyShape = HER) {
    this.physics = physics;
    this.body = new CharacterBody(physics, shape, what);
  }

  get feet(): Vector3 {
    return this.body.feet;
  }

  /** Her feet on whatever is under `(x, z)` from half a metre over `fromY`, within `reach`; else at `fromY`, at rest. */
  stand(x: number, fromY: number, z: number, reach = 8): void {
    const floor = this.body.floorBelow(x, fromY + 0.5, z, reach);
    if (floor) this.body.place(floor.x, floor.y, floor.z);
    else this.body.place(x, fromY, z);
  }

  /** One frame of walking `(dx, dz)` metres over `dt`, the world stepped after it. */
  step(dx: number, dz: number, dt = MAX_FRAME_DELTA, options: StepOptions = {}): void {
    if (options.jump && this.body.grounded) this.body.vUp = JUMP_SPEED;
    this.body.velocity.set(dx / dt, 0, dz / dt);
    this.body.move(dt, options.gravity);
    this.physics.step(dt);
  }

  /**
   * Stands her at `from` and walks her towards `to` (in plan) `stride` metres
   * a frame of `dt` until she has asked for `travel` metres; `each` sees her
   * feet after every frame. Returns where her feet ended.
   */
  march(
    from: { readonly x: number; readonly y: number; readonly z: number },
    to: { readonly x: number; readonly z: number },
    stride: number,
    travel = 12,
    options: StepOptions & { readonly dt?: number; readonly each?: (feet: Vector3) => void } = {},
  ): Vector3 {
    this.stand(from.x, from.y, from.z);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz) || 1;
    const dt = options.dt ?? MAX_FRAME_DELTA;
    for (let asked = 0; asked < travel; asked += stride) {
      this.step((dx / length) * stride, (dz / length) * stride, dt, options);
      options.each?.(this.body.feet);
    }
    return this.body.feet.clone();
  }

  dispose(): void {
    this.body.dispose();
  }
}
