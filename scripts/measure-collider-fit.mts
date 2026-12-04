/**
 * **Does every collider and walk surface sit where its mesh is drawn — tilt
 * included?** Issue #832's instrument. One park per run (`LGP_SEED`), every
 * solid in its `CollisionWorld` and every platform in its `WalkSurfaces`,
 * each held against the drawn scene by rays — never against an assumed lean,
 * because some things are drawn plumb on purpose (the bridge plinths, PR #820).
 *
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-collider-fit.mts
 *
 * Per solid:
 *
 * - **Top**: over a grid inside its footprint, its top (`solidTopAt`) against
 *   the nearest up-facing drawn face in that column within ±{@link WINDOW}.
 *   Signed `drawn − collider`: positive she sinks into it, negative she stands
 *   on air over it. A plane fitted to that error gives the top's **tilt
 *   mismatch**, in degrees.
 * - **Sides**: round its perimeter, at her heights above the ground beside it
 *   ({@link LEVELS}), a horizontal ray from {@link REACH} outside the face
 *   inward; where it meets a drawn side is `drawn offset`, positive outside
 *   the collider's face (she walks into the mesh), negative inside it (she
 *   stops short of it on air). How that offset changes with height at one
 *   perimeter point is the **lean mismatch** between the drawn side and the
 *   collider's plumb wall, in degrees — measured, so a plumb-drawn plinth
 *   reads 0 and a leaned bench reads its lean.
 *
 * Per walk surface (station platforms, carriage floors, bridge decks, interior
 * plates) and per garden ramp point: the surface height she is given against
 * the nearest up-facing drawn face, the same way as a top.
 *
 * Writes one JSON document to `$OUT` (or stdout); `measure-collider-fit-report.mts`
 * ranks many seeds' documents worst-first. `MUTATE=shift|lift|tilt` moves
 * every solid's measured collider (0.10 m east, 0.03 m up, or its top tipped
 * 5°) — the control that the instrument sees what it claims to.
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { Box3, type Object3D } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { buildTriangleSoup, type ColumnHit } from './lib/triangleSoup.mts';
import { solidBaseAt, solidTopAt } from '../src/world/Collision.ts';
import { terrainHeight, upAt } from '../src/world/terrain.ts';
import { spaceAt, SPACE_GARDEN } from '../src/world/spaces.ts';
import { CAR_FLOOR_Y } from '../src/world/train/trainDimensions.ts';
import type { MovingPlatform } from '../src/world/building/surfaces.ts';

/** How far either side of a collider's top a drawn face still counts as its top. */
const WINDOW = 1.5;
/** How far outside a collider's face a side ray starts (and how far inside it reaches). */
const REACH = 0.75;
/** Her heights above the ground, metres: ankle, knee, chest, head. */
const LEVELS = [0.1, 0.5, 1.0, 1.6] as const;
/** Inset from the footprint's edge for top samples, so a bevel is not read as a step. */
const INSET = 0.08;
const MUTATE = process.env['MUTATE'] ?? '';

const park = buildHeadlessPark();
const world = park.world;
const spaceRoots: Object3D[] = [world.building.interiorRoot, world.hotel.hotelRoot, world.library.roomRoot, world.reptileHouse.hallRoot];
const t0 = performance.now();
const soup = buildTriangleSoup(park.scene, spaceRoots);
const soupMs = performance.now() - t0;
const sample = park.sample;

interface SolidRecord {
  shape: 'circle' | 'capsule' | 'box';
  kind: string;
  owner: string;
  moving: boolean;
  banded: boolean;
  x: number;
  z: number;
  space: string;
  /** The planet's lean at its centre, degrees from world Y (0 indoors). */
  tilt: number;
  top: null | { n: number; miss: number; worst: number; mean: number; tiltDeg: number; mesh: string };
  side: null | { n: number; miss: number; worstOut: number; worstIn: number; medianLean: number; worstLean: number; meshes: string[] };
}

interface Shape {
  shape: 'circle' | 'capsule' | 'box';
  heights: Parameters<typeof solidTopAt>[0] & { moving: boolean; closure: boolean; baseHeight: number; topHeight: number; topIsAbsolute: boolean; kind: string; owner: string };
  centre: [number, number];
  /** Points inside the footprint, inset. */
  inside(): [number, number][];
  /** Perimeter points with outward unit normals. */
  perimeter(): [number, number, number, number][];
}

