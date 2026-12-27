import { Mesh, Quaternion, Vector3, type Group, type Object3D } from 'three';
import { CAMERA_FACING_YAW } from '../../core/constants';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { unwarpFromSphere, warpToSphere } from '../geo/warp';
import {
  RAIL_RACE_STATION_DECK,
  RAIL_RACE_STATION_FLIGHTS,
  RAIL_RACE_STATION_FOOT,
  RAIL_RACE_STATION_TOWER_PLAN,
  createRailRaceStation,
  type StationFit,
} from '../../art/models/railRaceStation';
import type { Physics } from '../../physics/Physics';
import { stairRampCollider, worldVerticesOf } from '../../physics/stairRamp';
import { PARK_BOUNDARY, edgeInwardAt } from '../boundary';
import { LEASH_HEIGHT, PARK_EDGE_SOLID, openParkEdge } from '../parkEdgeLeash';
import { placedEntry } from '../parkLayout';
import { standOnSphere, terrainHeight, tiltToSphere } from '../terrain';
import { CART_WIDTH_AT_PARK_SCALE } from './dimensions';
import { RailRaceRoute } from './route';
import {
  STATION_BRIDGE_WIDTH,
  STATION_CART_GAP,
  STATION_EDGE_REACH,
  STATION_FLIGHT_COUNT,
  STATION_LANDING_DEPTH,
  STATION_LANE_WIDTH,
  STATION_LIFT_ACROSS,
  STATION_LIFT_ALONG,
  STATION_PLATFORM_WIDTH,
  STATION_RISER,
  STATION_RISERS_PER_FLIGHT,
  STATION_TREAD,
  STATION_SLAB,
  STATION_TRACK_REACH_MAX,
  STATION_TRACK_REACH_MIN,
  STATION_TRACK_RISE_MAX,
} from './stationDimensions';
import { RAIL_RACE_STATION_PLOT_ID } from './stationPlot';
import type { RideLiftSite } from '../lift/RideLift';
import { RIDE_LIFT_HALF_DEPTH } from '../lift/rideLiftDimensions';

/**
 * **Where the Rail Race station stands, and which way round** — the one owner,
 * asked by the builder below and by the invariants.
 *
 * The tower's middle goes {@link STATION_EDGE_REACH} in from the park's edge,
 * on the edge's own inward normal through the plot the layout solved
 * (`railRace/stationPlot.ts` sizes the plot so this is always inside it), and
 * the station faces along that normal: stairs open to the park, bridge to the
 * edge line, platform from there out over the wall to the ride's track. It is mirrored so the first flight
 * climbs on the side the camera looks from: the camera never turns, and three
 * of the five flights are on the first flight's side, so that is the side she
 * is seen climbing.
 */
export interface StationPlacement {
  /** The tower's middle, on the ground. */
  readonly x: number;
  readonly z: number;
  /** Turn about the up so the station's `+Z` points into the park. */
  readonly yaw: number;
  /** First flight on the station's `-X` rather than `+X`. */
  readonly mirror: boolean;
  /** The station's `+X` (after any mirror, the side the first flight is on) and `+Z`, in plan. */
  readonly firstFlightSide: readonly [number, number];
  readonly inward: readonly [number, number];
}

/** The edge's inward normal at (x, z) — `boundary.ts` owns the question. */
const inwardAt = (x: number, z: number): [number, number] => edgeInwardAt(PARK_BOUNDARY, x, z);

const _turn = new Quaternion();
const _end = new Vector3();

/**
 * **How far inside the edge the bridge's end comes down**, for a tower at
 * (x, z) facing `yaw`: the end of the bridge, where the platform starts, as
 * the game draws it — {@link STATION_EDGE_REACH} along the planet from the
 * tower, the station tilted to the tower's up — taken down its own up to the
 * ground. That is the point the park's edge decides about: the leash there
 * stands on the edge line along the local up, so a point is in the park when
 * its foot is.
 *
 * Not simply `distanceToEdge(x, z) - STATION_EDGE_REACH`: the drawing's metres
 * run along the planet, and the park's (x, z) are the ground's own plan, so
 * 8.2 m of station covers less plan the further from the park's middle it
 * stands — half a metre less at 75 m out.
 */
