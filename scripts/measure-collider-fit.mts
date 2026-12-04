/**
 * **Does every collider and walk surface sit where its mesh is drawn — tilt
 * included?** Issue #832's instrument. One park per run (`LGP_SEED`): every
 * solid in its `CollisionWorld` and every platform in its `WalkSurfaces`, each
 * held against the drawn scene by rays — **never against an assumed lean**,
 * because some things are drawn plumb on purpose (the bridge plinths, PR #820).
 *
 * LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-collider-fit.mts
 *
 * ### Tops (a solid's, a platform's)
 *
 * Its own drawn top is found where a leaned top and a level one still agree —
 * the up-facing face nearest the given top, within {@link ANCHOR}, at the
 * point of the footprint nearest its middle that has one — and taken as a
 * **plane**: that face's point and normal. Then:
 *
 * - `lean`: the angle between the drawn top's normal and the given surface's
 *   own (a collider's top is a sphere about the planet's centre, so its normal
 *   is the local up; a platform's `surfaceY` is level in world `y`). This is
 *   the rotation mismatch itself, read off one face.
 * - `worst`: over the footprint, wherever that same plane is drawn (a face
 *   within {@link PLANE_TOL} of it and within {@link PLANE_ANGLE} of its
 *   normal), drawn minus given height. Positive she sinks into it, negative
 *   she stands on air over it. Points where the plane is not drawn are
 *   `beyond` — the footprint overhangs the drawn top, a different question.
 * - No face within {@link ANCHOR} anywhere near the middle: `anchored` false,
 *   and `centre` is the nearest drawn top within {@link WINDOW} there.
 *
 * ### Sides (a solid's) — at her feet
 *
 * The engine asks every side question at her **feet**: is that point inside a
 * footprint, which is the same plan shape at every height. So a footprint is
 * right at a height her feet are at only if the drawn cross-section at that
 * world height is the same shape in the same place. Each probe is a
 * world-horizontal ray across the face at a height her feet can be beside it
 * ({@link LEVELS}: walking, and up through a jump; plus just under a low top,
 * the section she lands on), from {@link REACH} outside inward, against the
 * solid's own meshes (its top's, and any met by {@link OWN_SHARE} of a first
 * pass's rays — so a bench beside a wall is not read as the wall sticking
 * out). Where it meets a drawn side is its `offset`: positive outside the
 * collider's face (her feet go into the mesh), negative inside (she stops
 * short). A ray that starts inside the drawn thing looks outward for the side
 * it leaves by.
 *
 * - `shift`, `grow`: `offset = grow + shift · n̂` fitted round the perimeter at
 *   her ankle — the drawn cross-section's displacement from the footprint and
 *   its uniform oversize.
 * - `spread`: how far the drawn side moves between the lowest and highest of
 *   her feet's heights probed at one point — what a footprint that is the
 *   same at every height cannot follow, wherever it is put.
 * - `worldLean`: a drawn side leaned by θ toward plan direction L has normal
 *   `y = −sin θ (n̂ · L)` on a face of plan normal n̂, while a taper tips every
 *   face the same way; `ny = a + b · n̂` fitted over the faces hit gives
 *   `|b| = sin θ`, its direction (`worldToPlanet`, the cosine with the
 *   planet's outward lean) and the taper `a`. ≈ the tilt for a thing stood on
 *   the sphere, ≈ 0 for one drawn plumb.
 * - `lean`, `toPlanet`, `taper`: the same fit against **her** up (she is drawn
 *   stood on the sphere at her feet, `faceOnGround`): ≈ 0 for a thing that
 *   leans with her, so her body and it stay parallel as she walks up to it.
 * - `relLean`: `worldLean` against the collider's own lean — the same fit with
 *   every face's normal taken back through the collider's shear
 *   (`CollisionWorld.addDrawn`, `SolidHeights.shearX`). A collider that leans
 *   as it is drawn reads ≈ 0; one registered plumb reads its `worldLean`.
 *
 * **A collider that leans is probed where it is at each height**: every probe
 * starts from its section at that height (the footprint moved by its shear),
 * so `offset`, `shift`, `grow` and `spread` are against the section her feet
 * meet there, and a top's points are its section at its own height.
 *
 * ### Output
 *
 * One JSON document to `$OUT` (or stdout); `measure-collider-fit-report.mts`
 * ranks many seeds' worst-first. `MUTATE=shift|lift|tilt` moves every measured
 * collider and surface 0.10 m east, 0.03 m up, or tips its top 5° — the
 * control that the instrument sees what it claims to. `MUTATE=shift-one` moves
 * one solid only, seed 5's first crate, 0.15 m east: the control that one
 * mismatched solid among hundreds of its kind is seen (#834 review).
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { Box3, type Object3D } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { buildTriangleSoup, type ColumnHit } from './lib/triangleSoup.mts';
import { softTopped } from './lib/drawnTops.mts';
import { sectionShiftX, sectionShiftZ, solidBaseAt, solidTopAt } from '../src/world/Collision.ts';
import { terrainHeight, upAt } from '../src/world/terrain.ts';
import { spaceAt, SPACE_GARDEN } from '../src/world/spaces.ts';
import { CAR_FLOOR_Y } from '../src/world/train/trainDimensions.ts';
import type { MovingPlatform } from '../src/world/building/surfaces.ts';

/** How far either side of a given top a drawn face is looked for when nothing is near. */
const WINDOW = 1.5;
/** How close a drawn top must be to the given one, near the middle, to be its own. */
const ANCHOR = 0.3;
/** The middle: this fraction of the footprint's extent, nearest its centre, is searched for the anchor. */
const CORE = 0.35;
/** A face within this of the anchor's plane, in height… */
const PLANE_TOL = 0.06;
/** …and within this many degrees of its normal, is the same drawn top. */
const PLANE_ANGLE = 4;
/** How far outside a collider's face a side ray starts (and how far inside it reaches). */
const REACH = 0.75;
/**
 * Where her feet can be beside a solid, metres above the ground: walking
 * (her ankle), and up through a jump to its apex (`JUMP_APEX_HEIGHT`, 1.28 m) —
 * the engine asks every side question at her feet.
 */
