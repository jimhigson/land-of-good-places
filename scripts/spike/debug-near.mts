import './rapier-node.mts';
import { buildHeadlessPark } from '../park-harness.mts';
const park = buildHeadlessPark();
for (const [x, z] of [[599.3, -576], [-593.3, 1127], [-611, 1908]]) {
  const kinds = new Map<string, number>();
  park.world.collision.near(x, z, 4).forEachSolid((s) => {
    const d = Math.hypot(s.centreX - x, s.centreZ - z);
    kinds.set(s.kind || s.shape, Math.min(kinds.get(s.kind || s.shape) ?? Infinity, d));
  });
  const layers: string[] = [];
  park.world.building.surfaces.forEachLayerAt(x, z, (src, h) => layers.push(`${src}:${h.toFixed(2)}`));
  console.log(`(${x}, ${z}) layers [${layers.join(' ')}]; solids within 4 m: ${[...kinds.entries()].sort((a, b) => a[1] - b[1]).map(([k, d]) => `${k} ${d.toFixed(1)}m`).join(', ')}`);
}
