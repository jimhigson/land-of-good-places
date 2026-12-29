import { MathUtils, Quaternion, Vector3 } from 'three';
import type { KeebKerbPose } from '../keebKerb/figure';
import type { KeebKerbGlbFigure } from '../keebKerb/glbFigure';
import { KEEB_KERB_LOOK as LOOK } from '../keebKerb/look';
import type { KeebKerbMouth } from '../keebKerb/mouth';
import { reachOut } from './reach';
import type { Room } from './room';

/**
 * **Keeb-Kerb, in one of his stories**: where he stands, how big he is, what
 * his arms do and how wide his big mouth is open, besides the pose his own
 * figure takes (`keebKerb/figure.ts`).
 */
export interface HimPose extends KeebKerbPose {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  /** Which way he faces: 0 towards us, minus a quarter turn towards her. */
  readonly yaw: number;
  /** Leant over sideways, and forwards, radians, about his feet. */
  readonly tip?: number;
  readonly tilt?: number;
  /** Metres across. */
  readonly width: number;
  /** How wide his mouth is open, 0 to 1 (`keebKerb/mouth.ts`). */
  readonly open?: number;
  /** Where each hand is held, out from its own shoulder, in his frame, and how far on its way, 0 to 1. */
  readonly left?: readonly [to: Readonly<Vector3>, amount: number];
  readonly right?: readonly [to: Readonly<Vector3>, amount: number];
  /** His ears, laid back behind him, 0 to 1. */
  readonly earsBack?: number;
}

export interface Him {
  readonly mouth: KeebKerbMouth;
  /** His hands, in the world. */
  readonly leftHand: Vector3;
  readonly rightHand: Vector3;
  pose(at: number, dt: number, how: HimPose): void;
  /** Over his head, in the world, `more` metres up. */
  crown(into: Vector3, more?: number): Vector3;
  dispose(): void;
}

const STRAIGHT = new Quaternion();
/** How fast his mouth opens and shuts, all of it a second. */
const OPENS = 8;
const SHUTS = 10;

export function createHim(figure: KeebKerbGlbFigure, room: Room): Him {
  const { root, mouth } = figure;
  room.scene.add(root);
  const arm = (side: 'L' | 'R') => {
    const joint = root.getObjectByName(`keebKerb-arm-${side}`)!;
    return { joint, hand: root.getObjectByName(`keebKerb-hand-${side}`)!, rest: joint.quaternion.clone(), at: new Vector3() };
  };
  const left = arm('L');
  const right = arm('R');
  // Each a chain of bones, straight out behind him from where it grows.
  const ears = (['L', 'R'] as const).map((side) => {
    const bones = [0, 1, 2, 3].map((k) => root.getObjectByName(`ear-${side}-${k}`)!);
    const along = root.getObjectByName(`ear-${side}-1`)!.position.clone().normalize();
    return { bones, laid: new Quaternion().setFromUnitVectors(along, new Vector3(side === 'L' ? 0.5 : -0.5, -0.25, -0.8).normalize()) };
  });
  let opened = 0;
  /** How much taller he stands puffed up. */
  let risen = 1;
  return {
    mouth,
    leftHand: left.at,
    rightHand: right.at,
    pose(at, dt, how) {
      figure.setSize(how.width);
      // A mouth takes a moment to open, however suddenly he is startled.
      const open = how.open ?? 0;
      opened = dt > 0 ? MathUtils.clamp(open, opened - dt * SHUTS, opened + dt * OPENS) : open;
      root.position.set(how.x, how.y ?? 0, how.z);
      root.rotation.set(how.tilt ?? 0, how.yaw, how.tip ?? 0, 'YXZ');
      figure.pose({ time: at, dt, stride: 0, ...how, mouthOpen: opened, inhale: Math.min(how.inhale ?? 0, opened) });
      for (const [side, reach] of [[left, how.left], [right, how.right]] as const) {
        if (reach) reachOut(side.joint, side.hand, side.rest, reach[0], reach[1]);
        else side.joint.quaternion.copy(side.rest);
      }
      if (how.earsBack) {
        for (const { bones, laid } of ears) for (const [k, bone] of bones.entries()) bone.quaternion.slerp(k === 0 ? laid : STRAIGHT, how.earsBack);
      }
      root.updateMatrixWorld(true);
      left.hand.getWorldPosition(left.at);
      right.hand.getWorldPosition(right.at);
      risen = 1 + (LOOK.shape.puffScale - 1) * (how.puff ?? 0);
      mouth.place();
    },
    crown: (into, more = 0.12) => root.localToWorld(into.set(0, figure.rig.height * risen * figure.rig.frame.scale.x + more, 0)),
    dispose: () => figure.dispose(),
  };
}
