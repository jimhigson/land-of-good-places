import { InstancedMesh, Matrix4, Vector3, type BufferAttribute, type Mesh, type Object3D } from 'three';
import { GlassFade } from '../art/style/glassFade';
import { KID_HEAD_HEIGHT } from '../art/models/kid';
import { CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES } from '../core/constants';
import type { SightlineOccluder } from './FoliageFade';
import { terrainHeight } from './terrain';
import { screenBasis3DAt, upFor } from './up';

const DEG = Math.PI / 180;

/** How far her head or the camera moves, squared, before {@link buildingOccluder}'s `hides` looks again. */
const ASK_AGAIN_SQ = 0.1 * 0.1;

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
 * space. It runs from the ground under the middle to the highest roof, and is
 * as wide as the building is **across the picture** — the camera's yaw and
 * pitch never change, so the picture's axes at the building are fixed for the
 * life of the park (`screenBasis3DAt`, the axes `IsoCamera` renders with there).
 * With `hides` given, `FoliageFade` asks the capsule only how near she has
 * to be before it is worth asking `hides` at all.
 *
 * **It fades only if something it draws really is in the way.** A capsule is
 * as wide as the building at every height, so on its own it also covers the
 * air beside a tower, above a low wing, and over the roof from far behind — a
 * station tower faded with her 10 m away in plain view; and it is round, so in
 * front of a flat wall it reaches out over air she stands in — measured on
 * seed 5, the whole castle went to glass while she stood on its doormat in
 * plain view. So `hides` asks the line from her head to the camera against the
 * drawn triangles themselves, and that answer is the decision. Not their
 * parts' boxes: a batch's box is the whole building (measured on seed 5, the
 * library's said "hidden" with her standing beside it).
 *
 * The capsule's axis used to be set back from the front wall, to stop it
 * reaching out over the doormat, and it was asked before `hides`. That vetoed
 * real hits wherever she stood *under* part of what it draws: on the Rail Race
 * station's third landing, the top landing 3.4 m over her head stayed solid
 * across her (17 Dec 2026), its axis set back 4.5 m behind her. So the axis is
 * at the middle again, and nothing ahead of `hides` can say no to it.
 *
 * Cheap on the way: a line that misses the box round every drawn triangle
 * meets none of them, so that is tried first; then the triangles, tallest
 * first, so a line that has risen past the rest stops looking; and asked again
 * only once her head or the camera has moved, so a frame spends nothing on it
 * while she stands still. Measured on seed 0 in headless Chromium, the worst
 * case (every triangle scanned) is 0.16 ms for the reptile house's 18 314.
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
  let bottom = Infinity;
  let top = -Infinity;
  eachVertex((point) => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
    bottom = Math.min(bottom, point.y);
    top = Math.max(top, point.y);
  });
  if (!Number.isFinite(top)) return null;
  // Every drawn vertex, so every drawn triangle, is inside this: min x, y, z, then max.
  const box = [minX, bottom, minZ, maxX, top, maxZ] as const;

  // The picture's across axis at the building: its right-hand axis laid flat —
  // the capsule's axis is upright, so only a vertex's ground offset can move it
  // across the picture.
  const middleX = (minX + maxX) / 2;
  const middleZ = (minZ + maxZ) / 2;
  const ground = terrainHeight(middleX, middleZ);
  const basis = screenBasis3DAt({ x: middleX, y: ground, z: middleZ }, CAMERA_YAW_DEGREES * DEG, CAMERA_PITCH_DEGREES * DEG);
  const flatRight = Math.hypot(basis.rightX, basis.rightZ);
  const rightX = basis.rightX / flatRight;
  const rightZ = basis.rightZ / flatRight;
  const acrossOf = (point: Vector3): number => (point.x - middleX) * rightX + (point.z - middleZ) * rightZ;

  let left = Infinity;
  let rightmost = -Infinity;
  eachVertex((point) => {
    const across = acrossOf(point);
    left = Math.min(left, across);
    rightmost = Math.max(rightmost, across);
  });
  const radius = (rightmost - left) / 2;
  const acrossMiddle = (left + rightmost) / 2;

  const x = middleX + rightX * acrossMiddle;
  const z = middleZ + rightZ * acrossMiddle;
  // flat-ok: `FoliageFade`'s capsule is upright in world y — it samples straight up world y from `centreY` — so its extent is a world-y span, not a height over the ground
  const halfHeight = Math.max(0, (top - ground) / 2);
  // Every drawn triangle in world space, nine numbers each, tallest first.
  const found: { readonly corners: number[]; readonly top: number }[] = [];
  const corner = new Vector3();
  for (const { mesh, position } of drawn) {
    const index = mesh.geometry.getIndex();
    const corners = index ? index.count : position.count;
    const count = mesh instanceof InstancedMesh ? mesh.count : 1;
    for (let k = 0; k < count; k += 1) {
      const frame = mesh.matrixWorld.clone();
      if (mesh instanceof InstancedMesh) frame.multiply(mesh.getMatrixAt(k, instance));
      for (let i = 0; i + 2 < corners; i += 3) {
        const triangle: number[] = [];
        let highest = -Infinity;
        for (let j = 0; j < 3; j += 1) {
          corner.fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(frame);
          triangle.push(corner.x, corner.y, corner.z);
          highest = Math.max(highest, corner.y);
        }
        found.push({ corners: triangle, top: highest });
      }
    }
  }
  found.sort((a, b) => b.top - a.top);
  const triangles = new Float32Array(found.length * 9);
  const tops = new Float32Array(found.length);
  found.forEach((triangle, i) => {
    triangles.set(triangle.corners, i * 9);
    tops[i] = triangle.top;
  });

  const head = new Vector3();
  const askedHead = new Vector3(Infinity, 0, 0);
  const askedCamera = new Vector3(Infinity, 0, 0);
  let answer = false;
  const hides = (camera: Vector3, player: Vector3): boolean => {
    upFor(player.x, player.y, player.z, head);
    head.multiplyScalar(KID_HEAD_HEIGHT).add(player);
    if (head.distanceToSquared(askedHead) < ASK_AGAIN_SQ && camera.distanceToSquared(askedCamera) < ASK_AGAIN_SQ) {
      return answer;
    }
    askedHead.copy(head);
    askedCamera.copy(camera);
    answer = segmentMeetsBox(head, camera, box) && lineMeetsTriangles(head, camera, triangles, tops);
    return answer;
  };

  const glass = new GlassFade(root, { keepsOutline: true });
  return {
    x,
    z,
    centreY: ground + halfHeight,
    halfHeight,
    radius,
    setFade: (alpha: number) => glass.set(alpha),
    hides,
    // Its faded programs are warmed with the statue's (`FoliageFade.fadedVariant`).
    root,
  };
}

