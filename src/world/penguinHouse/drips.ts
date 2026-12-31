import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { notToon } from '../../art/style/notToon';
import { waterMaterial } from '../../art/style/water';
import { withoutInk } from '../../core/inkLook';
import { Rng } from '../../core/mathUtils';
import type { LivePool } from '../parkWater/LivePool';
import { ICICLES, iglooOver, inWater, onIgloo, POOL, type Spot } from './layout';
import { playPlink } from './sound';
import type { Tops } from './tops';

/**
 * **Water drips from the igloo's ceiling** (Jim, 31 December 2026: *"make water
 * drop from the ceiling"*): off the tips of icicles and the edges of blocks,
 * here and there and never in step. A drop swells, lets go, falls as things
 * fall, and breaks: in water with the pool's own ripples, on ice with a ring.
 */
interface From extends Spot {
  readonly y: number;
}
const TIPS: readonly From[] = ICICLES.map(({ round, up, long }) => {
  const at = onIgloo(round, up);
  return { x: at.x, z: at.z, y: at.y - long + 0.12 };
});
const EDGES: readonly From[] = [
  { x: POOL.x - 1.7, z: POOL.z + 0.6 },
  { x: POOL.x + 1.4, z: POOL.z + 1.1 },
  { x: POOL.x - 0.3, z: POOL.z - 1 },
  { x: -4.6, z: 6.4 },
  { x: 2.6, z: 9.8 },
  { x: -11, z: 2.8 },
  { x: -1.6, z: 11.2 },
  { x: -11, z: -5.6 },
  { x: -1.2, z: 3.4 },
  { x: 7.8, z: 7.4 },
].map(({ x, z }) => ({ x, z, y: iglooOver(x, z) }));
const FROM = [...TIPS, ...EDGES];

const FALLING = 5;
const BITS = 5;
/** A drop's half width, metres, how long it swells, and how long its splash is seen, seconds. */
const DROP = 0.05;
const SWELLS = 0.7;
const SPLASHES = 0.55;
const GRAVITY = 9.8;
/** She hears one this near, metres, and no oftener than this, seconds. */
const HEARD = 8;
const QUIET = 1.6;

interface Drop { from: From; age: number; low: number; wet: boolean; fell: number; wait: number }

export class Drips {
  /** In the picture's frame. */
  readonly root = new Group();
  private readonly drops: Drop[];
  private readonly water: InstancedMesh;
  private readonly rings: InstancedMesh;
  private readonly rng = new Rng(0xd21b);
  private readonly tops: Tops;
  private readonly pool: LivePool | null;
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private quiet = 0;

  constructor(tops: Tops, pool: LivePool | null, middle: Spot) {
    this.tops = tops;
    this.pool = pool;
    this.middle = middle;
    this.root.name = 'penguin-house-drips';
    // A drop as it hangs: round below, drawn out to a point above.
    const shape = new SphereGeometry(1, 7, 6);
    const points = shape.getAttribute('position');
    for (let i = 0; i < points.count; i += 1) {
      const y = points.getY(i);
      if (y > 0) points.setXYZ(i, points.getX(i) * (1 - y * 0.55), y * 1.9, points.getZ(i) * (1 - y * 0.55));
    }
    this.water = new InstancedMesh(shape, withoutInk(waterMaterial(0x4aa9dc, { banded: true }), 'effect'), FALLING * (1 + BITS));
    const ring = new RingGeometry(0.72, 1, 20).rotateX(-Math.PI / 2); // flat-ok: on the hall's own level floor
    this.rings = new InstancedMesh(ring, withoutInk(notToon('spark', new MeshBasicMaterial({ color: 0x8cc9ea, transparent: true, opacity: 0.75, depthWrite: false })), 'effect'), FALLING);
    for (const mesh of [this.water, this.rings]) {
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = false;
      this.root.add(mesh);
    }
    this.water.name = 'penguin-house-drops';
    this.rings.name = 'penguin-house-drop-rings';
    this.drops = Array.from({ length: FALLING }, (_, i) => ({ from: FROM[0]!, age: 0, low: 0, wet: false, fell: 0, wait: 0.4 + i * 0.7 }));
    for (const drop of this.drops) this.hang(drop);
  }

