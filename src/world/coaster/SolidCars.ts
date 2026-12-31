import { Matrix4, Vector3, type Object3D } from 'three';
import { PLAYER_RADIUS } from '../../core/constants';
import type { Mover, Physics } from '../../physics/Physics';
import type { Player } from '../../entities/Player';

/** How far the push reaches ahead of a car and behind it, metres: to an edge, so whoever is in front is put aside and not carried along. */
const NOSE = 0.8;

/**
 * How she gets out of the way of a car that comes at her on its track: with this long to go, seconds, and this many
 * metres clear of its side.
 */
const WARNED = 0.75;
const CLEAR = 0.5;

const _in = /* @__PURE__ */ new Vector3();
const _side = /* @__PURE__ */ new Vector3();
const _from = /* @__PURE__ */ new Vector3();
const _back = /* @__PURE__ */ new Matrix4();

/** Near enough to her for a car to be there, metres: half a second at a car's fastest, and its own length. */
export const CAR_REACH = 16;

/**
 * **A coaster's cars, solid while `when` says so**: anybody a car meets then is moved aside, as the park train's cars
 * move them (`CharacterBody`'s push). Each is the box the ride sweeps, pointed at both ends.
 *
 * And with `warns`, she hops aside in time ({@link Player.hopAside}): on a track there is nowhere to be pushed but along it.
 */
export class SolidCars {
  private readonly cars: readonly { readonly body: Object3D; readonly mover: Mover }[];
  private readonly physics: Physics;
  private readonly when: (car: Object3D) => boolean;
  private readonly warns: () => Player | null;
  private readonly half: { readonly halfWidth: number; readonly above: number; readonly below: number; readonly length: number };

  constructor(
    physics: Physics,
    bodies: readonly Object3D[],
    size: { readonly halfWidth: number; readonly above: number; readonly below: number; readonly length: number },
    what: string,
    when: (car: Object3D) => boolean,
    warns: () => Player | null,
  ) {
    this.physics = physics;
    this.warns = warns;
    this.half = size;
    this.when = when;
    const points: number[] = [];
    const { halfWidth, above, below, length } = size;
    for (const y of [-below, above]) {
      for (const end of [-1, 1]) {
        for (const side of [-1, 1]) points.push(side * halfWidth, y, (end * length) / 2);
        points.push(0, y, end * (length / 2 + NOSE));
      }
    }
    this.cars = bodies.map((body) => {
      const shape = physics.R.ColliderDesc.convexHull(new Float32Array(points));
      if (!shape) throw new Error('SolidCars: no hull round a car');
      const mover = physics.addMover(body, [shape], what, [{ object: body }]);
      physics.setMoverEnabled(mover, false);
      return { body, mover };
    });
  }

  /** After the cars have moved, before the world steps. */
  update(dt: number): void {
    const her = this.warns();
    for (const { body, mover } of this.cars) {
      const there = this.when(body);
      this.physics.setMoverEnabled(mover, there);
      if (there && her && dt > 0) this.warn(her, body, mover, dt);
    }
  }

  /** She is in its way, and it is nearly there: off to the side she is nearer to, if there is room on it. */
  private warn(her: Player, car: Object3D, mover: Mover, dt: number): void {
    car.updateWorldMatrix(true, false);
    _in.copy(her.position).applyMatrix4(_back.copy(car.matrixWorld).invert());
    const { halfWidth, above, below, length } = this.half;
    // Her middle over the track: beside it, on a platform's edge, the car's own side is enough.
    if (Math.abs(_in.x) > halfWidth || _in.y > above || _in.y < -below - her.topHeight) return;
    // How fast it is going, from where it was at the last step (`Mover.now` is only this frame's after the next).
    const speed = _side.setFromMatrixPosition(car.matrixWorld).distanceTo(_from.setFromMatrixPosition(mover.now)) / dt;
    const gap = _in.z - length / 2 - PLAYER_RADIUS;
    if (speed < 0.3 || gap < -length || gap > Math.max(NOSE + 0.4, speed * WARNED)) return;
    let sign = _in.x < 0 ? -1 : 1;
    if (!this.room(her, car, sign) && this.room(her, car, -sign)) sign = -sign;
    const go = (halfWidth + PLAYER_RADIUS + CLEAR - sign * _in.x) / Math.min(Math.max(gap / speed, 0.25), WARNED * 0.7);
    _side.setFromMatrixColumn(car.matrixWorld, 0).multiplyScalar(sign * go);
    her.hopAside(_side.x, _side.z, dt * 1.5);
  }

  /** Nothing that stands still in the way of her middle, going that way off the track. */
  private room(her: Player, car: Object3D, sign: number): boolean {
    _side.setFromMatrixColumn(car.matrixWorld, 0).multiplyScalar(sign);
    _from.copy(her.position).addScaledVector(her.up, her.topHeight / 2);
    return this.physics.stillBelow(_from.x, _from.y, _from.z, _side.x, _side.y, _side.z, this.half.halfWidth + PLAYER_RADIUS * 2 + CLEAR) === null;
  }
}
