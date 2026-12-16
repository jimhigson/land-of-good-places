/**
 * **One-off, run once (16 December 2026): raise the checked-in parks' Sky
 * Cruiser station from 1.1 m to {@link STATION_HEIGHT}.**
 *
 * Jim asked for a real coaster station — a raised platform with a staircase
 * that goes back and forth. The track stopped 1.1 m up, which on a child
 * 2.12 m tall is her hip, so the station's flat is raised to the height its new
 * deck stands at (`cruiserStationDimensions.ts`). Re-solving would move every
 * park; this redoes **only the station carve**, exactly as
 * `recarve-cruiser-window.mts` redid only the castle's.
 *
 * The solve's station carve sets a control's height to `S` on the flat and to
 * `S + (h − S)·e` on the ramp (`e` the smoothstep `coasterProfileSearch` uses),
 * which is `S·(1 − e) + h·e`; the castle carve that follows sets
 * `W·(1 − c) + that·c`. So a new `S` moves a stored height by
 * `ΔS·(1 − e)·c` whatever the hills under it were. It is proved rather than
 * trusted: on the station's flat, away from the castle, the carve set the
 * stored height outright, so there it must be {@link OLD_STATION_HEIGHT} to the
 * last bit, and the script refuses a park where it is not.
 *
 * What changes in a file, and nothing else: the y of the controls under the
 * station's carve; the profile's tail (length, station, castle span, crest),
 * re-measured by the solve's own functions — checked first against the stored
 * tail on the untouched points; and each pylon's `at`/`height`, re-measured to
 * the rail over its unmoved foot — checked first against the stored rail.
 *
 * `node --import ./scripts/ts-extension-resolver-register.mjs scripts/raise-cruiser-station.mts`.
 * Rewrites every checked-in park and restamps its manifest line's `file` sha;
 * the placement digest is unchanged (a claim has no height). Run a second time
 * it refuses: the flat is no longer at the old height.
 */
import './headless-canvas.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Vector3 } from 'three';

import { parkFilePath, parkFileSha, readParksManifest, writeParksManifest } from './lib/checked-in-parks.mjs';
import type { ParkFile } from '../src/world/prebuilt/parkFile.ts';
import { offerParkFile } from '../src/world/prebuilt/parkFileStore.ts';
import { STATION_HEIGHT } from '../src/world/coaster/cruiserStationDimensions.ts';

/** The station height every checked-in profile was carved with, before this change. */
const OLD_STATION_HEIGHT = 1.1;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const here = fileURLToPath(import.meta.url);

interface Raised {
  readonly seed: number;
  readonly sha: string;
  readonly moved: number;
  readonly flat: number;
  readonly pylonsMoved: number;
  readonly before: unknown;
  readonly after: unknown;
}

