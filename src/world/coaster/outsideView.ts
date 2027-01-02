import { PerspectiveCamera, Vector3, type Object3D } from 'three';
import { fitCameraToViewport } from '../../core/RideCamera';
import { CART_BODY_LENGTH, CART_ROWS } from './cart';

/** Ahead of the front car's nose, over the rails and a little to one side, so the child in front does not hide the one behind her; metres, in the car's own frame. */
const EYE = [1.9, 2.5, CART_BODY_LENGTH / 2 + 2.3] as const;
/** What it looks at: between the two children's faces. */
const AIM = [0, 1.25, (CART_ROWS.front + CART_ROWS.back) / 2] as const;
const FOV = 56;
const NEAR = 0.05;
const FAR = 3200;

/**
 * **The Skyride's view of both children in one train, from outside** (two
 * playing; Jim, 1 Jan 2027: *"Both in the same vehicle: full screen, outside
 * view of both"*): fixed to the front car and looking back at the two of them,
 * as the big rides' `her` shot is. The park's own follow camera stands so far
 * back that the castle, the trees and the pylons come between on most of the
 * lap; from here nothing does.
 */
export class TrainOutsideView {
  readonly camera = new PerspectiveCamera(FOV, 1, NEAR, FAR);
  private readonly aim = new Vector3();

  fit(shape: number): void {
    fitCameraToViewport(this.camera, FOV, shape, 1);
  }

  /** A frame, after the train has moved. */
  update(front: Object3D): void {
    const { camera } = this;
    front.updateMatrixWorld();
    front.localToWorld(camera.position.fromArray(EYE));
    front.localToWorld(this.aim.fromArray(AIM));
    // flat-ok: the car's own up, turned with the car as it is drawn.
    camera.up.set(0, 1, 0).applyQuaternion(front.quaternion);
    camera.lookAt(this.aim);
    camera.updateMatrixWorld();
  }
}