const LEVELS = [0.1, 0.5, 0.9, 1.25] as const;
/** A top this close above the ground is also probed just under its edge: the section she lands on. */
const LANDING_REACH = 1.35;
/** Inset from the footprint's edge for top samples, so a bevel is not read as a step. */
const INSET = 0.08;
/** A mesh met by at least this share of a solid's side rays is one of its own. */
const OWN_SHARE = 0.15;
/** Steepest face a side ray counts: |normal y| below this is a side. */
const SIDE_MAX_NY = 0.7;
/** How far outside its collider a drawn side is looked for, from the face outward. */
const PROTRUDE = 2;
/** Fewest side hits a lean is fitted from. */
const LEAN_MIN_HITS = 8;
/** Least variance of the hit faces' plan normals (largest direction) for a fit to separate lean from taper. */
const LEAN_MIN_SPREAD = 0.1;
/** Largest `sin` of a lean a fit may report: past this it has fitted noise, not a prism. */
const LEAN_MAX_SIN = Math.sin((50 * Math.PI) / 180);
const MUTATE = process.env['MUTATE'] ?? '';
/** How far east the measure reads the drawing against a collider: `MUTATE=shift`'s, or `shift-one`'s on its one solid. */
let SHIFT = MUTATE === 'shift' ? 0.1 : 0;
/** `MUTATE=shift-one`: the kind and park whose first solid alone is moved, and how far. */
const SHIFT_ONE = { kind: 'crate', seed: 5, by: 0.15 } as const;
let shiftedOne = false;
const LIFT = MUTATE === 'lift' ? 0.03 : 0;
const TIP = MUTATE === 'tilt' ? Math.tan((5 * Math.PI) / 180) : 0;
const DEG = 180 / Math.PI;
const WORLD_UP: readonly [number, number, number] = [0, 1, 0];