const collision = world.collision as unknown as {
  circles: { x: number; z: number; radius: number }[];
  walls: { x1: number; z1: number; x2: number; z2: number; halfThickness: number }[];
  boxes: { cx: number; cz: number; halfX: number; halfZ: number; cos: number; sin: number; rounding: number }[];
};

const shapes: Shape[] = [];
for (const circle of collision.circles) {
  const r = circle.radius;
  shapes.push({
    shape: 'circle',
    heights: circle as unknown as Shape['heights'],
    centre: [circle.x, circle.z],
    inside() {
      const out: [number, number][] = [[circle.x, circle.z]];
      const rr = r - INSET;
      if (rr > 0.05) for (const f of [0.5, 1]) for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        out.push([circle.x + Math.cos(a) * rr * f, circle.z + Math.sin(a) * rr * f]);
      }
      return out;
    },
    perimeter() {
      const count = Math.max(12, Math.min(96, Math.ceil((2 * Math.PI * r) / 0.4)));
      const out: [number, number, number, number][] = [];
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2;
        out.push([circle.x + Math.cos(a) * r, circle.z + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
      }
      return out;
    },
  });
}
for (const wall of collision.walls) {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const length = Math.hypot(dx, dz);
  const ux = length > 1e-6 ? dx / length : 1;
  const uz = length > 1e-6 ? dz / length : 0;
  const mx = -uz;
  const mz = ux;
  const ht = wall.halfThickness;
  shapes.push({
    shape: 'capsule',
    heights: wall as unknown as Shape['heights'],
    centre: [(wall.x1 + wall.x2) / 2, (wall.z1 + wall.z2) / 2],
    inside() {
      const steps = Math.max(1, Math.min(40, Math.ceil(length / 0.5)));
      const lateral = ht - INSET > 0.05 ? [-(ht - INSET), 0, ht - INSET] : [0];
      const out: [number, number][] = [];
      for (let i = 0; i <= steps; i += 1) {
        const s = (i / steps) * length;
        for (const l of lateral) out.push([wall.x1 + ux * s + mx * l, wall.z1 + uz * s + mz * l]);
      }
      return out;
    },
    perimeter() {
      const steps = Math.max(1, Math.min(120, Math.ceil(length / 0.4)));
      const out: [number, number, number, number][] = [];
      for (let i = 0; i <= steps; i += 1) {
        const s = (i / steps) * length;
        for (const side of [1, -1]) out.push([wall.x1 + ux * s + mx * ht * side, wall.z1 + uz * s + mz * ht * side, mx * side, mz * side]);
      }
      for (const [ex, ez, sign] of [[wall.x1, wall.z1, -1], [wall.x2, wall.z2, 1]] as const) {
        for (const a of [-60, -30, 0, 30, 60]) {
          const r = (a * Math.PI) / 180;
          const nx = (ux * Math.cos(r) - mx * Math.sin(r)) * sign;
          const nz = (uz * Math.cos(r) - mz * Math.sin(r)) * sign;
          out.push([ex + nx * ht, ez + nz * ht, nx, nz]);
        }
      }
      return out;
    },
  });
}
for (const box of collision.boxes) {
  const toWorld = (lx: number, lz: number): [number, number] => [box.cx + lx * box.cos - lz * box.sin, box.cz + lx * box.sin + lz * box.cos];
  const dirWorld = (lx: number, lz: number): [number, number] => [lx * box.cos - lz * box.sin, lx * box.sin + lz * box.cos];
  const ex = box.halfX + box.rounding;
  const ez = box.halfZ + box.rounding;
  shapes.push({
    shape: 'box',
    heights: box as unknown as Shape['heights'],
    centre: [box.cx, box.cz],
    inside() {
      const out: [number, number][] = [];
      const ix = Math.max(0, ex - INSET);
      const iz = Math.max(0, ez - INSET);
      const nx = Math.max(1, Math.min(10, Math.ceil((2 * ix) / 0.5)));
      const nz = Math.max(1, Math.min(10, Math.ceil((2 * iz) / 0.5)));
      for (let i = 0; i <= nx; i += 1) for (let j = 0; j <= nz; j += 1) out.push(toWorld(-ix + (2 * ix * i) / nx, -iz + (2 * iz * j) / nz));
      return out;
    },
    perimeter() {
      const out: [number, number, number, number][] = [];
      const faces: [number, number, number, number, number][] = [
        // local normal x, z; the face's along-half; which local axis runs along it
        [1, 0, box.halfZ, 0, 1],
        [-1, 0, box.halfZ, 0, 1],
        [0, 1, box.halfX, 1, 0],
        [0, -1, box.halfX, 1, 0],
      ];
      for (const [nx, nz, half, ax, az] of faces) {
        const steps = Math.max(2, Math.min(60, Math.ceil((2 * half) / 0.4)));
        for (let i = 0; i <= steps; i += 1) {
          const s = -half + (2 * half * i) / steps;
          const lx = nx * ex + ax * s;
          const lz = nz * ez + az * s;
          const [px, pz] = toWorld(lx, lz);
          const [wx, wz] = dirWorld(nx, nz);
          out.push([px, pz, wx, wz]);
        }
      }
      return out;
    },
  });
}

