import { type Box3, Object3D, Ray, type Sphere, Vector3 } from 'three';
import type { GroundClaims } from '../../boot/groundClaims';
import { PLAYER_RADIUS } from '../../core/constants';
import { angleDelta } from '../../core/mathUtils';
import type { Physics } from '../../physics/Physics';
import type { ObstacleTops } from '../balloon/route';
import { edgeRadiusAt, PARK_BOUNDARY } from '../boundary';
import { distanceToPath } from '../pathGraph';
import { distanceToBuiltSolids } from '../paths';
import { PARK_EDGE_SOLID } from '../parkEdgeLeash';
import { savedAnswer } from '../prebuilt/answers';
import { groundRadiusAt, liftFromGround, terrainHeight, terrainNormal } from '../terrain';
import { faceOnGround } from '../up';
import { PICNIC_LAYOUTS, SKY_MIDDLE, type PicnicLayout } from './picnicPlan';

/**
 * **Where the fireworks' picnic area goes** — the balloon deck's way
 * (`balloon/site.ts`): no solve and no checked-in park changed. Every point of
 * a metre grid is tried against the park as built, and the best open lawn wins,
 * so the same park always has its tables in the same place.
 *
 * Measured over the sixteen checked-in parks, a clear round of lawn 7 m across
 * its radius stands on every one (31 spots on the tightest), so every park gets
 * five tables; the three-table layout is there for a park that has only 5.5 m.
 */

export const PICNIC_FEATURE = 'fireworksPicnic';

const GRID = 1;
/** How far inside the wall the area's edge stays, metres. */
const INSIDE_THE_WALL = 2.5;
/** How clear of a path's edge the area's edge stays, metres. */
const OFF_THE_PATH = 0.4;
/** How far its edge stays from another tap target's reach, metres. */
const FROM_OTHER_TARGETS = 1;
/** What must be clear over it, metres: a lantern, and a camera over the children's heads. */
const COLUMN = 4;
/** What is only drawn must be higher than this over the lawn, metres: a string of lights over a child on somebody's shoulders. */
const OVER_HEADS = 4;
/** The most the lawn may rise or fall from its middle to its edge, metres. */
const MOST_UNEVEN = 0.55;
/** How far a rug reaches from its middle, and the most the lawn under it may come away from it, metres: less than its cloth is thick. */
const RUG_REACH = 1.3;
const MOST_ROLL = 0.009;
/** How far the walk in from a path may be, metres, and the gap it needs: her, with room for a wheelchair. */
const LONGEST_WALK_IN = 26;
export const WALK_IN_HALF_WIDTH = PLAYER_RADIUS + 0.15;
/** The share of the way out to the wall it likes best: out from the middle, so the park lies in front of the tables. */
export const BEST_SHARE = 0.68;
/** What a sky wholly hidden behind the castle costs a spot: more than anything else about it can. */
export const HIDDEN_COST = 60;

export interface PicnicSite {
  readonly x: number;
  readonly z: number;
  /** The way the benches face, radians as `Player.facing`: in over the park, where the fireworks are. */
  readonly facing: number;
  readonly layout: PicnicLayout;
}

export interface PicnicAsk {
  readonly physics: Physics;
  readonly claims: GroundClaims | null;
  readonly drawn: ObstacleTops;
  readonly targets: readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[];
  /** Big things to see round that a ray slips through the middle of: the ferris wheel. */
  readonly screens: readonly Sphere[];
  /** Buildings whose solids stop lower than they are drawn: the castle and the hotel. */
  readonly buildings: readonly Box3[];
  /** Points along rails that run overhead (the Skyride's), to keep from under. */
  readonly rails: readonly { readonly x: number; readonly z: number }[];
}

/**
 * Does something with a tap target reaching `reach` round (x, z) leave the lawn
 * kept for the picnic (`procgen/world/keptLawns.ts`) free to be used? The same
 * distance {@link refusalAt} holds it to.
 */