const park = buildHeadlessPark();
const world = park.world;
const spaceRoots: Object3D[] = [world.building.interiorRoot, world.hotel.hotelRoot, world.library.roomRoot, world.reptileHouse.hallRoot];
const t0 = performance.now();
const soup = buildTriangleSoup(park.scene, spaceRoots);
const soupMs = performance.now() - t0;
const sample = park.sample;

/** A top's fit against what is drawn — see the header. */
interface TopFit {
  anchored: boolean;
  /** Unanchored only: the nearest drawn top at the middle, drawn − given; null if none within WINDOW. */
  centre: number | null;
  /** Degrees between the drawn top's normal and the given surface's. */
  lean: number;
  n: number;
  beyond: number;
  worst: number;
  worstAt: [number, number];
  mesh: string;
}

interface SideFit {
  probes: number;
  miss: number;
  /** Furthest the drawn side stands outside the collider's face at a height her feet can be: she walks into the mesh by this. */
  worstOut: number;
  /** Furthest it stands inside: she stops this short of it. */
  worstIn: number;
  /**
   * Placement: the drawn cross-section's plan displacement from the footprint
   * at her ankle (the lowest height fitted), metres, from
   * `offset = grow + shift · n̂` fitted round the perimeter; null with too few
   * hits.
   */
  shift: number | null;
  /** Cosine between that displacement and the planet's outward lean there. */
  shiftToPlanet: number | null;
  /** Size: how far the drawn section stands outside the footprint all round at her ankle (negative inside). */
  grow: number | null;
  /**
   * The drawn sides' lean against **her** up — she is drawn stood on the
   * sphere at her feet (`faceOnGround`) — degrees, from the faces' normals:
   * ≈ 0 for a thing stood on the sphere as she is (her body and it stay
   * parallel as she walks up to it), ≈ the tilt for one drawn plumb.
   */
  lean: number | null;
  /** Cosine between that lean's direction and the planet's outward lean; null indoors or with no lean. */
  toPlanet: number | null;
  /** Degrees every drawn face tips the same way against her up (a taper), signed: positive faces look up. */
  taper: number | null;
  /**
   * The same fit against world `y` — the collider's own axis, since the
   * engine's footprint is the same at every height: ≈ the tilt for a thing
   * stood on the sphere, ≈ 0 for one drawn plumb. Its tangent is how far the
   * drawn section drifts per metre her feet rise.
   */
  worldLean: number | null;
  worldToPlanet: number | null;
  /** `worldLean` against the collider's own lean (its shear): ≈ 0 when it leans as drawn — see the header. */
  relLean: number | null;
  /** Median over perimeter points of how far the drawn side moves between the lowest and highest of her feet's heights probed there, metres. */
  spread: number;
  meshes: string[];
}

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
  /** Registered leaning, from its drawing (`addDrawn`) — its section moves with height. */
  sheared: boolean;
  /** Topped by foliage or dressing by a ruling (`SOFT_TOPPED`). */
  soft: boolean;
  /** Its height above the ground at its centre, metres (Infinity for no top). */
  height: number;
  top: TopFit | null;
  side: SideFit | null;
}

