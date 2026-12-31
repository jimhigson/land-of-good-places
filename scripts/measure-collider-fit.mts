/**
 * **Does every collider sit where its mesh is drawn — tilt included?** Issue
 * #832's instrument. One park per run (`LGP_SEED`): every solid in its physics
 * world, each held against the drawn scene by rays — **never against an
 * assumed lean**, because some things are drawn plumb on purpose (the bridge
 * plinths, PR #820).
 *
 * LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-collider-fit.mts
 *
 * A solid here is a Rapier collider with an owner and a kind
 * (`Physics.infoOf`): everything but the sensors (a closure is for the
 * routes), the crowd's capsules, the terrain itself and the park's undrawn
 * edge. It is read by asking the collider itself — a ray down for its top, a
 * ray up for its underside, horizontal rays across its outline — so a box, a
 * hull and a triangle mesh are measured alike, at the pose they were built at.
 * Every floor, deck, stair and ramp is a solid, measured with the rest: there
 * are no separate walk surfaces to hold against the drawing.
 *
 * ### Tops
 *
 * Its own drawn top is found where a leaned top and a level one still agree —
 * the up-facing face nearest the collider's top, within {@link ANCHOR}, at the
 * point of its plan nearest its middle that has one — and taken as a
 * **plane**: that face's point and normal. Then:
 *
 * - `lean`: the angle between the drawn top's normal and the collider's own
 *   (a collider's top is a sphere about the planet's centre, so its normal is
 *   the local up). This is the rotation mismatch itself, read off one face.
 * - `worst`: over the plan, wherever that same plane is drawn (a face within
 *   {@link PLANE_TOL} of it and within {@link PLANE_ANGLE} of its normal),
 *   drawn minus collider height. Positive she sinks into it, negative she
 *   stands on air over it. Points where the plane is not drawn are `beyond` —
 *   the collider overhangs the drawn top, a different question.
 * - No face within {@link ANCHOR} anywhere near the middle: `anchored` false,
 *   and `centre` is the nearest drawn top within {@link WINDOW} there.
 *
 * ### Sides — at her feet
 *
 * Her feet are beside a solid at whatever height she stands or jumps to. Each
 * probe is a world-horizontal line across the collider's face at a height her
 * feet can be beside it ({@link LEVELS}: walking, and up through a jump; plus
 * just under a low top, the section she lands on), where the collider's face
 * is on that line at that height, against the solid's own meshes (its top's,
 * and any met by {@link OWN_SHARE} of a first pass's lines — so a bench beside
 * a wall is not read as the wall sticking out). Where it meets a drawn side is
 * its `offset`: positive outside the collider's face (her feet go into the
 * mesh), negative inside (she stops short). A line that starts inside the
 * drawn thing looks outward for the side it leaves by.
 *
 * - `shift`, `grow`: `offset = grow + shift · n̂` fitted round the outline at
 *   her ankle — the drawn cross-section's displacement from the collider and
 *   its uniform oversize. Fitted over the probes that face one another across
 *   it only: a side probed with nothing probed facing it cannot tell the
 *   thing moved that way from its ends drawn unlike its sides. A banquet
 *   bench's end beside the next bench is not at her feet (she would be
 *   standing on that bench), so only its far end was probed, its legs set in
 *   0.27 m there against 0.13 m along its sides: read as a 0.14 m shift
 *   (#946, half of every park's 60).
 * - `spread`: how far the drawn side moves, against the collider's face,
 *   between the lowest and highest of her feet's heights probed at one point.
 * - `worldLean`: a drawn side leaned by θ toward plan direction L has normal
 *   `y = −sin θ (n̂ · L)` on a face of plan normal n̂, while a taper tips every
 *   face the same way; `ny = a + b · n̂` fitted over the faces hit gives
 *   `|b| = sin θ`, its direction (`worldToPlanet`, the cosine with the
 *   planet's outward lean) and the taper `a`. ≈ the tilt for a thing stood on
 *   the sphere, ≈ 0 for one drawn plumb.
 * - `lean`, `toPlanet`, `taper`: the same fit against **her** up (she is drawn
 *   stood on the sphere at her feet, `faceOnGround`): ≈ 0 for a thing that
 *   leans with her, so her body and it stay parallel as she walks up to it.
 * - `relLean`: the lean against the solid's own up — the up of the ground it
 *   stands on, as `lean` is: what `sideDrift` reads. It was the `worldLean`,
 *   on the reasoning that a collider is posed as drawn; but a solid made from
 *   its drawing leans *with* the drawing, so a side leaning with the planet
 *   as drawn read as drift — 0.62 m for a lamp post and a fairy-light pole
 *   side by side at seed 7's edge (28.4° world lean, 0.04° against their own
 *   up), nothing wrong with either (12 Dec 2026).
 *
 * ### Output
 *
 * One JSON document to `$OUT` (or stdout); `measure-collider-fit-report.mts`
 * ranks many seeds' worst-first. `MUTATE=shift|lift|tilt` moves every measured
 * collider 0.10 m east, 0.03 m up, or tips its top 5° — the control that the
 * instrument sees what it claims to. `MUTATE=shift-one` moves one solid only,
 * seed 5's first crate, 0.15 m east: the control that one mismatched solid
 * among hundreds of its kind is seen (#834 review). `MUTATE=shift-pole` moves
 * seed 7's first fairy-light pole leaning 20° or more with the planet 0.3 m
 * east (`SHIFT_BY` to try another distance): meant as the control that
 * measuring a side against its own up still sees a leaning thing's collider
 * off its drawing. **It does not go red, and did not before the side measure
 * changed.** Measured 12 Dec 2026, seed 7's pole at (69.1, -31.7), leaning
 * 20.2°: 5 side probes, no ankle fit (`shift` null) at any distance; read
 * 0.05 m east, worstIn 0.059 m; 0.10 m, worstIn 0.163 m and 1 probe of 5
 * missed; 0.15, 0.2 and 0.3 m, all 5 missed and nothing recorded. A thin
 * solid's collider moved past its own radius loses its drawn side and is
 * measured as nothing, and the side lean is fitted from the drawn faces'
 * normals alone, which no move of the collider changes. An open gap — and the
 * same for a Sky Cruiser pylon (10 side probes, no ankle fit: read 0.15 m east
 * on seed 3, 19 Dec 2026, nothing red). A pylon's **top** off its drawing is
 * seen: `MUTATE=lift-pylon` goes red (`top|sky cruiser pylon` 0.200 m).
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { Box3, type Object3D, type Vector3 } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { buildTriangleSoup, type ColumnHit } from './lib/triangleSoup.mts';
import { softTopped } from './lib/drawnTops.mts';
import { boundsOf, isAsked, isMoving, isPerson } from './physics/lib/physicsSolids.mts';
import { PARK_EDGE_SOLID } from '../src/world/Garden.ts';
import type { Collider, DrawnSource } from '../src/physics/Physics.ts';
import { FOOT_HALF_WIDTH } from '../src/world/measuredTop.ts';
import { terrainHeight, upAt } from '../src/world/terrain.ts';
import { spaceAt, SPACE_GARDEN } from '../src/world/spaces.ts';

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
/** `MUTATE=shift-one` / `shift-pole`: the kind and park whose first solid (leaning at least `minTilt`°) alone is moved, and how far. */
const SHIFT_ONES: Readonly<Record<string, { kind: string; seed: number; by: number; minTilt: number }>> = {
  'shift-one': { kind: 'crate', seed: 5, by: 0.15, minTilt: 0 },
  'shift-pole': { kind: 'fairy light pole', seed: 5, by: Number(process.env['SHIFT_BY'] ?? 0.3), minTilt: 20 },
};
/**
 * `MUTATE=lift-pylon`: the first Sky Cruiser pylon on park 5 whose top is
 * paired with its drawn top, read 0.2 m higher than its collider stands — the
 * control that a pylon really off its drawing is still seen now that a top is
 * paired with its own drawing only (#946: the pylons were paired with the
 * track resting on them).
 */
