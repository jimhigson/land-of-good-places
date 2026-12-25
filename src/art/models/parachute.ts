import { Color, Mesh, MeshToonMaterial, Quaternion, Sphere, Vector3, type BufferGeometry, type Object3D } from 'three';
import { PALETTE } from '../style/bridge';
import { isOutlineMesh } from '../style/materials';

const _sphere = /* @__PURE__ */ new Sphere();
const _scale = /* @__PURE__ */ new Vector3();
const _a = /* @__PURE__ */ new Color();
const _b = /* @__PURE__ */ new Color();

/**
 * **A pet's own colours, read off the pet as it is drawn** — the two that
 * cover most of it, weighting each toon-shaded part by its size, so a pet's
 * chute is "in the pet's colours" without a second table of them to keep in
 * step with the models (`pets.ts` keeps its recipes to itself, and the toys
 * and the keychain creatures have none). Outlines, see-through parts and the
 * near-black of eyes are left out. A pet with one colour gets it twice;
 * anything unreadable gets the cream the house palette softens towards.
 */
export function coloursOf(model: Object3D): readonly [number, number] {
  const weights = new Map<number, number>();
  model.updateWorldMatrix(true, true);
  model.traverse((object) => {
    if (!(object instanceof Mesh) || isOutlineMesh(object) || !object.visible) return;
    const geometry = object.geometry as BufferGeometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    _sphere.copy(geometry.boundingSphere!);
    object.matrixWorld.decompose(new Vector3(), new Quaternion(), _scale);
    const size = _sphere.radius * Math.max(_scale.x, _scale.y, _scale.z);
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      if (!(material instanceof MeshToonMaterial) || material.transparent) continue;
      if (material.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.12) continue;
      const hex = material.color.getHex();
      weights.set(hex, (weights.get(hex) ?? 0) + size * size);
    }
  });
  const ranked = [...weights.entries()].sort((p, q) => q[1] - p[1]).map(([hex]) => hex);
  const first = ranked[0] ?? PALETTE.blossomWhite;
  // The second is the biggest that reads as different from the first.
  const second =
    ranked.slice(1).find((hex) => {
      _a.setHex(first);
      _b.setHex(hex);
      return Math.abs(_a.r - _b.r) + Math.abs(_a.g - _b.g) + Math.abs(_a.b - _b.b) > 0.18;
    }) ?? first;
  return [first, second];
}