function platformEndInside(x: number, z: number, yaw: number): number {
  const y = terrainHeight(x, z);
  warpToSphere({ x: 0, y: 0, z: -STATION_EDGE_REACH }, _end)
    .applyAxisAngle(_yAxis, yaw)
    .applyQuaternion(tiltToSphere(x, y, z, _turn))
    .add(_at.set(x, y, z));
  // Down its own up (towards the planet's middle) to the lawn: two rounds of
  // "scale to the ground's height there" settle it to well under a millimetre.
  let footX = _end.x;
  let footZ = _end.z;
  for (let round = 0; round < 2; round += 1) {
    const scale = (GROUND_SPHERE_RADIUS + terrainHeight(footX, footZ)) / (GROUND_SPHERE_RADIUS + _end.y);
    footX = _end.x * scale;
    footZ = _end.z * scale;
  }
  return PARK_BOUNDARY.distanceToEdge(footX, footZ);
}
const _yAxis = new Vector3(0, 1, 0); // flat-ok: the station's own local up, turned about before tiltToSphere stands it on the planet
const _at = new Vector3();
const _untilt = new Quaternion();

export function railRaceStationPlacement(): StationPlacement {
  const plot = placedEntry(RAIL_RACE_STATION_PLOT_ID);
  return railRaceStationPlacementAt(plot.x, plot.z);
}

/** {@link railRaceStationPlacement} for a plot whose middle is at (plotX, plotZ) — what the park's layout asks of a candidate. */
export function railRaceStationPlacementAt(plotX: number, plotZ: number): StationPlacement {
  let x = plotX;
  let z = plotZ;
  // Onto the normal at the plan's reach first (the edge is a gentle spline:
  // two steps land within millimetres), then out or in along it until the
  // bridge's end comes down on the edge line itself.
  for (let step = 0; step < 2; step += 1) {
    const [nx, nz] = inwardAt(x, z);
    const off = STATION_EDGE_REACH - PARK_BOUNDARY.distanceToEdge(x, z);
    x += nx * off;
    z += nz * off;
  }
  for (let step = 0; step < 4; step += 1) {
    const [nx, nz] = inwardAt(x, z);
    const short = platformEndInside(x, z, Math.atan2(nx, nz));
    x -= nx * short;
    z -= nz * short;
  }
  const [nx, nz] = inwardAt(x, z);
  const yaw = Math.atan2(nx, nz);
  // A turn of `yaw` about +Y takes local +X to (cos yaw, -sin yaw) in plan.
  const sideX = Math.cos(yaw);
  const sideZ = -Math.sin(yaw);
  // The camera stands off along CAMERA_FACING_YAW (`IsoCamera`), the way a
  // counter turns to face it.
  const mirror = sideX * Math.sin(CAMERA_FACING_YAW) + sideZ * Math.cos(CAMERA_FACING_YAW) < 0;
  const sign = mirror ? -1 : 1;
  return { x, z, yaw, mirror, firstFlightSide: [sideX * sign, sideZ * sign], inward: [nx, nz] };
}

/**
 * A point given in the station's own unmirrored frame (as the art module
 * measures it), placed exactly as the builder below places the drawing:
 * mirrored, bent onto the planet, turned to the station's yaw, tilted to the
 * tower's up and stood at the tower's middle.
 */
function placed(placement: StationPlacement, local: { readonly x: number; readonly y: number; readonly z: number }, out: Vector3): Vector3 {
  const y = terrainHeight(placement.x, placement.z);
  return warpToSphere({ x: placement.mirror ? -local.x : local.x, y: local.y, z: local.z }, out)
    .applyAxisAngle(_yAxis, placement.yaw)
    .applyQuaternion(tiltToSphere(placement.x, y, placement.z, _turn))
    .add(_at.set(placement.x, y, placement.z));
}