interface Shape {
  shape: 'circle' | 'capsule' | 'box';
  heights: Parameters<typeof solidTopAt>[0] & {
    moving: boolean;
    closure: boolean;
    baseHeight: number;
    topHeight: number;
    topIsAbsolute: boolean;
    kind: string;
    owner: string;
    shearX: number;
    shearZ: number;
    axisY: number;
  };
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

/** A drawn top taken as a plane: a point on it and its unit normal. */
interface Plane { x: number; y: number; z: number; nx: number; ny: number; nz: number }
const planeY = (p: Plane, x: number, z: number): number => p.y - (p.nx * (x - p.x) + p.nz * (z - p.z)) / p.ny;
const COS_PLANE = Math.cos(PLANE_ANGLE / DEG);

/** The nearest up-facing drawn face to `y` in the column, within `window`. */
const nearestTop = (x: number, z: number, y: number, window: number): ColumnHit | null => {
  let best: ColumnHit | null = null;
  for (const hit of soup.column(x, z, y - window, y + window)) {
    if (hit.ny < 0.5) continue;
    if (!best || Math.abs(hit.y - y) < Math.abs(best.y - y)) best = hit;
  }
  return best;
};

/** The face of plane `p` drawn over `(x, z)`, if it is drawn there. */
const onPlane = (p: Plane, x: number, z: number): ColumnHit | null => {
  const want = planeY(p, x, z);
  let best: ColumnHit | null = null;
  for (const hit of soup.column(x, z, want - PLANE_TOL, want + PLANE_TOL)) {
    if (hit.nx * p.nx + hit.ny * p.ny + hit.nz * p.nz < COS_PLANE) continue;
    if (!best || Math.abs(hit.y - want) < Math.abs(best.y - want)) best = hit;
  }
  return best;
};

/** A height field's unit normal at `(x, z)`, by central differences. */
const normalOf = (given: (x: number, z: number) => number, x: number, z: number): [number, number, number] => {
  const e = 0.05;
  const gx = (given(x + e, z) - given(x - e, z)) / (2 * e);
  const gz = (given(x, z + e) - given(x, z - e)) / (2 * e);
  const length = Math.hypot(gx, 1, gz);
  return [-gx / length, 1 / length, -gz / length];
};

/**
 * Fit a given top (`given`, world `y` over a column) against the drawn one,
 * over `points` inside it. `centre` orders the search for the anchor.
 */
const fitTop = (points: readonly [number, number][], centre: [number, number], given: (x: number, z: number) => number): TopFit => {
  const ordered = [...points].sort((p, q) => Math.hypot(p[0] - centre[0], p[1] - centre[1]) - Math.hypot(q[0] - centre[0], q[1] - centre[1]));
  const far = Math.max(1e-6, Math.hypot(ordered[ordered.length - 1]![0] - centre[0], ordered[ordered.length - 1]![1] - centre[1]));
  let plane: Plane | null = null;
  let mesh = '';
  for (const [x, z] of ordered) {
    if (Math.hypot(x - centre[0], z - centre[1]) > CORE * far + 1e-6) break;
    const y = given(x, z);
    if (!Number.isFinite(y)) continue;
    const hit = nearestTop(x - SHIFT, z, y, ANCHOR);
    if (!hit) continue;
    plane = { x, y: hit.y, z, nx: hit.nx, ny: hit.ny, nz: hit.nz };
    mesh = soup.names[hit.mesh]!;
    break;
  }
  if (!plane) {
    const [x, z] = ordered[0]!;
    const y = given(x, z);
    const hit = Number.isFinite(y) ? nearestTop(x - SHIFT, z, y, WINDOW) : null;
    return { anchored: false, centre: hit ? hit.y - y : null, lean: 0, n: 0, beyond: 0, worst: 0, worstAt: [x, z], mesh: hit ? soup.names[hit.mesh]! : '' };
  }
  const [gx, gy, gz] = normalOf(given, plane.x, plane.z);
  const lean = Math.acos(Math.min(1, gx * plane.nx + gy * plane.ny + gz * plane.nz)) * DEG;
  let n = 0;
  let beyond = 0;
  let worst = 0;
  let worstAt: [number, number] = [plane.x, plane.z];
  for (const [x, z] of points) {
    const y = given(x, z);
    if (!Number.isFinite(y)) continue;
    const hit = onPlane(plane, x - SHIFT, z);
    if (!hit) { beyond += 1; continue; }
    n += 1;
    const error = hit.y - y;
    if (Math.abs(error) > Math.abs(worst)) { worst = error; worstAt = [x, z]; }
  }
  return { anchored: true, centre: null, lean, n, beyond, worst, worstAt, mesh };
};

/**
 * Least squares `ny = a + bx·hx + bz·hz` (a small ridge on b keeps a
 * one-sided wall solvable). Null with too few faces, with plan normals that
 * all point one way (then `a` and `b` cannot be told apart), or with
 * `|b| > maxB` (no fit a drawn prism could give).
 */
const fitLean = (faces: readonly [number, number, number][], maxB = Infinity): [number, number, number] | null => {
  if (faces.length < LEAN_MIN_HITS) return null;
  let mx = 0;
  let mz = 0;
  for (const [hx, hz] of faces) { mx += hx; mz += hz; }
  mx /= faces.length;
  mz /= faces.length;
  let cxx = 0;
  let czz = 0;
  let cxz = 0;
  for (const [hx, hz] of faces) { cxx += (hx - mx) ** 2; czz += (hz - mz) ** 2; cxz += (hx - mx) * (hz - mz); }
  cxx /= faces.length;
  czz /= faces.length;
  cxz /= faces.length;
  if ((cxx + czz) / 2 + Math.hypot((cxx - czz) / 2, cxz) < LEAN_MIN_SPREAD) return null;
  // Normal equations for [a, bx, bz].
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const v = [0, 0, 0];
  for (const [hx, hz, ny] of faces) {
    const row = [1, hx, hz];
    for (let i = 0; i < 3; i += 1) {
      v[i]! += row[i]! * ny;
      for (let j = 0; j < 3; j += 1) m[i]![j]! += row[i]! * row[j]!;
    }
  }
  const ridge = 1e-3 * faces.length;
  m[1]![1]! += ridge;
  m[2]![2]! += ridge;
  const det = (q: number[][]): number => q[0]![0]! * (q[1]![1]! * q[2]![2]! - q[1]![2]! * q[2]![1]!) - q[0]![1]! * (q[1]![0]! * q[2]![2]! - q[1]![2]! * q[2]![0]!) + q[0]![2]! * (q[1]![0]! * q[2]![1]! - q[1]![1]! * q[2]![0]!);
  const d = det(m);
  if (Math.abs(d) < 1e-9) return null;
  const solve = (k: number): number => det(m.map((row, i) => row.map((cell, j) => (j === k ? v[i]! : cell)))) / d;
  const fit: [number, number, number] = [solve(0), solve(1), solve(2)];
  return Math.hypot(fit[1], fit[2]) > maxB ? null : fit;
};

const tiltAt = (x: number, y: number, z: number): number => {
  if (spaceAt(x, z) !== SPACE_GARDEN) return 0;
  const up = upAt(x, y, z);
  return Math.acos(Math.min(1, up.y)) * DEG;
};

// --- solids ---------------------------------------------------------------------
const records: SolidRecord[] = [];
const t1 = performance.now();
for (const shape of shapes) {
  const h = shape.heights;
  if (h.closure) continue;
  const [cx, cz] = shape.centre;
  const space = spaceAt(cx, cz);
  const topAtCentre = solidTopAt(h, cx, cz);
  const kind = h.kind || h.owner;
  const groundAtCentre = sample(cx, cz, Number.isFinite(h.baseHeight) ? h.baseHeight : Number.isFinite(topAtCentre) ? topAtCentre - 0.05 : terrainHeight(cx, cz) + 1);
  const given = (x: number, z: number): number => solidTopAt(h, x, z) + LIFT + TIP * (x - cx);
  // `MUTATE=shift-one`: this solid alone, if it is the one.
  if (MUTATE === 'shift-one') {
    const one = !shiftedOne && kind === SHIFT_ONE.kind && Number(process.env['LGP_SEED']) === SHIFT_ONE.seed;
    if (one) shiftedOne = true;
    SHIFT = one ? SHIFT_ONE.by : 0;
  }
  // Where its section is at height y: the footprint moved by its shear (0 for
  // a plumb collider) — asked of the engine, the one owner of it.
  const sheared = h.shearX !== 0 || h.shearZ !== 0;
  const dxAt = (y: number): number => sectionShiftX(h, y);
  const dzAt = (y: number): number => sectionShiftZ(h, y);
  // Its top's points: the section at the top's own height (the plane over the top's middle, found in two passes).
  let topMid = topAtCentre;
  if (sheared && Number.isFinite(topMid)) topMid = solidTopAt(h, cx + dxAt(topMid), cz + dzAt(topMid));
  const topPoints = (): [number, number][] =>
    sheared && Number.isFinite(topMid) ? shape.inside().map(([x, z]) => [x + dxAt(topMid), z + dzAt(topMid)]) : shape.inside();
  const topCentre: [number, number] = sheared && Number.isFinite(topMid) ? [cx + dxAt(topMid), cz + dzAt(topMid)] : [cx, cz];
  const record: SolidRecord = {
    shape: shape.shape,
    kind: h.kind,
    owner: h.owner,
    moving: h.moving,
    banded: Number.isFinite(h.baseHeight),
    x: cx,
    z: cz,
    space,
    tilt: tiltAt(cx, groundAtCentre, cz),
    sheared,
    soft: softTopped(kind),
    height: h.topIsAbsolute ? topAtCentre - groundAtCentre : h.topHeight,
    top: h.topIsAbsolute && Number.isFinite(topAtCentre) ? fitTop(topPoints(), topCentre, given) : null,
    side: null,
  };

  // --- the sides: at her feet, two passes --------------------------------------
  // The engine asks whether her *feet* are inside a footprint, at whatever
  // height they are — so each probe is a world-horizontal ray across the face
  // at a height her feet can be beside it. The first pass keeps, as the
  // solid's own, its top's mesh and every mesh met by a fair share of rays;
  // the second measures against those alone, so a bench beside a wall is not
  // read as the wall sticking out.
  const yRef = Number.isFinite(h.baseHeight) ? h.baseHeight : Number.isFinite(topAtCentre) ? topAtCentre - 0.05 : terrainHeight(cx, cz) + 1;
  interface Probe { gx: number; gy: number; gz: number; up: [number, number, number]; tx: number; ty: number; tz: number; level: number; key: string }
  const probes: Probe[] = [];
  for (const [px, pz, nx, nz] of shape.perimeter()) {
    const ground = sample(px + nx * 0.3, pz + nz * 0.3, yRef);
    const up: [number, number, number] = space === SPACE_GARDEN ? upAt(px, ground, pz).toArray() : [0, 1, 0];
    const base = solidBaseAt(h, px, pz);
    const top = h.topIsAbsolute ? given(px, pz) : ground + h.topHeight;
    const levels: number[] = [...LEVELS];
    if (top - ground < LANDING_REACH && top - ground > 0.15) levels.push(top - ground - 0.05);
    for (const level of levels) {
      const y = ground + level;
      if (y <= base + 0.02 || y >= top - 0.02) continue;
      probes.push({ gx: px + dxAt(y) - SHIFT, gy: y, gz: pz + dzAt(y), up, tx: nx, ty: 0, tz: nz, level, key: `${px},${pz}` });
    }
  }
  if (probes.length) {
    const across = (p: Probe, only?: (mesh: number) => boolean) =>
      soup.segment(p.gx + p.tx * REACH, p.gy, p.gz + p.tz * REACH, -p.tx, 0, -p.tz, 2 * REACH, WORLD_UP, SIDE_MAX_NY, only);
    const firstHits = new Map<string, number>();
    let hits = 0;
    for (const p of probes) {
      const hit = across(p);
      if (!hit || hit.facing > 0) continue;
      hits += 1;
      const name = soup.names[hit.mesh]!;
      firstHits.set(name, (firstHits.get(name) ?? 0) + 1);
    }
    const own = new Set<string>();
    if (record.top?.anchored) own.add(record.top.mesh);
    for (const [name, count] of firstHits) if (count >= Math.max(2, OWN_SHARE * hits)) own.add(name);
    const accept = (mesh: number): boolean => own.has(soup.names[mesh]!);
    const offsets: number[] = [];
    const radialFaces: [number, number, number][] = [];
    const worldFaces: [number, number, number][] = [];
    const relFaces: [number, number, number][] = [];
    const byLevel = new Map<number, [number, number, number][]>();
    const byPoint = new Map<string, [number, number][]>();
    let miss = 0;
    const sideMeshes = new Map<string, number>();
    for (const p of probes) {
      let offset: number | null = null;
      const hit = own.size ? across(p, accept) : null;
      if (hit && hit.facing <= 0) {
        offset = REACH - hit.t;
        const name = soup.names[hit.mesh]!;
        sideMeshes.set(name, (sideMeshes.get(name) ?? 0) + 1);
        const nu = hit.nx * p.up[0] + hit.ny * p.up[1] + hit.nz * p.up[2];
        const hx = hit.nx - nu * p.up[0];
        const hz = hit.nz - nu * p.up[2];
        const plan = Math.hypot(hx, hz);
        if (plan > 1e-6) radialFaces.push([hx / plan, hz / plan, nu]);
        const worldPlan = Math.hypot(hit.nx, hit.nz);
        if (worldPlan > 1e-6) worldFaces.push([hit.nx / worldPlan, hit.nz / worldPlan, hit.ny]);
        // Taken back through the collider's shear — a normal maps by the
        // shear's transpose — so a face that leans exactly as the collider
        // does comes back vertical.
        const ry = hit.ny + h.shearX * hit.nx + h.shearZ * hit.nz;
        const rLength = Math.hypot(hit.nx, ry, hit.nz);
        if (worldPlan > 1e-6 && rLength > 1e-9) relFaces.push([hit.nx / worldPlan, hit.nz / worldPlan, ry / rLength]);
      } else if (own.size) {
        // Started inside the drawn thing: looking outward from the face, the
        // first of its own sides met is one it leaves by.
        const out = soup.segment(p.gx, p.gy, p.gz, p.tx, 0, p.tz, PROTRUDE, WORLD_UP, SIDE_MAX_NY, accept);
        if (out && out.facing > 0) offset = out.t;
      }
      if (offset === null) { miss += 1; continue; }
      offsets.push(offset);
      byLevel.set(p.level, [...(byLevel.get(p.level) ?? []), [p.tx, p.tz, offset]]);
      byPoint.set(p.key, [...(byPoint.get(p.key) ?? []), [p.level, offset]]);
    }
    const outward = Math.hypot(cx, cz);
    const toOutward = (bx: number, bz: number): number | null => {
      const b = Math.hypot(bx, bz);
      return space === SPACE_GARDEN && b > 1e-6 && outward > 1e-6 ? (bx * cx + bz * cz) / (b * outward) : null;
    };
    const radial = fitLean(radialFaces, LEAN_MAX_SIN);
    const world = fitLean(worldFaces, LEAN_MAX_SIN);
    const relative = sheared ? fitLean(relFaces, LEAN_MAX_SIN) : world;
    const ankle = [...byLevel.keys()].sort((p, q) => p - q).map((level) => fitLean(byLevel.get(level)!)).find((fit) => fit !== null) ?? null;
    const spreads: number[] = [];
    for (const levels of byPoint.values()) if (levels.length >= 2) spreads.push(Math.abs(levels[levels.length - 1]![1] - levels[0]![1]));
    spreads.sort((p, q) => p - q);
    record.side = {
      probes: probes.length,
      miss,
      worstOut: offsets.length ? Math.max(0, ...offsets) : 0,
      worstIn: offsets.length ? Math.max(0, ...offsets.map((o) => -o)) : 0,
      shift: ankle ? Math.hypot(ankle[1], ankle[2]) : null,
      shiftToPlanet: ankle ? toOutward(ankle[1], ankle[2]) : null,
      grow: ankle ? ankle[0] : null,
      lean: radial ? Math.asin(Math.min(1, Math.hypot(radial[1], radial[2]))) * DEG : null,
      toPlanet: radial ? toOutward(-radial[1], -radial[2]) : null,
      taper: radial ? Math.asin(Math.max(-1, Math.min(1, radial[0]))) * DEG : null,
      worldLean: world ? Math.asin(Math.min(1, Math.hypot(world[1], world[2]))) * DEG : null,
      worldToPlanet: world ? toOutward(-world[1], -world[2]) : null,
      relLean: relative ? Math.asin(Math.min(1, Math.hypot(relative[1], relative[2]))) * DEG : null,
      spread: spreads.length ? spreads[Math.floor(spreads.length / 2)]! : 0,
      meshes: [...sideMeshes].sort((p, q) => q[1] - p[1]).slice(0, 2).map(([name]) => name),
    };
  }
  records.push(record);
}
const solidsMs = performance.now() - t1;

// `MUTATE=shift-one` moved one solid; none of the walk surfaces. A run that
// found nothing to move proves nothing, and says so by failing.
if (MUTATE === 'shift-one') {
  SHIFT = 0;
  if (Number(process.env['LGP_SEED']) === SHIFT_ONE.seed && !shiftedOne) throw new Error(`MUTATE=shift-one: no ${SHIFT_ONE.kind} measured on seed ${SHIFT_ONE.seed} to move`);
}

// --- walk surfaces -------------------------------------------------------------
interface SurfaceRecord {
  label: string;
  space: string;
  x: number;
  z: number;
  tilt: number;
  /** Half its longest plan extent, metres: how far a lean has to act. */
  reach: number;
  top: TopFit;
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
  const kept = points.filter((_, i) => i % stride === 0);
  let sx = 0;
  let sz = 0;
  for (const [x, z] of points) { sx += x; sz += z; }
  const mx = sx / points.length;
  const mz = sz / points.length;
  const reach = Math.max(...points.map(([x, z]) => Math.hypot(x - mx, z - mz)));
  const given = (x: number, z: number): number => (platform.surfaceYAt ? platform.surfaceYAt(x, z) : platform.surfaceY) + LIFT + TIP * (x - mx);
  surfaceRecords.push({ label, space: spaceAt(mx, mz), x: mx, z: mz, tilt: tiltAt(mx, platform.surfaceY, mz), reach, top: fitTop(kept, [mx, mz], given) });
}
// Garden ramps — the castle's front steps: wherever the sampler answers above
// the terrain and no platform covers the point, each point on its own (a
// flight of steps is many planes).
const rampPoints: { x: number; z: number; error: number | null; lean: number; mesh: string }[] = [];
for (let x = -170; x <= 170; x += STEP) {
  for (let z = -170; z <= 170; z += STEP) {
    if (spaceAt(x, z) !== SPACE_GARDEN) continue;
    const ground = terrainHeight(x, z);
    const y = sample(x, z, ground + 3);
    if (y <= ground + 0.03) continue;
    if (surfaces.platforms.some((p) => p.covers(x, z))) continue;
    const hit = nearestTop(x - SHIFT, z, y + LIFT, ANCHOR);
    if (!hit) { rampPoints.push({ x, z, error: null, lean: 0, mesh: '' }); continue; }
    const [gx, gy, gz] = upAt(x, y, z).toArray();
    rampPoints.push({ x, z, error: hit.y - (y + LIFT), lean: Math.acos(Math.min(1, gx * hit.nx + gy * hit.ny + gz * hit.nz)) * DEG, mesh: soup.names[hit.mesh]! });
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
  ramps: rampPoints,
};
const out = process.env['OUT'];
if (out) writeFileSync(out, JSON.stringify(document));
else process.stdout.write(JSON.stringify(document));
process.stderr.write(`seed ${document.seed}${MUTATE ? ` MUTATE=${MUTATE}` : ''}: ${soup.triangles} triangles, ${records.length} solids, ${surfaceRecords.length} walk surfaces, ${rampPoints.length} ramp points; ms ${JSON.stringify(document.ms)}\n`);
process.exit(0);
