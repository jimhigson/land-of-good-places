import { Quaternion, Vector3 } from 'three';
import { terrainHeight } from '../terrain';
import { Geo, PLANET_RADIUS } from './Geo';
import { arcToSegment, geodesicLerp } from './geodesic';
import { groundRadiusToward } from './ground';
import { sphereUpAt, unwarpFromSphere, warpToSphere } from './warp';

/**
 * **Where a thing is in the park: a point on the sphere, in the park's own
 * polar chart.**
 *
 * Jim, 20 December 2026: *"We can't work on a plane. It has to be on a sphere
 * from day one, using coordinates suitable for a sphere."* Every outdoor
 * position is stored and planned as one of these, and turned into three.js
 * world coordinates in exactly one place ({@link worldOf}), where it is drawn
 * or handed to physics.
 *
 * ## The coordinate
 *
 * `geo/Chart.ts`'s {@link PARK_CHART}: azimuthal equidistant about the park's
 * centre. `(parkX, parkZ)` is the bearing from the centre times the distance
 * walked along the ground to get there — so `hypot(parkX, parkZ)` is exactly
 * how far the point is from the centre on foot, and `atan2(parkX, parkZ)` its
 * bearing (0 along `+Z`, a quarter turn along `+X`, the same yaw `Player.facing`
 * keeps). The map is `warp.ts`'s exponential map, read about the park's centre;
 * this file asks it rather than keeping a copy.
 *
 * Today's world `(x, z)` is a different chart of the same ground — orthographic,
 * the straight-down shadow — and the two agree at the centre and drift apart
 * outward. That is why the fields are called `parkX`/`parkZ` and not `x`/`z`:
 * a world column cannot be passed where a park point is wanted, or back, without
 * a compile error at the site.
 *
 * ## What the chart is and is not good for
 *
 * A chart is a way of **naming** places and laying out grids, not of measuring
 * between them. Its radial is exact; its tangential reads long by
 * `θ / sin θ` (θ = arc / R): **2.4% at 74 m, 5.3% at 110 m** on R = 198, 1.9% and
 * 4.2% on R = 220. So every distance, clearance, turning radius and area is
 * measured on the sphere — {@link arcBetween}, {@link arcToRun} — never with
 * `hypot` over chart components, and `check:flat-primitives` refuses the latter
 * outside this directory (`CHART_FLAT`).
 *
 * ## The trap: a chart distance reads LONG
 *
 * Every scale factor of this chart is at least 1, so the chart distance between
 * two points is **never shorter** than the walk between them. The orthographic
 * plan it replaces is the opposite (its radial reads short by `cos θ`), and a
 * good deal of code leans on that: "farther than the reach in plan, so certainly
 * clear" was a sound keep-apart shortcut on the old plan and is **unsound** on
 * this one. So the two bounds are named for what they promise —
 * {@link arcAtMost} for a cheap *within* test, {@link arcAtLeast} for a cheap
 * *keep-apart* test — and neither is carried over from the old plan by habit.
 *
 * ## Outdoors only
 *
 * The castle's floors, the hotel and the other rooms stand hundreds of metres
 * off in their own flat frames (`world/spaces.ts`). A park point is the garden;
 * a room keeps its own coordinates.
 */
export interface ParkPoint {
  readonly parkX: number;
  readonly parkZ: number;
  /** Type-only brand: a park point is made by this file, never by a literal. */
  readonly [PARK_POINT]: true;
}
declare const PARK_POINT: unique symbol;

const R = PLANET_RADIUS;

/** Past this many metres from the centre a cap is no longer geodesically convex, and {@link arcAtLeast} would lie. */
const CONVEX_REACH = (Math.PI / 2) * R;

const _local = /* @__PURE__ */ new Vector3();
const _dir = /* @__PURE__ */ new Vector3();
const _ga = /* @__PURE__ */ new Geo();
const _gb = /* @__PURE__ */ new Geo();
const _gp = /* @__PURE__ */ new Geo();

function make(parkX: number, parkZ: number): ParkPoint {
  // A NaN position defeats every `<` it meets and reads as "clear" to all of
  // them — CLAUDE.md's "green can mean incapable of failing" — so it stops here.
  if (!Number.isFinite(parkX) || !Number.isFinite(parkZ)) {
    throw new Error(`parkPoint: (${parkX}, ${parkZ}) is not a place in the park`);
  }
  return { parkX, parkZ } as ParkPoint;
}

/** A park point from its chart metres. */
export function parkPoint(parkX: number, parkZ: number): ParkPoint {
  return make(parkX, parkZ);
}

/** The point `arc` metres along the ground from the centre, on `bearing` (radians; 0 along `+Z`, π/2 along `+X`). */
export function parkPolar(bearing: number, arc: number): ParkPoint {
  if (!(arc >= 0)) throw new Error(`parkPolar: ${arc} m is not a distance from the centre`);
  return make(arc * Math.sin(bearing), arc * Math.cos(bearing));
}