const seedAsked = process.env['LGP_SEED'];
if (seedAsked === undefined) {
  const manifest = readParksManifest(root);
  if (!manifest) throw new Error('raise-cruiser-station: there is no parks manifest');
  const results: Raised[] = [];
  for (const seed of Object.keys(manifest.seeds).sort((a, b) => Number(a) - Number(b))) {
    const out = execFileSync(process.execPath, [...process.execArgv, here], {
      cwd: root,
      env: { ...process.env, LGP_SEED: seed },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const line = out.split('\n').find((l) => l.startsWith('{"seed"'));
    if (!line) throw new Error(`raise-cruiser-station: seed ${seed} reported nothing`);
    const result = JSON.parse(line) as Raised;
    results.push(result);
    console.log(
      `seed ${seed}: ${result.moved} controls raised (${result.flat} on the flat); ${result.pylonsMoved} pylons re-measured; ` +
        `${JSON.stringify(result.before)} -> ${JSON.stringify(result.after)}`,
    );
  }
  const seeds = { ...manifest.seeds };
  for (const result of results) {
    const line = seeds[String(result.seed)];
    if (!line) throw new Error(`raise-cruiser-station: seed ${result.seed} has no manifest line`);
    seeds[String(result.seed)] = { ...line, file: result.sha };
  }
  writeParksManifest(root, { format: manifest.format, seeds });
  console.log(`raise-cruiser-station: ${results.length} parks raised to ${STATION_HEIGHT} m, manifest restamped`);
  process.exit(0);
}

const seed = Number(seedAsked);
const path = parkFilePath(root, seed);
const text = readFileSync(path, 'utf8');
const file = JSON.parse(text) as ParkFile;
if (`${JSON.stringify(file)}\n` !== text) throw new Error(`raise-cruiser-station: parks/${seed}.json does not round-trip through JSON`);
(globalThis as { __LGP_PARK_RESTART__?: number }).__LGP_PARK_RESTART__ = file.restart;
offerParkFile(file);

const { readCruiser } = await import('../src/world/prebuilt/parkFile.ts');
(await import('../src/world/parkPlan.ts')).solveParkPlanNow();
const { placedEntry } = await import('../src/world/parkLayout.ts');
const { CRUISER_SEED } = await import('../src/world/coaster/planned.ts');
const { coasterCurve, STATION_FLAT, STATION_RAMP } = await import('../src/world/coaster/route.ts');
const { castleCarveEase, castleSpanOnCurve, crestOf, spanInsideCastle, stationOnCurve } = await import('../procgen/world/coaster/route.ts');
const { insideCastleFootprint, CASTLE_OUTER_X, CASTLE_OUTER_Z } = await import('../src/world/building/cruiserWindow.ts');
const { BUILDING_BASE_Y, CASTLE_FRAME } = await import('../src/world/building/layout.ts');
const { terrainHeight } = await import('../src/world/terrain.ts');

/**
 * The footprint the stored castle carve's reach was measured against —
 * `recarve-cruiser-window.mts`'s `rigidInsideFootprint`, which kept the reach
 * where the solve put it. Needed only to know how much of the castle's carve
 * lies over each control.
 */
function rigidInsideFootprint(x: number, z: number, pad: number): boolean {
  const local = CASTLE_FRAME.toLocal(new Vector3(x, BUILDING_BASE_Y, z), new Vector3());
  return Math.abs(local.x) <= CASTLE_OUTER_X + pad && Math.abs(local.z) <= CASTLE_OUTER_Z + pad;
}

const profile = file.features.cruiser.profile as { points: number[]; length: number; stationDistance: number; castleSpan: { from: number; to: number } | null; crestY: number };
const before = { length: profile.length, stationDistance: profile.stationDistance, castleSpan: profile.castleSpan, crestY: profile.crestY };
const oldRoute = readCruiser(file.features.cruiser).route;
const plan = oldRoute.plan;
const stall = placedEntry(CRUISER_SEED.stationStallId);
const planSpan = spanInsideCastle((d, into) => plan.pointAt(d, into), plan.length, rigidInsideFootprint);
const points = profile.points;
const controls = points.length / 3;

function tail(): typeof before {
  const curvePoints: Vector3[] = [];
  for (let i = 0; i < controls; i += 1) curvePoints.push(new Vector3(points[3 * i]!, points[3 * i + 1]!, points[3 * i + 2]!));
  const curve = coasterCurve(curvePoints);
  const length = curve.getLength();
  return {
    length,
    stationDistance: stationOnCurve(curve, length, stall),
    castleSpan: castleSpanOnCurve(curve, length, insideCastleFootprint),
    crestY: crestOf(curve, length),
  };
}
if (JSON.stringify(tail()) !== JSON.stringify(before)) {
  throw new Error(`raise-cruiser-station: seed ${seed}'s stored tail ${JSON.stringify(before)} is not what its own points give, ${JSON.stringify(tail())}`);
}

// Where along the plan the solve put the station: the plan metre nearest the booth (`coasterProfileSearch`).
const probe = { x: 0, z: 0 };
let stationS = 0;
let bestToStall = Infinity;
for (let d = 0; d < plan.length; d += 1) {
  plan.pointAt(d, probe);
  const toStall = Math.hypot(probe.x - stall.x, probe.z - stall.z);
  if (toStall < bestToStall) {
    bestToStall = toStall;
    stationS = d;
  }
}

const rise = STATION_HEIGHT - OLD_STATION_HEIGHT;
let moved = 0;
let flat = 0;
for (let i = 0; i < controls; i += 1) {
  const s = (i / controls) * plan.length;
  const raw = Math.abs(s - stationS);
  const along = Math.min(raw, plan.length - raw);
  if (along >= STATION_FLAT + STATION_RAMP) continue;
  const t = along < STATION_FLAT ? 0 : (along - STATION_FLAT) / STATION_RAMP;
  const eased = t * t * (3 - 2 * t);
  const castle = planSpan ? castleCarveEase(planSpan, s, plan.length) : null;
  const x = points[3 * i]!;
  const z = points[3 * i + 2]!;
  if (eased === 0 && castle === null) {
    const height = points[3 * i + 1]! - terrainHeight(x, z);
    if (Math.abs(height - OLD_STATION_HEIGHT) > 1e-9) {
      throw new Error(`raise-cruiser-station: seed ${seed} control ${i} on the station's flat is ${height} m up, not ${OLD_STATION_HEIGHT} — already raised, or not carved by this formula`);
    }
    flat += 1;
  }
  const shift = rise * (1 - eased) * (castle ?? 1);
  if (shift === 0) continue;
  points[3 * i + 1] = points[3 * i + 1]! + shift;
  moved += 1;
}
// A park whose station the castle's carve already holds up (#804: the station
// beside the castle's level run) has no control the station carve set outright
// — nothing to prove against, and nothing of it at the old height either. It is
// raised by the same formula; whether the deck finds level track is the
// station planner's question (`procgen/world/coaster/station.ts`), not this one.
if (flat === 0) process.stderr.write(`raise-cruiser-station: seed ${seed}: no control on the station's flat is the station carve's alone (the castle's carve reaches it)\n`);

const after = tail();
profile.length = after.length;
profile.stationDistance = after.stationDistance;
profile.castleSpan = after.castleSpan;
profile.crestY = after.crestY;

// Each pylon keeps its foot and is re-measured to the rail over it, exactly as
// `recarve-cruiser-window.mts` does (and `planCruiserPylons` measures a post).
const newRoute = readCruiser(file.features.cruiser).route;
const pylons = (file.features.built as unknown as { pylons: { x: number; z: number; ground: number; height: number; at: number }[] }).pylons;
const rail = new Vector3();
let pylonsMoved = 0;
for (const pylon of pylons) {
  oldRoute.pointAt(pylon.at, rail);
  // flat-ok: the stored post height is planCruiserPylons' own (rail y less ground y)
  // To the micron in plan: `recarve-cruiser-window.mts` placed some posts' `at` by a 1e-6 m search.
  if (Math.hypot(rail.x - pylon.x, rail.z - pylon.z) > 1e-5 || Math.abs(rail.y - pylon.ground - pylon.height) > 1e-6) {
    throw new Error(`raise-cruiser-station: seed ${seed}s pylon at ${pylon.at} m is not under the stored rail: plan off ${Math.hypot(rail.x - pylon.x, rail.z - pylon.z)} height off ${rail.y - pylon.ground - pylon.height}`);
  }
  const grew = newRoute.length - oldRoute.length;
  let best = pylon.at;
  let bestOff = Infinity;
  for (const exact of [pylon.at, pylon.at + grew]) {
    newRoute.pointAt(exact, rail);
    const off = Math.hypot(rail.x - pylon.x, rail.z - pylon.z);
    if (off < bestOff) {
      bestOff = off;
      best = exact;
    }
  }
  const passes = bestOff < 1e-9 ? [] : ([[pylon.at + grew / 2, Math.abs(grew) / 2 + 0.5, 1e-3], [null, 1e-3, 1e-6]] as const);
  for (const [around, reach, step] of passes) {
    const centre = around ?? best;
    for (let d = centre - reach; d <= centre + reach; d += step) {
      newRoute.pointAt(d, rail);
      const off = Math.hypot(rail.x - pylon.x, rail.z - pylon.z);
      if (off < bestOff) {
        bestOff = off;
        best = d;
      }
    }
  }
  if (bestOff > 1e-5) throw new Error(`raise-cruiser-station: seed ${seed}'s new rail never passes over the pylon at (${pylon.x}, ${pylon.z}) — ${bestOff} m`);
  newRoute.pointAt(best, rail);
  // flat-ok: re-measured exactly as planCruiserPylons stores it
  const height = rail.y - pylon.ground;
  if (Math.abs(height - pylon.height) > 1e-3) pylonsMoved += 1;
  pylon.at = ((best % newRoute.length) + newRoute.length) % newRoute.length;
  pylon.height = height;
}

const out = `${JSON.stringify(file)}\n`;
writeFileSync(path, out);
const result: Raised = { seed, sha: parkFileSha(out), moved, flat, pylonsMoved, before, after };
console.log(JSON.stringify(result));
process.exit(0);
