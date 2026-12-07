import '../headless-canvas.mjs';
import './rapier-node.mts';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildHeadlessPark } from '../park-harness.mts';
import { KinematicWorld } from '../../src/physics/kinematicWorld.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
await RAPIER.init();
const park = buildHeadlessPark();
const variants: [string, object][] = [
  ['flat only', { keepSolid: () => false, noLayers: true, flatGroundY: 0 }],
  ['heightfield only', { keepSolid: () => false, noLayers: true }],
  ['edge only', { keepSolid: () => false, noLayers: true, flatGroundY: 0, boundary: GARDEN_PLAY_BOUNDARY }],
  ['layers only', { keepSolid: () => false, flatGroundY: 0 }],
  ['circles only', { keepSolid: (r: any) => r.shape === 'circle', noLayers: true, flatGroundY: 0 }],
  ['walls only', { keepSolid: (r: any) => r.shape === 'wall', noLayers: true, flatGroundY: 0 }],
  ['static boxes only', { keepSolid: (r: any) => r.shape === 'box' && !r.solid.moving, noLayers: true, flatGroundY: 0 }],
  ['moving boxes only', { keepSolid: (r: any) => r.shape === 'box' && r.solid.moving, noLayers: true, flatGroundY: 0 }],
];
const which = process.argv[2];
for (const [name, opts] of variants) {
  if (which && name !== which) continue;
  try {
    const kw = new KinematicWorld(RAPIER, park.world.collision, park.world.building.surfaces, opts);
    console.log('OK', name, JSON.stringify(kw.stats));
  } catch (e) {
    console.log('PANIC', name, String(e).slice(0, 80));
    break;
  }
}
