/**
 * Scratch: every drawn mesh under the reptile house, library and arcade roots,
 * with its triangle count and world bounds.
 */
import '../headless-canvas.mjs';
import { Box3, InstancedMesh, Mesh, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';

const park = quietly(() => buildHeadlessPark());
const w = park.world;
const roots: [string, Object3D][] = [
  ['reptile hall', w.reptileHouse.hallRoot],
  ['reptile forecourt', w.reptileHouse.forecourtRoot],
  ['reptile park', w.reptileHouse.parkRoot],
  ['library room', w.library.roomRoot],
  ['library park', w.library.parkRoot],
  ['arcade room', w.arcade.roomRoot],
  ['arcade park', w.arcade.parkRoot],
  ['planetarium room', w.planetarium.roomRoot],
  ['planetarium park', w.planetarium.parkRoot],
  ['penguin house room', w.penguinHouse.roomRoot],
  ['penguin house park', w.anchorPlots.getGroup('penguinHouse')],
];
const only = process.argv[2];
for (const [name, root] of roots) {
  if (only && !name.includes(only)) continue;
  root.updateWorldMatrix(true, true);
  console.log(`\n== ${name}`);
  const walk = (o: Object3D, depth: number): void => {
    let line = `${'  '.repeat(depth)}${o.type} '${o.name}'${o.visible ? '' : ' (hidden)'}`;
    if (o instanceof Mesh) {
      const g = o.geometry;
      const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      const box = new Box3().setFromObject(o);
      // flat-ok: a mesh's box printed for an inventory; nothing is decided by it
      line += ` tris ${tris}${o instanceof InstancedMesh ? ` x${o.count}` : ''} box (${box.min.x.toFixed(1)},${box.min.y.toFixed(2)},${box.min.z.toFixed(1)})..(${box.max.x.toFixed(1)},${box.max.y.toFixed(2)},${box.max.z.toFixed(1)})`;
    }
    console.log(line);
    for (const c of o.children) walk(c, depth + 1);
  };
  walk(root, 0);
}