/** How far from the park's centre, walked along the ground. Exact: the chart's radial is true. */
export function arcFromCentre(p: ParkPoint): number {
  return Math.hypot(p.parkX, p.parkZ);
}

/** The bearing from the park's centre: 0 along `+Z`, π/2 along `+X`. */
export function bearingFromCentre(p: ParkPoint): number {
  return Math.atan2(p.parkX, p.parkZ);
}

/**
 * The unit direction from the planet's centre through `p` — which is also the
 * local up there. A direction is the same in world and planet-centred space.
 */
export function directionOf(p: ParkPoint, target: Vector3): Vector3 {
  return sphereUpAt(_local.set(p.parkX, 0, p.parkZ), target);
}

/** The park point straight below (or above) a unit direction from the planet's centre. */
export function parkPointOfDirection(direction: Readonly<Vector3>): ParkPoint {
  return parkPointOfWorld(direction.x * R, direction.y * R - R, direction.z * R);
}

/**
 * **The park point under a world position** — on the planet's radial through
 * it, so a point on a roof, a rail or a balloon string names the same place as
 * the ground beneath it along the local up (not the ground straight down world
 * `y`, which is the orthographic plan's column and a different place).
 */
export function parkPointOfWorld(x: number, y: number, z: number): ParkPoint {
  unwarpFromSphere(_local.set(x, y, z), _local);
  return make(_local.x, _local.z);
}

/** The radius of the ground under `p` — the cap plus the terrain's waves — from the planet's centre. */
export function groundRadiusAt(p: ParkPoint): number {
  return groundRadiusToward(directionOf(p, _dir));
}

/**
 * **THE conversion to three.js world coordinates.** The point `altitude` metres
 * up the local vertical from the ground at `p` (the terrain's waves included).
 *
 * Every outdoor position meets the scene and the physics world here and only
 * here — where it is drawn, or handed to a collider. Nothing else turns a park
 * point into `x`, `y`, `z`.
 */
export function worldOf(p: ParkPoint, altitude: number, target: Vector3): Vector3 {
  const lift = groundRadiusAt(p) - R + altitude;
  return warpToSphere(_local.set(p.parkX, lift, p.parkZ), target);
}

/** {@link worldOf}, as a planet-centred {@link Geo}. */
export function geoOf(p: ParkPoint, altitude: number, target: Geo): Geo {
  return target.setFromWorldVector(worldOf(p, altitude, _local));
}

/** The point on the planet's smooth cap (radius {@link PLANET_RADIUS}) on `p`'s bearing: what ground measures are taken on. */
function onCap(p: ParkPoint, target: Geo): Geo {
  directionOf(p, _dir);
  return target.set(_dir.x * R, _dir.y * R, _dir.z * R);
}

/**
 * **How far a child walks from `a` to `b`** — the great-circle distance along
 * the planet's cap, the same surface `boot/claimSurface.ts` measures claims on
 * (the terrain's waves move a point's height, never its bearing).
 */
export function arcBetween(a: ParkPoint, b: ParkPoint): number {
  return onCap(a, _ga).arcTo(onCap(b, _gb));
}

/** **How far `p` is from the geodesic run from `a` to `b`**, along the ground (`geodesic.ts`'s `arcToSegment`). */
export function arcToRun(p: ParkPoint, a: ParkPoint, b: ParkPoint): number {
  return arcToSegment(onCap(p, _gp), onCap(a, _ga), onCap(b, _gb), R);
}

/** The point `t` of the way along the geodesic from `a` to `b` (0 at `a`, 1 at `b`). */
export function alongRun(a: ParkPoint, b: ParkPoint, t: number): ParkPoint {
  geodesicLerp(onCap(a, _ga), onCap(b, _gb), t, _gp);
  return parkPointOfWorld(_gp.cx, _gp.cy - R, _gp.cz);
}

/**
 * **An upper bound on the walk from `a` to `b`, for a cheap "within" test** —
 * the chart distance, which is never shorter than the walk. If this is inside a
 * reach, the walk certainly is; if it is not, ask {@link arcBetween}.
 */
export function arcAtMost(a: ParkPoint, b: ParkPoint): number {
  return Math.hypot(b.parkX - a.parkX, b.parkZ - a.parkZ);
}

/**
 * **A lower bound on the walk from `a` to `b`, for a cheap "keep apart" test.**
 *
 * The chart distance shrunk by the chart's smallest scale inside the cap the two
 * points stand in: `sin θ / θ` at the farther one's distance from the centre. A
 * geodesic between two points of a cap smaller than a hemisphere stays inside
 * it, so its chart image is at most `1 / (sin θ / θ)` times its length. If this
 * is beyond a reach, the walk certainly is; if not, ask {@link arcBetween}.
 */
