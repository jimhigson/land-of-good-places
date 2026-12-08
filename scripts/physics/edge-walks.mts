/**
 * **Can she walk out of the park?** (#891) Her body, stood 5 m in from the
 * park's edge on N bearings, walked straight out for 3 s. The old engine held
 * her in with an invisible limit at the edge (`setPlayBounds`); her body has
 * only what is solid. Prints every bearing she got out on, and where.
 *
 * `--control`: the boundary wall's solids taken out first, so every walk
 * must get out. Options: `--bearings=N` (default 360).
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PARK_BOUNDARY, edgeRadiusAt } from '../../src/world/boundary.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';

const BEARINGS = Number(process.argv.find((a) => a.startsWith('--bearings='))?.split('=')[1] ?? 360);
const CONTROL = process.argv.includes('--control');
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
  if (CONTROL && what.startsWith('boundary')) c.setEnabled(false);
});
physics.stepWorld();
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'walker');
const DT = 1 / 60;
const out: string[] = [];
let walked = 0;
let noStart = 0;
for (let b = 0; b < BEARINGS; b += 1) {
  const a = (b / BEARINGS) * Math.PI * 2;
  const r = edgeRadiusAt(PARK_BOUNDARY, a) - 5;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  // Started on the ground at that spot, or the nearest place her body fits on it.
  const spot = body.standingSpot(x, terrainHeight(x, z), z, 2);
  if (!spot) { noStart += 1; continue; }
  body.place(spot.x, spot.y, spot.z);
  walked += 1;
  const startedIn = PARK_BOUNDARY.distanceToEdge(body.feet.x, body.feet.z);
  if (Math.abs(startedIn - 5) > 2.5) console.log(`  bearing ${(a * 180 / Math.PI).toFixed(1)}°: started ${startedIn.toFixed(2)} m in, not 5`);
  let furthest = -Infinity;
  for (let t = 0; t < 3; t += DT) {
    body.velocity.set(Math.cos(a) * 7.4, 0, Math.sin(a) * 7.4);
    body.move(DT);
    physics.step();
    furthest = Math.max(furthest, -PARK_BOUNDARY.distanceToEdge(body.feet.x, body.feet.z));
  }
  if (furthest > 0) out.push(`bearing ${(a * 180 / Math.PI).toFixed(1)}°: got ${furthest.toFixed(2)} m past the edge, at (${body.feet.x.toFixed(1)}, ${body.feet.z.toFixed(1)})`);
}
for (const line of out) console.log(line);
console.log(`${CONTROL ? 'CONTROL (wall taken out): ' : ''}${walked} walks out of ${BEARINGS} bearings (${noStart} with no floor to start on); ${out.length} got out of the park`);
