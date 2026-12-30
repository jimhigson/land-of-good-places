/**
 * How the Skyride rides on a checked-in park, all round its loop: `node --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-skyride-comfort.mts`.
 */
import './headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vector3 } from 'three';
import type { ParkFile } from '../src/world/prebuilt/parkFile.ts';
import { offerParkFile } from '../src/world/prebuilt/parkFileStore.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const path = process.argv[2] ?? join(root, 'parks/5.json');
const file = JSON.parse(readFileSync(path, 'utf8')) as ParkFile;
(globalThis as { __LGP_PARK_RESTART__?: number }).__LGP_PARK_RESTART__ = file.restart;
offerParkFile(file);
(await import('../src/world/parkPlan.ts')).solveParkPlanNow();
const { COASTER_PLANS } = await import('../src/world/coaster/plan.ts');
const { rideComfort, roughPlaces } = await import('../src/world/coaster/comfort.ts');
const { drawnOnSphere } = await import('../src/world/rail/sweptRail.ts');
const { planetRadiusAt } = await import('../src/world/terrain.ts');
const { GROUND_SPHERE_RADIUS } = await import('../src/world/parkSize.ts');
const { route } = COASTER_PLANS.cruiser;
const drawn = drawnOnSphere(route);
const heightAt = (d: number): number => {
  const p = drawn.pointAt(d, new Vector3());
  return planetRadiusAt(p.x, p.y, p.z) - GROUND_SPHERE_RADIUS;
};
console.log(`${route.length.toFixed(1)} m round, castle ${JSON.stringify(route.castleSpan)}`);
console.log(JSON.stringify(rideComfort(route)));
for (const said of roughPlaces(route)) console.log(said);
console.log('along      x      z  height  over ground  slope %');
for (let d = 0; d < route.length; d += 4) {
  const p = route.pointAt(d, new Vector3());
  const slope = (heightAt(d + 1) - heightAt(d - 1)) / 2;
  console.log([d, p.x.toFixed(0), p.z.toFixed(0), heightAt(d).toFixed(2), route.clearanceAt(d).toFixed(2), (slope * 100).toFixed(0)].map((v) => String(v).padStart(7)).join(''));
}
process.exit(0);