export function arcAtLeast(a: ParkPoint, b: ParkPoint): number {
  const reach = Math.max(arcFromCentre(a), arcFromCentre(b));
  if (reach >= CONVEX_REACH) {
    throw new Error(
      `arcAtLeast: a point ${reach.toFixed(1)} m from the centre is past the ${CONVEX_REACH.toFixed(1)} m ` +
        'where a cap stops being convex, so the chart gives no lower bound there',
    );
  }
  const theta = reach / R;
  return arcAtMost(a, b) * (theta < 1e-12 ? 1 : Math.sin(theta) / theta);
}

// ------------------------------------------------------------ own metres

const _tangent = /* @__PURE__ */ new Vector3();
const _tilt = /* @__PURE__ */ new Quaternion();
const LOCAL_UP = /* @__PURE__ */ new Vector3(0, 1, 0);

/**
 * **The plane a rigid thing standing at a park point is built in.**
 *
 * A building, a booth or a turret is drawn flat in its own frame and leant whole
 * onto the ground at its foot (`terrain.ts`'s `placeOnSphere`, `Frame.setFromBearing`
 * at bearing zero), so its corners lie on the tangent plane there, at the
 * ground's own radius, and not on the curved ground. A footprint is written in
 * those metres. Make one per thing and keep it: building it asks the ground.
 */
export interface OwnFrame {
  readonly centre: ParkPoint;
  /** The ground's radius at the foot — the plane's distance from the planet's centre. */
  readonly radius: number;
  /** Unit up at the foot, and the two tangent axes: local `+X`, local `+Z`. */
  readonly up: Readonly<Vector3>;
  readonly east: Readonly<Vector3>;
  readonly north: Readonly<Vector3>;
}

/** The own frame of a rigid thing standing at `centre`. At the park's centre its axes are the chart's. */
export function ownFrame(centre: ParkPoint): OwnFrame {
  const up = directionOf(centre, new Vector3());
  _tilt.setFromUnitVectors(LOCAL_UP, up);
  return {
    centre,
    radius: groundRadiusToward(up),
    up,
    east: new Vector3(1, 0, 0).applyQuaternion(_tilt),
    north: new Vector3(0, 0, 1).applyQuaternion(_tilt),
  };
}

/** Metres in a thing's own frame: `u` along its `+X`, `v` along its `+Z`. */
export interface OwnMetres {
  u: number;
  v: number;
}

/**
 * **Where `p` lies in the own metres of a rigid thing** — the question every
 * footprint, doormat and corner turret asks. The ground direction of `p` is
 * carried out to the thing's plane (the gnomonic map about its foot) and read
 * along its axes: the planar form of `Frame.toLocal` for a point on the ground.
 * Its inverse is {@link atOwnMetres}.
 *
 * These are metres of the thing's own plane. They are not a walk along the
 * ground — {@link arcBetween} is — and part from it by `d³ / 3R²`: a centimetre
 * at 18 m, ten at 25 m.
 */
export function inOwnMetres(frame: OwnFrame, p: ParkPoint, target: OwnMetres = { u: 0, v: 0 }): OwnMetres {
  directionOf(p, _dir);
  const facing = _dir.dot(frame.up);
  if (!(facing > 0)) {
    throw new Error(`inOwnMetres: (${p.parkX}, ${p.parkZ}) is over the horizon of (${frame.centre.parkX}, ${frame.centre.parkZ})`);
  }
  const scale = frame.radius / facing;
  target.u = _dir.dot(frame.east) * scale;
  target.v = _dir.dot(frame.north) * scale;
  return target;
}

/** The inverse of {@link inOwnMetres}: the ground under `(u, v)` of a thing's own plane. */
export function atOwnMetres(frame: OwnFrame, u: number, v: number): ParkPoint {
  _tangent.copy(frame.up).multiplyScalar(frame.radius).addScaledVector(frame.east, u).addScaledVector(frame.north, v).normalize();
  return parkPointOfDirection(_tangent);
}

// ------------------------------------------------- world columns (transitional)

/**
 * **The park point under a world column** — how code that still holds a world
 * `(x, z)` asks a question of something already on park points.
 *
 * Transitional, and deliberately named for it: every caller is code the
 * migration has not reached yet, and the stage that converts it deletes the
 * call. The ground in that column is read from `terrainHeight`, so the answer
 * is the ground a child would stand on there.
 */
export function parkPointOfColumn(x: number, z: number): ParkPoint {
  return parkPointOfWorld(x, terrainHeight(x, z), z);
}

/** A world column, `x` and `z`. */
export interface WorldColumn {
  x: number;
  z: number;
}

/**
 * **The world column a park point's ground stands in** — the other half of
 * {@link parkPointOfColumn}, for readers not yet on park points. Through
 * {@link worldOf}, the one conversion.
 */
export function columnOf(p: ParkPoint, target: WorldColumn = { x: 0, z: 0 }): WorldColumn {
  worldOf(p, 0, _local);
  target.x = _local.x;
  target.z = _local.z;
  return target;
}