/** The world `y` of a solid's top over `(x, z)`, after any MUTATE. */
const topOf = (h: Shape['heights'], cx: number, cz: number, x: number, z: number): number => {
  let y = solidTopAt(h, x, z);
  if (MUTATE === 'lift') y += 0.03;
  if (MUTATE === 'tilt') y += Math.tan((5 * Math.PI) / 180) * (x - cx);
  return y;
};
const SHIFT = MUTATE === 'shift' ? 0.1 : 0;

/** The nearest up-facing drawn face to `y` in the column, within the window. */
const nearestTop = (x: number, z: number, y: number): ColumnHit | null => {
  let best: ColumnHit | null = null;
  for (const hit of soup.column(x, z, y - WINDOW, y + WINDOW)) {
    if (hit.ny < 0.5) continue;
    if (!best || Math.abs(hit.y - y) < Math.abs(best.y - y)) best = hit;
  }
  return best;
};

/** Least-squares plane of `e` over `(x, z)`; its slope in degrees. */
const planeSlope = (points: readonly [number, number, number][]): number => {
  if (points.length < 3) return 0;
  let sx = 0, sz = 0, se = 0;
  for (const [x, z, e] of points) { sx += x; sz += z; se += e; }
  const n = points.length;
  const mx = sx / n, mz = sz / n, me = se / n;
  let xx = 0, xz = 0, zz = 0, xe = 0, ze = 0;
  for (const [x, z, e] of points) {
    const dx = x - mx, dz = z - mz, de = e - me;
    xx += dx * dx; xz += dx * dz; zz += dz * dz; xe += dx * de; ze += dz * de;
  }
  // A small ridge keeps a one-dimensional sample (a thin wall's axis) solvable.
  const ridge = 1e-6 * (xx + zz + 1e-9);
  const a = xx + ridge, d = zz + ridge;
  const det = a * d - xz * xz;
  if (Math.abs(det) < 1e-12) return 0;
  const gx = (d * xe - xz * ze) / det;
  const gz = (a * ze - xz * xe) / det;
  return (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
};

const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((p, q) => p - q);
  return sorted[Math.floor(sorted.length / 2)]!;
};

const tiltAt = (x: number, y: number, z: number): number => {
  if (spaceAt(x, z) !== SPACE_GARDEN) return 0;
  const up = upAt(x, y, z);
  return (Math.acos(Math.min(1, up.y)) * 180) / Math.PI;
};

