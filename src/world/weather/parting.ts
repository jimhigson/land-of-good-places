import { Vector3, type Object3D } from 'three';
import { MOVERS, type Mist } from './mist';

/** Nothing further from her than this parts the mist: out of sight, and the mist repeats itself every so far. */
const NEAR = 40;
/** Slower than this, metres a second, and it lies still. */
const LEAST = 0.3;
/** Further than this in one frame, metres, and it was put there: it did not go. */
const PUT = 3;
/** How soon its speed is believed, a second: the train moves on some frames and not on others. */
const SETTLE = 8;

const _at = /* @__PURE__ */ new Vector3();

/** Who and what goes through the mist: she first, then her pets, the train and the crowd, as many as it has room for. */
export class Parting {
  private readonly kinds: { readonly roots: readonly Object3D[]; readonly wide: number }[] = [];
  private readonly going = new WeakMap<Object3D, { readonly was: Vector3; x: number; z: number }>();

  /** `roots` is read live, so a pet that joins later parts it too. `wide` is how big a gap each leaves, metres squared. */
  add(roots: readonly Object3D[], wide: number): void {
    this.kinds.push({ roots, wide });
  }

  update(dt: number, mist: Mist, middle: Readonly<Vector3>): void {
    let count = 0;
    for (const { roots, wide } of this.kinds) for (const root of roots) {
      _at.setFromMatrixPosition(root.matrixWorld);
      let go = this.going.get(root);
      if (!go) this.going.set(root, (go = { was: _at.clone(), x: 0, z: 0 }));
      const put = _at.distanceToSquared(go.was) > PUT * PUT;
      const soon = Math.min(1, dt * SETTLE);
      go.x += ((put ? 0 : (_at.x - go.was.x) / Math.max(dt, 1e-3)) - go.x) * soon;
      go.z += ((put ? 0 : (_at.z - go.was.z) / Math.max(dt, 1e-3)) - go.z) * soon;
      go.was.copy(_at);
      if (count >= MOVERS || go.x * go.x + go.z * go.z < LEAST * LEAST || _at.distanceToSquared(middle) > NEAR * NEAR) continue;
      mist.part(count, _at, go.x, go.z, wide);
      count += 1;
    }
    if (count < MOVERS) mist.part(count, _at, 0, 0, 0);
  }
}
