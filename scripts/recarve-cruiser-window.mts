/**
 * **One-off, run once (15 December 2026): re-carve the checked-in parks' Sky
 * Cruiser track through the castle, now that the castle is bent onto the
 * planet.**
 *
 * Each park file stores the cruiser's height profile (`features.cruiser.profile`)
 * as the solve left it, and the solve carved the stretch through the castle to
 * {@link WINDOW_TRACK_Y} over the castle's *rigid* deck. Bent, the deck curves
 * away with the ground and the side walls sit lower, so the stored track ran
 * 0.34 m off the window's carved height on every seed and `validate:parks`
 * rejected all sixteen. Re-solving would have moved every park (Jim: the
 * layouts must not change), so this redoes **only the carve**, with the solve's
 * own pieces: {@link castleCarveEase} for how far the carve reaches and how
 * hard it holds, {@link castleDeckClearanceAt} for the height it wants (which
 * now answers for the bent deck), and the same tail the solve finishes with
 * (curve length, station, built castle span, crest).
 *
 * The carve sets a control's height to `wanted + (h − wanted)·ease`, which is
 * `wanted·(1 − ease) + h·ease`, so moving `wanted` moves the stored height by
 * `Δwanted·(1 − ease)` whatever the hills were under it — the hills themselves
 * were drawn from a random stream this file does not keep. `Δwanted` needs the
 * height the *rigid* carve wanted, which no longer exists in the source, so
 * {@link rigidCarveAt} is that formula as it stood on main, here only to be
 * undone. It is proved rather than trusted: on the flat run through the masonry
 * the carve set the stored height outright, so there the stored height must
 * equal {@link rigidCarveAt} to the last bit, and the script refuses a park
 * where it does not.
 *
 * The carve's *reach* is kept exactly where the solve put it — measured with
 * {@link rigidInsideFootprint}, the footprint test the solve used — and only
 * the height it holds moves. Bent, that height is a constant clearance over the
 * round ground, so the shift is the planet's drop d²/2R off the castle's old
 * flat deck: a few centimetres mid-castle, 0.3–0.5 m at the window openings,
 * about 1.1 m at the ends of the flat run 20-odd metres out.
 *
 * What changes in a file, and nothing else:
 * - the y of the profile's control points under the carve (x and z never);
 * - the profile's tail, re-measured by the solve's own {@link stationOnCurve},
 *   {@link castleSpanOnCurve} and {@link crestOf} (the span now through the
 *   castle as drawn) — checked first against the stored tail on the untouched
 *   points, which it must reproduce exactly;
 * - each Sky Cruiser pylon's `at` and `height` (`built.pylons`): a post keeps
 *   its foot, and is re-measured to the rail over it, or a post under the
 *   carve would poke through the lowered track — checked first against the
 *   stored rail, which every stored post must meet exactly.
 *
 * Run once, by hand: `node --import ./scripts/ts-extension-resolver-register.mjs
 * scripts/recarve-cruiser-window.mts`. It rewrites every checked-in park and
 * restamps its manifest line's `file` sha; the placement digest (`layout`) is
 * unchanged because a claim has no height. Run a second time it refuses: the
 * flat run no longer matches the rigid carve.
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const here = fileURLToPath(import.meta.url);

/** What one seed's child process reports back, as one JSON line. */
interface Recarved {
  readonly seed: number;
  readonly sha: string;
  readonly controls: number;
  readonly moved: number;
  readonly flatShift: { readonly min: number; readonly max: number };
  readonly pylons: { readonly count: number; readonly moved: number; readonly largest: number };
  readonly before: { readonly length: number; readonly stationDistance: number; readonly castleSpan: unknown; readonly crestY: number };
  readonly after: { readonly length: number; readonly stationDistance: number; readonly castleSpan: unknown; readonly crestY: number };
}