/** The exact inverse of {@link placed}: where in the station's own unmirrored frame a drawn point was authored. */
function unplaced(placement: StationPlacement, drawn: { readonly x: number; readonly y: number; readonly z: number }, out: Vector3): Vector3 {
  const y = terrainHeight(placement.x, placement.z);
  tiltToSphere(placement.x, y, placement.z, _untilt).invert();
  out
    .set(drawn.x - placement.x, drawn.y - y, drawn.z - placement.z)
    .applyQuaternion(_untilt)
    .applyAxisAngle(_yAxis, -placement.yaw);
  unwarpFromSphere(out, out);
  if (placement.mirror) out.x = -out.x;
  return out;
}

/**
 * **How the platform meets the track on this park** — the one owner, asked by
 * the game's builder below, by the park's plan (which refuses a station that
 * cannot meet it) and by the invariants.
 *
 * Jim, 17 Dec 2026: *"when climbing the stairs need to lead to a platform that
 * actually joins onto the track with no gap, like the sky ride"*. So the
 * platform runs from the edge line out over the wall to the walk-past ring's
 * innermost track — the one a child can see from it, and the one a cart is
 * going round as she stands there — its far end {@link STATION_CART_GAP} from
 * the side of a cart on that track, and its deck level with that track's
 * rails. Measured in the station's own frame, where the drawing is authored:
 * the innermost lane's rail on the station's middle line, against the drawn
 * deck. The bridge ramps from the top landing to meet it.
 *
 * `refusal` says why a park may not keep this station — the track too near or
 * too far for the drawn platform to stretch to, or too high or low for the
 * bridge to ramp to; the plan's `railRaceBars` builder re-chooses the layout
 * then.
 */
export interface StationPier extends StationFit {
  /** Where along the ring the platform's far end meets the innermost track, metres of arc. */
  readonly ringDistance: number;
  /** Why the plan may not keep this, or null. */
  readonly refusal: string | null;
}

export function railRaceStationPier(walkPast: RailRaceRoute, placement: StationPlacement = railRaceStationPlacement()): StationPier {
  const { top, edge, end } = RAIL_RACE_STATION_DECK;
  const lane = new Vector3();
  const probe = new Vector3();
  // The ring's arc length level with the platform's drawn end, then onto the
  // station's middle line: the innermost lane runs across the station there.
  let at = walkPast.stationOf(placed(placement, { x: 0, y: top, z: end }, probe));
  for (let step = 0; step < 3; step += 1) {
    const x0 = unplaced(placement, walkPast.pointAt(0, at, probe), lane).x;
    const x1 = unplaced(placement, walkPast.pointAt(0, at + 0.5, probe), lane).x;
    if (Math.abs(x1 - x0) < 1e-9) break;
    at = walkPast.wrap(at - (x0 * 0.5) / (x1 - x0));
  }
  unplaced(placement, walkPast.pointAt(0, at, probe), lane);
  const cartHalf = (CART_WIDTH_AT_PARK_SCALE * walkPast.scale) / 2;
  const reach = edge - lane.z - cartHalf - STATION_CART_GAP;
  const lift = lane.y - top;
  const refusal =
    reach < STATION_TRACK_REACH_MIN || reach > STATION_TRACK_REACH_MAX
      ? `the Rail Race station's platform would have to reach ${reach.toFixed(2)} m past the wall to the track ` +
        `(it stretches ${STATION_TRACK_REACH_MIN}-${STATION_TRACK_REACH_MAX} m)`
      : Math.abs(lift) > STATION_TRACK_RISE_MAX
        ? `the Rail Race track runs ${lift.toFixed(2)} m ${lift > 0 ? 'over' : 'under'} the station's top landing ` +
          `where its platform meets it (the bridge ramps ${STATION_TRACK_RISE_MAX} m at most)`
        : null;
  return {
    reach: Math.min(STATION_TRACK_REACH_MAX, Math.max(STATION_TRACK_REACH_MIN, reach)),
    lift: Math.min(STATION_TRACK_RISE_MAX, Math.max(-STATION_TRACK_RISE_MAX, lift)),
    ringDistance: at,
    refusal,
  };
}

