import { ConeGeometry, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { toonMaterial } from '../../art/style/materials';
import type { KeebKerbMouth } from '../keebKerb/mouth';
import { boxOf, cornersOf } from './fits';
import type { Room } from './room';
import { LINED_UP, through, type Flight } from './timetable';

/** Things breathed in: from where they lie, round in front of his mouth, and straight in. */

export const ONE: Readonly<Vector3> = new Vector3(1, 1, 1);
const STREAKS = 16;

/** Something on its way into him. */
export interface Morsel {
  readonly thing: Group;
  readonly home: Vector3;
  readonly facing: Quaternion;
  readonly size: number;
  /** Squeezed like this as it goes in. */
  readonly bunch: Readonly<Vector3>;
  /** As squeezed, before it is made smaller: its corners, their middle, and half its length front to back. */
  readonly corners: readonly Vector3[];
  readonly middle: Vector3;
  readonly deep: number;
  /** How big it is as it goes through his mouth. */
  small: number;
}

export function morsel(thing: Group, bunch: Readonly<Vector3> = ONE): Morsel {
  const corners = cornersOf(thing).map((corner) => corner.multiply(bunch));
  const { middle, deep } = boxOf(corners);
  return { thing, home: thing.position.clone(), facing: thing.quaternion.clone(), size: thing.scale.x, bunch, corners, middle: middle.divide(bunch), deep, small: 1 };
}

const at3 = new Vector3();
const size3 = new Vector3();
const inward = new Vector3();
const lean = new Quaternion();
const matrix = new Matrix4();
const up = new Vector3(0, 1, 0); // flat-ok: the room is its own scene, its floor flat

/** A way round somebody: by this place, half way to his mouth, and turned like this there. */
export interface Way {
  readonly by: Readonly<Vector3>;
  readonly turned: Readonly<Quaternion>;
}

/** Up off where it lies, round in front of his mouth, and straight in. */
export function flyIn(one: Morsel, mouth: KeebKerbMouth, flight: Flight, at: number, turn: number, way?: Way): void {
  const u = through(flight, at);
  const { thing, home, size, small, middle, deep } = one;
  thing.visible = u < 1;
  if (!thing.visible) return;
  const near = MathUtils.smoothstep(u, 0, LINED_UP);
  const now = MathUtils.lerp(size, small, near);
  thing.scale.copy(at3.copy(ONE).lerp(one.bunch, near)).multiplyScalar(now);
  thing.quaternion.slerpQuaternions(one.facing, lean.setFromRotationMatrix(matrix.makeBasis(mouth.across, mouth.up, mouth.out)), near);
  // From `deep` in front of his lips to `deep` behind them.
  const reach = deep * small;
  const inside = MathUtils.clamp((u - LINED_UP) / (1 - LINED_UP), 0, 1);
  at3.copy(mouth.middle).addScaledVector(mouth.out, MathUtils.lerp(reach + 0.12, -reach - 0.2, inside));
  at3.sub(size3.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion));
  thing.position.lerpVectors(home, at3, near * near);
  const swirl = Math.sin(near * Math.PI);
  if (way) {
    // `at3` is where it would be half way without it.
    at3.lerpVectors(home, at3, 0.25);
    thing.position.addScaledVector(size3.copy(way.by).sub(at3), swirl);
    thing.quaternion.slerpQuaternions(one.facing, way.turned, MathUtils.smoothstep(near, 0, 0.2)).slerp(lean, MathUtils.smoothstep(near, 0.6, 1));
    return;
  }
  thing.position.y += swirl * (0.42 + Math.cos(near * 8 + turn) * 0.12);
  thing.position.z += Math.sin(near * 8 + turn) * 0.22 * swirl;
  // Clear of his tummy, if it was right by him.
  const off = size3.copy(home).sub(mouth.middle).dot(mouth.out);
  thing.position.addScaledVector(mouth.out, swirl * Math.sqrt(near) * 0.55 * (1 - MathUtils.smoothstep(off, 1.6, 2.6)));
}

export interface Air {
  /** The air as it rushes in, `breath` 0 to 1 hard; -1 to 0, out. */
  pose(at: number, breath: number): void;
  dispose(): void;
}

export function createAir(room: Room, mouth: KeebKerbMouth): Air {
  const streaks = new InstancedMesh(room.own(new ConeGeometry(0.011, 1, 5)), room.own(toonMaterial(0xffffff, { glow: 0.85 })), STREAKS);
  streaks.frustumCulled = false;
  room.scene.add(streaks);
  return {
    pose(at, breath) {
      const hard = Math.abs(breath);
      streaks.visible = hard > 0.05;
      if (!streaks.visible) return;
      for (let i = 0; i < STREAKS; i += 1) {
        const u = (at * 1.7 + i * 0.618) % 1;
        const round = i * 2.4;
        const far = breath > 0 ? 1 - u : u;
        at3.copy(mouth.middle).addScaledVector(mouth.out, 1.9 * far).addScaledVector(mouth.up, Math.sin(round) * far).addScaledVector(mouth.across, Math.cos(round) * far);
        inward.copy(mouth.middle).sub(at3).normalize();
        matrix.compose(at3, lean.setFromUnitVectors(up, inward), size3.set(hard, 0.28 * Math.sin(u * Math.PI) + 0.01, hard));
        streaks.setMatrixAt(i, matrix);
      }
      streaks.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      streaks.dispose();
    },
  };
}
