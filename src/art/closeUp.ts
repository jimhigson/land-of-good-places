import { InstancedMesh, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { levelShape } from '../core/detail';
import { rounding } from '../core/rounder';
import { markShared } from './style/materials';

/**
 * **The player with smooth edges, for a scene that shows her close** — Jim, 29
 * December 2026: *"we need a high poly version of the player for only closeups
 * like this, never used in normal gameplay but used in sequences etc"*.
 *
 * A scene that puts her in front of the camera makes a {@link CloseUp} of her
 * and calls {@link CloseUp.update} every frame, then {@link CloseUp.end}. That
 * is the whole of what decides it: nothing here looks at how far off she is,
 * so she never changes while she walks about, and nobody else is ever drawn
 * so.
 *
 * There is no second model. Each shape she is made of and wears is worked out
 * rounder from itself (`core/rounder.ts`) the first time a scene wants it, a
 * little in each frame, and all of them change in one frame. They are kept
 * while any such scene is open, so trying on clothes makes only what is new,
 * and freed when the last one ends.
 */

/** How far a curve may be from true, metres: a pixel and a half or so on a phone in the wardrobe. */
export const CLOSE_UP_OFF = 0.0025;
/** How long a frame may spend making shapes, milliseconds. */
const EACH_FRAME = 2;

/** Every shape made, by what it was made from; `null` where that was round enough. */
const made = new Map<string, BufferGeometry | null>();
let scenes = 0;

const keys = new WeakMap<BufferGeometry, string>();
/** The same for two shapes with the same corners: dressing her afresh builds her hair again, and it is the same hair. */
function keyOf(geometry: BufferGeometry): string {
  let key = keys.get(geometry);
  if (key === undefined) {
    let one = 0x811c9dc5, two = 0;
    const word = new Float32Array(1);
    const bits = new Int32Array(word.buffer);
    const take = (value: number): void => {
      word[0] = value;
      one = Math.imul(one ^ bits[0]!, 0x01000193);
      two = Math.imul(two, 31) + bits[0]! | 0;
    };
    for (const name of Object.keys(geometry.attributes)) {
      const attribute = geometry.getAttribute(name);
      for (let i = 0; i < attribute.count; i += 1) for (let c = 0; c < attribute.itemSize; c += 1) take(attribute.getComponent(i, c));
    }
    const { index } = geometry;
    if (index) for (let i = 0; i < index.count; i += 1) take(index.getX(i));
    key = `${one}:${two}:${geometry.getAttribute('position').count}`;
    keys.set(geometry, key);
  }
  return key;
}

const scale = /* @__PURE__ */ new Vector3();

export class CloseUp {
  private readonly off: number;
  /** What each mesh changed had before. */
  private readonly before = new Map<Mesh, BufferGeometry>();
  /** What each mesh's shape is made to: its own, or `null` when it is left alone. */
  private readonly wants = new Map<Mesh, { readonly from: BufferGeometry; readonly key: string; readonly off: number }>();
  private work: { readonly key: string; readonly steps: Generator<undefined, BufferGeometry | null> } | null = null;
  /** She has been all smooth once: from then on she is so at once, but for what is new. */
  private shown = false;
  private ended = false;

  constructor(off = CLOSE_UP_OFF) {
    this.off = off;
    scenes += 1;
  }

  /**
   * Makes what `root` shows and has no smooth shape for yet, for `ms` at most,
   * and once there is nothing left to make, puts them all on, in one frame.
   * After that, when she is built afresh in other clothes, what is made
   * already goes on at once and only what is new waits. Every frame. Says
   * whether all of her is smooth.
   */
  update(root: Object3D, ms = EACH_FRAME): boolean {
    if (this.ended) return true;
    const until = performance.now() + ms;
    const ready: [Mesh, BufferGeometry][] = [];
    const late: Mesh[] = [];
    root.traverseVisible((node) => {
      if (!(node instanceof Mesh) || node instanceof InstancedMesh) return;
      const mesh = node as Mesh;
      if (this.before.has(mesh) && mesh.geometry !== this.before.get(mesh)) return;
      const want = this.want(mesh);
      const smooth = made.get(want.key);
      if (smooth) ready.push([mesh, smooth]);
      else if (smooth === undefined) late.push(mesh);
    });
    if (this.shown) for (const [mesh, smooth] of ready) this.wear(mesh, smooth);
    for (const mesh of late) {
      if (!this.make(this.want(mesh), until)) return false;
    }
    if (!this.shown) for (const [mesh, smooth] of ready) this.wear(mesh, smooth);
    this.shown = true;
    for (const mesh of late) {
      const smooth = made.get(this.want(mesh).key);
      if (smooth) this.wear(mesh, smooth);
    }
    return true;
  }

  /** Makes them as {@link update} does and leaves her as she was built, for a shot still to come: when it does, she is smooth from its first frame. */
  prepare(root: Object3D, ms = EACH_FRAME): boolean {
    if (this.ended) return true;
    if (this.before.size > 0) this.putBack();
    const until = performance.now() + ms;
    let all = true;
    root.traverseVisible((node) => {
      if (all && node instanceof Mesh && !(node instanceof InstancedMesh)) all = this.make(this.want(node as Mesh), until);
    });
    return all;
  }

  /** Her all smooth, worked out between frames while something else is on the screen: a curtain, or the shot before. */
  async ready(root: Object3D): Promise<void> {
    while (!this.update(root)) await new Promise((next) => setTimeout(next, 0));
  }

  /** `look`, at her as she was built: for measuring her, which the rounder shape would only slow. */
  asBuilt<T>(look: () => T): T {
    const worn = [...this.before].map(([mesh, was]) => {
      const smooth = mesh.geometry;
      mesh.geometry = was;
      return [mesh, smooth] as const;
    });
    try {
      return look();
    } finally {
      for (const [mesh, smooth] of worn) mesh.geometry = smooth;
    }
  }

  /** Everything as it was built. Before she is taken apart or rebuilt, so that what is hers is freed with her. */
  putBack(): void {
    for (const [mesh, was] of this.before) mesh.geometry = was;
    this.before.clear();
    this.wants.clear();
  }

  /** The scene is over: she is as she was, and the last one to end frees every shape made. */
  end(): void {
    if (this.ended) return;
    this.putBack();
    this.ended = true;
    this.work = null;
    scenes -= 1;
    if (scenes > 0) return;
    for (const smooth of made.values()) smooth?.dispose();
    made.clear();
  }

  private want(mesh: Mesh): { readonly from: BufferGeometry; readonly key: string; readonly off: number } {
    const had = this.wants.get(mesh);
    if (had?.from === mesh.geometry) return had;
    mesh.getWorldScale(scale);
    // In steps, or a breath in would make another.
    const by = 2 ** Math.round(Math.log2(Math.max(scale.x, scale.y, scale.z, 1e-3)));
    const off = this.off / by;
    const want = { from: mesh.geometry, key: `${keyOf(mesh.geometry)}:${off}`, off };
    this.wants.set(mesh, want);
    return want;
  }

  /** True once `want` is made; false if the time ran out first. */
  private make(want: { readonly from: BufferGeometry; readonly key: string; readonly off: number }, until: number): boolean {
    if (made.has(want.key)) return true;
    if (this.work?.key !== want.key) this.work = { key: want.key, steps: rounding(levelShape(want.from, 0), want.off) };
    for (;;) {
      const { done, value } = this.work.steps.next();
      if (done) {
        made.set(want.key, value ? markShared(value) : null);
        this.work = null;
        return true;
      }
      if (performance.now() >= until) return false;
    }
  }

  private wear(mesh: Mesh, smooth: BufferGeometry): void {
    this.before.set(mesh, mesh.geometry);
    mesh.geometry = smooth;
  }
}
