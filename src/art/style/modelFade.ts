import type { Material, Object3D } from 'three';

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
 * hidden; at 1 her own materials are back and the clones are gone.
 *
 * A material that is already see-through keeps its own blending and is only
 * thinned. The shadow is not faded (three's shadow pass ignores `alphaHash`):
 * it goes when the root is hidden.
 */
export class ModelFade {
  private readonly root: Object3D;
  /** Each drawn object's own material(s), while the clones stand in. */
  private readonly originals = new Map<Drawn, Material | Material[]>();
  /** Each clone and the opacity its original had. */
  private readonly clones: { material: Material; base: number }[] = [];
  private amount = 1;

  constructor(root: Object3D) {
    this.root = root;
  }

  /** How much of her is drawn: 1 all of her, 0 none. */
  get shown(): number {
    return this.amount;
  }

  /** Draws her at `amount` (0..1). */
  set(amount: number): void {
    const next = Math.max(0, Math.min(1, amount));
    if (next === this.amount) return;
    this.amount = next;
    if (next >= 1) {
      this.restore();
      this.root.visible = true;
      return;
    }
    if (next <= 0) {
      this.restore();
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    if (this.originals.size === 0) this.swap();
    for (const { material, base } of this.clones) material.opacity = base * next;
  }

  /** Her own materials back, the clones let go. */
  private restore(): void {
    for (const [object, material] of this.originals) object.material = material;
    this.originals.clear();
    for (const { material } of this.clones) material.dispose();
    this.clones.length = 0;
  }

  private swap(): void {
    const made = new Map<Material, Material>();
    const fading = (material: Material): Material => {
      let clone = made.get(material);
      if (!clone) {
        clone = material.clone();
        if (!material.transparent) clone.alphaHash = true;
        made.set(material, clone);
        this.clones.push({ material: clone, base: material.opacity });
      }
      return clone;
    };
    this.root.traverse((object) => {
      if (!drawsWithMaterial(object)) return;
      this.originals.set(object, object.material);
      object.material = Array.isArray(object.material) ? object.material.map(fading) : fading(object.material);
    });
  }
}