/**
 * The walk-past ring, for {@link railRaceStationSiteRefusal}: built at the
 * walk-past ring's scale (`railRace/plan.ts`'s `railRacePlanFrom`) with no arch,
 * because nothing the pier asks of it — where a lane runs, at what height —
 * reads where the arch stands. Its path is the boundary's and its height the
 * terrain's, both fixed for the process, so one serves every candidate.
 */
let siteRing: RailRaceRoute | undefined;

/**
 * **Would the platform of a station on a plot at (plotX, plotZ) meet the
 * track?** — {@link railRaceStationPier}'s refusal for that site, or null.
 * The park's layout asks it of every candidate plot (`procgen/world/parkLayout.ts`'s
 * `validate`), so a site where the track runs too high, too low, too near or
 * too far is passed over there and then rather than refused once the whole
 * layout is built, which costs a restart (CLAUDE.md, "Procgen backtracks on
 * collision, always"). The plan's own refusal stays behind it.
 */
export function railRaceStationSiteRefusal(plotX: number, plotZ: number): string | null {
  return railRaceStationSitePier(plotX, plotZ).refusal;
}

/** {@link railRaceStationPier} for a station on a plot at (plotX, plotZ) — where its platform meets the ring included, which the arch's search asks (`procgen/world/railRace/plan.ts`). */
export function railRaceStationSitePier(plotX: number, plotZ: number): StationPier {
  siteRing ??= new RailRaceRoute(1, { at: 0, decidedBy: [] });
  return railRaceStationPier(siteRing, railRaceStationPlacementAt(plotX, plotZ));
}

/** How far in front of the station's front the path ends: a stride clear of the front landings' posts. */
const ARRIVAL_AHEAD = 1.5;

/**
 * **Where the path arrives at the station** — on the lawn {@link ARRIVAL_AHEAD}
 * in front of the station, straight out from the first flight. The Rail Race
 * has no booth (Jim, 17 Dec 2026: *"just walking up the steps and onto the
 * platform should provide a 'ride it' option"*), so this is the ride's one
 * node in the walk network: where she walks to, to climb up, and where she
 * comes back to the ground after a race (`procgen/world/railRace/plan.ts`'s
 * exit).
 */
export function railRaceStationArrival(placement: StationPlacement = railRaceStationPlacement()): { x: number; z: number } {
  const at = placed(placement, { x: RAIL_RACE_STATION_FOOT.x, y: 0, z: RAIL_RACE_STATION_FOOT.z + ARRIVAL_AHEAD }, new Vector3());
  return { x: at.x, z: at.z };
}

/** The top landing's height, and where along the tower it begins: the back landing's front edge. */
const TOP_LANDING_Y = STATION_FLIGHT_COUNT * STATION_RISERS_PER_FLIGHT * STATION_RISER;
const TOP_LANDING_FRONT_Z = -((2 * STATION_LANDING_DEPTH + (STATION_RISERS_PER_FLIGHT - 1) * STATION_TREAD) / 2) + STATION_LANDING_DEPTH;

/**
 * **Where the Rail Race's lift stands** ({@link STATION_LIFT_ACROSS}): beside
 * the top landing, its middle and its turn given as the station draws them
 * (the lift stands its own foot on the lawn down the planet's up through
 * that, `rideLiftFoot`), its top door turned to the tower and rising to the
 * landing as drawn. Up is the top landing, the bridge and the platform over
 * the wall.
 */
