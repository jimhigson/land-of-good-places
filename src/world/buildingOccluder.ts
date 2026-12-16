import { InstancedMesh, Matrix4, Vector3, type BufferAttribute, type Mesh, type Object3D } from 'three';
import { GlassFade } from '../art/style/glassFade';
import type { SightlineOccluder } from './FoliageFade';
import { terrainHeight } from './terrain';

/**
 * **A big building as something that gets out of her way** — the Land Hotel,
 * the castle, the library, the reptile house, the arcade. Jim, 16 Dec 2026:
 * *"when the player is obsured by the land hotel and other large buildings,
 * they should go transparent, like others do"*.
 *
 * "Like others do" is the fountain statue and the trees: `FoliageFade` decides
 * when something is between the camera and her, and the thing fades itself.
 * So a building joins as one more {@link SightlineOccluder}, and is turned to
 * glass by the statue's own fade ({@link GlassFade}) — no second decision and
 * no second fade.
 *
 * **The capsule is measured from what is drawn, not from the builder's
 * numbers**: every vertex drawn under `root` (visible, on layer 0 — after
 * static batching that is the batches and whatever was left live), in world
 * space. Centred on the drawn footprint; as wide as its furthest vertex from
 * that centre, so a corner tower or a leaning crystal is inside it; from the
 * ground under the middle to the highest roof. The camera's yaw is fixed, so a
 * circle round the footprint is very nearly the building's width as she sees
 * it; it errs wide, and a building fading a step early is no harm where one
 * that does not fade at all is the bug.
 *
 * Call it once the park is placed and batched (`Game`), on the building's
 * anchor-plot group. Returns null if nothing under it is drawn.
 */
export function buildingOccluder(root: Object3D): SightlineOccluder | null {
  root.updateWorldMatrix(true, true);
  const drawn: { readonly mesh: Mesh; readonly position: BufferAttribute }[] = [];
  root.traverseVisible((node) => {
    const mesh = node as Mesh;
    const position = mesh.isMesh ? (mesh.geometry.getAttribute('position') as BufferAttribute | undefined) : undefined;
    if (position && node.layers.isEnabled(0)) drawn.push({ mesh, position });
  });

  const world = new Vector3();
  const instance = new Matrix4();
  const eachVertex = (visit: (point: Vector3) => void): void => {
    for (const { mesh, position } of drawn) {
      const count = mesh instanceof InstancedMesh ? mesh.count : 1;
      for (let k = 0; k < count; k += 1) {
        if (mesh instanceof InstancedMesh) mesh.getMatrixAt(k, instance);
        for (let i = 0; i < position.count; i += 1) {
          world.fromBufferAttribute(position, i);
          if (mesh instanceof InstancedMesh) world.applyMatrix4(instance);
          visit(world.applyMatrix4(mesh.matrixWorld));
        }
      }
    }
  };

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let top = -Infinity;
  eachVertex((point) => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
    top = Math.max(top, point.y);
  });
  if (!Number.isFinite(top)) return null;

  const x = (minX + maxX) / 2;
  const z = (minZ + maxZ) / 2;
  let radiusSquared = 0;
  eachVertex((point) => {
    radiusSquared = Math.max(radiusSquared, (point.x - x) ** 2 + (point.z - z) ** 2);
  });
  const ground = terrainHeight(x, z);
  const halfHeight = Math.max(0, (top - ground) / 2);
  const glass = new GlassFade(root);
  return {
    x,
    z,
    centreY: ground + halfHeight,
    halfHeight,
    radius: Math.sqrt(radiusSquared),
    setFade: (alpha: number) => glass.set(alpha),
    // Its faded programs are warmed with the statue's (`FoliageFade.fadedVariant`).
    root,
  };
}
