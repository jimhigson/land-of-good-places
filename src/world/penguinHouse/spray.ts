import { Euler, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { withoutInk } from '../../core/inkLook';
import { toonMaterial } from '../../art/style/materials';
import { PLANET_PULL } from '../../core/constants';
import { Rng } from '../../core/mathUtils';

/**
 * **What flies up**: chips of ice from under whoever comes down the slide fast,
 * and the water they go into. One draw and a fixed number of bits, in the
 * picture's frame; when none is in the air nothing is worked out.
 */
const BITS = 90;
const LASTS = 0.8;

interface Bit { readonly at: Vector3; readonly v: Vector3; age: number; size: number }

export class Spray {
  readonly mesh: InstancedMesh;
  private readonly bits: Bit[] = Array.from({ length: BITS }, () => ({ at: new Vector3(), v: new Vector3(), age: LASTS, size: 0 }));
  private readonly rng = new Rng(0x59a7);
  private next = 0;
  private due = 0;
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly tumble = new Euler();
  private readonly wide = new Vector3();

  constructor() {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 0), withoutInk(toonMaterial(0xffffff), 'effect'), BITS);
    this.mesh.name = 'penguin-house-spray';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.visible = false;
  }

  /** Somebody goes by here on the ice, that way (from +Z towards +X), so fast. */
  chips(dt: number, x: number, y: number, z: number, facing: number, speed: number): void {
    if (speed < 4) return;
    this.due += dt * speed * 5;
    for (; this.due >= 1; this.due -= 1) {
      const side = this.rng.unit() < 0.5 ? -1 : 1;
      const [out, up] = [side * this.rng.range(0.6, 1.8), this.rng.range(1, 2.6)];
      const back = speed * 0.25;
      this.throw(x - Math.cos(facing) * side * -0.25, y + 0.08, z + Math.sin(facing) * side * -0.25,
        Math.cos(facing) * out + Math.sin(facing) * back, up, -Math.sin(facing) * out + Math.cos(facing) * back, this.rng.range(0.05, 0.12));
    }
  }

  /** Into the water: `hard` from 0 to 1. */
  splash(x: number, y: number, z: number, hard: number): void {
    const many = Math.round(6 + hard * 38);
    for (let i = 0; i < many; i += 1) {
      const round = (i / many) * Math.PI * 2 + this.rng.unit();
      const out = this.rng.range(0.5, 2.4) * (0.4 + hard * 0.6);
      this.throw(x + Math.sin(round) * 0.3, y, z + Math.cos(round) * 0.3, Math.sin(round) * out - hard, this.rng.range(2, 4.6) * (0.35 + hard * 0.65), Math.cos(round) * out, this.rng.range(0.04, 0.11) * (0.5 + hard * 0.5));
    }
  }

  private throw(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    const bit = this.bits[this.next]!;
    this.next = (this.next + 1) % BITS;
    bit.at.set(x, y, z);
    bit.v.set(vx, vy, vz);
    bit.age = 0;
    bit.size = size;
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    let any = false;
    this.bits.forEach((bit, i) => {
      bit.age += dt;
      const left = Math.max(0, 1 - bit.age / LASTS);
      any ||= left > 0;
      bit.v.y -= PLANET_PULL * dt; // flat-ok: the hall is its own flat space, off the sphere
      bit.at.addScaledVector(bit.v, dt);
      this.turn.setFromEuler(this.tumble.set(i + bit.age * 7, i * 2, 0));
      this.mesh.setMatrixAt(i, this.matrix.compose(bit.at, this.turn, this.wide.setScalar(Math.max(1e-5, bit.size * Math.min(1, left * 2)))));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }

  dispose(): void {
    this.mesh.dispose();
  }
}
