import { BufferGeometry, type BufferAttribute, type Object3D, Vector3 } from 'three';
import { visiblePoints } from '../../art/style/measure';
import { BENCH, PET_FROM_HER, PET_SEAT_Z } from './carPlan';
import { FERRIS_KIOSK_MODEL } from './kioskModel';
import { painted } from './paintedShape';

/** Its three pieces, each sunk a little into the next, from the floor up. */
export const BENCH_PARTS = ['base', 'seat', 'rest'] as const;

/**
 * **The bench in every car**, for a child and one pet side by side: the Sculta
 * model (`pnpm run sculpt:ferris-car-parts`), standing on the rim of the floor
 * round the back wall, so that the glass under their feet is clear.
 */
export function buildBench(far: boolean, colours: Readonly<Record<(typeof BENCH_PARTS)[number], number>>): BufferGeometry[] {
  const model = FERRIS_KIOSK_MODEL.loaded;
  if (!model) throw new Error(`buildBench: ${FERRIS_KIOSK_MODEL.name} has not loaded`);
  return BENCH_PARTS.map((name) => {
    const { geometry } = model.carPart(`bench_${name}_${far ? 'far' : 'near'}`);
    const shape = new BufferGeometry();
    for (const key of ['position', 'normal'] as const) shape.setAttribute(key, geometry.getAttribute(key).clone() as BufferAttribute);
    if (geometry.index) shape.setIndex(Array.from(geometry.index.array));
    return painted(shape, colours[name]);
  });
}

type Legs = { readonly leftLeg: Object3D; readonly rightLeg: Object3D; readonly leftArm: Object3D; readonly rightArm: Object3D };

/**
 * Sits a pet (or a toy) on the bench beside her and answers where its own origin
 * goes, car metres: on its bottom, its back or its tail clear of the bench's, as
 * near her as its own width lets it. Measured on the model as it is built and dressed, so
 * the biggest and the smallest each rest on the seat.
 *
 * `root` faces the way every model does, `+Z`; the car's front is `-Z`.
 */
export function sitOnBench(root: Object3D, limbs: Legs | null, from = PET_FROM_HER, side = 1): Vector3 {
  if (limbs) {
    // Legs straight out in front of it, arms resting.
    limbs.leftLeg.rotation.x = -Math.PI / 2; // flat-ok: a leg on its own body
    limbs.rightLeg.rotation.x = -Math.PI / 2; // flat-ok: a leg on its own body
    limbs.leftArm.rotation.x = 0.2;
    limbs.rightArm.rotation.x = 0.2;
  }
  let [low, wide] = [Infinity, 0.34];
  visiblePoints(root, ({ x, y }) => {
    low = Math.min(low, y);
    wide = Math.max(wide, Math.abs(x));
  });
  // `from`, `side`: with two children on the bench, each one's pet is on her own outer side of it.
  const at = new Vector3((from + wide) * side, BENCH.top - low, PET_SEAT_Z);
  // As far forward as its tail needs, before the round of the bench's back.
  const room = BENCH.back - 0.02;
  visiblePoints(root, ({ x, z }) => {
    at.z = Math.min(at.z, z + Math.sqrt(Math.max(0, room ** 2 - (at.x - x) ** 2)));
  });
  return at;
}
