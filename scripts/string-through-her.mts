/**
 * How often a balloon string goes through her as drawn: a long walk with sharp
 * turns, a run, jumps and turning on the spot, for every hair style bare-headed
 * and every hat, and in her wheelchair. Used by `check:held-balloons`
 * (a few looks) and on its own (`node ... scripts/string-through-her.mts`, all).
 *
 * Inside is asked of the drawn triangles, not of the shape the strings are kept
 * off (`entities/kidShape.ts`): a ray out of the point, and which way each
 * triangle it meets faces, so that parts that overlap are no trouble.
 */
import './headless-canvas.mjs';
import { InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import type { Player } from '../src/entities/Player.ts';
import type { HeldBalloons } from '../src/entities/HeldBalloon.ts';

/** The string nearer the palm than this is in her fist and its thumb, metres. */
const FIST = 0.16;
/** Between two points looked at, metres. */
const EVERY = 0.05;

interface Part {
  readonly mesh: Mesh;
  readonly name: string;
  readonly triangles: Float32Array;
  readonly low: Vector3;
  readonly high: Vector3;
  readonly home: Matrix4;
  /** One of many: which, of an instanced mesh. */
  readonly one: Matrix4 | null;
}

export class DrawnGirl {
  private parts: Part[] = [];

  /** What is drawn of her now. Ask again when she changes. */
  constructor(root: Object3D) {
    root.updateWorldMatrix(true, true);
    const visit = (node: Object3D): void => {
      if (!node.visible || node.name === 'holdAnchor') return;
      if (node instanceof Mesh && node.geometry.getAttribute('position')) {
        const { geometry } = node;
        const position = geometry.getAttribute('position');
        const many = node instanceof InstancedMesh ? node : null;
        const count = geometry.index ? geometry.index.count : position.count;
        const triangles = new Float32Array(count * 3);
        const low = new Vector3(Infinity, Infinity, Infinity);
        const high = new Vector3(-Infinity, -Infinity, -Infinity);
        const at = new Vector3();
        for (let i = 0; i < count; i += 1) {
          at.fromBufferAttribute(position, geometry.index ? geometry.index.getX(i) : i).toArray(triangles, i * 3);
          low.min(at);
          high.max(at);
        }
        let name = node.name;
        for (let up = node.parent; up && !name; up = up.parent) name = up.name;
        for (let i = 0; i < (many?.count ?? 1); i += 1) {
          this.parts.push({ mesh: node, name, triangles, low, high, home: new Matrix4(), one: many && new Matrix4().fromArray(many.instanceMatrix.array, i * 16) });
        }
      }
      for (const child of node.children) visit(child);
    };
    visit(root);
  }

  pose(root: Object3D): void {
    root.updateWorldMatrix(true, true);
    for (const part of this.parts) {
      part.home.copy(part.mesh.matrixWorld);
      if (part.one) part.home.multiply(part.one);
      part.home.invert();
    }
  }

  /** The name of the part `at` is inside, or null. */
  inside(at: Vector3): string | null {
    const p = new Vector3();
    for (const { triangles: t, low, high, home, name } of this.parts) {
      p.copy(at).applyMatrix4(home);
      if (p.x < low.x || p.y < low.y || p.z < low.z || p.x > high.x || p.y > high.y || p.z > high.z) continue;
      // Up +X from the point: each triangle over it counts one way or the other.
      let winds = 0;
      const y = p.y + 1.234e-6;
      const z = p.z + 2.345e-6;
      for (let i = 0; i < t.length; i += 9) {
        const ay = t[i + 1]! - y, az = t[i + 2]! - z, by = t[i + 4]! - y, bz = t[i + 5]! - z, cy = t[i + 7]! - y, cz = t[i + 8]! - z;
        const u = by * cz - bz * cy, v = cy * az - cz * ay, w = ay * bz - az * by;
        if (!((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) continue;
        const area = u + v + w;
        if (area === 0) continue;
        if ((t[i]! * u + t[i + 3]! * v + t[i + 6]! * w) / area > p.x) winds += area > 0 ? 1 : -1;
      }
      if (winds !== 0) return name;
    }
    return null;
  }
}

export interface Through {
  frames: number;
  through: number;
  /** Frames a string lay across her face. */
  face: number;
  /** The longest it did, in frames, and how long it is now. */
  faceLongest: number;
  faceNow: number;
  parts: Map<string, number>;
}

export function lookThrough(player: Player, held: HeldBalloons, girl: DrawnGirl, sum: Through): void {
  girl.pose(player.model.root);
  const palm = held.palm(new Vector3());
  const at = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const home = new Matrix4().copy(player.model.head.matrixWorld).invert();
  let hit: string | null = null;
  let face = false;
  for (const { string } of held.bodies) {
    for (let i = 0; i + 5 < string.length; i += 3) {
      a.set(string[i]!, string[i + 1]!, string[i + 2]!);
      b.set(string[i + 3]!, string[i + 4]!, string[i + 5]!);
      const cuts = Math.ceil(a.distanceTo(b) / EVERY);
      for (let k = 0; k < cuts; k += 1) {
        at.lerpVectors(a, b, k / cuts);
        if (at.distanceTo(palm) < FIST) continue;
        hit ??= girl.inside(at);
        at.applyMatrix4(home);
        if (at.z > 0.45 && Math.abs(at.x) < 0.42 && Math.abs(at.y) < 0.4 && at.length() < 1) face = true;
      }
    }
  }
  sum.frames += 1;
  sum.faceNow = face ? sum.faceNow + 1 : 0;
  sum.faceLongest = Math.max(sum.faceLongest, sum.faceNow);
  if (face) sum.face += 1;
  if (hit) {
    sum.through += 1;
    sum.parts.set(hit, (sum.parts.get(hit) ?? 0) + 1);
  }
}