export function railRaceLiftSite(placement: StationPlacement = railRaceStationPlacement()): RideLiftSite {
  const at = (x: number, y: number, z: number): Vector3 => placed(placement, { x, y, z }, new Vector3());
  const middle = at(STATION_LIFT_ACROSS, 0, STATION_LIFT_ALONG);
  // Turned by a point at the middle's own height, never by the sill: the sill
  // is 8.5 m up a frame leant onto the planet, so its (x, z) has slid outwards
  // by 8.5 m x sin(lean) — 2 m on the default park, which turned the lift off
  // its tower: its top stand spot fell inside the landing (check:exits).
  const towards = at(STATION_LIFT_ACROSS - RIDE_LIFT_HALF_DEPTH, 0, STATION_LIFT_ALONG);
  const sill = at(STATION_LIFT_ACROSS - RIDE_LIFT_HALF_DEPTH, TOP_LANDING_Y, STATION_LIFT_ALONG);
  const local = new Vector3();
  return {
    what: "the Rail Race's lift",
    middle: { x: middle.x, y: middle.y, z: middle.z },
    towards: { x: towards.x, y: towards.y, z: towards.z },
    topSill: { x: sill.x, y: sill.y, z: sill.z },
    bottomName: 'Ground',
    topName: 'Rail Race',
    isUp: (x, y, z) => {
      unplaced(placement, { x, y, z }, local);
      return local.y > TOP_LANDING_Y - 1.2 && local.z < TOP_LANDING_FRONT_Z + 0.1 && Math.abs(local.x) < STATION_LANE_WIDTH + 0.3;
    },
    onStairs: (x, y, z) => {
      unplaced(placement, { x, y, z }, local);
      const plan = RAIL_RACE_STATION_TOWER_PLAN;
      // flat-ok: the station's own unbent frame, where its up is y
      // A tap on a rail or a tread's end is just outside the plan; that high up it is no lawn.
      const over = local.y > 1 ? 1 : 0; // flat-ok: the station's own unbent frame, where its up is y
      return local.y > STATION_RISER / 2 && local.y <= TOP_LANDING_Y - 1.2 && Math.abs(local.x) <= plan.halfX + over && local.z >= plan.minZ - over && local.z <= plan.maxZ + over;
    },
  };
}

/**
 * **Where she stands on the platform over the wall**, on its deck in the
 * middle, and the way back to the stairs she faces there (`Player.facing`'s
 * convention: `0` looks along `+Z`). The ride prompt is here, and a race sets
 * her back down here.
 */
export function railRaceStationPlatform(
  pier: StationFit,
  placement: StationPlacement = railRaceStationPlacement(),
): {
  x: number;
  y: number;
  z: number;
  facing: number;
} {
  const { top, edge } = RAIL_RACE_STATION_DECK;
  const at = placed(placement, { x: 0, y: top + pier.lift, z: edge - pier.reach / 2 }, new Vector3());
  return { x: at.x, y: at.y, z: at.z, facing: placement.yaw };
}

/** How far a lamp's middle stands in from the edges of the landing or platform it is on, metres. */
const LAMP_IN = 0.35;

/**
 * **The feet of the station's street lamps**, in the world: two in the back
 * corners of the top landing, either side of the bridge, and two on the
 * platform over the wall, in its corners beside the bridge: she walks between
 * them, and the end by the track is left open.
 */
export function railRaceStationLamps(pier: StationFit, placement: StationPlacement = railRaceStationPlacement()): { readonly landing: Vector3[]; readonly platform: Vector3[] } {
  const { top, bridgeFrom, edge } = RAIL_RACE_STATION_DECK;
  const pair = (x: number, y: number, z: number): Vector3[] => [-1, 1].map((side) => placed(placement, { x: side * x, y, z }, new Vector3()));
  return {
    landing: pair(RAIL_RACE_STATION_TOWER_PLAN.halfX - LAMP_IN, TOP_LANDING_Y, bridgeFrom + LAMP_IN),
    platform: pair(STATION_PLATFORM_WIDTH / 2 - LAMP_IN, top + pier.lift, edge - LAMP_IN),
  };
}

/**
 * **Is this point on the platform, inside the walls that hold her there?** —
 * the one place past the park's edge she may be ({@link holdHerOnThePlatform}).
 * In the station's own frame: over the deck in plan, from the edge line to the
 * far end, and no lower than the deck's slab. Asked by `check:solids`, whose
 * pushes at the edge reach the platform, and by the station's invariant.
 */