export function clearOfPicnicLawn(claims: GroundClaims, x: number, z: number, reach: number): boolean {
  return claims.claimsOf(PICNIC_FEATURE).every(({ shape }) => shape.shape !== 'disc' || Math.hypot(x - shape.x, z - shape.z) >= shape.radius + reach + FROM_OTHER_TARGETS);
}

/** What stands in the way of the sky. */
export type SkyAsk = Pick<PicnicAsk, 'physics' | 'screens' | 'buildings'>;

export interface PicnicSearch {
  readonly site: PicnicSite | null;
  /** How much of the fireworks' sky is hidden from the benches, 0..1. */
  readonly hidden: number;
  readonly refusals: Readonly<Record<string, number>>;
}

/** The last search, for an instrument to report: where the area went and why the other spots were not taken. */
export let lastPicnicSearch: PicnicSearch | null = null;

export function findPicnicSite(ask: PicnicAsk): PicnicSearch {
  return (lastPicnicSearch = search(ask));
}

/** Where this park's picnic area goes ({@link findPicnicSite}), saved with the park (`prebuilt/answers.ts`). */
export function parkPicnicSite(ask: () => PicnicAsk): PicnicSite | null {
  const saved = savedAnswer(
    'picnicSite',
    () => {
      const { site } = findPicnicSite(ask());
      return site ? { x: site.x, z: site.z, facing: site.facing, layout: PICNIC_LAYOUTS.indexOf(site.layout) } : null;
    },
    (answer) => answer === null || PICNIC_LAYOUTS[answer.layout] !== undefined,
  );
  return saved ? { ...saved, layout: PICNIC_LAYOUTS[saved.layout] as PicnicLayout } : null;
}

function search(ask: PicnicAsk): PicnicSearch {
  const refusals: Record<string, number> = {};
  const extent = PARK_BOUNDARY.extent;
  // Where ground is kept for it already, there or as near as will do: a path leads there.
  const keptFor = ask.claims?.claimsOf(PICNIC_FEATURE)[0]?.shape;
  for (const layout of PICNIC_LAYOUTS) {
    let best: PicnicSite | null = null;
    let bestHidden = 1;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let x = Math.ceil(extent.minX / GRID) * GRID; x <= extent.maxX; x += GRID) {
      for (let z = Math.ceil(extent.minZ / GRID) * GRID; z <= extent.maxZ; z += GRID) {
        if (!PARK_BOUNDARY.contains(x, z)) continue;
        const share = Math.hypot(x, z) / Math.max(1, edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x)));
        const far = keptFor?.shape === 'disc' ? Math.hypot(keptFor.x - x, keptFor.z - z) * 2 : Math.abs(share - BEST_SHARE) * 14;
        if (far >= bestScore) continue;
        const why = refusalAt(ask, layout, x, z);
        if (why !== null) {
          refusals[why] = (refusals[why] ?? 0) + 1;
          continue;
        }
        const way = walkIn(ask.physics, layout, x, z);
        if (way === null) {
          refusals['no way in from a path'] = (refusals['no way in from a path'] ?? 0) + 1;
          continue;
        }
        const view = bestView(ask, layout, x, z);
        if (view === null) {
          refusals['the lawn rolls under a rug'] = (refusals['the lawn rolls under a rug'] ?? 0) + 1;
          continue;
        }
        const { facing, hidden } = view;
        const { walk } = way;
        const score = far + walk * 0.35 + hidden * HIDDEN_COST + Math.abs(angleDelta(Math.atan2(-x, -z), facing)) * TURN_COST;
        if (score < bestScore) {
          bestScore = score;
          best = { x, z, facing, layout };
          bestHidden = hidden;
        }
      }
    }
    if (best) return { site: best, hidden: bestHidden, refusals };
  }
  return { site: null, hidden: 1, refusals };
}

/**
 * Why the lawn itself will not do for `layout` at (x, z), or null if it will:
 * what the generator asks before it plants round it (`procgen/world/keptLawns.ts`),
 * and this search asks again of the park as built.
 */
