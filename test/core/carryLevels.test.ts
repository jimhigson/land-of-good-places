import { BoxGeometry, Group, Mesh, MeshToonMaterial, SphereGeometry, type BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { levelsOf, withLevels } from '../../src/core/detail';
import { batchStatic } from '../../src/world/staticBatch';

const ball = (): BufferGeometry =>
  withLevels(new SphereGeometry(1, 16, 12), [
    { shape: new SphereGeometry(1, 8, 6), below: 40 },
    { shape: new SphereGeometry(1, 5, 3), below: 10 },
  ]);
const triangles = (geometry: BufferGeometry): number => geometry.index!.count / 3;

const join = (keepLevels: boolean): BufferGeometry => {
  const root = new Group();
  const material = new MeshToonMaterial();
  // One with levels, one mirrored, one that has none and is always itself.
  const [a, b] = [new Mesh(ball(), material), new Mesh(ball(), material)];
  b.position.x = 3;
  b.scale.x = -1;
  const plain = new BoxGeometry();
  plain.deleteAttribute('uv');
  for (const mesh of [a, b]) mesh.geometry.deleteAttribute('uv');
  root.add(a, b, new Mesh(plain, material));
  root.updateMatrixWorld(true);
  batchStatic(root, { label: 'test', tileSize: 1e6, unitDepth: 1, measuredWhole: new Set(), keepLevels });
  let joined: BufferGeometry | undefined;
  root.traverse((node) => {
    if (node.name === 'test:batch') joined = (node as Mesh).geometry;
  });
  return joined!;
};

it('a joined thing is drawn cheaper from far off, as its parts were', () => {
  const joined = join(true);
  const levels = levelsOf(joined)!;
  const of = (w: number, h: number): number => triangles(new SphereGeometry(1, w, h));
  expect(levels.count.map((count) => count / 3)).toEqual([2 * of(16, 12) + 12, 2 * of(8, 6) + 12, 2 * of(5, 3) + 12]);
  // Nearest is exactly what is drawn without levels, the mirrored part's corners turned.
  expect([...levels.index.array.slice(0, levels.count[0])]).toEqual([...joined.index!.array]);
  // Begun at the same pixels to a metre as each part's own.
  const radius = joined.boundingSphere!.radius;
  expect(levels.below[1]! / radius).toBeCloseTo(40, 2);
  expect(levels.below[2]! / radius).toBeCloseTo(10, 2);
});

it('and is always itself unless that is asked for', () => {
  expect(levelsOf(join(false))).toBeUndefined();
});
