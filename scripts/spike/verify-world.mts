/**
 * SPIKE: is the Rapier world the park? Ray-casts straight down at random
 * points and compares the first hit with what today's engine says she would
 * stand on there (the walk sampler, or a solid's top) — the instrument check
 * that the two engines meet the same shapes. Then a smoke walk.
 */
import '../headless-canvas.mjs';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildHeadlessPark } from '../park-harness.mts';
import { KinematicWorld } from '../../src/physics/kinematicWorld.ts';
import { KinematicMover } from '../../src/physics/kinematicMover.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { walkableGroundAt } from '../../src/world/building/surfaces.ts';
import { GRAVITY, JUMP_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { solidTopAt } from '../../src/world/Collision.ts';
import { spaceAt } from '../../src/world/spaces.ts';

await RAPIER.init();
const park = buildHeadlessPark();
const kw = new KinematicWorld(RAPIER, park.world.collision, park.world.building.surfaces, { boundary: GARDEN_PLAY_BOUNDARY });
console.log('built', kw.stats);

let rng = 12345;
const rand = (): number => ((rng = (rng * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const down = (x: number, z: number, fromY: number): number | null => {
  const hit = kw.world.castRay(new RAPIER.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 }), 200, true);
  return hit ? fromY - hit.timeOfImpact : null;
};
// 1. bare ground: points where nothing else stands
const e = GARDEN_PLAY_BOUNDARY.extent;
let groundN = 0, groundBad = 0, groundWorst = 0;
for (let k = 0; k < 4000; k += 1) {
  const x = e.minX + rand() * (e.maxX - e.minX);
  const z = e.minZ + rand() * (e.maxZ - e.minZ);
  if (!GARDEN_PLAY_BOUNDARY.contains(x, z)) continue;
  const sampled = park.sample(x, z, 1e6);
  const g = walkableGroundAt(x, z);
  if (Math.abs(sampled - g) > 1e-6) continue; // a deck here
  if (park.world.collision.solidDepthAt(x, z).depth > -0.05) continue; // a solid here
  const hit = down(x, z, g + 30);
  if (hit === null) continue;
  if (hit > g + 0.6) continue; // an overhang (canopy, tree crown) — not the ground's question
  groundN += 1;
  const err = Math.abs(hit - g);
  groundWorst = Math.max(groundWorst, err);
  if (err > 0.03) groundBad += 1;
}
console.log(`ground: ${groundN} bare points, ${groundBad} off by >3 cm, worst ${groundWorst.toFixed(4)} m`);

// 2. solid tops: the middle of every garden solid
let topN = 0, topBad = 0, topWorst = 0;
const worst: string[] = [];
park.world.collision.forEachRawSolid((raw) => {
  const s = raw.solid as any;
  const [x, z] = raw.shape === 'circle' ? [s.x, s.z] : raw.shape === 'wall' ? [(s.x1 + s.x2) / 2, (s.z1 + s.z2) / 2] : [s.cx, s.cz];
  if (spaceAt(x, z) !== 'garden' || s.moving) return;
  const top = solidTopAt(raw.solid, x, z);
  if (!Number.isFinite(top)) return;
  const hit = down(x, z, top + 0.05);
  if (hit === null) return;
  topN += 1;
  const err = Math.abs(hit - top);
  if (err > 0.03) { topBad += 1; if (worst.length < 6) worst.push(`${raw.shape} ${s.kind || '?'} at (${x.toFixed(1)}, ${z.toFixed(1)}): top ${top.toFixed(3)}, hit ${hit.toFixed(3)}`); }
  topWorst = Math.max(topWorst, err);
});
console.log(`solid tops: ${topN} checked, ${topBad} off by >3 cm, worst ${topWorst.toFixed(4)} m`);
for (const w of worst) console.log('  ', w);

// 3. smoke walk: from the entrance area, walk +x for 3 s
const m = new KinematicMover(RAPIER, kw.world, { radius: PLAYER_RADIUS, height: KID_HEIGHT, gravity: GRAVITY, jumpSpeed: JUMP_SPEED });
const sx = 0, sz = -20;
m.place(sx, park.sample(sx, sz, 1e6), sz);
for (let f = 0; f < 180; f += 1) m.step(1 / 60, 0, -7.4, f === 60);
console.log('smoke walk ended at', m.feet.toArray().map((v) => v.toFixed(2)).join(', '), 'grounded', m.grounded, 'ground there', park.sample(m.feet.x, m.feet.z, m.feet.y + 0.5).toFixed(2));
