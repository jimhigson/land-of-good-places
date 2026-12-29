import type { Object3D } from 'three';
import type { Mover, Physics } from '../../../physics/Physics';
import { CART_BODY_LENGTH, CART_ENVELOPE } from '../../coaster/cart';

/** How far the push reaches ahead of a car and behind it, metres: to an edge, so whoever is in front is put aside and not carried along. */
const NOSE = 0.8;

/**
 * **The Skyride's cars are solid while they are in the castle**, the one place
 * on the loop with a floor under the track high enough to stand in their way:
 * anybody a car meets there is moved aside, as the park train's cars move them
 * (`CharacterBody`'s push). Each is the box the ride sweeps, pointed at both ends.
 */
export class SolidCars {
  private readonly cars: readonly { readonly body: Object3D; readonly mover: Mover }[];
  private readonly physics: Physics;
  private readonly inCastle: (car: Object3D) => boolean;

  constructor(physics: Physics, bodies: readonly Object3D[], inCastle: (car: Object3D) => boolean) {
    this.physics = physics;
    this.inCastle = inCastle;
    const points: number[] = [];
    const { halfWidth, above, below } = CART_ENVELOPE;
    for (const y of [-below, above]) {
      for (const end of [-1, 1]) {
        for (const side of [-1, 1]) points.push(side * halfWidth, y, (end * CART_BODY_LENGTH) / 2);
        points.push(0, y, end * (CART_BODY_LENGTH / 2 + NOSE));
      }
    }
    this.cars = bodies.map((body) => {
      const shape = physics.R.ColliderDesc.convexHull(new Float32Array(points));
      if (!shape) throw new Error('SolidCars: no hull round a car');
      const mover = physics.addMover(body, [shape], 'sky cruiser car', [{ object: body }]);
      physics.setMoverEnabled(mover, false);
      return { body, mover };
    });
  }

  /** After the cars have moved, before the world steps. */
  update(): void {
    for (const { body, mover } of this.cars) this.physics.setMoverEnabled(mover, this.inCastle(body));
  }
}
