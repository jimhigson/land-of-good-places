import { MeshDepthMaterial, RGBADepthPacking, type Material, type Mesh, type Object3D } from 'three';
import { cloneMaterial } from './materials';
import { notToon } from './notToon';
import { fadeInk } from '../../core/inkLook';

/** An object that draws with a material: a mesh, a sprite, a line. */
interface Drawn extends Object3D {
  material: Material | Material[];
}

const drawsWithMaterial = (object: Object3D): object is Drawn => (object as Partial<Drawn>).material !== undefined;

/**
 * **A model dissolved away and back** — her, for the claw machine's close-up
 * (#825), where the eye comes down to stand where her head was and a model
 * simply switched off mid-flight read as a glitch (seen on the first cut: she
 * filled the bottom of the frame one frame and was gone the next).
 *
 * For the fade only, every material under the root is swapped for a clone
 * drawn with three's `alphaHash` — dithered, order-free transparency — at the
 * fade's opacity. Dithered rather than blended, because a body of a dozen
 * overlapping parts blended at half opacity shows its own insides; and cloned,
 * because her materials are not all hers alone (a hat's, a backpack's), and a
 * fade must not thin another child wearing the same one. At 0 the root is
 * hidden; at 1 her own materials are back.
 *
 * **A clone is a new shader program**, and a program linked on a frame she can
 * see blocks it (`core/viewWarmup.ts`: "nothing new is drawn on a frame a
 * child can see"). Measured on the shipped build: the first frame of the fade
 * back in took 29 ms on an M4 Pro and 72 ms under the phone stand-in's 4x CPU
 * throttle, because the clones of the fade out had been disposed — and their
 * programs released with them — while she was hidden. So the clones are kept
 * for as long as this fade is ({@link dispose}), and {@link during} lets the
 * cover's warm-up link them behind the iris into the room
 * (`Game.warmPasses`), before the first fade needs them. A link is not the
 * whole of a first draw, though: three looks each material's program up again
 * and lists its uniforms the first time it draws with it, compiled or not —
 * for her clones and her pets', 1.9 ms on the M4 Pro and 7–9 ms under the 4x
 * throttle, on the first frame of the fade out. {@link prime} draws them
 * once, at full strength, on a frame of the caller's choosing.
 *
 * A material that is already see-through keeps its own blending and is only
 * thinned. The shadow is not faded (three's shadow pass ignores `alphaHash`):
 * it goes when the root is hidden. Unless `entire`: then its shadow and its ink
 * line come and go with it (`core/arrivals.ts`).
 *
 * **Parts kept whole** (`keep`): the subtrees named are never faded — they keep
 * their own materials throughout — and at 0 the root stays shown, everything
 * else hidden by its clone's `visible` (which three's shadow pass reads too).
 * The hotel telly keeps her arm and the remote in its hand while the rest of
 * her dissolves (`world/hotel/tv/watchFade.ts`).
 */
export class ModelFade {
  private readonly root: Object3D;
  /** Each drawn object's own material(s), while the clones stand in. */
  private readonly originals = new Map<Drawn, Material | Material[]>();
  /** Each original material's clone and the opacity the original had: kept, so its program is too. */
  private readonly clones = new Map<Material, { readonly material: Material; readonly base: number }>();
  private amount = 1;
  /** Swapped in by {@link prime} and waiting to be drawn: each drawn object's own `onAfterRender`, to put back. */
  private readonly primed = new Map<Object3D, Object3D['onAfterRender']>();
  /** A primed clone has been drawn. */
  private primeDrawn = false;
  /** The subtrees never faded, asked each time the clones go on: a model rebuilt meanwhile is the new one's. */
  private readonly keep: () => readonly Object3D[];
  /** What was kept whole when the clones went on: asked again each {@link set}, and the clones put on afresh if it changed. */
  private kept: readonly Object3D[] = [];

  /** With `entire`, what the shadow is dissolved with, and whose own depth material it stands in for. */
  private readonly shade: MeshDepthMaterial | null;
  private readonly depths = new Map<Mesh, Material | undefined>();

  constructor(root: Object3D, keep: () => readonly Object3D[] = () => [], entire = false) {
    this.root = root;
    this.keep = keep;
    this.shade = entire ? notToon('unseen', new MeshDepthMaterial({ depthPacking: RGBADepthPacking, alphaHash: true })) : null;
  }

  /** How much of her is drawn: 1 all of her, 0 none. */
  get shown(): number {
    return this.amount;
  }

  /**
   * **Runs `fn` with the fade's clones on**, and takes them off again — for a
   * warm-up to compile them (`boot/shaderWarmup.ts`'s `WarmVariant`), with no
   * frame drawn in between. A fade already under way is left as it is.
   */
  during(fn: () => void): void {
    if (this.originals.size > 0) {
      fn();
      return;
    }
    this.swap();
    try {
      fn();
    } finally {
      this.unswap();
    }
  }

