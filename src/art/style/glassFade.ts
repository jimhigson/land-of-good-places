import type { Material, Object3D } from 'three';
import { outlineOnly } from '../../core/inkLook';

/** An object that draws with a material: a mesh, a sprite, a line. */
interface Drawn extends Object3D {
  material: Material | Material[];
}

/** One material's own see-through settings, kept so a fade can put them back exactly. */
interface Kept {
  readonly material: Material;
  readonly opacity: number;
  readonly transparent: boolean;
  readonly depthWrite: boolean;
}

/**
 * **Something big turned to glass so she can be seen through it** — the one
 * owner of how a `SightlineOccluder` (`world/FoliageFade.ts`) fades its
 * own materials: the fountain statue, and the park's big buildings.
 *
 * Every material drawn under the root is thinned to its own opacity × the
 * fade, and switched to `transparent` without writing depth while it is below
 * 1. Depth goes with it because a translucent thing still writing depth hides
 * whatever is drawn after it, including the child it is getting out of the way
 * for. Its ink line goes too, unless it `keepsOutline`: then the body may fade
 * to nothing and the line is all there is (Jim, 1 Jan 2027, as an experiment).
 *
 * **What it touches is gathered when a fade begins**, from what is drawn then:
 * visible, on layer 0. That is what makes it safe over static batching
 * (`world/staticBatch.ts`): an original a batch draws for is either out of the
 * graph or moved off layer 0, so only the material the batch itself draws with
 * is thinned, and `auditBatched` never sees an original change under a batch
 * that would not follow it. Gathering once per fade, not per frame, keeps the
 * per-frame cost to a loop over a short list.
 *
 * Every value is put back as it was found when the fade reaches 1 — an already
 * see-through window stays as see-through as its builder made it.
 *
 * `castShadow` is deliberately left alone: a building's shadow blinking out as
 * a child steps behind it is a worse artefact than the shadow.
 */
export class GlassFade {
  private readonly root: Object3D;
  private kept: Kept[] = [];
  private faded = false;
  /** Its ink line stays as it was while the body fades: what stands in her way is an outline of itself. */
  private readonly keepsOutline: boolean;

  constructor(root: Object3D, { keepsOutline = false }: { readonly keepsOutline?: boolean } = {}) {
    this.root = root;
    this.keepsOutline = keepsOutline;
  }

  /** 1 is exactly as built; anything less is that much of each material's own opacity. */
  set(alpha: number): void {
    if (alpha >= 1) {
      if (this.faded) this.restore();
      return;
    }
    if (!this.faded) this.gather();
    for (const entry of this.kept) entry.material.opacity = entry.opacity * alpha;
  }

  private gather(): void {
    const seen = new Set<Material>();
    this.kept = [];
    this.root.traverseVisible((node) => {
      const drawn = node as Partial<Drawn>;
      if (!drawn.material || !node.layers.isEnabled(0)) return;
      for (const material of Array.isArray(drawn.material) ? drawn.material : [drawn.material]) {
        if (seen.has(material)) continue;
        seen.add(material);
        this.kept.push({
          material,
          opacity: material.opacity,
          transparent: material.transparent,
          depthWrite: material.depthWrite,
        });
        // Only what had a line: glass never did.
        if (this.keepsOutline && !material.transparent && material.depthWrite) outlineOnly(material, true);
        if (!material.transparent) {
          material.transparent = true;
          // `transparent` is in the program's key, so three needs telling —
          // once, on the edge, never per frame.
          material.needsUpdate = true;
        }
        material.depthWrite = false;
      }
    });
    this.faded = true;
  }

  private restore(): void {
    for (const entry of this.kept) {
      const { material } = entry;
      material.opacity = entry.opacity;
      material.depthWrite = entry.depthWrite;
      outlineOnly(material, false);
      if (material.transparent !== entry.transparent) {
        material.transparent = entry.transparent;
        material.needsUpdate = true;
      }
    }
    this.kept = [];
    this.faded = false;
  }
}