const records: SolidRecord[] = [];
const t1 = performance.now();
for (const shape of shapes) {
  const h = shape.heights;
  if (h.closure) continue;
  const [cx, cz] = shape.centre;
  const space = spaceAt(cx, cz);
  const topAtCentre = solidTopAt(h, cx, cz);
  const record: SolidRecord = {
    shape: shape.shape,
    kind: h.kind,
    owner: h.owner,
    moving: h.moving,
    banded: Number.isFinite(h.baseHeight),
    x: cx,
    z: cz,
    space,
    tilt: tiltAt(cx, Number.isFinite(topAtCentre) ? topAtCentre : terrainHeight(cx, cz), cz),
    top: null,
    side: null,
  };

  // --- the top ---------------------------------------------------------------
  if (h.topIsAbsolute && Number.isFinite(topAtCentre)) {
    const errors: [number, number, number][] = [];
    let miss = 0;
    const meshCount = new Map<number, number>();
    for (const [x, z] of shape.inside()) {
      const y = topOf(h, cx, cz, x, z);
      if (!Number.isFinite(y)) continue;
      const hit = nearestTop(x - SHIFT, z, y);
      if (!hit) { miss += 1; continue; }
      errors.push([x, z, hit.y - y]);
      meshCount.set(hit.mesh, (meshCount.get(hit.mesh) ?? 0) + 1);
    }
    let worst = 0;
    let sum = 0;
    for (const [, , e] of errors) { if (Math.abs(e) > Math.abs(worst)) worst = e; sum += e; }
    const mesh = [...meshCount].sort((p, q) => q[1] - p[1])[0];
    record.top = {
      n: errors.length,
      miss,
      worst,
      mean: errors.length ? sum / errors.length : 0,
      tiltDeg: planeSlope(errors),
      mesh: mesh ? soup.names[mesh[0]]! : '',
    };
  }

  // --- the sides -------------------------------------------------------------
  const offsets: number[] = [];
  const leans: number[] = [];
  let sideMiss = 0;
  let sideN = 0;
  const sideMeshes = new Map<number, number>();
  const yRef = Number.isFinite(h.baseHeight) ? h.baseHeight : Number.isFinite(topAtCentre) ? topAtCentre - 0.05 : terrainHeight(cx, cz) + 1;
  for (const [px, pz, nx, nz] of shape.perimeter()) {
    const ox = px + nx * 0.3;
    const oz = pz + nz * 0.3;
    const ground = sample(ox, oz, yRef);
    const base = solidBaseAt(h, px, pz);
    const top = h.topIsAbsolute ? topOf(h, cx, cz, px, pz) : ground + h.topHeight;
    const atLevel: [number, number][] = [];
    for (const level of LEVELS) {
      const y = ground + level;
      if (y <= base + 0.02 || y >= top - 0.02) continue;
      sideN += 1;
      const sx = px + nx * REACH - SHIFT;
      const hit = soup.segment(sx, y, pz + nz * REACH, -nx, -nz, 2 * REACH, 0.7);
      if (!hit) { sideMiss += 1; continue; }
      const offset = REACH - hit.t;
      offsets.push(offset);
      atLevel.push([level, offset]);
      sideMeshes.set(hit.mesh, (sideMeshes.get(hit.mesh) ?? 0) + 1);
    }
    if (atLevel.length >= 2) {
      const [l0, o0] = atLevel[0]!;
      const [l1, o1] = atLevel[atLevel.length - 1]!;
      leans.push((Math.atan(Math.abs((o1 - o0) / (l1 - l0))) * 180) / Math.PI);
    }
  }
  if (sideN) {
    record.side = {
      n: sideN,
      miss: sideMiss,
      worstOut: offsets.length ? Math.max(0, ...offsets) : 0,
      worstIn: offsets.length ? Math.max(0, ...offsets.map((o) => -o)) : 0,
      medianLean: median(leans),
      worstLean: leans.length ? Math.max(...leans) : 0,
      meshes: [...sideMeshes].sort((p, q) => q[1] - p[1]).slice(0, 2).map(([m]) => soup.names[m]!),
    };
  }
  records.push(record);
}
const solidsMs = performance.now() - t1;

