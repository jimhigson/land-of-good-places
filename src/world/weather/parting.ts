import { Vector3, type Object3D } from 'three';
import { MOVERS, type Mist } from './mist';

/** Nothing further from her than this parts the mist: out of sight, and the mist repeats itself every so far. */
const NEAR = 40;
/** Slower than this, metres a second, and it lies still; faster, and it was put there, not walked. */
const LEAST = 0.3;
const MOST = 14;

const _at = /* @__PURE__ */ new Vector3();

/** Who and what goes through the mist: she first, then her pets, the train and the crowd, as many as it has room for. */
export class Parting {
  private readonly kinds: { readonly roots: readonly Object3D[]; readonly wide: number }[] = [];
  private readonly where = new WeakMap<Object3D, Vector3>();

  /** `roots` is read live, so a pet that joins later parts it too. `wide` is how big a gap each leaves, metres squared. */
  add(roots: readonly Object3D[], wide: number): void {
    this.kinds.push({ roots, wide });
  }

  update(dt: number, mist: Mist, middle: Readonly<Vector3>): void {
    let count = 0;
    for (const { roots, wide } of this.kinds) for (const root of roots) {
      _at.setFromMatrixPosition(root.matrixWorld);
      let was = this.where.get(root);
      if (!was) this.where.set(root, (was = _at.clone()));
      const x = (_at.x - was.x) / Math.max(dt, 1e-3);
      const y = (_at.y - was.y) / Math.max(dt, 1e-3);
      const z = (_at.z - was.z) / Math.max(dt, 1e-3);
      was.copy(_at);
      const speed = Math.hypot(x, y, z);
      if (count >= MOVERS || speed < LEAST || speed > MOST || _at.distanceToSquared(middle) > NEAR * NEAR) continue;
      mist.part(count, _at, x, z, wide);
      count += 1;
    }
    if (count < MOVERS) mist.part(count, _at, 0, 0, 0);
  }
}
