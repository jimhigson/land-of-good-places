import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { PALETTE } from '../../core/palette';
import { BOOSTERS, type CarKind } from './carPlan';
import { FERRIS_KIOSK_MODEL } from './kioskModel';
import { painted } from './paintedShape';

/** What each kind's boosters are painted: the pod over the bell. */
const PODS: Readonly<Record<CarKind, number>> = {
  rocket: PALETTE.slideRail,
  saucer: PALETTE.buildingTrimDeep,
  planet: PALETTE.slideChuteDeep,
  moon: PALETTE.moon,
};

/**
 * **The boosters a car flies on**, standing where `carPlan.ts` says: the Sculta
 * model (`pnpm run sculpt:ferris-boosters`), a pod with a bell under it and a
 * little fire in its throat that is never out. `far`: on the wheel, from the grass or from another car.
 */
export function buildBoosters(kind: CarKind, far: boolean): { readonly body: BufferGeometry[]; readonly lamps: BufferGeometry[] } {
  const model = FERRIS_KIOSK_MODEL.loaded;
  if (!model) throw new Error(`buildBoosters: ${FERRIS_KIOSK_MODEL.name} has not loaded`);
  const { bearings, out, lip, size, pod } = BOOSTERS[kind];
  const body: BufferGeometry[] = [];
  const lamps: BufferGeometry[] = [];
  const level = far ? 'far' : 'near';
  const upright = new Quaternion();
  for (const bearing of bearings) {
    const at = new Matrix4().compose(new Vector3(Math.sin(bearing) * out, lip, Math.cos(bearing) * out), upright, new Vector3(size, size, size));
    const part = (name: string, colour: number): BufferGeometry => {
      const { geometry } = model.boosterPart(`booster_${name}_${level}`);
      const shape = new BufferGeometry();
      for (const key of ['position', 'normal'] as const) shape.setAttribute(key, geometry.getAttribute(key).clone() as BufferAttribute);
      if (geometry.index) shape.setIndex(Array.from(geometry.index.array));
      return painted(shape, colour, at);
    };
    body.push(part('bell', PALETTE.stoneGreyDeep));
    if (pod) body.push(part('pod', PODS[kind]));
    lamps.push(part('ember', PALETTE.fairyWarm));
  }
  return { body, lamps };
}
