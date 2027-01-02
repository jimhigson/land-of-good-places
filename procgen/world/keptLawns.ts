import type { Claim, GroundClaims } from '../../src/boot/groundClaims';
import type { Physics } from '../../src/physics/Physics';
import type { CoasterRoute } from '../../src/world/coaster/route';
import { PARK_BOUNDARY, edgeRadiusAt } from '../../src/world/boundary';
import { distanceToPath } from '../../src/world/pathGraph';
import { BALLOON_FEATURE, balloonGround, findBalloonSite } from '../../src/world/balloon/site';
import { PICNIC_LAYOUTS, type PicnicLayout } from '../../src/world/fireworks/picnicPlan';
import { BEST_SHARE, HIDDEN_COST, PICNIC_FEATURE, WALK_IN_HALF_WIDTH, bestView, groundRefusal, walkIn } from '../../src/world/fireworks/site';
import { Vector3 } from 'three';
import { chooseLawns, type Lawn as PlannedLawn } from './cheapestPaths/lawns';
import { refusal, type FeatureBuilder } from '../boot/featureBuilder';

/**
 * **Lawns kept for the balloon and the fireworks' picnic, before anything is planted.**
 *
 * Both used to take the best lawn left over once the park was finished
 * (`balloon/site.ts`, `fireworks/site.ts`). Trees and bushes fill a park to a
 * density, so a bigger park has no more left over than a small one: seed 5's
 * 42 683 m² had 4266 spots of open lawn wide enough for the picnic before it
 * was planted, and none after but the Penguin House's empty plot (31 Dec 2026).
 *
 * So the ground for each is claimed here in its own name, found by its own
 * search, and the scatter keeps off it. Where they stand is still their own
 * search's to say, of the park as built: a feature's own claim never refuses it.
 */

/** How far from a path's edge the lawn's own edge may be, metres: room for the lamps and light poles beside the path, and a short walk in. */
const FROM_THE_PATH = [2.5, 8] as const;
/** How far from the balloon's ground, metres: its booth's tap target reaches a little past it. */
const FROM_THE_BALLOON = 1.5;
/** What must be clear over it, metres. */
const COLUMN = 4;
/** What each metre from where its path leads costs a lawn: the sky over it can still decide between two beside each other. */
const FROM_WHERE_ITS_PATH_GOES = 2;
/** How many of the best lawns the sky is looked at from. */
const LOOKED_AT = 60;

/** The lawn chosen for it before the paths (`cheapestPaths/lawns.ts`), if this park has one. */
const leadsTo = (id: PlannedLawn['id']): PlannedLawn | undefined => chooseLawns().find((lawn) => lawn.id === id);

interface Lawn {
  readonly x: number;
  readonly z: number;
  readonly layout: PicnicLayout;
  readonly cost: number;
  /** Where the walk in leaves the path. */
  readonly from: readonly [number, number];
}

const claimsOf = ({ x, z, layout, from }: Lawn): readonly Claim[] => [
  { kind: 'footprint', shape: { shape: 'disc', x, z, radius: layout.radius } },
  { kind: 'walkable', shape: { shape: 'capsule', x1: x, z1: z, x2: from[0], z2: from[1], halfWidth: WALK_IN_HALF_WIDTH } },
];

/** The Skyride's rails, a point a metre. */
function railsOf(route: CoasterRoute | null): readonly Vector3[] {
  const rails: Vector3[] = [];
  if (route) for (let along = 0; along < route.length; along += 1) rails.push(route.pointAt(along, new Vector3()));
  return rails;
}

