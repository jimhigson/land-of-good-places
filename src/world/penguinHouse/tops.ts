import type { InstancedMesh, Matrix4 } from 'three';
import { Matrix4 as Matrix, Mesh, Vector3 } from 'three';
import { inWater, PENGUIN_ROOM_RADIUS, POOL } from './layout';

/** How high what stands in the hall is, place by place: where a drop or a flake comes down. Read once off the drawings, in the picture's frame. */
const SQUARE = 0.2;
const ACROSS = Math.ceil((PENGUIN_ROOM_RADIUS * 2) / SQUARE);

export type Tops = (x: number, z: number) => number;

export function topsOf(meshes: readonly (Mesh | InstancedMesh)[]): Tops {
  const high = new Float32Array(ACROSS * ACROSS).fill(-9);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const cell = (n: number): number => Math.min(ACROSS - 1, Math.max(0, Math.floor((n + PENGUIN_ROOM_RADIUS) / SQUARE)));
  const lay = (mesh: Mesh, matrix: Matrix4): void => {
    const at = mesh.geometry.getAttribute('position');
    const { index } = mesh.geometry;
    for (let k = 0; k < (index?.count ?? at.count); k += 3) {
      [a, b, c].forEach((p, i) => p.fromBufferAttribute(at, index ? index.getX(k + i) : k + i).applyMatrix4(matrix));
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-6) continue;
      for (let j = cell(Math.min(a.z, b.z, c.z)); j <= cell(Math.max(a.z, b.z, c.z)); j += 1) {
        for (let i = cell(Math.min(a.x, b.x, c.x)); i <= cell(Math.max(a.x, b.x, c.x)); i += 1) {
          const [x, z] = [(i + 0.5) * SQUARE - PENGUIN_ROOM_RADIUS, (j + 0.5) * SQUARE - PENGUIN_ROOM_RADIUS];
          const v = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
          const w = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
          if (v < -0.01 || w < -0.01 || v + w > 1.01) continue;
          const y = a.y + (b.y - a.y) * v + (c.y - a.y) * w; // flat-ok: the hall is its own flat space, off the sphere
          if (y > high[j * ACROSS + i]!) high[j * ACROSS + i] = y;
        }
      }
    }
  };
  const one = new Matrix();
  for (const mesh of meshes) {
    if ('isInstancedMesh' in mesh) {
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, one);
        lay(mesh, one);
      }
    } else {
      mesh.updateMatrix();
      lay(mesh, mesh.matrix);
    }
  }
  return (x, z) => {
    const top = high[cell(z) * ACROSS + cell(x)]!;
    return Math.max(top > -9 ? top : 0, inWater(x, z) ? -POOL.water : -9);
  };
}
