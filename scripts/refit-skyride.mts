/**
 * **Draws the Skyride's gentle line of heights over a checked-in park's own
 * route**, without laying the park out again: `node --import
 * ./scripts/ts-extension-resolver-register.mjs scripts/refit-skyride.mts`, then
 * `pnpm run save:park-answers` and `pnpm run validate:parks`.
 *
 * The heights are the generator's own (`procgen/world/coaster/gentleProfile.ts`);
 * the route over the ground, the station and everything else stay where they
 * are. A leg keeps its foot and is made as tall as the rail over it now is. The
 * railway was laid out under the old heights, so the line is held over it here.
 * It stops, and writes nothing, where no gentle line is to be had.
 */
import './headless-canvas.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vector3 } from 'three';

import { parkFilePath, parkFileSha, readParksManifest, writeParksManifest } from './lib/checked-in-parks.mjs';
import type { ParkFile } from '../src/world/prebuilt/parkFile.ts';
import { offerParkFile } from '../src/world/prebuilt/parkFileStore.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seed = Number(process.env['LGP_SEED'] ?? 5);
const path = parkFilePath(root, seed);
const file = JSON.parse(readFileSync(path, 'utf8')) as ParkFile;
(globalThis as { __LGP_PARK_RESTART__?: number }).__LGP_PARK_RESTART__ = file.restart;
offerParkFile(file);

const { readCruiser } = await import('../src/world/prebuilt/parkFile.ts');
(await import('../src/world/parkPlan.ts')).solveParkPlanNow();
const { castleSpanOnCurve, crestOf, spanInsideCastle, stationOnCurve, stationStopOf } = await import('../procgen/world/coaster/route.ts');
const { GentleProfile } = await import('../procgen/world/coaster/gentleProfile.ts');
const { RAIL_OVER_RAIL_AIR } = await import('../src/world/coaster/route.ts');
const { rideComfort, roughPlaces } = await import('../src/world/coaster/comfort.ts');
const { TRAIN_PLAN } = await import('../src/world/train/plan.ts');
const { planetRadiusAt } = await import('../src/world/terrain.ts');
const { GROUND_SPHERE_RADIUS } = await import('../src/world/parkSize.ts');
const { Rng } = await import('../src/core/mathUtils.ts');

const old = readCruiser(file.features.cruiser).route;
const { plan } = old;
const stop = stationStopOf(plan);
const railway = TRAIN_PLAN.route;
const rail = new Vector3();
/** How far off the railway still counts as over it, metres: the ride's own check, and a car's half-width. */
const NEAR_RAILWAY = 4;
const overTheRailway = (x: number, z: number): number => {
  railway.pointAt(railway.distanceNear(x, z), rail);
  if (Math.hypot(rail.x - x, rail.z - z) > NEAR_RAILWAY) return -Infinity;
  return planetRadiusAt(rail.x, rail.y, rail.z) - GROUND_SPHERE_RADIUS + RAIL_OVER_RAIL_AIR + 0.2;
};
const span = spanInsideCastle((d, into) => plan.pointAt(d, into), plan.length);
let stationS = 0;
let nearest = Infinity;
const spot = { x: 0, z: 0 };
for (let d = 0; d < plan.length; d += 1) {
  plan.pointAt(d, spot);
  const off = Math.hypot(spot.x - stop.x, spot.z - stop.z);
  if (off < nearest) {
    nearest = off;
    stationS = d;
  }
}
const line = new GentleProfile(plan, stationS, span, overTheRailway);
const heights = line.fit(line.waves(new Rng(seed))) ?? line.fit();
if (!heights) throw new Error(`refit-skyride: seed ${seed} has no gentle line over its route`);
const curve = line.curve(heights);
const length = curve.getLength();

const cruiser = file.features.cruiser as unknown as { profile: Record<string, unknown> };
cruiser.profile = {
  ...cruiser.profile,
  points: curve.points.flatMap((p) => [p.x, p.y, p.z]),
  length,
  stationDistance: stationOnCurve(curve, length, stop),
  castleSpan: castleSpanOnCurve(curve, length),
  crestY: crestOf(curve, length),
};
const route = readCruiser(file.features.cruiser).route;
const rough = roughPlaces(route);
console.log('refit-skyride:', JSON.stringify(rideComfort(route)));
if (rough.length > 0) throw new Error(`refit-skyride: ${rough.join('; ')}`);

/** The curve runs over the same ground as before, so each leg is under it still, at another distance along. */
const legs = (file.features.built as unknown as { pylons: { x: number; z: number; ground: number; height: number; at: number }[] }).pylons;
const point = new Vector3();
const offAt = (leg: { x: number; z: number }, d: number): number => {
  route.pointAt(d, point);
  return Math.hypot(point.x - leg.x, point.z - leg.z);
};
for (const leg of legs) {
  let best = (leg.at / old.length) * route.length;
  for (const [reach, step] of [[8, 0.05], [0.05, 0.0005], [0.0005, 0.000005]] as const) {
    const middle = best;
    for (let d = middle - reach; d <= middle + reach; d += step) if (offAt(leg, d) < offAt(leg, best)) best = d;
  }
  if (offAt(leg, best) > 1e-4) throw new Error(`refit-skyride: the track no longer passes over the leg at (${leg.x}, ${leg.z})`);
  route.pointAt(best, point);
  // flat-ok: a leg's height as the generator stores it (`postUnder`, `procgen/world/coaster/pylons.ts`)
  leg.height = point.y - leg.ground;
  leg.at = route.wrap(best);
}

const text = `${JSON.stringify(file)}\n`;
const manifest = readParksManifest(root);
const entry = manifest?.seeds[String(seed)];
if (!manifest || !entry) throw new Error(`refit-skyride: seed ${seed} has no manifest line`);
writeFileSync(path, text);
writeParksManifest(root, { format: manifest.format, seeds: { ...manifest.seeds, [String(seed)]: { ...entry, file: parkFileSha(text) } } });
console.log(`refit-skyride: seed ${seed}: ${old.length.toFixed(1)} -> ${route.length.toFixed(1)} m of track, highest ${old.crestY.toFixed(1)} -> ${route.crestY.toFixed(1)} m, ${legs.length} legs`);
process.exit(0);
