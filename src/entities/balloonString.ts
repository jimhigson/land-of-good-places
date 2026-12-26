import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Material } from 'three';
import { ART } from '../art/style/artPalette';
import { decal, toonMaterial } from '../art/style/materials';
import { STRING_POINTS, type TetheredBalloon } from './balloonBunch';

/**
 * **The strings of a bunch, drawn**: one mesh for all of them, a thin
 * three-sided tube through each string's points (`balloonBunch.ts`) with one
 * more between every two on the curve through them, so a slack string bends
 * rather than folds. Written over in place each frame; nothing is made.
 *
 * It carries no transform: the points are in the space the bunch is simulated
 * in, and so must whatever it is added to be.
 */
const SIDES = 3;
const RINGS = (STRING_POINTS - 1) * 2 + 1;
/** Half its thickness close to, metres; and never less than this many dots of the screen. */
const RADIUS = 0.0045;
const RADIUS_DOTS = 0.75;
/** Triangles one string costs. */
export const STRING_TRIANGLES = (RINGS - 1) * SIDES * 2;

const COS = Array.from({ length: SIDES }, (_, i) => Math.cos((i / SIDES) * Math.PI * 2));
const SIN = Array.from({ length: SIDES }, (_, i) => Math.sin((i / SIDES) * Math.PI * 2));
const curve = new Float64Array(RINGS * 3);

export class BalloonStrings {
  readonly mesh: Mesh;
  private readonly geometry = new BufferGeometry();
  private readonly material: Material;
  private readonly position: BufferAttribute;
  private readonly normal: BufferAttribute;
  private radius = RADIUS;

  constructor(most: number) {
    this.position = new BufferAttribute(new Float32Array(most * RINGS * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    this.normal = new BufferAttribute(new Float32Array(most * RINGS * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    const index: number[] = [];
    for (let s = 0; s < most; s += 1) {
      for (let r = 0; r < RINGS - 1; r += 1) {
        for (let k = 0; k < SIDES; k += 1) {
          const a = (s * RINGS + r) * SIDES + k;
          const b = (s * RINGS + r) * SIDES + ((k + 1) % SIDES);
          index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
        }
      }
    }
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('normal', this.normal);
    this.geometry.setIndex(index);
    this.geometry.setDrawRange(0, 0);
    // Among the see-through things, though nothing shows through it: they are drawn over the ink line and have none, and a thread between two lines is a wire.
    this.material = toonMaterial(ART.balloonString, { transparent: true, glow: 0.35 });
    this.mesh = decal(new Mesh(this.geometry, this.material));
    this.mesh.name = 'balloonStrings';
    this.mesh.renderOrder = -1;
    // Every point of it moves every frame: a bound would be stale at once.
    this.mesh.frustumCulled = false;
  }

  /** `dot`: how big one dot of the screen is there, metres. */
  draw(balloons: readonly TetheredBalloon[], dot = 0.006): void {
    this.radius = Math.max(RADIUS, dot * RADIUS_DOTS);
    for (let s = 0; s < balloons.length; s += 1) this.write(s, balloons[s]!.string);
    this.geometry.setDrawRange(0, balloons.length * STRING_TRIANGLES * 3);
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private write(which: number, points: Float64Array): void {
    const last = STRING_POINTS - 1;
    for (let i = 0; i <= last; i += 1) {
      for (let c = 0; c < 3; c += 1) {
        const here = points[i * 3 + c]!;
        curve[i * 6 + c] = here;
        if (i === last) continue;
        const next = points[i * 3 + 3 + c]!;
        const before = i > 0 ? points[i * 3 - 3 + c]! : 2 * here - next;
        const after = i < last - 1 ? points[i * 3 + 6 + c]! : 2 * next - here;
        curve[i * 6 + 3 + c] = (9 * (here + next) - before - after) / 16;
      }
    }
    // A side of the tube carried along the string, so it never twists.
    let sx = 1;
    let sy = 0;
    let sz = 0;
    const at = this.position.array;
    const out = this.normal.array;
    let v = which * RINGS * SIDES * 3;
    for (let r = 0; r < RINGS; r += 1) {
      const a = Math.max(0, r - 1) * 3;
      const b = Math.min(RINGS - 1, r + 1) * 3;
      let tx = curve[b]! - curve[a]!;
      let ty = curve[b + 1]! - curve[a + 1]!;
      let tz = curve[b + 2]! - curve[a + 2]!;
      const long = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      tx /= long;
      ty /= long;
      tz /= long;
      let along = sx * tx + sy * ty + sz * tz;
      if (Math.abs(along) > 0.95) {
        sx = 0;
        sy = Math.abs(ty) < 0.9 ? 1 : 0;
        sz = 1 - sy;
        along = sy * ty + sz * tz;
      }
      sx -= tx * along;
      sy -= ty * along;
      sz -= tz * along;
      const size = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      sx /= size;
      sy /= size;
      sz /= size;
      const ux = ty * sz - tz * sy;
      const uy = tz * sx - tx * sz;
      const uz = tx * sy - ty * sx;
      for (let k = 0; k < SIDES; k += 1) {
        const nx = sx * COS[k]! + ux * SIN[k]!;
        const ny = sy * COS[k]! + uy * SIN[k]!;
        const nz = sz * COS[k]! + uz * SIN[k]!;
        out[v] = nx;
        out[v + 1] = ny;
        out[v + 2] = nz;
        at[v] = curve[r * 3]! + nx * this.radius;
        at[v + 1] = curve[r * 3 + 1]! + ny * this.radius;
        at[v + 2] = curve[r * 3 + 2]! + nz * this.radius;
        v += 3;
      }
    }
  }
}