function lawnsFor(layout: PicnicLayout, physics: Physics, claims: GroundClaims, rails: readonly Vector3[]): Lawn[] {
  const near = leadsTo('lawn-picnic');
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  const found: Lawn[] = [];
  for (let x = Math.ceil(minX); x <= maxX; x += 1) {
    for (let z = Math.ceil(minZ); z <= maxZ; z += 1) {
      if (!PARK_BOUNDARY.contains(x, z)) continue;
      const walk = distanceToPath(x, z) - layout.radius;
      if (walk < FROM_THE_PATH[0] || walk > FROM_THE_PATH[1] || groundRefusal(layout, x, z) !== null) continue;
      if (rails.some((rail) => Math.hypot(rail.x - x, rail.z - z) < layout.radius + 1)) continue;
      if (!clearOfBalloon(claims, x, z, layout.radius) || !physics.groundClear(x, z, layout.radius, COLUMN)) continue;
      const way = walkIn(physics, layout, x, z);
      if (!way) continue;
      const share = Math.hypot(x, z) / Math.max(1, edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x)));
      const off = near ? Math.hypot(near.x - x, near.z - z) * FROM_WHERE_ITS_PATH_GOES : Math.abs(share - BEST_SHARE) * 14;
      const lawn = { x, z, layout, from: way.from, cost: off + way.walk * 0.35 };
      if (claims.blockers(PICNIC_FEATURE, claimsOf(lawn)).length > 0) continue;
      found.push(lawn);
    }
  }
  const best = (a: Lawn, b: Lawn): number => a.cost - b.cost || a.x - b.x || a.z - b.z;
  const flat: Lawn[] = [];
  for (const lawn of found.sort(best)) {
    const view = bestView({ physics, screens: [], buildings: [] }, layout, lawn.x, lawn.z);
    if (view) flat.push({ ...lawn, cost: lawn.cost + view.hidden * HIDDEN_COST });
    if (flat.length === LOOKED_AT) break;
  }
  return flat.sort(best);
}

/** Is the lawn as far from every piece of the balloon's ground as the picnic's search keeps from its deck and booth? */
function clearOfBalloon(claims: GroundClaims, x: number, z: number, radius: number): boolean {
  return claims.claimsOf(BALLOON_FEATURE).every(({ shape }) => shape.shape !== 'disc' || Math.hypot(x - shape.x, z - shape.z) >= shape.radius + radius + FROM_THE_BALLOON);
}

/** One piece of ground kept, or left out where the park has none that would do. */
function keptGround(name: string, deps: readonly string[], choices: () => readonly (readonly Claim[])[]): FeatureBuilder {
  let done = false;
  let all: readonly (readonly Claim[])[] | null = null;
  const forget = (): void => {
    done = false;
    all = null;
  };
  return {
    name,
    deps,
    *advance(attempt) {
      if (done) return 'done';
      const claims = (all ??= choices())[attempt];
      if (!claims) return refusal(`${name}: no open level lawn wide enough`, { optional: true });
      done = true;
      return { claims, label: 'its lawn' };
    },
    back: forget,
    supply: () => Math.max(1, (all ??= choices()).length),
    forgo() {
      done = true;
    },
    reset: forget,
  };
}

/** Nothing is drawn yet that is not solid or claimed as well. */
const NOTHING_DRAWN = { topNear: () => Number.NEGATIVE_INFINITY, topUnder: () => Number.NEGATIVE_INFINITY, underRide: () => false };

export function balloonLawnBuilder(physics: Physics, claims: GroundClaims, cruiserRoute: CoasterRoute | null): FeatureBuilder {
  return keptGround(BALLOON_FEATURE, ['stalls', 'fountain', 'walls'], () => {
    const { site } = findBalloonSite({ physics, claims, ...(leadsTo('lawn-balloon') ? { near: leadsTo('lawn-balloon')! } : {}), drawn: NOTHING_DRAWN, targets: [], rails: railsOf(cruiserRoute) });
    return site ? [balloonGround(site)] : [];
  });
}

export function picnicLawnBuilder(physics: Physics, claims: GroundClaims, cruiserRoute: CoasterRoute | null): FeatureBuilder {
  return keptGround(PICNIC_FEATURE, ['stalls', 'fountain', 'walls', BALLOON_FEATURE], () => {
    const rails = railsOf(cruiserRoute);
    return PICNIC_LAYOUTS.flatMap((layout) => lawnsFor(layout, physics, claims, rails)).map(claimsOf);
  });
}
