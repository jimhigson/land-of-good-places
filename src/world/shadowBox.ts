import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { SHADOW_AREA } from '../core/constants';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';

/**
 * **Where the shadow map looks for a view that is not the walking one.**
 *
 * On foot the map covers {@link SHADOW_AREA} metres each way round her, which
 * is all the walking camera sees. From the balloon, a ride or a `/view` that is
 * the wrong place as well as too little: her own height moves the box to where
 * *her* shadow lands, and the picture runs on to the horizon. So for those the
 * box is laid on the ground that is in the picture: as far as
 * {@link reachOf} from under the eye, and no further, since the same map over
 * more ground is coarser. Past it the shadows fade out (`art/style/materials.ts`).
 *
 * Its size goes in steps, and where it lies in whole texels, so the edges of
 * shadows do not crawl as she drifts and turns.
 */
export interface ShadowBox {
  /** The middle of it, on the ground. */
  readonly centre: Vector3;
  /** Half its width and height across the light, metres. */
  half: number;
}

/** How far over the ground from under the eye shadows are drawn, metres: further from higher up. */
export function reachOf(height: number): number {
  return Math.min(60 + 1.5 * height, 150);
}

/** Each size is this much bigger than the last. */
const STEP = 1.2;
/** The box is let shrink only once it is this much bigger than it need be. */
const SLACK = 1.5;

const corner = new Vector3();
const up = new Vector3();
const along = new Vector3();
const foot = new Vector3();
const spots = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** Fits `box` to the ground `camera` sees; `box.half` is last frame's. */
export function fitShadowBox(camera: PerspectiveCamera, box: ShadowBox): void {
  const e = camera.matrixWorld.elements;
  up.set(e[12]!, e[13]! - PLANET_CENTRE_WORLD_Y, e[14]!);
  const height = Math.max(0, up.length() - PLANET_RADIUS);
  up.normalize();
  foot.set(e[12]!, e[13]!, e[14]!).addScaledVector(up, -height);
  const reach = reachOf(height);
  const tall = Math.tan(MathUtils.degToRad(camera.fov) / 2) / camera.zoom;
  const wide = tall * camera.aspect;
  box.centre.set(0, 0, 0);
  for (let i = 0; i < 4; i += 1) {
    const x = i & 1 ? wide : -wide;
    const y = i & 2 ? tall : -tall;
    corner.set(e[0]! * x + e[4]! * y - e[8]!, e[1]! * x + e[5]! * y - e[9]!, e[2]! * x + e[6]! * y - e[10]!);
    const drop = -corner.dot(up);
    along.copy(corner).addScaledVector(up, drop);
    const across = along.length();
    // Where this corner of the picture meets the ground, or as near as the reach allows.
    const out = drop > 1e-4 ? Math.min(reach, (height * across) / drop) : reach;
    const spot = spots[i]!.copy(foot);
    if (across > 1e-6) spot.addScaledVector(along, out / across);
    box.centre.addScaledVector(spot, 0.25);
  }
  let need = SHADOW_AREA;
  for (const spot of spots) need = Math.max(need, spot.distanceTo(box.centre));
  // The ground falls away under it.
  up.set(box.centre.x, box.centre.y - PLANET_CENTRE_WORLD_Y, box.centre.z).setLength(PLANET_RADIUS);
  box.centre.set(up.x, up.y + PLANET_CENTRE_WORLD_Y, up.z);
  if (box.half < need || box.half > need * SLACK) {
    box.half = SHADOW_AREA * Math.pow(STEP, Math.ceil(Math.log(need / SHADOW_AREA) / Math.log(STEP) - 1e-6));
  }
}