  /**
   * **The clones drawn in place of her own materials until a frame has drawn
   * them**, looking exactly as she does — at an opacity of 1, `alphaHash`
   * discards nothing — so that three's first draw of each is paid on that
   * frame and not on the fade's first: the claw machine primes on the frame
   * she comes into the room, under its cover. {@link settlePrime} puts her own
   * back once one has been drawn; a fade begun meanwhile simply carries on
   * from them. Nothing to do mid-fade.
   */
  prime(): void {
    if (this.amount < 1 || this.originals.size > 0) return;
    this.swap();
    this.primeDrawn = false;
    for (const object of this.originals.keys()) {
      const own = object.onAfterRender;
      this.primed.set(object, own);
      object.onAfterRender = (...args) => {
        this.primeDrawn = true;
        own.apply(object, args);
      };
    }
  }

  /** Her own materials back if the primed clones have been drawn ({@link prime}): true once nothing is primed. */
  settlePrime(): boolean {
    if (this.primed.size === 0) return true;
    if (!this.primeDrawn) return false;
    this.unprime();
    if (this.amount >= 1) this.unswap();
    return true;
  }

  /** Draws her at `amount` (0..1). */
  set(amount: number): void {
    const next = Math.max(0, Math.min(1, amount));
    if (this.primed.size > 0) {
      this.unprime();
      if (next >= 1) this.unswap();
    }
    if (next === this.amount) return;
    this.amount = next;
    if (next >= 1) {
      this.unswap();
      this.root.visible = true;
      return;
    }
    const keep = this.keep();
    if (next <= 0 && keep.length === 0) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    // What is kept has changed mid-fade (she has got up, and the arm that held
    // the remote fades back with the rest of her): the clones on afresh.
    if (this.originals.size > 0 && (keep.length !== this.kept.length || keep.some((part, i) => part !== this.kept[i]))) this.unswap();
    if (this.originals.size === 0) this.swap();
    for (const { material, base } of this.clones.values()) {
      material.opacity = base * next;
      material.visible = next > 0;
      if (this.shade) fadeInk(material, next);
    }
    if (this.shade) this.shade.opacity = next;
  }

  /** True if this fade would hide all of the root at 0: nothing of it is kept whole. */
  get hidesAll(): boolean {
    return this.keep().length === 0;
  }

  /** Her own materials back for good, and the clones let go. */
  dispose(): void {
    this.unprime();
    this.unswap();
    // Shown again only if this fade was what hid her: a first-person ride hides her too.
    if (this.amount < 1) this.root.visible = true;
    for (const { material } of this.clones.values()) material.dispose();
    this.shade?.dispose();
    this.clones.clear();
    this.amount = 1;
  }

  /** Each primed object's own `onAfterRender` back ({@link prime}); the materials are the caller's to put back. */
  private unprime(): void {
    for (const [object, own] of this.primed) object.onAfterRender = own;
    this.primed.clear();
  }

  /** Her own materials back; the clones are kept, linked, for next time. */
  private unswap(): void {
    for (const [object, material] of this.originals) object.material = material;
    this.originals.clear();
    for (const [mesh, depth] of this.depths) {
      if (depth) mesh.customDepthMaterial = depth;
      else delete mesh.customDepthMaterial;
    }
    this.depths.clear();
  }

  private swap(): void {
    const fading = (material: Material): Material => {
      let clone = this.clones.get(material);
      if (!clone) {
        // Not `material.clone()`: her face owns its expression canvases in `userData`, and a plain
        // clone encodes every one as a PNG — 17 ms of an M4 Pro's frame (`cloneMaterial`).
        const made = cloneMaterial(material);
        if (!material.transparent) made.alphaHash = true;
        clone = { material: made, base: material.opacity };
        this.clones.set(material, clone);
      }
      clone.material.opacity = clone.base * this.amount;
      clone.material.visible = this.amount > 0;
      if (this.shade) fadeInk(clone.material, this.amount);
      return clone.material;
    };
    this.kept = [...this.keep()];
    const kept = new Set(this.kept);
    const visit = (object: Object3D): void => {
      if (kept.has(object)) return;
      if (drawsWithMaterial(object)) {
        this.originals.set(object, object.material);
        object.material = Array.isArray(object.material) ? object.material.map(fading) : fading(object.material);
        // One that has its own way of casting a shadow (a leaf, a bent thing) keeps it.
        const mesh = object as unknown as Mesh;
        if (this.shade && mesh.isMesh && mesh.castShadow && mesh.customDepthMaterial === undefined) {
          this.depths.set(mesh, undefined);
          mesh.customDepthMaterial = this.shade;
        }
      }
      for (const child of object.children) visit(child);
    };
    visit(this.root);
  }
}
