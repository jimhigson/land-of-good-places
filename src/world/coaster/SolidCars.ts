import type { Object3D } from 'three';
import type { Mover, Physics } from '../../physics/Physics';

/** How far the push reaches ahead of a car and behind it, metres: to an edge, so whoever is in front is put aside and not carried along. */
const NOSE = 0.8;

/** Near enough to her for a car to be there, metres: half a second at a car's fastest, and its own length. */
export const CAR_REACH = 16;

/**
 * **A coaster's cars, solid while `when` says so**: anybody a car meets then is moved aside, as the park train's cars
 * move them (`CharacterBody`'s push). Each is the box the ride sweeps, pointed at both ends.
 */
export class SolidCars {
  private readonly cars: readonly { readonly body: Object3D; readonly mover: Mover }[];
  private readonly physics: Physics;
  private readonly when: (car: Object3D) => boolean;

  constructor(
    physics: Physics,
    bodies: readonly Object3D[],
    size: { readonly halfWidth: number; readonly above: number; readonly below: number; readonly length: number },
    what: string,
    when: (car: Object3D) => boolean,
  ) {
    this.physics = physics;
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
  update(): void {
    for (const { body, mover } of this.cars) this.physics.setMoverEnabled(mover, this.when(body));
  }
}
