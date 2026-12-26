import {
  Color,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  type MeshToonMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { LiveInstanceBounds } from '../../core/tiledInstances';
import { toonMaterial } from '../../art/style/materials';

/**
 * Chuff-chuff: the little clouds out of the funnel.
 *
 * A ring buffer of instances on one mesh, so the whole effect is a single draw
 * call however hard the engine is working. Each puff grows, drifts up and
 * backwards, and shrinks away to nothing.
 *
 * It fades by **shrinking**, not by going transparent. One material
 * is shared by every instance, so per-puff opacity is not available without a
 * custom shader — and a puff that shrinks out reads as smoke thinning far
 * better than a fixed-size ball popping out of existence would. The colour is
 * driven per instance, from a faint warm grey towards white, which does the
 * rest of the work.
 */

/** Plenty: at one puff every 1.5 m and a two-second life, a dozen is the peak. */
const MAX_PUFFS = 20;

const LIFETIME = 2.1;
const RISE_SPEED = 1.15;
const START_RADIUS = 0.16;
const END_RADIUS = 0.72;

export class SmokePuffs {
  readonly group = new Group();

  private readonly mesh: InstancedMesh;
  private readonly bounds: LiveInstanceBounds;
  private readonly age = new Float32Array(MAX_PUFFS);
  private readonly alive = new Uint8Array(MAX_PUFFS);
  private readonly positions: Vector3[] = [];
  private readonly drift: Vector3[] = [];

  private next = 0;

  private readonly matrix = new Matrix4();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly colour = new Color();

  constructor() {
    this.group.name = 'train-smoke';

    this.mesh = new InstancedMesh(
      // Subdivision 1: faceted enough to be hand-made, cheap enough to be free.
      new IcosahedronGeometry(1, 1),
      toonMaterial(0xffffff, { glow: 0.5, transparent: true, opacity: 0.78 }),
      MAX_PUFFS,
    );
    this.mesh.name = 'smoke-puffs';
    this.mesh.count = MAX_PUFFS;
    // **Coloured from the start, not from the first puff.** three makes an
    // instanced mesh's colour buffer on its first `setColorAt`, and a mesh
    // with one is a different shader program from a mesh without: the
    // warm-up compiled it colourless, and the first chuff out of the funnel —
    // 35 s into a walk round seed 5 — linked the coloured one on a frame she
    // could see (`boot/shaderWarmup.ts`).
    for (let i = 0; i < MAX_PUFFS; i += 1) this.mesh.setColorAt(i, this.colour.setRGB(1, 1, 1));
    this.group.add(this.mesh);

    for (let i = 0; i < MAX_PUFFS; i += 1) {
      this.positions.push(new Vector3());
      this.drift.push(new Vector3());
      this.age[i] = LIFETIME;
    }
    this.hideAll();
    // **Culled by where the puffs are, and not drawn with none alive.** It was
    // unculled, so the trail was a draw in every view of the park wherever the
    // train was (`check:cull-audit`: the rail race, the sky cruiser and the
    // slide on #792's seed 5). Twenty matrices a frame is nothing to bound.
    this.bounds = new LiveInstanceBounds(this.mesh);
    this.mesh.visible = false;
  }

  /** A new puff at the top of the funnel. */
  emit(x: number, y: number, z: number): void {
    const index = this.next;
    this.next = (this.next + 1) % MAX_PUFFS;

    this.positions[index]?.set(x, y, z);
    // A gentle random sideways wander, so the trail is not a ruler-straight line
    // of identical balls.
    this.drift[index]?.set(
      (Math.random() - 0.5) * 0.5,
      RISE_SPEED * (0.85 + Math.random() * 0.3),
      (Math.random() - 0.5) * 0.5,
    );
    this.age[index] = 0;
    this.alive[index] = 1;
  }

  update(dt: number): void {
    let any = false;

    for (let i = 0; i < MAX_PUFFS; i += 1) {
      if (!this.alive[i]) continue;

      const age = (this.age[i] ?? 0) + dt;
      this.age[i] = age;
      if (age >= LIFETIME) {
        this.alive[i] = 0;
        this.hide(i);
        continue;
      }
      any = true;

      const position = this.positions[i];
      const drift = this.drift[i];
      if (!position || !drift) continue;

      position.addScaledVector(drift, dt);
      // Slowing as it rises, the way a real puff loses its shove.
      drift.multiplyScalar(1 - Math.min(0.9, dt * 1.4));

      const t = age / LIFETIME;
      // Grow quickly, then shrink away over the last third.
      const grow = START_RADIUS + (END_RADIUS - START_RADIUS) * Math.sqrt(t);
      const fade = t < 0.66 ? 1 : 1 - (t - 0.66) / 0.34;
      const radius = grow * fade;

      this.scale.setScalar(Math.max(0.0001, radius));
      this.matrix.compose(position, this.rotation, this.scale);
      this.mesh.setMatrixAt(i, this.matrix);

      // Warm grey when it leaves the funnel, white by the time it has spread.
      const tint = 0.72 + 0.28 * t;
      this.colour.setRGB(tint, tint * 0.985, tint * 0.96);
      this.mesh.setColorAt(i, this.colour);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (any && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.bounds.markDirty();
    this.bounds.refresh();
    this.mesh.visible = any;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshToonMaterial).dispose();
  }

  /** Parked at exactly zero: it draws nothing, and no bound counts it. */
  private hide(index: number): void {
    this.mesh.setMatrixAt(index, HIDDEN);
  }

  private hideAll(): void {
    for (let i = 0; i < MAX_PUFFS; i += 1) this.hide(i);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
