import { InstancedMesh, Matrix4, Vector3, type BufferAttribute, type Mesh, type Object3D } from 'three';
import { GlassFade } from '../art/style/glassFade';
import { CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES } from '../core/constants';
import type { SightlineOccluder } from './FoliageFade';
import { terrainHeight } from './terrain';
import { screenBasis3DAt } from './up';

const DEG = Math.PI / 180;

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
 * space. It runs from the ground under the middle to the highest roof.
 *
 * **Its radius is the building's half-width as the camera sees it**, not the
 * furthest corner from the middle. The capsule is round, so whatever radius it
 * has also reaches *towards* the camera, past a flat front wall — and a front
 * door is exactly where a wall's middle is. Measured on seed 5 with the
 * furthest-corner radius (19.05 m round a 24 x 18 m castle with towers): the
 * whole castle went to glass while she stood on its doormat in plain view. The
 * width across the picture is what decides whether she is hidden at the sides,
 * and how deep the capsule reaches behind her decides nothing a height does not
 * (a building hides her from behind because it is tall, which the capsule's
 * height carries). The camera's yaw and pitch never change, so the picture's
 * right-hand axis at the building is fixed for the life of the park
 * (`screenBasis3DAt`, the axis `IsoCamera` itself renders with there).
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

  // The picture's right-hand axis at the building, flattened onto the ground:
  // the axis is upright, so only a vertex's ground offset from it can move it
  // across the picture.
  const middleX = (minX + maxX) / 2;
  const middleZ = (minZ + maxZ) / 2;
  const ground = terrainHeight(middleX, middleZ);
  const basis = screenBasis3DAt({ x: middleX, y: ground, z: middleZ }, CAMERA_YAW_DEGREES * DEG, CAMERA_PITCH_DEGREES * DEG);
  const across = Math.hypot(basis.rightX, basis.rightZ);
  const rightX = basis.rightX / across;
  const rightZ = basis.rightZ / across;
  let left = Infinity;
  let right = -Infinity;
  eachVertex((point) => {
    const along = (point.x - middleX) * rightX + (point.z - middleZ) * rightZ;
    left = Math.min(left, along);
    right = Math.max(right, along);
  });
  // Centred across the picture, so the width is spent evenly either side.
  const shift = (left + right) / 2;
  const x = middleX + rightX * shift;
  const z = middleZ + rightZ * shift;
  const halfHeight = Math.max(0, (top - ground) / 2);
  const glass = new GlassFade(root);
  return {
    x,
    z,
    centreY: ground + halfHeight,
    halfHeight,
    radius: (right - left) / 2,
    setFade: (alpha: number) => glass.set(alpha),
    // Its faded programs are warmed with the statue's (`FoliageFade.fadedVariant`).
    root,
  };
}
