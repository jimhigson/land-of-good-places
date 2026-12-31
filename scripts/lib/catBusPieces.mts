/**
 * **Finding the cat bus's parts in the meshes she is drawn as**, for the checks.
 *
 * Her seats, lining and floor are one merged mesh, so none has an object of its
 * own to look up; `catBus.ts` keeps their names on it (`catBusPieceAt`).
 */
import { Box3, Vector3, type Mesh, type Object3D } from 'three';
import { catBusPieceAt } from '../../src/world/entrance/catBus.ts';

/** The world box of every triangle of these pieces. Empty when there is none: say so, never pass on it. */
export function catBusPieceBox(root: Object3D, names: readonly string[]): Box3 {
  const box = new Box3();
  const point = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!(mesh as Partial<Mesh>).isMesh || mesh.geometry.groups.length === 0) return;
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const corners = index ? index.count : position.count;
    for (let face = 0; face < corners / 3; face += 1) {
      const name = catBusPieceAt(mesh, face);
      if (name === null || !names.includes(name)) continue;
      for (let k = face * 3; k < face * 3 + 3; k += 1) {
        box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld));
      }
    }
  });
  return box;
}

/** The inside of her cabin: its lining and its floor. */
export const catBusCabin = (root: Object3D): Box3 => catBusPieceBox(root, ['lining', 'floor']);

/** The middle of each separate sheet of a mesh of glass, in the world. */
export function catBusPanes(mesh: Mesh): Vector3[] {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const parent = Array.from({ length: position.count }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const corners = index ? index.count : position.count;
  const at = (k: number): number => (index ? index.getX(k) : k);
  const seen = new Map<string, number>();
  for (let i = 0; i < position.count; i += 1) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(3)).join();
    const same = seen.get(key);
    if (same === undefined) seen.set(key, i);
    else parent[find(i)] = find(same);
  }
  for (let k = 0; k < corners; k += 3) {
    parent[find(at(k))] = find(at(k + 1));
    parent[find(at(k + 1))] = find(at(k + 2));
  }
  const boxes = new Map<number, Box3>();
  for (let k = 0; k < corners; k += 1) {
    const root = find(at(k));
    const box = boxes.get(root) ?? new Box3();
    boxes.set(root, box);
    box.expandByPoint(new Vector3().fromBufferAttribute(position, at(k)).applyMatrix4(mesh.matrixWorld));
  }
  return [...boxes.values()].map((box) => box.getCenter(new Vector3()));
}
