/**
 * **The ground the paths are chosen on**: the park as it is decided so far, the
 * attractions, the railway and its bridges, and nothing that is planted or stood
 * beside a path (Jim, 1 Jan 2027: "procgen should only add bushes, trees, walls
 * after the paths are generated").
 */
import { DOORMAT_LEAD, PATH_KERB_OVERHANG, PLAYER_RADIUS } from '../../../src/core/constants';
import { ENTRANCE_GATE_HALF_WIDTH, ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from '../../../src/world/entrance/layout';
import { NAV_CELL } from '../../../src/world/NavGrid';
import { PARK_BOUNDARY } from '../../../src/world/boundary';
import { PARK_LAYOUT } from '../../../src/world/parkLayout';
import { BUILT_SOLID_MARGIN, RAMP_SCREEN_MARGIN, distanceToBuiltSolids, siteFootprint, siteFrame } from '../../../src/world/paths';
import { RAIL_RACE_PLAN } from '../../../src/world/railRace/plan';
import { archFeet } from '../../../src/world/railRace/arch';
import { SLIDE_PLAN } from '../../../src/world/slide/plan';
import { DECK_HALF_LENGTH } from '../../../src/world/train/bridgeFootprint';
import { CROSSING_SITES } from '../../../src/world/train/crossingPlan';
import { archFootMarginFor, distanceToPlotEdge, railCorridorAt, stoneZoneHalf } from '../pathGround';
import { distanceToLowChute, lowChuteSegments } from '../slide/lowChute';
import { LEAST, USUAL } from './cost';
import type { Lawn } from './lawns';
import { far, pathOf, type Place, type Spot } from './lines';
import type { Ground } from './walks';
import type { PathEdge } from '../../../src/world/paths';

/** The usual width, which the last steps to a place have: what lies between is as wide as it is busy (`cost.ts`). */
export const PATH_WIDTH = USUAL;
/** …and the least. */
const NARROW_WIDTH = LEAST;
/** From a path's middle to the outside of its kerb. */
const reachOf = (width: number): number => width / 2 + PATH_KERB_OVERHANG;
const REACH = reachOf(PATH_WIDTH);
const NARROW_REACH = reachOf(NARROW_WIDTH);
/** How much nearer something may be to a spot in a square than to the middle of it, metres, along x or z. */
const IN_A_SQUARE = NAV_CELL / 2;
/** Lawn left between a path's kerb and an attraction's ground, metres. */
const OFF_A_PLOT = 0.4;
/**
 * An attraction's ground is not walked over nor paved, but this near to a place
 * that stands at it or in it only what is solid is in the way: that is where its
 * path comes in, metres. Where the place is inside it, as a station's platform
 * is, that is so of all its ground.
 */
const AT_A_DOOR = 9;
/** As far from its place as the last steps to a door begin, and a path's reach. */
const ITS_OWN = DOORMAT_LEAD + REACH;

const ROUND_ABOUT: readonly Spot[] = [[0, 0], ...Array.from({ length: 8 }, (_, k): Spot => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)])];
/** A spot no path may go: where one could not be built as it was drawn. */
export interface Refused { readonly x: number; readonly z: number; readonly radius: number }

/** The ways over the railway, each from beyond one foot of its bridge to beyond the other. */
export function bridges(): PathEdge[] {
  return CROSSING_SITES.map((site, i) => {
    const out = (ramp: number, sign: 1 | -1): Spot => {
      const along = sign * (DECK_HALF_LENGTH + ramp + RAMP_SCREEN_MARGIN + REACH + 0.3);
      return [site.x + site.dirX * along, site.z + site.dirZ * along];
    };
    return pathOf(`bridge-${i}`, [out(site.rampReachPos, 1), [site.x, site.z], out(site.rampReachNeg, -1)], PATH_WIDTH);
  });
}

