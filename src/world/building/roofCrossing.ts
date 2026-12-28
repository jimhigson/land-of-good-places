import type { Vector3 } from 'three';
import {
  BUILDING_HALF_X,
  BUILDING_HALF_Z,
  BUILDING_WALL_THICKNESS,
  PLAYER_RADIUS,
} from '../../core/constants';
import { CASTLE_MERLON_DEPTH } from './castleMasonry';
import {
  CASTLE_WALL_HEIGHT,
  castleToWorld,
  facadeRoofToGarden,
  gardenToFacadeRoof,
  ROOF_EDGE_X,
  ROOF_EDGE_Z,
  ROOF_PARAPET_THICKNESS,
  worldToCastle,
} from './layout';
import { ROOF_BATTLEMENT_TOP } from './Shell';

/**
 * **Over the battlements, by air** — Jim, 28 December 2026: *"I just used the
 * jetpack to fly to the roof of the castle but it didn't switch to that space.
 * It should do."*
 *
 * The castle's roof out in the park and the roof garden are two places
 * (`floors.ts`). This says when she has come onto the one, when she has flown
 * off the other, and where on each that is; `Building` does the change of space.
 *
 * The two edges stand well apart, so nothing flickers: she comes in once she is
 * inside the merlons, and is put out clear of them, two metres further out.
 */

/** A spot on a roof, floor-local, and how high over its floor, metres. */
export interface RoofSpot {
  readonly x: number;
  readonly z: number;
  readonly up: number;
}

/** Which battlement she goes over: out along `x` or `z`, on its `side`. */
export interface RoofFace {
  readonly axis: 'x' | 'z';
  readonly side: 1 | -1;
}

/** She is on her way down to the roof, not passing high over it, lower than this, metres: over the merlons and under her own height again. */
const COMING_IN = 2.5;
/** Under the paving by more than this she is in the courtyard below it, or has fallen past it, metres. */
const UNDER_THE_ROOF = 1;
/** Slack on a body stood against stone, metres. */
const SLACK = 0.1;
/** Clear air between her and the merlons where she is put outside, metres. */
const CLEAR_OF_THE_WALL = 0.5;

/** The middle line of the battlement out in the park, and how near it her middle gets from inside. */
const FACADE_EDGE_X = BUILDING_HALF_X + BUILDING_WALL_THICKNESS / 2;
const FACADE_EDGE_Z = BUILDING_HALF_Z + BUILDING_WALL_THICKNESS / 2;
const AT_THE_MERLONS = CASTLE_MERLON_DEPTH / 2 + PLAYER_RADIUS;
/** The furthest out she can stand in the roof garden: against the kerb. */
const STANDING_X = ROOF_EDGE_X - ROOF_PARAPET_THICKNESS - PLAYER_RADIUS - SLACK;
const STANDING_Z = ROOF_EDGE_Z - ROOF_PARAPET_THICKNESS - PLAYER_RADIUS - SLACK;

const clamp = (value: number, most: number): number => Math.min(most, Math.max(-most, value));

/** Is she, at `world`, on the castle's roof out in the park, or just over it? */
export function isOnFacadeRoof(world: Readonly<Vector3>, scratch: Vector3): boolean {
  const at = worldToCastle(world, scratch);
  const up = at.y - CASTLE_WALL_HEIGHT;
  return (
    up > -UNDER_THE_ROOF &&
    up < COMING_IN &&
    Math.abs(at.x) < FACADE_EDGE_X - AT_THE_MERLONS + SLACK &&
    Math.abs(at.z) < FACADE_EDGE_Z - AT_THE_MERLONS + SLACK
  );
}

/** Flown to by a tap (`TapNavigator.ontoRoof`), this far in from where she first comes over, metres. */
const WELL_OVER = 0.6;

/** A tap on the castle's battlement out in the park means the roof behind it: moves `world` in over it. Anywhere else is left. */
export function inOverBattlement(world: Vector3, scratch: Vector3): void {
  const at = worldToCastle(world, scratch);
  const edgeX = FACADE_EDGE_X + BUILDING_WALL_THICKNESS;
  const edgeZ = FACADE_EDGE_Z + BUILDING_WALL_THICKNESS;
  if (at.y < CASTLE_WALL_HEIGHT - COMING_IN || Math.abs(at.x) > edgeX || Math.abs(at.z) > edgeZ) return;
  at.x = clamp(at.x, FACADE_EDGE_X - AT_THE_MERLONS - WELL_OVER);
  at.z = clamp(at.z, FACADE_EDGE_Z - AT_THE_MERLONS - WELL_OVER);
  castleToWorld(at, world);
}

/** The spot in the roof garden for where she is over the castle's roof out in the park, inside its battlement. */
export function gardenSpotFor(world: Readonly<Vector3>, scratch: Vector3): RoofSpot {
  const at = worldToCastle(world, scratch);
  const { x, z } = facadeRoofToGarden(at.x, at.z);
  return { x: clamp(x, STANDING_X), z: clamp(z, STANDING_Z), up: Math.max(0, at.y - CASTLE_WALL_HEIGHT) };
}

/**
 * Has she gone over the roof garden's battlement — which one, or null?
 *
 * The guard over the merlons (`addRoofGuard`) holds everybody in, at every
 * height a jump or a bounce reaches. So over their tops, **flying at it is
 * going over it**; and wherever she is past it, or under the roof, she is off
 * the roof, whatever took her there: there is nothing out there to land on.
 */
export function faceFlownOver(spot: RoofSpot, asked: { readonly x: number; readonly z: number }, flying: boolean): RoofFace | null {
  const past = { x: Math.abs(spot.x) - ROOF_EDGE_X, z: Math.abs(spot.z) - ROOF_EDGE_Z };
  const outer = past.x > past.z ? 'x' : 'z';
  if (spot.up < -UNDER_THE_ROOF) return { axis: outer, side: spot[outer] < 0 ? -1 : 1 };
  if (spot.up < ROOF_BATTLEMENT_TOP) return null;
  if (past[outer] > 0) return { axis: outer, side: spot[outer] < 0 ? -1 : 1 };
  if (!flying) return null;
  let face: RoofFace | null = null;
  let most = 0;
  for (const axis of ['x', 'z'] as const) {
    const side = spot[axis] < 0 ? -1 : 1;
    const outward = asked[axis] * side;
    if (past[axis] > -AT_THE_MERLONS - SLACK && outward > most) {
      face = { axis, side };
      most = outward;
    }
  }
  return face;
}

/**
 * Where outside the castle she may come out over `face`, castle-local, best
 * first: straight over the wall from where she was, then along it towards its
 * middle, clear of the corner towers.
 */
export function* spotsOutside(face: RoofFace, spot: RoofSpot): Generator<{ readonly x: number; readonly y: number; readonly z: number }> {
  const over = gardenToFacadeRoof(spot.x, spot.z);
  const y = CASTLE_WALL_HEIGHT + Math.max(spot.up, ROOF_BATTLEMENT_TOP);
  const along = face.axis === 'x' ? clamp(over.z, BUILDING_HALF_Z) : clamp(over.x, BUILDING_HALF_X);
  const edge = face.axis === 'x' ? FACADE_EDGE_X : FACADE_EDGE_Z;
  const out = face.side * (edge + AT_THE_MERLONS + CLEAR_OF_THE_WALL);
  const steps = Math.ceil(Math.abs(along) / 0.25);
  for (let i = 0; i <= steps; i += 1) {
    const at = steps === 0 ? along : along * (1 - i / steps);
    yield face.axis === 'x' ? { x: out, y, z: at } : { x: at, y, z: out };
  }
}
