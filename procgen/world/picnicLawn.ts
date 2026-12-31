import type { Claim, GroundClaims } from '../../src/boot/groundClaims';
import type { Physics } from '../../src/physics/Physics';
import type { CoasterRoute } from '../../src/world/coaster/route';
import { PARK_BOUNDARY, edgeRadiusAt } from '../../src/world/boundary';
import { distanceToPath } from '../../src/world/pathGraph';
import { PICNIC_LAYOUTS, type PicnicLayout } from '../../src/world/fireworks/picnicPlan';
import { BEST_SHARE, HIDDEN_COST, PICNIC_FEATURE, TURNS, bestView, groundRefusal, lawnRollsUnder } from '../../src/world/fireworks/site';
import { Vector3 } from 'three';
import { refusal, type FeatureBuilder } from '../boot/featureBuilder';

/**
 * **A lawn kept for the fireworks' picnic, before anything is planted.**
 *
 * The picnic area used to take the best lawn left over once the park was
 * finished (`fireworks/site.ts`). Trees and bushes fill a park to a density, so
 * a bigger park has no more left over than a small one: seed 5's 42 683 m² had
 * 4266 spots of open level lawn wide enough before it was planted, and none
 * after, and the picnic stood on the Penguin House's empty plot (31 Dec 2026).
 *
 * So one such lawn is claimed here in the picnic's own name, and the scatter
 * keeps off it. Where the tables go is still `fireworks/site.ts`'s to say, of
 * the park as built: its own claim does not refuse it.
 */

/** How far from a path's edge the lawn's own edge may be, metres: room for the lamps and light poles beside the path, and a short walk in. */
const FROM_THE_PATH = [2.5, 8] as const;
/** What must be clear over it, metres. */
const COLUMN = 4;
/** How many of the best lawns the sky is looked at from. */
const LOOKED_AT = 60;

interface Lawn {
  readonly x: number;
  readonly z: number;
  readonly layout: PicnicLayout;
  readonly cost: number;
}

const claimOf = ({ x, z, layout }: Lawn): Claim => ({ kind: 'footprint', shape: { shape: 'disc', x, z, radius: layout.radius } });

function lawnsFor(layout: PicnicLayout, physics: Physics, claims: GroundClaims, rails: readonly Vector3[]): Lawn[] {
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
  const found: Lawn[] = [];
  for (let x = Math.ceil(minX); x <= maxX; x += 1) {
    for (let z = Math.ceil(minZ); z <= maxZ; z += 1) {
      if (!PARK_BOUNDARY.contains(x, z)) continue;
      const walk = distanceToPath(x, z) - layout.radius;
      if (walk < FROM_THE_PATH[0] || walk > FROM_THE_PATH[1] || groundRefusal(layout, x, z) !== null) continue;
      const share = Math.hypot(x, z) / Math.max(1, edgeRadiusAt(PARK_BOUNDARY, Math.atan2(z, x)));
      const lawn = { x, z, layout, cost: Math.abs(share - BEST_SHARE) * 14 + walk * 0.35 };
      if (rails.some((rail) => Math.hypot(rail.x - x, rail.z - z) < layout.radius + 1)) continue;
      if (claims.blockers(PICNIC_FEATURE, [claimOf(lawn)]).length > 0) continue;
      if (!physics.groundClear(x, z, layout.radius, COLUMN)) continue;
      // Whichever way the benches are turned at the end, the rugs lie flat.
      const straightIn = Math.atan2(-x, -z);
      if (TURNS.some((turn) => lawnRollsUnder(layout, { x, z, facing: straightIn + turn }))) continue;
      found.push(lawn);
    }
  }
  return found
    .sort((a, b) => a.cost - b.cost || a.x - b.x || a.z - b.z)
    .slice(0, LOOKED_AT)
    .map((lawn) => ({ ...lawn, cost: lawn.cost + bestView({ physics, screens: [], buildings: [] }, lawn.x, lawn.z).hidden * HIDDEN_COST }))
    .sort((a, b) => a.cost - b.cost || a.x - b.x || a.z - b.z);
}

export function picnicLawnBuilder(physics: Physics, claims: GroundClaims, cruiserRoute: CoasterRoute | null): FeatureBuilder {
  let done = false;
  let lawns: readonly Lawn[] | null = null;
  const all = (): readonly Lawn[] => {
    if (lawns) return lawns;
    const rails: Vector3[] = [];
    if (cruiserRoute) for (let along = 0; along < cruiserRoute.length; along += 1) rails.push(cruiserRoute.pointAt(along, new Vector3()));
    return (lawns = PICNIC_LAYOUTS.flatMap((layout) => lawnsFor(layout, physics, claims, rails)));
  };
  return {
    name: PICNIC_FEATURE,
    deps: ['stalls', 'fountain', 'walls'],
    *advance(attempt) {
      if (done) return 'done';
      const lawn = all()[attempt];
      if (!lawn) return refusal(`${PICNIC_FEATURE}: no open level lawn wide enough by a path`, { optional: true });
      done = true;
      return { claims: [claimOf(lawn)], label: `lawn at (${lawn.x}, ${lawn.z}), ${lawn.layout.radius} m round` };
    },
    back() {
      done = false;
      lawns = null;
    },
    supply: () => Math.max(1, all().length),
    forgo() {
      done = true;
    },
    reset() {
      done = false;
      lawns = null;
    },
  };
}
