import { PerspectiveCamera, Vector3, type Group, type Object3D } from 'three';
import { lerp, smoothstep } from '../../core/mathUtils';
import { fitCameraToViewport } from '../../core/RideCamera';
import { CART_ROWS } from './cart';

/** How far ahead of the front car's middle the lens goes, metres along the rails. */
const AHEAD = 4;
/**
 * How far to one side of the rails and how high over them it is, metres: out
 * in the park; among the castle's knights, who stand a metre clear of the cars;
 * and through the hole in the castle's wall, which is cut to the cars. To one
 * side and high, the child in front does not hide the one behind her.
 */
const PARK = { aside: 1.9, up: 2.5 } as const;
const HALL = { aside: 1.15, up: 2.3 } as const;
const HOLE = { aside: 0.3, up: 1.6 } as const;
/** From this near a wall to this far from it, metres, the lens goes from the hole's place to the open's. */
const NARROWS = [1.5, 5.5] as const;
/** What it looks at, in the front car's own frame: between the two children's faces. */
const AIM = [0, 1.25, (CART_ROWS.front + CART_ROWS.back) / 2] as const;
const FOV = 56;
const NEAR = 0.05;
const FAR = 3200;

/** Where the line goes through the castle, metres along it. */
export interface CastleWay {
  /** The middle of each wall it goes through. */
  readonly walls: readonly number[];
  inside(distance: number): boolean;
}

/**
 * **The Skyride's view of both children in one train, from outside** (two
 * playing; Jim, 1 Jan 2027: *"Both in the same vehicle: full screen, outside
 * view of both"*): running along the rails just ahead of the train and looking
 * back at the two of them, as the big rides' `her` shot does. The park's own
 * follow camera stands so far back that the castle, the trees and the pylons
 * come between on most of the lap; from here nothing does.
 */
export class TrainOutsideView {
  readonly camera = new PerspectiveCamera(FOV, 1, NEAR, FAR);
  /** Stands on the rails under the lens. */
  private readonly rig: Group;
  private readonly castle: CastleWay;
  private readonly place: (rig: Group, distance: number) => void;
  private readonly aim = new Vector3();

  /** `place` stands `rig` on the rails at a distance along them, as a car is stood. */
  constructor(rig: Group, castle: CastleWay, place: (rig: Group, distance: number) => void) {
    this.rig = rig;
    this.castle = castle;
    this.place = place;
  }

  fit(shape: number): void {
    fitCameraToViewport(this.camera, FOV, shape, 1);
  }

  /** A frame, after the train has moved: its front car, and how far along the line that is. */
  update(front: Object3D, distance: number): void {
    const { camera, rig, castle } = this;
    const at = distance + AHEAD;
    this.place(rig, at);
    rig.updateMatrixWorld();
    const open = castle.inside(at) ? HALL : PARK;
    let clear = 1;
    for (const wall of castle.walls) clear = Math.min(clear, smoothstep(NARROWS[0], NARROWS[1], Math.abs(at - wall)));
    rig.localToWorld(camera.position.set(lerp(HOLE.aside, open.aside, clear), lerp(HOLE.up, open.up, clear), 0));
    front.updateMatrixWorld();
    front.localToWorld(this.aim.fromArray(AIM));
    // flat-ok: the rails' own up, turned with them as they are drawn.
    camera.up.set(0, 1, 0).applyQuaternion(rig.quaternion);
    camera.lookAt(this.aim);
    camera.updateMatrixWorld();
  }
}