/**
 * Does the segment from `from` to `to` pass through this box (min x, y, z, then
 * max x, y, z)? The slab test: clip the segment to each axis's slab in turn.
 */
function segmentMeetsBox(from: Vector3, to: Vector3, box: readonly number[]): boolean {
  let enter = 0;
  let leave = 1;
  for (let axis = 0; axis < 3; axis += 1) {
    const start = from.getComponent(axis);
    const run = to.getComponent(axis) - start;
    const low = box[axis] ?? 0;
    const high = box[axis + 3] ?? 0;
    if (Math.abs(run) < 1e-12) {
      if (start < low || start > high) return false;
      continue;
    }
    const a = (low - start) / run;
    const b = (high - start) / run;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

/**
 * Does the line from `from` to `to` pass through any of these triangles?
 * Möller–Trumbore, either face, `from` excluded and `to` included. `triangles`
 * holds nine numbers each and runs tallest first (`tops`), and the line only
 * ever climbs — the camera looks down on her at 38 degrees, steeper than the
 * ground ever leans in the park — so once a triangle's top is below `from`
 * nothing after it can be met.
 */
function lineMeetsTriangles(from: Vector3, to: Vector3, triangles: Float32Array, tops: Float32Array): boolean {
  const dx = to.x - from.x;
  // flat-ok: one component of a 3-D direction, the line's own, in world space like the triangles it is tested against
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  for (let i = 0; i < tops.length; i += 1) {
    // flat-ok: a world-space line against world-space triangles; the line climbs in world y all the way to the camera (see the doc above)
    if ((tops[i] ?? -Infinity) < from.y) return false;
    const o = i * 9;
    const ax = triangles[o] ?? 0;
    const ay = triangles[o + 1] ?? 0;
    const az = triangles[o + 2] ?? 0;
    const e1x = (triangles[o + 3] ?? 0) - ax;
    const e1y = (triangles[o + 4] ?? 0) - ay;
    const e1z = (triangles[o + 5] ?? 0) - az;
    const e2x = (triangles[o + 6] ?? 0) - ax;
    const e2y = (triangles[o + 7] ?? 0) - ay;
    const e2z = (triangles[o + 8] ?? 0) - az;
    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const sx = from.x - ax;
    const sy = from.y - ay;
    const sz = from.z - az;
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-6 && t <= 1) return true;
  }
  return false;
}