export function groundRefusal(layout: PicnicLayout, x: number, z: number): string | null {
  const radius = layout.radius;
  if (PARK_BOUNDARY.distanceToEdge(x, z) < radius + INSIDE_THE_WALL) return 'too near the wall';
  if (distanceToPath(x, z) < radius + OFF_THE_PATH) return 'on a path';
  // Where a building is still to be built, nothing solid says so yet.
  if (distanceToBuiltSolids(x, z) < radius) return 'by a building';
  const middle = groundRadiusAt(x, z);
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * Math.PI * 2;
    if (Math.abs(groundRadiusAt(x + Math.sin(a) * radius, z + Math.cos(a) * radius) - middle) > MOST_UNEVEN) return 'not level';
  }
  return null;
}

/** Why `layout` may not stand at (x, z), or null if it may. */
function refusalAt(ask: PicnicAsk, layout: PicnicLayout, x: number, z: number): string | null {
  const radius = layout.radius;
  const ground = groundRefusal(layout, x, z);
  if (ground !== null) return ground;
  if (ask.claims && !ask.claims.allows(PICNIC_FEATURE, { kind: 'footprint', shape: { shape: 'disc', x, z, radius } })) return 'on claimed ground';
  for (const target of ask.targets) {
    if (Math.hypot(target.x - x, target.z - z) < target.pickRadius + radius + FROM_OTHER_TARGETS) return 'by another tap target';
  }
  for (const rail of ask.rails) {
    if (Math.hypot(rail.x - x, rail.z - z) < radius + 1) return 'under the Skyride';
  }
  const middle = groundRadiusAt(x, z);
  if (!ask.physics.groundClear(x, z, radius, COLUMN)) return 'something solid on it';
  // And bit by bit: a thin floor laid on the grass (the water fight's lawn) can lie wholly inside the big column, meeting none of its sides.
  for (const spot of across(radius)) {
    if (!ask.physics.groundClear(x + spot.x, z + spot.z, 1, 2)) return 'something solid on it';
  }
  // Drawn but not solid — a string of lights — may hang over the tables, as
  // long as it is over everybody's head and the cameras'.
  for (const spot of across(layout.radius)) {
    const top = ask.drawn.topNear(x + spot.x, z + spot.z, 0.5) - middle;
    if (top > 1.2 && top < OVER_HEADS) return 'something drawn low over it';
  }
  return null;
}

/** Is the lawn under a rug more than a gentle slope — would the cloth, laid with it, come out of the grass or go under it? */
function lawnRollsUnder(layout: PicnicLayout, { x, z, facing }: { readonly x: number; readonly z: number; readonly facing: number }): boolean {
  const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
  return layout.rugs.some((rug) => {
    const [rx, rz] = [x + rug.x * cos + rug.z * sin, z - rug.x * sin + rug.z * cos];
    const lawn = terrainNormal(rx, rz, _way);
    const middle = terrainHeight(rx, rz);
    for (let k = 0; k < 16; k += 1) {
      const out = k % 2 === 0 ? RUG_REACH : RUG_REACH / 2;
      const [dx, dz] = [Math.sin((k / 16) * Math.PI * 2) * out, Math.cos((k / 16) * Math.PI * 2) * out];
      if (Math.abs(terrainHeight(rx + dx, rz + dz) - middle + (lawn.x * dx + lawn.z * dz) / lawn.y) > MOST_ROLL) return true;
    }
    return false;
  });
}

/** A spread of points over a disc of lawn, 2 m apart: the grid what is drawn is read on. */
function across(radius: number): readonly { readonly x: number; readonly z: number }[] {
  const known = spreads.get(radius);
  if (known) return known;
  const points: { x: number; z: number }[] = [];
  spreads.set(radius, points);
  for (let x = -radius; x <= radius; x += 2) for (let z = -radius; z <= radius; z += 2) if (Math.hypot(x, z) < radius) points.push({ x, z });
  return points;
}
/** Each radius's spread, made once: the search asks at thousands of spots. */
const spreads = new Map<number, readonly { readonly x: number; readonly z: number }[]>();

