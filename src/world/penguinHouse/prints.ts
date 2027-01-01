import { Shape, ShapeGeometry, type BufferGeometry, type Group, type Vector3 } from 'three';
import { A_PETS, Footprints, HERS, type Feet, type PrintGround } from '../Footprints';
import { inWater, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_RADIUS, toPicture } from './layout';

/**
 * **Footprints in the frost of the hall's ice** (Jim, 31 December 2026: *"showing
 * footprints like the outside snow"*): the park's own ({@link Footprints}), on
 * this floor: hers or her wheels', her pets', and the penguins' webbed feet. None
 * on the water, and the oldest go as new ones come.
 */
const WHEELS: Feet = { step: 0.3, stance: 0.3, length: 0.34, width: 0.07, both: true };
const PRINT = 0x9cc6e2;
/** Anybody's feet higher than this are not on the ice, metres. */
const UP = 0.09;

const FROST: PrintGround = {
  lying: () => 1,
  takes: (who, x, z) => {
    if (Math.abs(who.y - PENGUIN_FLOOR_Y) > UP) return false; // flat-ok: the hall is its own flat space, off the sphere
    const at = toPicture(x - PENGUIN_ORIGIN_X, z - PENGUIN_ORIGIN_Z);
    return Math.hypot(at.x, at.z) < PENGUIN_ROOM_RADIUS - 0.2 && !inWater(at.x, at.z);
  },
  // flat-ok: as above
  normal: (_x, _z, target) => target.set(0, 1, 0),
};

/** Three toes with skin between them, a metre each way. */
function webbed(): BufferGeometry {
  const foot = new Shape();
  foot.moveTo(-0.12, 0.5);
  foot.lineTo(0.12, 0.5);
  foot.lineTo(0.5, -0.32);
  foot.quadraticCurveTo(0.25, -0.22, 0.2, -0.28);
  foot.quadraticCurveTo(0.1, -0.5, 0, -0.5);
  foot.quadraticCurveTo(-0.1, -0.5, -0.2, -0.28);
  foot.quadraticCurveTo(-0.25, -0.22, -0.5, -0.32);
  return new ShapeGeometry(foot, 3).rotateX(-Math.PI / 2); // flat-ok: the print's own frame
}

export class HallPrints {
  private readonly shoes = new Footprints(FROST, PRINT);
  private readonly webs = new Footprints(FROST, PRINT, webbed());

  constructor(roomRoot: Group) {
    for (const { group } of [this.shoes, this.webs]) {
      // Prints are laid in the world's own metres.
      group.position.copy(roomRoot.position).negate();
      roomRoot.add(group);
    }
  }

  /** `penguins`: their feet, and how tall each is. */
  /** `walkers`: every child on her own feet in the hall. */
  update(walkers: Iterable<{ readonly at: Readonly<Vector3>; readonly wheels: boolean }>, pets: Iterable<Readonly<Vector3>>, penguins: Iterable<{ readonly at: Readonly<Vector3>; readonly feet: Feet }>): void {
    if (this.shoes.settle()) {
      for (const her of walkers) this.shoes.follow(her.at, her.wheels ? WHEELS : HERS);
      for (const pet of pets) this.shoes.follow(pet, A_PETS);
    }
    if (this.webs.settle()) for (const { at, feet } of penguins) this.webs.follow(at, feet);
  }

  dispose(): void {
    this.shoes.dispose();
    this.webs.dispose();
  }
}

/** A penguin's, by how tall it is. */
export const websOf = (tall: number): Feet => ({ step: 0.24 * tall, stance: 0.12 * tall, length: 0.23 * tall, width: 0.2 * tall });
