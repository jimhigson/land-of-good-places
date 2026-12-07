import '../headless-canvas.mjs';
import './rapier-node.mts';
import { buildHeadlessPark } from '../park-harness.mts';
const park = buildHeadlessPark();
const s = park.world.building.surfaces;
for (const [x, z] of [[-592.75, 601.11], [-595.65, 598.12], [-600.91, 594.23]]) {
  const layers: string[] = [];
  s.forEachLayerAt(x, z, (src, h) => layers.push(`${src}:${h.toFixed(3)}`));
  console.log(x, z, 'sample(1e6)=', s.sample(x, z, 1e6).toFixed(3), 'sample(0)=', s.sample(x, z, 0).toFixed(3), 'layers', layers.join(' '));
  const p = (s as any).platforms as any[];
  for (const src of layers.map((l) => Number(l.split(':')[0])).filter((v) => v >= 1000)) console.log('   platform', src, p[src - 1000].constructor.name);
}
import RAPIER from '@dimforge/rapier3d-compat';
import { KinematicWorld } from '../../src/physics/kinematicWorld.ts';
import { spaceAt } from '../../src/world/spaces.ts';
await RAPIER.init();
// extent of hotel.lobby solids
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
park.world.collision.forEachRawSolid((raw) => { const s = raw.solid as any; const [x, z] = raw.shape === 'circle' ? [s.x, s.z] : raw.shape === 'wall' ? [(s.x1 + s.x2) / 2, (s.z1 + s.z2) / 2] : [s.cx, s.cz]; if (!s.moving && spaceAt(x, z) === 'hotel.lobby') { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); } });
console.log('hotel.lobby solid extent', { minX, maxX, minZ, maxZ });
const kw = new KinematicWorld(RAPIER, park.world.collision, s, { keepSolid: () => false, flatGroundY: -50 });
for (const [x, z] of [[-592.75, 601.11], [-595.65, 598.12]]) {
  const hits: string[] = [];
  kw.world.intersectionsWithRay(new RAPIER.Ray({ x, y: 10, z }, { x: 0, y: -1, z: 0 }), 30, false, (h) => { hits.push(`${(10 - h.timeOfImpact).toFixed(3)} (collider ${h.collider.handle}, ${h.collider.shape.type})`); return true; });
  console.log(x, z, 'hits', hits.join(', '));
}
for (const [x, z, y] of [[-592.75, 601.11, 0.61], [-592.75, 601.11, 10], [-595.65, 598.12, 3.49]]) {
  for (const solid of [true, false]) {
    const h = kw.world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 200, solid);
    console.log(x, z, 'from', y, 'solid', solid, '->', h ? (y - h.timeOfImpact).toFixed(3) : null);
  }
}
const p = (s as any).platforms[47]; console.log('tread 1047', p.centreX, p.centreZ, p.innerRadius, p.outerRadius, p.fromAngle, p.toAngle, p.surfaceY);
