/**
 * How the Skyride's line rides, on a checked-in park: `node --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-skyride-comfort.mts`.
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
const { drawnOnSphere } = await import('../src/world/rail/sweptRail.ts');
const { GROUND_SPHERE_RADIUS: R } = await import('../src/world/parkSize.ts');
const { terrainHeight } = await import('../src/world/terrain.ts');
const { TRAIN_PLAN } = await import('../src/world/train/plan.ts');
const route = COASTER_PLANS.cruiser.route;
const drawn = drawnOnSphere(route);
const centre = new Vector3(0, -R, 0);
const n = Math.round(route.length / 0.25);
const step = route.length / n;
const alt: number[] = [];
const clear: number[] = [];
const at: Vector3[] = [];
for (let i = 0; i < n; i += 1) {
  const p = drawn.pointAt(i * step, new Vector3());
  at.push(route.pointAt(i * step, new Vector3()).clone());
  alt.push(p.distanceTo(centre) - R);
  clear.push(route.clearanceAt(i * step));
}
const w = (i: number): number => ((i % n) + n) % n;
let crest = 0;
for (let i = 0; i < n; i += 1) if (clear[i]! > clear[crest]!) crest = i;
const span = route.castleSpan;
const stop = route.stationDistance;
const speed: number[] = [];
const free = (i: number): number => Math.min(15, Math.max(4.2, Math.sqrt(2 * 9.81 * Math.max(0, clear[crest]! - clear[w(i)]!) + 3.4 ** 2)));
for (let i = 0; i < n; i += 1) {
  const s = i * step;
  const along = route.wrap(s - stop);
  if (along < route.wrap(crest * step - stop)) { speed.push(3.4); continue; }
  let v = free(i);
  const toStation = route.length - along;
  if (span) {
    const long = route.wrap(span.to - span.from);
    const into = route.wrap(s - span.from);
    const off = into <= long ? 0 : Math.min(into - long, route.length - into);
    const u = Math.min(1, off / 18);
    const out = into - long < route.length - into ? 1 : -1;
    const edge = Math.round(((out > 0 ? span.to : span.from) + out * 18) / step);
    v = off >= 18 ? v : 2.7 + (free(edge) - 2.7) * u * u * (3 - 2 * u);
  }
  if (toStation < 24) v = Math.max(2.6, Math.sqrt(Math.max(0, free(Math.round(route.wrap(stop - 24) / step)) ** 2 - 18 * (24 - toStation))));
  speed.push(v);
}
const D = 2; // half a metre either side
const slope = alt.map((_, i) => (alt[w(i + D)]! - alt[w(i - D)]!) / (2 * D * step));
const bend = alt.map((_, i) => (slope[w(i + D)]! - slope[w(i - D)]!) / (2 * D * step));
const acc = bend.map((b, i) => b * speed[i]! ** 2 );
const jerk = acc.map((_, i) => ((acc[w(i + D)]! - acc[w(i - D)]!) / (2 * D * step)) * speed[i]!);
const worst = (a: number[]): string => { let k = 0; a.forEach((v, i) => { if (Math.abs(v) > Math.abs(a[k]!)) k = i; }); return `${a[k]!.toFixed(3)} at ${(k * step).toFixed(1)} m`; };
console.log(`length ${route.length.toFixed(1)} station ${stop} crest ${(crest * step).toFixed(1)} castle ${JSON.stringify(span)}`);
console.log(`slope ${worst(slope)}; bend ${worst(bend)} per m; accel ${worst(acc)} m/s2; jerk ${worst(jerk)} m/s3; share steeper than 15%: ${(slope.filter((v) => Math.abs(v) > 0.15).length / n * 100).toFixed(0)}%, 25%: ${(slope.filter((v) => Math.abs(v) > 0.25).length / n * 100).toFixed(0)}%`);
let turns = 0;
for (let i = 0; i < n; i += 1) if (Math.sign(slope[i]!) !== Math.sign(slope[w(i + 1)]!)) turns += 1;
console.log(`up/down turns ${turns}`);
console.log('  s    x     z   ground  alt  clear slope%  v    acc   jerk  train');
const every = Number(process.env['EVERY'] ?? 2);
for (let k = 0; k * every < route.length; k += 1) {
  const i = w(Math.round((k * every) / step));
  const p = at[i]!;
  const probe = (TRAIN_PLAN as unknown as { route?: { nearestPoint?: (x: number, z: number) => Vector3 } }).route;
  let train = '';
  const near = probe?.nearestPoint?.(p.x, p.z) as Vector3 | undefined;
  if (near && Math.hypot(near.x - p.x, near.z - p.z) < 4) train = `train ${(p.y - near.y).toFixed(1)}`;
  const inCastle = span && i * step >= span.from && i * step <= span.to ? 'castle' : '';
  console.log([(i * step).toFixed(0), p.x.toFixed(0), p.z.toFixed(0), (alt[i]! - clear[i]!).toFixed(1), alt[i]!.toFixed(2), clear[i]!.toFixed(2), (slope[i]! * 100).toFixed(0), speed[i]!.toFixed(1), acc[i]!.toFixed(1), jerk[i]!.toFixed(1), train, inCastle].map((v) => v.padStart(6)).join(''));
}
process.exit(0);