const seedAsked = process.env['LGP_SEED'];
if (seedAsked === undefined) {
  const manifest = readParksManifest(root);
  if (!manifest) throw new Error('recarve-cruiser-window: there is no parks manifest');
  const results: Recarved[] = [];
  for (const seed of Object.keys(manifest.seeds).sort((a, b) => Number(a) - Number(b))) {
    const out = execFileSync(process.execPath, [...process.execArgv, here], {
      cwd: root,
      env: { ...process.env, LGP_SEED: seed },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const line = out.split('\n').find((l) => l.startsWith('{"seed"'));
    if (!line) throw new Error(`recarve-cruiser-window: seed ${seed} reported nothing`);
    const result = JSON.parse(line) as Recarved;
    results.push(result);
    const shift = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(3)}`;
    console.log(
      `seed ${seed}: ${result.moved} of ${result.controls} controls moved; flat run ${shift(result.flatShift.min)}..${shift(result.flatShift.max)} m; ` +
        `pylons ${result.pylons.moved} of ${result.pylons.count} re-heightened (largest ${result.pylons.largest.toFixed(3)} m); ` +
        `length ${result.before.length.toFixed(3)} -> ${result.after.length.toFixed(3)}, station ${result.before.stationDistance} -> ${result.after.stationDistance}, ` +
        `span ${JSON.stringify(result.before.castleSpan)} -> ${JSON.stringify(result.after.castleSpan)}, crest ${result.before.crestY.toFixed(3)} -> ${result.after.crestY.toFixed(3)}`,
    );
  }
  const seeds = { ...manifest.seeds };
  for (const result of results) {
    const line = seeds[String(result.seed)];
    if (!line) throw new Error(`recarve-cruiser-window: seed ${result.seed} has no manifest line`);
    seeds[String(result.seed)] = { ...line, file: result.sha };
  }
  writeParksManifest(root, { format: manifest.format, seeds });
  console.log(`recarve-cruiser-window: ${results.length} parks re-carved, manifest restamped`);
  process.exit(0);
}

const seed = Number(seedAsked);
const path = parkFilePath(root, seed);
const text = readFileSync(path, 'utf8');
const file = JSON.parse(text) as ParkFile;
if (`${JSON.stringify(file)}\n` !== text) {
  throw new Error(`recarve-cruiser-window: parks/${seed}.json does not round-trip through JSON byte for byte, so rewriting it would change more than the track`);
}
(globalThis as { __LGP_PARK_RESTART__?: number }).__LGP_PARK_RESTART__ = file.restart;
offerParkFile(file);

const { readCruiser } = await import('../src/world/prebuilt/parkFile.ts');
// Hydrate the park's plan from the file (nothing is searched): the castle's
// footprint and the station's stall are read off the hydrated layout.
(await import('../src/world/parkPlan.ts')).solveParkPlanNow();
const { placedEntry } = await import('../src/world/parkLayout.ts');
const { CRUISER_SEED } = await import('../src/world/coaster/planned.ts');
const { coasterCurve } = await import('../src/world/coaster/route.ts');
const { castleCarveEase, castleSpanOnCurve, crestOf, spanInsideCastle, stationOnCurve } = await import('../procgen/world/coaster/route.ts');
const { WINDOW_TRACK_Y, castleDeckClearanceAt, insideCastleFootprint } = await import('../src/world/building/cruiserWindow.ts');
const { BUILDING_BASE_Y, CASTLE_FRAME } = await import('../src/world/building/layout.ts');
const { CASTLE_OUTER_X, CASTLE_OUTER_Z } = await import('../src/world/building/cruiserWindow.ts');
const { terrainHeight, upAt } = await import('../src/world/terrain.ts');

/** main's `castleDeckClearanceAt` before the castle was bent — the carve the stored profiles were made with. */
function rigidCarveAt(localY: number, x: number, z: number): number {
  const up = CASTLE_FRAME.up(new Vector3());
  const origin = CASTLE_FRAME.at.toWorld(new Vector3());
  const ground = new Vector3(x, terrainHeight(x, z), z);
  const groundUp = upAt(ground.x, ground.y, ground.z, new Vector3());
  const groundLocal = new Vector3().subVectors(ground, origin).dot(up);
  return (localY - groundLocal) / groundUp.dot(up);
}

/**
 * main's `insideCastleFootprint` before the castle was bent: the footprint the
 * stored carve's reach and the stored `castleSpan` were measured against. The
 * reach of the carve is kept exactly where the solve put it (only the height it
 * holds changes); the new `castleSpan` is measured against the castle as drawn.
 */
function rigidInsideFootprint(x: number, z: number, pad: number): boolean {
  const local = CASTLE_FRAME.toLocal(new Vector3(x, BUILDING_BASE_Y, z), new Vector3());
  return Math.abs(local.x) <= CASTLE_OUTER_X + pad && Math.abs(local.z) <= CASTLE_OUTER_Z + pad;
}

const profile = file.features.cruiser.profile as { points: number[]; length: number; stationDistance: number; castleSpan: { from: number; to: number } | null; crestY: number };
const before = { length: profile.length, stationDistance: profile.stationDistance, castleSpan: profile.castleSpan, crestY: profile.crestY };
const oldRoute = readCruiser(file.features.cruiser).route;
const plan = oldRoute.plan;
const planSpan = spanInsideCastle((d, into) => plan.pointAt(d, into), plan.length, rigidInsideFootprint);
if (!planSpan) throw new Error(`recarve-cruiser-window: seed ${seed}'s cruiser never enters the castle`);

const points = profile.points;
const controls = points.length / 3;

/** The tail the solve finishes a profile with: everything in it the curve decides. */
function tailOf(
  inside: (x: number, z: number, pad: number) => boolean,
): { length: number; stationDistance: number; castleSpan: { from: number; to: number } | null; crestY: number } {
  const curvePoints: Vector3[] = [];
  for (let i = 0; i < controls; i += 1) curvePoints.push(new Vector3(points[3 * i]!, points[3 * i + 1]!, points[3 * i + 2]!));
  const curve = coasterCurve(curvePoints);
  const length = curve.getLength();
  return {
    length,
    stationDistance: stationOnCurve(curve, length, placedEntry(CRUISER_SEED.stationStallId)),
    castleSpan: castleSpanOnCurve(curve, length, inside),
    crestY: crestOf(curve, length),
  };
}

// The control on the tail: run on the stored points untouched, it must give
// back exactly what the solve stored, or it is not the solve's tail.
if (JSON.stringify(tailOf(rigidInsideFootprint)) !== JSON.stringify(before)) {
  throw new Error(`recarve-cruiser-window: seed ${seed}'s stored profile tail ${JSON.stringify(before)} is not what the tail makes of its own points, ${JSON.stringify(tailOf(rigidInsideFootprint))}`);
}
const spot = { x: 0, z: 0 };
let moved = 0;
let flatMin = Infinity;
let flatMax = -Infinity;
for (let i = 0; i < controls; i += 1) {
  const s = (i / controls) * plan.length;
  plan.pointAt(s, spot);
  const x = points[3 * i]!;
  const z = points[3 * i + 2]!;
  if (Math.abs(spot.x - x) > 1e-9 || Math.abs(spot.z - z) > 1e-9) {
    throw new Error(`recarve-cruiser-window: seed ${seed} control ${i} is at (${x}, ${z}), not on its plan at (${spot.x}, ${spot.z}) — the controls are not the solve's`);
  }
  const ease = castleCarveEase(planSpan, s, plan.length);
  if (ease === null) continue;
  const height = points[3 * i + 1]! - terrainHeight(x, z);
  const rigid = rigidCarveAt(WINDOW_TRACK_Y, x, z);
  if (ease === 0 && Math.abs(height - rigid) > 1e-9) {
    throw new Error(`recarve-cruiser-window: seed ${seed} control ${i} on the flat run is ${height} m up, not the rigid carve's ${rigid} m — already re-carved, or not carved by this formula`);
  }
  const shift = (castleDeckClearanceAt(WINDOW_TRACK_Y, x, z) - rigid) * (1 - ease);
  points[3 * i + 1] = points[3 * i + 1]! + shift;
  if (ease === 0) {
    flatMin = Math.min(flatMin, shift);
    flatMax = Math.max(flatMax, shift);
  }
  if (shift !== 0) moved += 1;
}

const after = tailOf(insideCastleFootprint);
profile.length = after.length;
profile.stationDistance = after.stationDistance;
profile.castleSpan = after.castleSpan;
profile.crestY = after.crestY;

// The pylons carry the rail's height above their foot (`built.pylons`), so a
// post under the re-carved stretch must follow the rail down or it would poke
// through it. Each post keeps its foot (x, z, ground); only how far along the
// new curve the rail passes over it (`at`) and how tall it is to get there
// (`height`) are re-measured, exactly as `planCruiserPylons` measures a post:
// the rail's y over the ground at the point it stands under.
const newRoute = readCruiser(file.features.cruiser).route;
const pylons = (file.features.built as unknown as { pylons: { x: number; z: number; ground: number; height: number; at: number }[] }).pylons;
const rail = new Vector3();
let pylonsMoved = 0;
let pylonShift = 0;
for (const pylon of pylons) {
  // The control: on the old curve the stored post is exactly where the solve put it.
  oldRoute.pointAt(pylon.at, rail);
  // flat-ok: the stored post height is planCruiserPylons' own (`postUnder`: rail y less ground y); matching it to the micron is the control
  if (Math.hypot(rail.x - pylon.x, rail.z - pylon.z) > 1e-9 || Math.abs(rail.y - pylon.ground - pylon.height) > 1e-9) {
    throw new Error(`recarve-cruiser-window: seed ${seed}'s pylon at ${pylon.at} m is not under the stored rail — not measured the way this script measures it`);
  }
  // Where the new curve passes over the same foot, to the millimetre and then the micron.
  // The new curve is the old one with one stretch moved, so a post is at its
  // old distance if it comes before that stretch and shifted by the change in
  // length if after: the coarse pass covers both, half a metre beyond.
  const grew = newRoute.length - oldRoute.length;
  let best = pylon.at;
  let bestOff = Infinity;
  // Most posts stand where the curve did not move: exactly at their old
  // distance, or exactly that plus the change in length. Taken as they are.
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
  if (bestOff > 1e-5) throw new Error(`recarve-cruiser-window: seed ${seed}'s new rail never passes within 0.01 mm of the pylon at (${pylon.x}, ${pylon.z}) — ${bestOff} m`);
  newRoute.pointAt(best, rail);
  // flat-ok: re-measured exactly as planCruiserPylons stores it (`postUnder`), so the re-carved park reads back like a solved one
  const height = rail.y - pylon.ground;
  if (Math.abs(height - pylon.height) > 1e-3) pylonsMoved += 1;
  pylonShift = Math.max(pylonShift, Math.abs(height - pylon.height));
  pylon.at = ((best % newRoute.length) + newRoute.length) % newRoute.length;
  pylon.height = height;
}

const out = `${JSON.stringify(file)}\n`;
writeFileSync(path, out);
const result: Recarved = {
  seed,
  sha: parkFileSha(out),
  controls,
  moved,
  flatShift: { min: flatMin, max: flatMax },
  pylons: { count: pylons.length, moved: pylonsMoved, largest: pylonShift },
  before,
  after,
};
console.log(JSON.stringify(result));
process.exit(0);
