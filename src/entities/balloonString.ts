import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, Sphere, Vector3, type Material } from 'three';
import { ART } from '../art/style/artPalette';
import { decal, toonMaterial } from '../art/style/materials';
import { STRING_POINTS, type TetheredBalloon } from './balloonBunch';

/**
 * **The strings of a bunch, drawn**: one mesh for all of them, a thin
 * three-sided tube through each string's points (`balloonBunch.ts`). Written over in place each frame; nothing is made.
 *
 * It carries no transform: the points are in the space the bunch is simulated
 * in, and so must whatever it is added to be.
 */
const SIDES = 3;
/** Half its thickness close to, metres; and never less than this many dots of the screen, up to the most a string may be: thicker than the knot it is tied to, it was a pole across the fireworks (29 Dec 2026). */
const RADIUS = 0.0115;
const RADIUS_DOTS = 0.9;
const RADIUS_MOST = 0.024;

const COS = Array.from({ length: SIDES }, (_, i) => Math.cos((i / SIDES) * Math.PI * 2));
const SIN = Array.from({ length: SIDES }, (_, i) => Math.sin((i / SIDES) * Math.PI * 2));

export class BalloonStrings {
  readonly mesh: Mesh;
  private readonly geometry = new BufferGeometry();
  private readonly material: Material;
  private readonly position: BufferAttribute;
  private readonly normal: BufferAttribute;
  private readonly every: number;
  private radius = RADIUS;
  /** The box round every point of every string, and the ball round that: worked out as the points are written. */
  private readonly low = new Vector3();
  private readonly high = new Vector3();
  private readonly bound = new Sphere();

  /** A tube has a ring at every `every`th of a string's points, which it must have a whole number of. */
  constructor(most: number, every = 1) {
    this.every = every;
    const rings = (STRING_POINTS - 1) / every + 1;
    this.position = new BufferAttribute(new Float32Array(most * rings * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    this.normal = new BufferAttribute(new Float32Array(most * rings * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    const index: number[] = [];
    for (let s = 0; s < most; s += 1) {
      for (let r = 0; r < rings - 1; r += 1) {
        for (let k = 0; k < SIDES; k += 1) {
          const a = (s * rings + r) * SIDES + k;
          const b = (s * rings + r) * SIDES + ((k + 1) % SIDES);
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
    // Every point of it moves every frame, so its bound is written with them ({@link draw}).
    this.geometry.boundingSphere = this.bound;
    // Nothing to draw until there is a string: three spends a draw even on none of one.
    this.mesh.visible = false;
  }

  /** `dot`: how big one dot of the screen is there, metres. */
  draw(balloons: readonly TetheredBalloon[], dot = 0.01): void {
    this.radius = Math.min(RADIUS_MOST, Math.max(RADIUS, dot * RADIUS_DOTS));
    this.low.setScalar(Infinity);
    this.high.setScalar(-Infinity);
    for (let s = 0; s < balloons.length; s += 1) this.write(s, balloons[s]!.string);
    this.mesh.visible = balloons.length > 0;
    if (balloons.length > 0) {
      this.bound.center.addVectors(this.low, this.high).multiplyScalar(0.5);
      this.bound.radius = this.low.distanceTo(this.high) / 2 + this.radius;
    }
    this.geometry.setDrawRange(0, balloons.length * ((STRING_POINTS - 1) / this.every) * SIDES * 2 * 3);
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private write(which: number, curve: Float64Array): void {
    // A side of the tube carried along the string, so it never twists.
    let sx = 1;
    let sy = 0;
    let sz = 0;
    const at = this.position.array;
    const out = this.normal.array;
    const { low, high, every } = this;
    let v = which * ((STRING_POINTS - 1) / every + 1) * SIDES * 3;
    for (let r = 0; r < STRING_POINTS; r += every) {
      const x = curve[r * 3]!;
      const y = curve[r * 3 + 1]!;
      const z = curve[r * 3 + 2]!;
      low.set(Math.min(low.x, x), Math.min(low.y, y), Math.min(low.z, z));
      high.set(Math.max(high.x, x), Math.max(high.y, y), Math.max(high.z, z));
      const a = Math.max(0, r - 1) * 3;
      const b = Math.min(STRING_POINTS - 1, r + 1) * 3;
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
        at[v] = x + nx * this.radius;
        at[v + 1] = y + ny * this.radius;
        at[v + 2] = z + nz * this.radius;
        v += 3;
      }
    }
  }
}