  private readonly middle: Spot;

  private hang(drop: Drop): void {
    let from = FROM[0]!;
    for (let tries = 0; tries < 6; tries += 1) {
      from = FROM[Math.min(FROM.length - 1, Math.floor(this.rng.unit() * FROM.length))]!;
      if (!this.drops?.some((other) => other !== drop && other.from === from)) break;
    }
    drop.from = from;
    drop.low = this.tops(from.x, from.z);
    drop.wet = inWater(from.x, from.z);
    drop.fell = Math.sqrt((2 * Math.max(0.1, from.y - drop.low)) / GRAVITY);
    drop.age = 0;
  }

  /** `her`: where she is, in the picture's frame. */
  update(dt: number, her: Spot): void {
    this.quiet -= dt;
    for (let i = 0; i < this.drops.length; i += 1) {
      const drop = this.drops[i]!;
      if (drop.wait > 0) {
        drop.wait -= dt;
        this.none(i);
        continue;
      }
      const before = drop.age;
      drop.age += dt;
      const { from } = drop;
      const falls = drop.age - SWELLS;
      const lands = SWELLS + drop.fell;
      if (drop.age < lands) {
        const grown = Math.sqrt(Math.min(1, drop.age / SWELLS)) * DROP;
        const y = falls > 0 ? from.y - (GRAVITY * falls * falls) / 2 : from.y - grown;
        this.put(this.water, i, from.x, y, from.z, grown, grown * (1 + Math.min(0.6, Math.max(0, falls) * 0.6)));
        continue;
      }
      if (before < lands) {
        if (drop.wet) this.pool?.splash(from.x - this.middle.x, from.z - this.middle.z, 0.24, 0.05);
        const near = 1 - Math.hypot(her.x - from.x, her.z - from.z) / HEARD;
        if (near > 0 && this.quiet <= 0) {
          this.quiet = QUIET;
          playPlink(near, this.rng.unit());
        }
        this.put(this.water, i, 0, -20, 0, 0.001, 0.001);
      }
      const since = drop.age - lands;
      const gone = since / SPLASHES;
      if (gone >= 1) {
        this.none(i);
        drop.wait = 0.3 + this.rng.unit() * 1.9;
        this.hang(drop);
        continue;
      }
      for (let b = 0; b < BITS; b += 1) {
        const round = (b / BITS) * Math.PI * 2 + i;
        const out = since * (0.55 + 0.2 * (b % 2));
        const y = drop.low + since * (1.7 + 0.35 * (b % 3)) - (GRAVITY * since * since) / 2;
        const small = y > drop.low ? DROP * 0.42 * (1 - gone * 0.6) : 0.0001;
        this.put(this.water, FALLING + i * BITS + b, from.x + Math.cos(round) * out, y, from.z + Math.sin(round) * out, small, small);
      }
      if (drop.wet) continue;
      const wide = 0.06 + gone * 0.26;
      this.put(this.rings, i, from.x, drop.low + 0.02, from.z, wide * (gone < 0.95 ? 1 : 0.01), 1);
    }
    this.water.instanceMatrix.needsUpdate = true;
    this.rings.instanceMatrix.needsUpdate = true;
  }

  private none(i: number): void {
    this.put(this.water, i, 0, -20, 0, 0.0001, 0.0001);
    for (let b = 0; b < BITS; b += 1) this.put(this.water, FALLING + i * BITS + b, 0, -20, 0, 0.0001, 0.0001);
    this.put(this.rings, i, 0, -20, 0, 0.0001, 0.0001);
  }

  private put(mesh: InstancedMesh, i: number, x: number, y: number, z: number, wide: number, tall: number): void {
    mesh.setMatrixAt(i, this.matrix.compose(this.at.set(x, y, z), UPRIGHT, this.size.set(wide, tall, wide)));
  }

  dispose(): void {
    this.water.dispose();
    this.rings.dispose();
  }
}
const UPRIGHT = new Quaternion();