export function onRailRaceStationPlatform(
  point: { readonly x: number; readonly y: number; readonly z: number },
  pier: StationFit,
  placement: StationPlacement = railRaceStationPlacement(),
): boolean {
  const { top, edge } = RAIL_RACE_STATION_DECK;
  const at = unplaced(placement, point, new Vector3());
  return (
    Math.abs(at.x) <= STATION_PLATFORM_WIDTH / 2 + PLATFORM_WALL &&
    at.z <= edge + PLATFORM_WALL_INSIDE &&
    at.z >= edge - pier.reach - PLATFORM_WALL &&
    at.y >= top + pier.lift - STATION_SLAB
  );
}

/** How far round a part she may be and still be on it, for the fade, metres. */
const CARRY_SLACK = 0.4;
const _carry = new Vector3();

/**
 * **Is she standing on (or climbing) this part of the station?** — the part
 * named by its fade group (`art/models/railRaceStation.ts`'s
 * `RAIL_RACE_STATION_FADE_GROUPS`), she at her feet. The fade asks it: a part
 * she is on never goes see-through, however much of the station is between
 * the camera and her (Jim, 17 Dec 2026: *"the stairs go transparent even when
 * the player is climbing them, which looks weird"*).
 *
 * A level is the heights from its flight's floor to the landing it climbs to,
 * over the tower's plan; on a landing she is on both the level below and the
 * one above, so the flight she is about to climb is solid before she steps on
 * it. The bridge and the platform are their decks. The frame (the posts)
 * carries nobody.
 */
export function railRaceStationCarries(
  group: string,
  point: { readonly x: number; readonly y: number; readonly z: number },
  pier: StationFit,
  placement: StationPlacement = railRaceStationPlacement(),
): boolean {
  if (group === 'railRace:station:platform') return onRailRaceStationPlatform(point, pier, placement);
  const at = unplaced(placement, point, _carry);
  if (group === 'railRace:station:bridge') {
    const { top, bridgeFrom, edge } = RAIL_RACE_STATION_DECK;
    return (
      Math.abs(at.x) <= STATION_BRIDGE_WIDTH / 2 + CARRY_SLACK &&
      at.z <= bridgeFrom + CARRY_SLACK &&
      at.z >= edge - CARRY_SLACK &&
      at.y >= top + Math.min(0, pier.lift) - CARRY_SLACK
    );
  }
  const level = /^railRace:station:level-(\d+)$/.exec(group);
  const flight = level ? RAIL_RACE_STATION_FLIGHTS[Number(level[1]) - 1] : undefined;
  if (!flight) return false;
  const plan = RAIL_RACE_STATION_TOWER_PLAN;
  return (
    Math.abs(at.x) <= plan.halfX + CARRY_SLACK &&
    at.z >= plan.minZ - CARRY_SLACK &&
    at.z <= plan.maxZ + CARRY_SLACK &&
    at.y >= flight.foot[0].y - CARRY_SLACK &&
    at.y <= flight.top[0].y + CARRY_SLACK
  );
}

/** How thick the walls that hold her on the platform are, metres. */
const PLATFORM_WALL = 0.3;
/** How far into the park the platform's side walls start, overlapping the leash's line, metres. */
const PLATFORM_WALL_INSIDE = 0.6;

/**
 * **The platform holds her in, out over the wall.** The park's edge holds her
 * in everywhere (`parkEdgeLeash.ts`); the platform is the one floor outside
 * it, so the edge is opened above the platform's deck where it crosses the
 * wall (`openParkEdge`), and the platform is walled round instead — along both
 * sides, over the railings, and across the far end where it meets the track,
 * so she can stand right at the track but never step onto it. Undrawn, as the
 * edge is, and named as the edge is ({@link PARK_EDGE_SOLID}): this is the
 * park's edge, run out round the platform.
 *
 * Nothing under the deck outside the edge can be reached: the edge still
 * stands up to the platform's slab across the opening, and the walls stand
 * from the slab's underside up.
 */