const LIFT_ONES: Readonly<Record<string, { kind: string; seed: number; by: number }>> = {
  'lift-pylon': { kind: 'sky cruiser pylon', seed: 5, by: 0.2 },
  'lift-ramp': { kind: 'fastCoaster stairs ramp', seed: 5, by: 0.2 },
};
const LIFT_ONE = LIFT_ONES[MUTATE] ?? null;
let liftedOne = false;
const SHIFT_ONE = SHIFT_ONES[MUTATE] ?? null;
let shiftedOne = false;
const LIFT = MUTATE === 'lift' ? 0.03 : 0;
const TIP = MUTATE === 'tilt' ? Math.tan((5 * Math.PI) / 180) : 0;
/** `MUTATE=lean`: every collider's sides read as leaning 10° east of how they stand — the control that `relLean` holds a drawn side against its collider's. */
const LEAN_TIP = MUTATE === 'lean' ? Math.sin((10 * Math.PI) / 180) : 0;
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
  shape: 'box' | 'hull' | 'mesh';
  kind: string;
  owner: string;
  moving: boolean;
  /** Part of a thing warped onto the planet (`Physics`'s `SolidInfo.warped`): its kind is left out of the check. */
  warped: boolean;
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
  shape: 'box' | 'hull' | 'mesh';
  kind: string;
  owner: string;
  moving: boolean;
  warped: boolean;
  collider: Collider;
  /** Its bounds in the world. */
  min: Vector3;
  max: Vector3;
  centre: [number, number];
  /** World `y` of the collider's top over the column `(x, z)`: NaN where none is there. */
  topAt(x: number, z: number): number;
  /** World `y` of its underside over the column: NaN where none. */
  baseAt(x: number, z: number): number;
  /** The unit normal of its top over the column, pointing up; null where it has none. */
  topNormalAt(x: number, z: number): [number, number, number] | null;
  /** Points over its plan where it has a top, kept clear of its edge. */
  inside(): [number, number][];
  /** Points on its outline at her ankle, with outward unit plan normals. */
  perimeter(): [number, number, number, number][];
  /** How far along the horizontal line from `(x, y, z)` heading `(dx, dz)` the collider's face is, or null if the line misses it. */
  faceAlong(x: number, y: number, z: number, dx: number, dz: number, reach: number): number | null;
  /** The unit normal of the collider's face that line meets, facing back along it; null if it misses. */
  faceNormalAlong(x: number, y: number, z: number, dx: number, dz: number, reach: number): [number, number, number] | null;
  /**
   * **Its own drawing**, as soup mesh indices: what `Physics` says it was made
   * from (`SolidInfo.drawn`), by identity. Null for a solid that does not say
   * (then its own is found by what its rays meet, as before #946's fix).
   */
  own: ReadonlySet<number> | null;
}

