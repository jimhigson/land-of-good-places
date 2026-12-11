/**
 * **Can she walk out of the park?** (#891) Her body, stood 5 m in from the
 * park's edge on N bearings, walked straight out for 3 s. The old engine held
 * her in with an invisible limit at the edge (`setPlayBounds`); her body has
 * the wall, and that same limit made solid (`Garden.ts`'s `parkEdgeLeash`).
 * Prints every bearing she got out on, and where — over the ground, the foot
 * of her up-line, not her raw x, z. Every bearing is tried three ways:
 * walking; jumping whenever she lands (the wall's top and what stands beside
 * it are a jump away); and flying, rising to 12 m on the jetpack as she goes.
 *
 * `--control`: the boundary wall and the edge's leash taken out first, so
 * every walk must get out. Options: `--bearings=N` (default 360).
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PARK_BOUNDARY, edgeRadiusAt } from '../../src/world/boundary.ts';
import { JUMP_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { altitudeAt, terrainHeight, unplaceFromSphere } from '../../src/world/terrain.ts';
import { Vector3 } from 'three';

// Where she is over the ground: the foot of her up-line. Up leans out here
// (25° at the edge), so her raw x, z on top of a 2 m wall are 0.9 m further
// out than the ground under her.
const _foot = new Vector3();
const pastEdge = (feet: Vector3): number => {
  unplaceFromSphere(feet, _foot);
  return -PARK_BOUNDARY.distanceToEdge(_foot.x, _foot.z);
};

const BEARINGS = Number(process.argv.find((a) => a.startsWith('--bearings='))?.split('=')[1] ?? 360);
const CONTROL = process.argv.includes('--control');
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
  if (CONTROL && (what.startsWith('boundary') || what === 'park edge (not drawn)')) c.setEnabled(false);
});
physics.stepWorld();
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'walker');
const DT = 1 / 60;
const out: string[] = [];
let walked = 0;
let noStart = 0;
// Flying: the jetpack holds her rise until she is this high over the start.
const FLY_TO = 12;
for (const how of ['walking', 'jumping', 'flying'] as const) {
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
      if (how === 'jumping' && body.grounded) body.vUp = JUMP_SPEED;
      if (how === 'flying') body.vUp = altitudeAt(body.feet.x, body.feet.y, body.feet.z) < FLY_TO ? 4 : 0;
      body.move(DT, how === 'flying' ? 0 : undefined);
      physics.step();
      furthest = Math.max(furthest, pastEdge(body.feet));
    }
    if (furthest > 0) out.push(`${how} bearing ${(a * 180 / Math.PI).toFixed(1)}°: got ${furthest.toFixed(2)} m past the edge, at (${body.feet.x.toFixed(1)}, ${body.feet.z.toFixed(1)})`);
  }
}
for (const line of out) console.log(line);
console.log(`${CONTROL ? 'CONTROL (wall and leash taken out): ' : ''}${walked} tries from ${BEARINGS} bearings, walking, jumping and flying (${noStart} with no floor to start on); ${out.length} got out of the park`);