function holdHerOnThePlatform(physics: Physics, placement: StationPlacement, pier: StationFit): void {
  const { top, edge } = RAIL_RACE_STATION_DECK;
  const deck = top + pier.lift;
  const far = edge - pier.reach;
  const sillY = deck - STATION_SLAB / 2;
  const half = STATION_PLATFORM_WIDTH / 2;
  const onLine = placed(placement, { x: 0, y: 0, z: edge }, new Vector3());
  const [sideX, sideZ] = placement.firstFlightSide;
  const scratch = new Vector3();
  openParkEdge(physics, {
    x: onLine.x,
    z: onLine.z,
    acrossX: sideX,
    acrossZ: sideZ,
    // To the middle of the side walls, less the half thickness the leash's
    // stretches overlap their neighbours by, so the two meet.
    halfWidth: half + PLATFORM_WALL / 2 + 0.25,
    reach: 6,
    sillAt: (x, z) => {
      const across = Math.abs((x - onLine.x) * sideX + (z - onLine.z) * sideZ);
      return placed(placement, { x: Math.min(across, half), y: sillY, z: edge }, scratch).clone();
    },
  });
  const R = physics.R;
  const bottom = deck - STATION_SLAB;
  const height = LEASH_HEIGHT;
  const turn = new Quaternion().setFromAxisAngle(_yAxis, placement.yaw);
  const tilt = new Quaternion();
  const wall = (x: number, z: number, halfX: number, halfZ: number): void => {
    const centre = placed(placement, { x, y: bottom + height / 2, z }, new Vector3());
    const ground = placed(placement, { x, y: 0, z }, scratch);
    tiltToSphere(ground.x, ground.y, ground.z, tilt).multiply(turn);
    physics.addStatic(
      R.ColliderDesc.cuboid(halfX, height / 2, halfZ).setTranslation(centre.x, centre.y, centre.z).setRotation(tilt),
      PARK_EDGE_SOLID,
    );
  };
  const sideFrom = edge + PLATFORM_WALL_INSIDE;
  const sideTo = far - PLATFORM_WALL;
  for (const side of [-1, 1]) {
    wall(side * (half + PLATFORM_WALL / 2), (sideFrom + sideTo) / 2, PLATFORM_WALL / 2, (sideFrom - sideTo) / 2);
  }
  wall(0, far - PLATFORM_WALL / 2, half + PLATFORM_WALL, PLATFORM_WALL / 2);
}

/**
 * Builds the station where {@link railRaceStationPlacement} says, its platform
 * fitted to the track ({@link railRaceStationPier}), stood on the planet, and
 * makes everything drawn solid: her own drawing's triangles, so every tread,
 * landing, rail and post is solid exactly where it is drawn. She can climb it
 * and walk out to the track; the park's edge still holds her in, however high
 * she is — run out round the platform ({@link holdHerOnThePlatform}).
 */
export function buildRailRaceStation(physics: Physics, pier: StationFit): Group {
  const placement = railRaceStationPlacement();
  const group = createRailRaceStation(placement.mirror, pier);
  group.position.set(placement.x, terrainHeight(placement.x, placement.z), placement.z);
  group.rotation.y = placement.yaw;
  standOnSphere(group);
  // Every flight is one smooth ramp to her body (Jim, 17 Dec 2026: "walking up
  // stairs is slow and awkward ... model them for physics as slopes instead,
  // and just render stairs"); everything else is solid exactly as drawn.
  const flights = new Set(RAIL_RACE_STATION_FLIGHTS.map((flight) => flight.name));
  const asDrawn: Object3D[] = [];
  group.traverse((node) => {
    if (node instanceof Mesh && !flights.has(node.name)) asDrawn.push(node);
  });
  physics.solid(asDrawn, 'mesh', 'rail race station');
  for (const flight of RAIL_RACE_STATION_FLIGHTS) {
    const drawn = group.getObjectByName(flight.name);
    if (!drawn) throw new Error(`railRace: the station has no '${flight.name}' to make a ramp of`);
    const there = (p: Vector3): Vector3 => placed(placement, p, new Vector3());
    physics.addStatic(
      stairRampCollider(physics.R, {
        drawn: worldVerticesOf(drawn),
        foot: [there(flight.foot[0]), there(flight.foot[1])],
        top: [there(flight.top[0]), there(flight.top[1])],
      }),
      'rail race station',
      { warped: true },
    );
  }
  holdHerOnThePlatform(physics, placement, pier);
  return group;
}