const physics = world.physics;
physics.flush();
// Everything that moves is posed where its drawing is, as a frame would.
physics.step(0);
const R = physics.R;
const DOWN = { x: 0, y: -1, z: 0 } as const;
const UP = { x: 0, y: 1, z: 0 } as const;
/** How far apart the lines are that find a collider's outline, metres. */
const OUTLINE_PITCH = 0.4;
/** The most points a solid's top is measured at, and the most outline points its sides are. */
const MOST_INSIDE = 60;
const MOST_PERIMETER = 120;

const shapeKindOf = (c: Collider): Shape['shape'] =>
  c.shape.type === R.ShapeType.Cuboid ? 'box' : c.shape.type === R.ShapeType.TriMesh ? 'mesh' : 'hull';

/** One collider read as a {@link Shape}: every question asked of the collider itself, by rays. */
function shapeOf(c: Collider, owner: string, kind: string, min: Vector3, max: Vector3, moving: boolean, warped: boolean, own: ReadonlySet<number> | null): Shape {
  // flat-ok: how long a ray must be to cross the collider's whole world box, leaning or not — a length, not a height
  const heightOver = max.y - min.y;
  const castFrom = (x: number, y: number, z: number, dir: { x: number; y: number; z: number }, reach: number): number => {
    const toi = c.castRay(new R.Ray({ x, y, z }, dir), reach, false);
    return toi >= 0 ? toi : Number.NaN;
  };
  const topAt = (x: number, z: number): number => {
    const toi = castFrom(x, max.y + 1, z, DOWN, heightOver + 2);
    return Number.isFinite(toi) ? max.y + 1 - toi : Number.NaN;
  };
  const baseAt = (x: number, z: number): number => {
    const toi = castFrom(x, min.y - 1, z, UP, heightOver + 2);
    return Number.isFinite(toi) ? min.y - 1 + toi : Number.NaN;
  };
  const topNormalAt = (x: number, z: number): [number, number, number] | null => {
    const hit = c.castRayAndGetNormal(new R.Ray({ x, y: max.y + 1, z }, DOWN), heightOver + 2, false);
    if (!hit) return null;
    const { x: nx, y: ny, z: nz } = hit.normal;
    const length = Math.hypot(nx, ny, nz) || 1;
    // A face met from behind (a triangle wound the other way) reads its top: up is up.
    const sign = ny < 0 ? -1 : 1;
    return [(sign * nx) / length, (sign * ny) / length, (sign * nz) / length];
  };
  const clear = (x: number, z: number): boolean =>
    [[0, 0], [INSET, 0], [-INSET, 0], [0, INSET], [0, -INSET]].every(([dx, dz]) => Number.isFinite(topAt(x + dx!, z + dz!)));
  return {
    shape: shapeKindOf(c),
    kind,
    owner,
    moving,
    warped,
    collider: c,
    min,
    max,
    centre: [(min.x + max.x) / 2, (min.z + max.z) / 2],
    topAt,
    baseAt,
    topNormalAt,
    inside() {
      const out: [number, number][] = [];
      const width = max.x - min.x;
      const depth = max.z - min.z;
      const step = Math.max(0.4, Math.sqrt((width * depth) / MOST_INSIDE));
      for (let x = min.x + INSET; x <= max.x - INSET + 1e-9; x += step) {
        for (let z = min.z + INSET; z <= max.z - INSET + 1e-9; z += step) if (clear(x, z)) out.push([x, z]);
      }
      if (out.length === 0) {
        // A thin or hollow thing has no point clear of its edge: any point with a top.
        for (let x = min.x; x <= max.x + 1e-9; x += Math.max(0.1, Math.min(step, width / 4 || step))) {
          for (let z = min.z; z <= max.z + 1e-9; z += Math.max(0.1, Math.min(step, depth / 4 || step))) if (Number.isFinite(topAt(x, z))) out.push([x, z]);
        }
      }
      return out;
    },
    perimeter() {
      const out: [number, number, number, number][] = [];
      const seen = new Set<string>();
      // Her ankle, inside the collider's own height range.
      const ground = sample(this.centre[0], this.centre[1], max.y);
      const y = Math.min(max.y - 0.02, Math.max(min.y + 0.02, ground + LEVELS[0]));
      const reach = Math.max(max.x - min.x, max.z - min.z) + 2;
      const along = (sx: number, sz: number, dx: number, dz: number): void => {
        const hit = c.castRayAndGetNormal(new R.Ray({ x: sx, y, z: sz }, { x: dx, y: 0, z: dz }), reach, false);
        if (!hit) return;
        const plan = Math.hypot(hit.normal.x, hit.normal.z);
        if (plan < 0.3) return;
        const px = sx + dx * hit.timeOfImpact;
        const pz = sz + dz * hit.timeOfImpact;
        const key = `${Math.round(px * 20)},${Math.round(pz * 20)}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push([px, pz, hit.normal.x / plan, hit.normal.z / plan]);
      };
      for (let z = min.z + OUTLINE_PITCH / 2; z <= max.z; z += OUTLINE_PITCH) {
        along(min.x - 1, z, 1, 0);
        along(max.x + 1, z, -1, 0);
      }
      for (let x = min.x + OUTLINE_PITCH / 2; x <= max.x; x += OUTLINE_PITCH) {
        along(x, min.z - 1, 0, 1);
        along(x, max.z + 1, 0, -1);
      }
      if (out.length <= MOST_PERIMETER) return out;
      const every = out.length / MOST_PERIMETER;
      return Array.from({ length: MOST_PERIMETER }, (_, i) => out[Math.floor(i * every)]!);
    },
    faceAlong(x, y, z, dx, dz, reach) {
      const toi = castFrom(x, y, z, { x: dx, y: 0, z: dz }, reach);
      return Number.isFinite(toi) ? toi : null;
    },
    faceNormalAlong(x, y, z, dx, dz, reach) {
      const hit = c.castRayAndGetNormal(new R.Ray({ x, y, z }, { x: dx, y: 0, z: dz }), reach, false);
      if (!hit) return null;
      const { x: nx, y: ny, z: nz } = hit.normal;
      const length = Math.hypot(nx, ny, nz) || 1;
      // A face met from behind (a triangle wound the other way) reads facing the ray: out is out.
      const sign = nx * dx + nz * dz > 0 ? -1 : 1;
      return [(sign * nx) / length, (sign * ny) / length, (sign * nz) / length];
    },
    own,
  };
}

/** How far out along a line the solid it begins inside ends, metres; 0 where it begins in the open. */
function outOfSolid(shape: Shape, x: number, y: number, z: number, nx: number, nz: number): number {
  let out = 0;
  let first = 0;
  let faces = 0;
  for (; faces < 16; faces += 1) {
    const on = shape.faceAlong(x + nx * out, y, z + nz * out, nx, nz, PROTRUDE);
    if (on === null) break;
    out += on + 1e-3;
    if (faces === 0) first = out;
  }
  return faces % 2 === 1 ? first : 0;
}

/**
 * How wide the level part of a collider's top is round `(x, z)`, metres: the
 * narrowest, over four directions, of how far its top stays within
 * {@link LEVEL_TOL} of `top0` either side. A top narrower than her foot is an
 * edge she leans on, not a surface she stands on (`measuredTop.ts`), so it has
 * no drawn top to be held against.
 */
const LEVEL_TOL = 0.06;
function levelWidth(shape: Shape, x: number, z: number, top0: number): number {
  let narrowest = Infinity;
  for (const a of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
    let width = 0;
    for (const sign of [1, -1]) {
      for (let s = 0.02; s <= 0.3; s += 0.02) {
        const t = shape.topAt(x + sign * Math.cos(a) * s, z + sign * Math.sin(a) * s);
        if (!Number.isFinite(t) || Math.abs(t - top0) > LEVEL_TOL) break;
        width += 0.02;
      }
    }
    narrowest = Math.min(narrowest, width);
  }
  return narrowest;
}

/**
 * **A solid's own drawing, by identity** — the soup's meshes drawn by what
 * `Physics` says it was made from (`SolidInfo.drawn`). A name is not an
 * identity: every tile of a `TiledInstances` keeps its mesh's name, so
 * `bushes[6]` is row 6 of every bush tile. Null where the solid does not say.
 */
const ownDrawing = (drawn: readonly DrawnSource[] | undefined): ReadonlySet<number> | null => {
  if (!drawn) return null;
  const ids = new Set<number>();
  for (const { object, instance } of drawn) for (const id of soup.meshesOf(object, instance)) ids.add(id);
  return ids;
};

const shapes: Shape[] = [];
physics.world.forEachCollider((c) => {
  // A sensor is a closure for the routes, not a body; the crowd are people,
  // not solids; the ground is the terrain itself, and the park's edge is
  // drawn nowhere — neither has a drawing to hold it against. Nor what no
  // question of the game sees (the ball pit's balls): she never meets one as
  // a solid. The pit's wall and rim are solid to her, so they are measured.
  if (c.isSensor() || isPerson(physics, c) || !isAsked(c)) return;
  const info = physics.infoOf(c);
  const kind = info?.what ?? '';
  if (kind === 'ground' || kind === PARK_EDGE_SOLID) return;
  const bounds = boundsOf(R, c);
  if (!bounds) return;
  shapes.push(shapeOf(c, info?.owner ?? '', kind, bounds.min, bounds.max, isMoving(c), info?.warped === true, ownDrawing(info?.drawn)));
});

/** A drawn top taken as a plane: a point on it and its unit normal. */
interface Plane { x: number; y: number; z: number; nx: number; ny: number; nz: number }
const planeY = (p: Plane, x: number, z: number): number => p.y - (p.nx * (x - p.x) + p.nz * (z - p.z)) / p.ny;
const COS_PLANE = Math.cos(PLANE_ANGLE / DEG);

/** The nearest up-facing drawn face to `y` in the column, within `window` — of `own`'s meshes only, given. */
const nearestTop = (x: number, z: number, y: number, window: number, own: ReadonlySet<number> | null = null): ColumnHit | null => {
  let best: ColumnHit | null = null;
  for (const hit of soup.column(x, z, y - window, y + window)) {
    if (hit.ny < 0.5) continue;
    if (own && !own.has(hit.mesh)) continue;
    if (!best || Math.abs(hit.y - y) < Math.abs(best.y - y)) best = hit;
  }
  return best;
};

/** The face of plane `p` drawn over `(x, z)`, if it is drawn there — by `own`'s meshes only, given. */
const onPlane = (p: Plane, x: number, z: number, own: ReadonlySet<number> | null = null): ColumnHit | null => {
  const want = planeY(p, x, z);
  let best: ColumnHit | null = null;
  for (const hit of soup.column(x, z, want - PLANE_TOL, want + PLANE_TOL)) {
    if (hit.nx * p.nx + hit.ny * p.ny + hit.nz * p.nz < COS_PLANE) continue;
    if (own && !own.has(hit.mesh)) continue;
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
 *
 * `own`, the solid's own drawing (`Shape.own`), when it is known: the anchor
 * and its plane are faces of that drawing only, and a point counts only where
 * the plane is the own top nearest the collider's — where something else of
 * its own is drawn nearer (a funnel on a boiler), the plane runs on under it
 * and is `beyond`. Before #946 any drawing near the collider's top anchored
 * it: a pylon's to the track resting on it (3.86 m), a castle tower's to the
 * roof deck beside it (11.6 m), a fairy-light pole's to a tree's canopy
 * (1.34 m) — each a face of something else, leaning 41–127° off the top.
 *
 * A top is where she stands: only where the collider's top faces up (as a
 * drawn top must, `nearestTop`) is it anchored or measured. A collider made
 * of its drawing's own triangles has steep faces among its tops — a boiler's
 * flank, a rim — and the up-facing drawn face nearest one is another face
 * (#946: the train engine's, anchored 71° off its collider's top at one
 * point, read 0.15 m under it).
 */
const fitTop = (
  points: readonly [number, number][],
  centre: [number, number],
  given: (x: number, z: number) => number,
  normalAt?: (x: number, z: number) => [number, number, number] | null,
  own: ReadonlySet<number> | null = null,
): TopFit => {
  const ordered = [...points].sort((p, q) => Math.hypot(p[0] - centre[0], p[1] - centre[1]) - Math.hypot(q[0] - centre[0], q[1] - centre[1]));
  const facesUp = (x: number, z: number): boolean => {
    const n = normalAt ? normalAt(x, z) : normalOf(given, x, z);
    return n !== null && n[1] >= 0.5;
  };
  const far = Math.max(1e-6, Math.hypot(ordered[ordered.length - 1]![0] - centre[0], ordered[ordered.length - 1]![1] - centre[1]));
  let plane: Plane | null = null;
  let mesh = '';
  for (const [x, z] of ordered) {
    if (Math.hypot(x - centre[0], z - centre[1]) > CORE * far + 1e-6) break;
    const y = given(x, z);
    if (!Number.isFinite(y) || !facesUp(x, z)) continue;
    const hit = nearestTop(x - SHIFT, z, y, ANCHOR, own);
    if (!hit) continue;
    plane = { x, y: hit.y, z, nx: hit.nx, ny: hit.ny, nz: hit.nz };
    mesh = soup.names[hit.mesh]!;
    break;
  }
  if (!plane) {
    const [x, z] = ordered[0]!;
    const y = given(x, z);
    const hit = Number.isFinite(y) ? nearestTop(x - SHIFT, z, y, WINDOW, own) : null;
    return { anchored: false, centre: hit ? hit.y - y : null, lean: 0, n: 0, beyond: 0, worst: 0, worstAt: [x, z], mesh: hit ? soup.names[hit.mesh]! : '' };
  }
  const [gx, gy, gz] = normalAt?.(plane.x, plane.z) ?? normalOf(given, plane.x, plane.z);
  const lean = Math.acos(Math.min(1, gx * plane.nx + gy * plane.ny + gz * plane.nz)) * DEG;
  let n = 0;
  let beyond = 0;
  let worst = 0;
  let worstAt: [number, number] = [plane.x, plane.z];
  for (const [x, z] of points) {
    const y = given(x, z);
    if (!Number.isFinite(y)) continue;
    if (!facesUp(x, z)) { beyond += 1; continue; }
    const hit = onPlane(plane, x - SHIFT, z, own);
    if (!hit) { beyond += 1; continue; }
    // Something else of its own drawn nearer the collider's top than the plane is: the plane is not its top here.
    if (own && nearestTop(x - SHIFT, z, y, Math.abs(hit.y - y) - 1e-3, own)) { beyond += 1; continue; }
    n += 1;
    const error = hit.y - y;
    if (Math.abs(error) > Math.abs(worst)) { worst = error; worstAt = [x, z]; }
  }
  return { anchored: true, centre: null, lean, n, beyond, worst, worstAt, mesh };
};

/**
 * **A flight's ramp is over its treads' noses, not on its treads**
 * (`physics/stairRamp.ts`, Jim, 17 Dec 2026): over any one tread it stands
 * from nothing, at the nose, to a whole riser. Held at the one tread under its
 * middle, it read whatever that phase came to: 0.111 m on the fast coaster the
 * day the park moved, with the ramp exactly where it is meant to be. What it
 * promises is that the noses touch it, so its fit is the **highest any drawn
 * tread comes to it**: near nothing as built, under it by as much as the ramp
 * is raised, over it by as much as it is sunk. `MUTATE=lift-ramp` is the control.
 */
const STAIRS_RAMP = / stairs ramp$/;
const fitNoses = (fit: TopFit, points: readonly [number, number][], given: (x: number, z: number) => number): TopFit => {
  let highest = Number.NEGATIVE_INFINITY;
  let at = fit.worstAt;
  let n = 0;
  for (const [x, z] of points) {
    const y = given(x, z);
    const hit = Number.isFinite(y) ? nearestTop(x - SHIFT, z, y, ANCHOR) : null;
    if (!hit) continue;
    n += 1;
    if (hit.y - y > highest) { highest = hit.y - y; at = [x, z]; }
  }
  return n > 0 ? { ...fit, n, worst: highest, worstAt: at } : fit;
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
  const [cx, cz] = shape.centre;
  const space = spaceAt(cx, cz);
  // Over its middle, or over the highest of its measured points where its middle has no top (a hollow shell).
  const insidePoints = shape.inside();
  let topAtCentre = shape.topAt(cx, cz);
  if (!Number.isFinite(topAtCentre)) topAtCentre = Math.max(Number.NEGATIVE_INFINITY, ...insidePoints.map(([x, z]) => shape.topAt(x, z)).filter(Number.isFinite));
  const kind = shape.kind || shape.owner;
  // Her top to stand on: its highest point, level, and wider than her foot.
  let highest = Number.NEGATIVE_INFINITY;
  let highestAt: [number, number] = [cx, cz];
  for (const [x, z] of insidePoints) {
    const t = shape.topAt(x, z);
    if (t > highest) { highest = t; highestAt = [x, z]; }
  }
  const upFacing = shape.topNormalAt(highestAt[0], highestAt[1]);
  const standable =
    Number.isFinite(highest) && upFacing !== null && upFacing[1] >= 0.9 && levelWidth(shape, highestAt[0], highestAt[1], highest) >= 2 * FOOT_HALF_WIDTH - 0.02;
  // flat-ok: a reference height for the ground sampler when the collider has no top over its middle: its world box's floor
  const groundAtCentre = sample(cx, cz, Number.isFinite(topAtCentre) ? topAtCentre - 0.05 : shape.min.y + 0.05);
  // A solid whose underside is clear of the ground at its middle stands overhead (a canopy, a lintel): its sides are not at her feet.
  const baseAtCentre = shape.baseAt(cx, cz);
  const banded = Number.isFinite(baseAtCentre) && baseAtCentre > groundAtCentre + 0.3;
  const given = (x: number, z: number): number => shape.topAt(x, z) + LIFT + TIP * (x - cx);
  const height = Number.isFinite(topAtCentre) ? topAtCentre - groundAtCentre : Infinity;
  // `MUTATE=shift-one` / `shift-pole`: this solid alone, if it is the one.
  if (SHIFT_ONE) {
    const one =
      !shiftedOne &&
      kind === SHIFT_ONE.kind &&
      Number(process.env['LGP_SEED']) === SHIFT_ONE.seed &&
      tiltAt(cx, groundAtCentre, cz) >= SHIFT_ONE.minTilt;
    if (one) {
      shiftedOne = true;
      process.stderr.write(`MUTATE=${MUTATE}: the ${kind} at (${cx.toFixed(1)}, ${cz.toFixed(1)}), leaning ${tiltAt(cx, groundAtCentre, cz).toFixed(1)}° with the planet, read ${SHIFT_ONE.by} m east of its collider\n`);
    }
    SHIFT = one ? SHIFT_ONE.by : 0;
  }
  const record: SolidRecord = {
    shape: shape.shape,
    kind: shape.kind,
    owner: shape.owner,
    moving: shape.moving,
    warped: shape.warped,
    banded,
    x: cx,
    z: cz,
    space,
    tilt: tiltAt(cx, groundAtCentre, cz),
    sheared: false,
    soft: softTopped(kind),
    height,
    top: standable && Number.isFinite(topAtCentre) && insidePoints.length > 0 ? fitTop(insidePoints, [cx, cz], given, TIP === 0 ? (x, z) => shape.topNormalAt(x, z) : undefined, shape.own) : null,
    side: null,
  };

  const overNoses = record.top?.anchored === true && STAIRS_RAMP.test(kind);
  if (overNoses) record.top = fitNoses(record.top!, insidePoints, given);

  // `MUTATE=lift-pylon`: this solid's top read higher, if it is the first of its kind whose top pairs.
  if (LIFT_ONE && !liftedOne && record.top && kind === LIFT_ONE.kind && Number(process.env['LGP_SEED']) === LIFT_ONE.seed) {
    const raised = (x: number, z: number): number => given(x, z) + LIFT_ONE.by;
    const asRaised = fitTop(insidePoints, [cx, cz], raised, (x, z) => shape.topNormalAt(x, z), shape.own);
    const lifted = overNoses ? fitNoses(asRaised, insidePoints, raised) : asRaised;
    if (lifted.anchored) {
      liftedOne = true;
      record.top = lifted;
      process.stderr.write(`MUTATE=${MUTATE}: the ${kind} at (${cx.toFixed(1)}, ${cz.toFixed(1)}) read with its top ${LIFT_ONE.by} m over its collider's: worst ${lifted.worst.toFixed(3)} m\n`);
    }
  }

  // --- the sides: at her feet, two passes --------------------------------------
  // Her feet are beside a solid at whatever height she stands or jumps to, so
  // each probe is a world-horizontal line across the collider's own face at a
  // height her feet can be beside it. The first pass keeps, as the solid's
  // own, its top's mesh and every mesh met by a fair share of lines; the
  // second measures against those alone, so a bench beside a wall is not read
  // as the wall sticking out. The collider's face is read off the collider at
  // that height, so a tapering one is held to the section she meets there.
  const yRef = banded ? baseAtCentre : Number.isFinite(topAtCentre) ? topAtCentre - 0.05 : terrainHeight(cx, cz) + 1;
  interface Probe { gx: number; gy: number; gz: number; up: [number, number, number]; tx: number; ty: number; tz: number; level: number; key: string; face: [number, number, number] | null }
  const probes: Probe[] = [];
  for (const [px, pz, nx, nz] of shape.perimeter()) {
    const ground = sample(px + nx * 0.3, pz + nz * 0.3, yRef);
    const up: [number, number, number] = space === SPACE_GARDEN ? upAt(px, ground, pz).toArray() : [0, 1, 0];
    const topHere = shape.topAt(px - nx * 0.05, pz - nz * 0.05);
    // flat-ok: the collider's world box top, for a probe line where no top is found over its edge
    const top = Number.isFinite(topHere) ? topHere : shape.max.y;
    const baseHere = banded ? shape.baseAt(px - nx * 0.05, pz - nz * 0.05) : Number.NEGATIVE_INFINITY;
    const levels: number[] = [...LEVELS];
    if (top - ground < LANDING_REACH && top - ground > 0.15) levels.push(top - ground - 0.05);
    for (const level of levels) {
      const y = ground + level;
      if (y <= baseHere + 0.02 || y >= top - 0.02) continue;
      // Where the collider's face is on this line at this height.
      let fromX = px + nx * REACH;
      let fromZ = pz + nz * REACH;
      let toFace = shape.faceAlong(fromX, y, fromZ, -nx, -nz, 2 * REACH);
      if (toFace === null) continue;
      // **The drawing is asked from REACH out of that face, so the collider is too.** Its outline is at her ankle at
      // its middle; on something tilted and hollow the line at this height can begin inside its outer face, and found
      // the inner one, where the drawing's line, begun further out, found the outer: a flume log tilted 26 degrees
      // read 0.62 m off itself at one probe of 43 (30 Dec 2026).
      for (let k = 0; k < 8; k += 1) {
        // Begun inside the solid itself (within the end of a log tilted 30 degrees, 31 Dec 2026), it met the outer
        // face from behind and took it for the near one, 0.78 m out: it begins outside what it is in.
        const back = toFace < REACH - 1e-4 ? REACH - toFace : outOfSolid(shape, fromX, y, fromZ, nx, nz);
        if (back === 0) break;
        fromX += nx * back;
        fromZ += nz * back;
        toFace = shape.faceAlong(fromX, y, fromZ, -nx, -nz, 2 * REACH) ?? REACH;
      }
      const face = shape.faceNormalAlong(fromX, y, fromZ, -nx, -nz, 2 * REACH);
      // The collider's face met here is a top or an underside (a roof's slope), not a side at her feet: the drawn
      // sides it is held against are only faces steeper than SIDE_MAX_NY, so neither is this one.
      if (face && Math.abs(face[1]) >= SIDE_MAX_NY) continue;
      probes.push({ gx: fromX - nx * toFace - SHIFT, gy: y, gz: fromZ - nz * toFace, up, tx: nx, ty: 0, tz: nz, level, key: `${px},${pz}`, face: face && LEAN_TIP ? [face[0], face[1] - LEAN_TIP * face[0], face[2]] : face });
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
    // Its own meshes: its drawing, where `Physics` says what that is; else
    // its top's and any met by a fair share of lines (a name, and names are
    // not unique — `Shape.own`).
    const own = new Set<string>();
    if (record.top?.anchored) own.add(record.top.mesh);
    for (const [name, count] of firstHits) if (count >= Math.max(2, OWN_SHARE * hits)) own.add(name);
    const ownIds = shape.own;
    const accept = ownIds ? (mesh: number): boolean => ownIds.has(mesh) : (mesh: number): boolean => own.has(soup.names[mesh]!);
    const anyOwn = ownIds ? ownIds.size > 0 : own.size > 0;
    const offsets: number[] = [];
    const radialFaces: [number, number, number][] = [];
    // The collider's own faces at the same probes, the same way: what the drawn side's lean is held against.
    const colliderFaces: [number, number, number][] = [];
    const worldFaces: [number, number, number][] = [];
    const byLevel = new Map<number, [number, number, number][]>();
    const byPoint = new Map<string, [number, number][]>();
    let miss = 0;
    const sideMeshes = new Map<string, number>();
    for (const p of probes) {
      let offset: number | null = null;
      const hit = anyOwn ? across(p, accept) : null;
      if (hit && hit.facing <= 0) {
        offset = REACH - hit.t;
        const name = soup.names[hit.mesh]!;
        sideMeshes.set(name, (sideMeshes.get(name) ?? 0) + 1);
        const nu = hit.nx * p.up[0] + hit.ny * p.up[1] + hit.nz * p.up[2];
        const hx = hit.nx - nu * p.up[0];
        const hz = hit.nz - nu * p.up[2];
        const plan = Math.hypot(hx, hz);
        if (plan > 1e-6) radialFaces.push([hx / plan, hz / plan, nu]);
        if (plan > 1e-6 && p.face) {
          const cu = p.face[0] * p.up[0] + p.face[1] * p.up[1] + p.face[2] * p.up[2];
          const fx = p.face[0] - cu * p.up[0];
          const fz = p.face[2] - cu * p.up[2];
          const fPlan = Math.hypot(fx, fz);
          if (fPlan > 1e-6) colliderFaces.push([fx / fPlan, fz / fPlan, cu]);
        }
        const worldPlan = Math.hypot(hit.nx, hit.nz);
        if (worldPlan > 1e-6) worldFaces.push([hit.nx / worldPlan, hit.nz / worldPlan, hit.ny]);
      } else if (anyOwn) {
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
    const colliderLean = fitLean(colliderFaces, LEAN_MAX_SIN);
    // Only probes with another facing them across the solid (the header's `shift`).
    const facingAnother = (faces: readonly [number, number, number][]): [number, number, number][] =>
      faces.filter(([ax, az]) => faces.some(([bx, bz]) => ax * bx + az * bz < -0.5));
    const ankle = [...byLevel.keys()].sort((p, q) => p - q).map((level) => fitLean(facingAnother(byLevel.get(level)!))).find((fit) => fit !== null) ?? null;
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
      // Against the collider's own sides (the header's `relLean`): the drawn faces' lean less the collider's, fitted alike at the same probes.
      relLean: radial ? Math.asin(Math.min(1, colliderLean ? Math.hypot(radial[1] - colliderLean[1], radial[2] - colliderLean[2]) : Math.hypot(radial[1], radial[2]))) * DEG : null,
      spread: spreads.length ? spreads[Math.floor(spreads.length / 2)]! : 0,
      meshes: [...sideMeshes].sort((p, q) => q[1] - p[1]).slice(0, 2).map(([name]) => name),
    };
  }
  records.push(record);
}
const solidsMs = performance.now() - t1;

// `MUTATE=shift-one` moved one solid. A run that found nothing to move proves
// nothing, and says so by failing.
if (LIFT_ONE && Number(process.env['LGP_SEED']) === LIFT_ONE.seed && !liftedOne) throw new Error(`MUTATE=${MUTATE}: no ${LIFT_ONE.kind} on seed ${LIFT_ONE.seed} has a top paired with its drawing to lift`);
if (SHIFT_ONE) {
  SHIFT = 0;
  if (Number(process.env['LGP_SEED']) === SHIFT_ONE.seed && !shiftedOne) throw new Error(`MUTATE=${MUTATE}: no ${SHIFT_ONE.kind} measured on seed ${SHIFT_ONE.seed} to move`);
}

// --- walk surfaces -------------------------------------------------------------
// There are none: every floor, deck, stair and ramp is a solid made from its
// drawing, measured above with the rest. The document keeps the lists, empty,
// so what reads it need not change.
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
const rampPoints: { x: number; z: number; error: number | null; lean: number; mesh: string }[] = [];
const surfacesMs = 0;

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