// --- walk surfaces -------------------------------------------------------------
interface SurfaceRecord {
  label: string;
  space: string;
  x: number;
  z: number;
  tilt: number;
  n: number;
  miss: number;
  worst: number;
  mean: number;
  tiltDeg: number;
  mesh: string;
}
const surfaceRecords: SurfaceRecord[] = [];
const surfaces = world.building.surfaces as unknown as { platforms: MovingPlatform[] };
const train = world.train as unknown as {
  stations: { standX: number; standZ: number; surfaceY: number }[];
  carriages: { root: Object3D }[];
  bridgePlatforms: readonly MovingPlatform[];
};
const regions: [number, number, number, number][] = [[-170, 170, -170, 170]];
for (const root of spaceRoots) {
  const box = new Box3().setFromObject(root);
  if (Number.isFinite(box.min.x)) regions.push([box.min.x - 2, box.max.x + 2, box.min.z - 2, box.max.z + 2]);
}
const labelOf = (platform: MovingPlatform): string => {
  if (train.bridgePlatforms.includes(platform)) return 'bridge deck';
  for (const station of train.stations) {
    if (Math.abs(platform.surfaceY - station.surfaceY) < 1e-9 && platform.covers(station.standX, station.standZ)) return 'station platform';
  }
  for (const carriage of train.carriages) {
    const p = carriage.root.position;
    if (platform.covers(p.x, p.z) && Math.abs(platform.surfaceY - (p.y + CAR_FLOOR_Y)) < 1e-6) return 'carriage floor';
  }
  return `${(platform as object).constructor?.name ?? 'platform'}`;
};
const STEP = 0.4;
const t2 = performance.now();
const covered = new Set<string>();
for (const platform of surfaces.platforms) {
  const label = labelOf(platform);
  const points: [number, number][] = [];
  // The train's platforms are all out in the park; everything else is
  // searched for inside the buildings first, and in the park only if absent.
  const outdoor = label === 'bridge deck' || label === 'station platform' || label === 'carriage floor';
  for (const where of outdoor ? [regions.slice(0, 1)] : [regions.slice(1), regions.slice(0, 1)]) {
    for (const [x0, x1, z0, z1] of where) {
      for (let x = x0; x <= x1; x += STEP) for (let z = z0; z <= z1; z += STEP) if (platform.covers(x, z)) points.push([x, z]);
    }
    if (points.length) break;
  }
  if (!points.length) continue;
  const stride = Math.max(1, Math.floor(points.length / 600));
  const errors: [number, number, number][] = [];
  let miss = 0;
  const meshCount = new Map<number, number>();
  for (let i = 0; i < points.length; i += stride) {
    const [x, z] = points[i]!;
    covered.add(`${x.toFixed(1)},${z.toFixed(1)}`);
    let y = platform.surfaceYAt ? platform.surfaceYAt(x, z) : platform.surfaceY;
    if (MUTATE === 'lift') y += 0.03;
    const hit = nearestTop(x - SHIFT, z, y);
    if (!hit) { miss += 1; continue; }
    errors.push([x, z, hit.y - y]);
    meshCount.set(hit.mesh, (meshCount.get(hit.mesh) ?? 0) + 1);
  }
  let worst = 0;
  let sum = 0;
  for (const [, , e] of errors) { if (Math.abs(e) > Math.abs(worst)) worst = e; sum += e; }
  const [mx, mz] = points[Math.floor(points.length / 2)]!;
  const mesh = [...meshCount].sort((p, q) => q[1] - p[1])[0];
  surfaceRecords.push({
    label,
    space: spaceAt(mx, mz),
    x: mx,
    z: mz,
    tilt: tiltAt(mx, platform.surfaceY, mz),
    n: errors.length,
    miss,
    worst,
    mean: errors.length ? sum / errors.length : 0,
    tiltDeg: planeSlope(errors),
    mesh: mesh ? soup.names[mesh[0]]! : '',
  });
}
// Garden ramps (the castle's front steps): wherever the sampler answers above
// the terrain and no platform covers the point.
{
  const errors: [number, number, number][] = [];
  let miss = 0;
  const meshCount = new Map<number, number>();
  for (let x = -170; x <= 170; x += STEP) {
    for (let z = -170; z <= 170; z += STEP) {
      if (spaceAt(x, z) !== SPACE_GARDEN) continue;
      const ground = terrainHeight(x, z);
      const y = sample(x, z, ground + 3);
      if (y <= ground + 0.03) continue;
      if (surfaces.platforms.some((p) => p.covers(x, z))) continue;
      const hit = nearestTop(x - SHIFT, z, y);
      if (!hit) { miss += 1; continue; }
      errors.push([x, z, hit.y - y]);
      meshCount.set(hit.mesh, (meshCount.get(hit.mesh) ?? 0) + 1);
    }
  }
  if (errors.length || miss) {
    let worst = 0;
    let sum = 0;
    for (const [, , e] of errors) { if (Math.abs(e) > Math.abs(worst)) worst = e; sum += e; }
    const at = errors[0] ?? [0, 0, 0];
    const mesh = [...meshCount].sort((p, q) => q[1] - p[1])[0];
    surfaceRecords.push({ label: 'garden ramp', space: SPACE_GARDEN, x: at[0], z: at[1], tilt: tiltAt(at[0], 0, at[1]), n: errors.length, miss, worst, mean: errors.length ? sum / errors.length : 0, tiltDeg: 0, mesh: mesh ? soup.names[mesh[0]]! : '' });
  }
}
const surfacesMs = performance.now() - t2;

const document = {
  seed: Number(process.env['LGP_SEED'] ?? 'NaN'),
  mutate: MUTATE,
  triangles: soup.triangles,
  ms: { build: Math.round(park.buildMs), soup: Math.round(soupMs), solids: Math.round(solidsMs), surfaces: Math.round(surfacesMs) },
  solids: records,
  surfaces: surfaceRecords,
};
const out = process.env['OUT'];
if (out) writeFileSync(out, JSON.stringify(document));
else process.stdout.write(JSON.stringify(document));
process.stderr.write(`seed ${document.seed}${MUTATE ? ` MUTATE=${MUTATE}` : ''}: ${soup.triangles} triangles, ${records.length} solids, ${surfaceRecords.length} walk surfaces; ms ${JSON.stringify(document.ms)}\n`);
process.exit(0);
