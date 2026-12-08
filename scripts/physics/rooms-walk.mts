// Replays one march walk and prints her path.
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { upFor } from '../../src/world/up.ts';
const [cxs, czs, bs] = process.argv.slice(2);
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
let found: any = null;
park.world.collision.forEachSolid((s) => { if (Math.abs(s.centreX - Number(cxs)) < 0.01 && Math.abs(s.centreZ - Number(czs)) < 0.01) found = s; });
const s = found;
console.log('solid', s.kind, s.shape, 'reach', s.reach, 'top', s.topAt(s.centreX, s.centreZ), 'base', s.baseAt(s.centreX, s.centreZ));
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'marcher');
const R = physics.R; const up = new Vector3();
function floorAt(x: number, z: number, guess: number): number {
  upFor(x, guess, z, up);
  const from = { x: x + up.x * 3, y: guess + up.y * 3, z: z + up.z * 3 };
  const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 14, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from.y - up.y * hit.timeOfImpact : Number.NaN;
}
const b = Number(bs); const a = (b / 8) * Math.PI * 2 + 0.1;
const top = s.topAt(s.centreX, s.centreZ); const base = s.baseAt(s.centreX, s.centreZ);
for (const off of [s.reach + 1.6, s.reach + 2.6, s.reach + 3.6]) {
  const sx = s.centreX + Math.sin(a) * off, sz = s.centreZ + Math.cos(a) * off;
  const floor = floorAt(sx, sz, Number.isFinite(base) ? base : top);
  console.log('start', sx.toFixed(2), sz.toFixed(2), 'floor', floor.toFixed(2));
  if (!Number.isFinite(floor)) continue;
  body.place(sx, floor + 0.02, sz);
  for (let t = 0, i = 0; t < (off + s.reach + 2) / 7.4; t += 1 / 60, i++) {
    const dx = s.centreX - body.feet.x, dz = s.centreZ - body.feet.z; const d = Math.hypot(dx, dz) || 1;
    body.velocity.set((dx / d) * 7.4, 0, (dz / d) * 7.4); body.move(1 / 60); physics.step();
    const depth = s.depthAt(body.feet.x, body.feet.z, body.feet.y + KID_HEIGHT / 2);
    if (i % 3 === 0) console.log(`  t ${t.toFixed(2)} feet (${body.feet.x.toFixed(2)}, ${body.feet.y.toFixed(2)}, ${body.feet.z.toFixed(2)}) depth ${depth.toFixed(2)} ground ${body.ground ? physics.infoOf(body.ground)?.what : '-'}`);
  }
  break;
}
// Where she ended: what a capsule a little bigger than hers meets, and how far off each thing is.
{
  const grown = new R.Capsule(Math.max(0, KID_HEIGHT / 2 - PLAYER_RADIUS), PLAYER_RADIUS + 0.3);
  const met: string[] = [];
  physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), grown, (c) => {
    const info = physics.infoOf(c);
    const contact = physics.world.narrowPhase ? null : null;
    void contact;
    met.push(`${info?.owner}: ${info?.what}`);
    return true;
  }, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  console.log('ended at', body.feet.toArray().map((v) => v.toFixed(2)).join(', '), 'up', body.up.toArray().map((v) => v.toFixed(3)).join(', '), 'grounded', body.grounded, '— within 0.3 m:', met.join(' | ') || 'nothing');
}