/** The shortest straight walk in from a path: how long past the area's edge, metres, and where it leaves the path; null if there is none she fits down. */
export function walkIn(physics: Physics, layout: PicnicLayout, x: number, z: number): { readonly walk: number; readonly from: readonly [number, number] } | null {
  let shortest: { walk: number; from: readonly [number, number] } | null = null;
  for (let k = 0; k < 32; k += 1) {
    const a = (k / 32) * Math.PI * 2;
    for (let out = 0; out <= (shortest?.walk ?? LONGEST_WALK_IN); out += 0.5) {
      const px = x + Math.sin(a) * (layout.radius + out);
      const pz = z + Math.cos(a) * (layout.radius + out);
      if (!PARK_BOUNDARY.contains(px, pz) || !physics.groundClear(px, pz, WALK_IN_HALF_WIDTH, 2)) break;
      if (distanceToPath(px, pz) <= 0) {
        shortest = { walk: out, from: [px, pz] };
        break;
      }
    }
  }
  return shortest;
}

/** The ways the benches may face, off straight in at the middle of the park, radians, best first. */
const TURNS = [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.8, -0.8, 1.1, -1.1, 1.4, -1.4] as const;
/** What a turn off straight in costs, a radian. */
const TURN_COST = 1.6;

/**
 * The way to face for the clearest sky over the park, of those the rugs lie flat
 * for, and how much of it is still hidden, 0..1; null if they lie flat for none.
 */
export function bestView(ask: SkyAsk, layout: PicnicLayout, x: number, z: number): { facing: number; hidden: number } | null {
  const straightIn = Math.atan2(-x, -z);
  let best: { facing: number; hidden: number } | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const turn of TURNS) {
    if (lawnRollsUnder(layout, { x, z, facing: straightIn + turn })) continue;
    const hidden = hiddenSky(ask, x, z, straightIn + turn);
    const cost = hidden * HIDDEN_COST + Math.abs(turn) * TURN_COST;
    if (cost < bestCost) {
      bestCost = cost;
      best = { facing: straightIn + turn, hidden };
    }
  }
  return best;
}

/**
 * How much of the sky the fireworks fill is behind something solid, seen from
 * the benches: a ray to each of a spread of points over it
 * (`programme.ts`'s `SKY_MIDDLE`, and a burst's width round it).
 */
function hiddenSky(ask: SkyAsk, x: number, z: number, facing: number): number {
  const { physics } = ask;
  liftFromGround(x, z, EYES, _eye);
  _stand.position.copy(_eye);
  faceOnGround(_stand, facing);
  _stand.updateMatrixWorld(true);
  let hidden = 0;
  let asked = 0;
  for (const [across, share] of SKY_ACROSS) {
    for (const [up, weight] of SKY_UP) {
      _way.set(SKY_MIDDLE.x + across, SKY_MIDDLE.y + up - EYES, SKY_MIDDLE.z).applyMatrix4(_stand.matrixWorld).sub(_eye);
      const reach = _way.length();
      _way.divideScalar(reach);
      const hit = physics.world.castRay(
        new physics.R.Ray({ x: _eye.x, y: _eye.y, z: _eye.z }, { x: _way.x, y: _way.y, z: _way.z }),
        reach,
        true,
        physics.R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        undefined,
        undefined,
        (collider) => physics.infoOf(collider)?.what !== PARK_EDGE_SOLID,
      );
      asked += share * weight;
      _sight.set(_eye, _way);
      if (hit || ask.screens.some((screen) => _sight.intersectsSphere(screen)) || ask.buildings.some((box) => _sight.intersectsBox(box))) hidden += share * weight;
    }
  }
  return hidden / asked;
}

/** A child's eyes on a bench, metres over the lawn. */
const EYES = 1.6;
/** Where across and how far up the fireworks' sky the rays go, metres from its middle, and what each is worth. */
const SKY_ACROSS = [[-20, 0.6], [-10, 1], [0, 1.4], [10, 1], [20, 0.6]] as const;
const SKY_UP = [[-22, 0.7], [-13, 1], [0, 1.2], [10, 0.8]] as const;
const _eye = /* @__PURE__ */ new Vector3();
const _sight = /* @__PURE__ */ new Ray();
const _way = /* @__PURE__ */ new Vector3();
const _stand = /* @__PURE__ */ new Object3D();