/** The ground, and whether the full width of a path fits at a spot where the narrow one does. */
export function groundFor(places: readonly Place[], lawns: readonly Lawn[], refused: readonly Refused[]): Ground & { readonly wide: (x: number, z: number) => boolean } {
  const C = NAV_CELL;
  const half = Math.ceil(PARK_BOUNDARY.maxRadius / C) + 2;
  const side = half * 2 + 1;
  const at = (cell: number): Spot => [((cell % side) - half) * C, (Math.floor(cell / side) - half) * C];
  const cellOf = (x: number, z: number): number => (Math.round(z / C) + half) * side + Math.round(x / C) + half;
  const plots = [...PARK_LAYOUT.entries.values()].filter((e) => e.id !== 'fountain')
    .map((e) => ({ e, doors: places.filter((p) => distanceToPlotEdge(e, p.x, p.z) < ITS_OWN), inside: places.some((p) => distanceToPlotEdge(e, p.x, p.z) < 0) }));
  const feet = [RAIL_RACE_PLAN.walkPastRing, RAIL_RACE_PLAN.raceRing].flatMap((ring) => archFeet(ring));
  const chute = lowChuteSegments(SLIDE_PLAN.points);
  /** On a bridge's own stone: null off every bridge, else how far off its middle. */
  const offBridge = (x: number, z: number, reach: number): number | null => {
    for (const site of CROSSING_SITES) {
      const { alongMin, alongMax } = siteFootprint(site, RAMP_SCREEN_MARGIN);
      const { along, across } = siteFrame(site, x, z);
      if (along >= alongMin && along <= alongMax && Math.abs(across) <= stoneZoneHalf(site, reach)) return Math.abs(across);
    }
    return null;
  };
  const first = new Int32Array(side * side + 1);
  const cells: number[] = [];
  const tight = new Uint8Array(side * side);
  const narrow = new Uint8Array(side * side);
  for (let cell = 0; cell < side * side; cell += 1) {
    first[cell] = cells.length;
    const [x, z] = at(cell);
    if (Math.hypot(x, z) > PARK_BOUNDARY.maxRadius) continue;
    const edge = PARK_BOUNDARY.distanceToEdge(x, z);
    if (edge < PLAYER_RADIUS) continue;
    const solid = distanceToBuiltSolids(x, z);
    const plot = Math.min(...plots.map(({ e, doors, inside }) => (inside || doors.some((p) => far([p.x, p.z], [x, z]) < AT_A_DOOR) ? Infinity : distanceToPlotEdge(e, x, z))));
    // The rails at a station are shut a whole square wide each side, or she would step over them from corner to corner.
    const stone = offBridge(x, z, 0);
    if (solid < PLAYER_RADIUS || plot < 0 || (stone === null ? railCorridorAt(x, z, C) === 'in' : stone > 1)) continue;
    cells.push(cell);
    const roomy = (reach: number): boolean =>
      edge > reach &&
      plot > reach + OFF_A_PLOT &&
      solid > reach + BUILT_SOLID_MARGIN + IN_A_SQUARE &&
      offBridge(x, z, reach) === null &&
      Math.hypot(x - ENTRANCE_GATE_X, z - ENTRANCE_GATE_Z) > ENTRANCE_GATE_HALF_WIDTH + reach &&
      ROUND_ABOUT.every(([dx, dz]) => railCorridorAt(x + dx * (reach + IN_A_SQUARE), z + dz * (reach + IN_A_SQUARE)) === 'clear') &&
      feet.every((foot) => Math.hypot(foot.x - x, foot.z - z) > archFootMarginFor(reach)) &&
      (chute.length === 0 || distanceToLowChute(chute, x, z) > reach + PLAYER_RADIUS) &&
      lawns.every((lawn) => Math.hypot(lawn.x - x, lawn.z - z) > lawn.radius + reach) &&
      refused.every((r) => Math.hypot(r.x - x, r.z - z) > r.radius);
    if (!roomy(NARROW_REACH)) tight[cell] = 1;
    else if (!roomy(REACH)) narrow[cell] = 1;
  }
  first[side * side] = cells.length;
  const starts = places.map(({ id, x, z }) => {
    let best = -1;
    let off = Infinity;
    const mid = cellOf(x, z);
    for (let dz = -6; dz <= 6; dz += 1) for (let dx = -6; dx <= 6; dx += 1) {
      const cell = mid + dz * side + dx;
      if (first[cell] === first[cell + 1]) continue;
      const d = far(at(cell), [x, z]);
      if (d < off) [off, best] = [d, first[cell]!];
    }
    if (best < 0) throw new Error(`cheapest paths: nowhere to stand at ${id} (${x.toFixed(1)}, ${z.toFixed(1)})`);
    return best;
  });
  return { side, first, cell: Int32Array.from(cells), height: new Float32Array(cells.length), tight, at, cellOf, starts, wide: (x, z) => narrow[cellOf(x, z)] === 0 };
}
