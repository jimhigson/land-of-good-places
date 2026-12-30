import { Group, MathUtils, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { createKid, KID_HAND_DROP, SKULL_RADIUS } from '../../src/art/models/kid';
import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES, cameraViewHalfHeight } from '../../src/core/constants';
import type { Selfie as SelfieType, SelfieHost } from '../../src/selfie/Selfie';

/** What a page has that a selfie asks of it, and no more. */
export function fakePage(): void {
  const page = globalThis as unknown as Record<string, unknown>;
  page['window'] ??= globalThis;
  page['document'] ??= { createElement: () => ({ style: { setProperty: () => {} }, append: () => {}, setAttribute: () => {}, addEventListener: () => {}, dataset: {}, remove: () => {}, classList: { add: () => {} } }) };
}

export interface Stood {
  readonly wheelchair: boolean;
  /** The way she faces, degrees. */
  readonly facing: number;
  readonly aspect: number;
}

/** A selfie on open ground, taken by a child of the game's own. */
export function standingSelfie(Selfie: typeof SelfieType, { wheelchair, facing, aspect }: Stood): { selfie: SelfieType; arm: () => Object3D; head: Object3D } {
  const kid = createKid({ wheelchair });
  const group = new Group();
  group.add(kid.root);
  group.rotation.y = MathUtils.degToRad(facing);
  const scene = new Group();
  scene.add(group);
  const home = new PerspectiveCamera();
  const [pitch, yaw] = [MathUtils.degToRad(CAMERA_PITCH_DEGREES), MathUtils.degToRad(CAMERA_YAW_DEGREES)];
  home.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(CAMERA_DISTANCE);
  home.lookAt(0, 1, 0);
  home.aspect = aspect;
  home.fov = MathUtils.radToDeg(2 * Math.atan(cameraViewHalfHeight(aspect) / CAMERA_DISTANCE));
  const { leftArm, rightArm } = kid.limbs;
  const model = { root: kid.root, body: kid.body, head: kid.head, leftArm, rightArm, holdAnchor: kid.holdAnchor, wheelchair: kid.wheelchair ? { out: true } : null, setExpression: () => {} };
  const host = {
    player: { group, position: group.position, model, stringHand: 0, umbrella: 0 },
    companions: () => [],
    others: () => [],
    airy: () => [],
    physics: { sweepClear: () => true },
    ui: { append: () => {}, dataset: {} },
    input: {},
    holding: () => true,
    makeRoom: () => {},
    home: () => home,
    aspect: () => aspect,
  } as unknown as SelfieHost;
  const selfie = new Selfie(host);
  return { selfie, arm: () => ((selfie as unknown as { hand: number }).hand > 0 ? rightArm : leftArm), head: kid.head };
}

/** How long her arm looks, from her shoulder to her fist, where it is in the picture: in heights of her head there. `between` of the screen is picture. */
export function armSeen(selfie: SelfieType, arm: Object3D, head: Object3D, between: SelfieType['between']): number {
  const { camera } = selfie;
  camera.updateMatrixWorld(true);
  arm.updateWorldMatrix(true, true);
  const tall = camera.projectionMatrix.elements[5]!;
  const skull = head.getWorldPosition(new Vector3()).applyMatrix4(camera.matrixWorldInverse);
  const headTall = (2 * SKULL_RADIUS * tall) / -skull.z;
  const at = new Vector3();
  let seen = 0;
  let last: Vector3 | null = null;
  for (let i = 0; i <= 60; i += 1) {
    arm.localToWorld(at.set(0, (-KID_HAND_DROP * i) / 60, 0)).applyMatrix4(camera.matrixWorldInverse);
    const depth = -at.z;
    const x = (at.x * tall) / depth;
    const y = (at.y * tall) / depth;
    const inside = depth > camera.near && Math.abs(x) <= camera.aspect * between.wide && Math.abs(y) <= between.tall;
    if (!inside) {
      last = null;
      continue;
    }
    if (last) seen += Math.hypot(x - last.x, y - last.y);
    last = new Vector3(x, y, 0);
  }
  return seen / headTall;
}
