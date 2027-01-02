import type { Object3D } from 'three';
import type { GroundClaims } from '../../boot/groundClaims';
import type { Physics } from '../../physics/Physics';
import { PARK_BOUNDARY } from '../boundary';
import { savedAnswer } from '../prebuilt/answers';
import { BalloonRide } from './BalloonRide';
import { OUT_PAST_THE_WALL, SWEEP_RADIUS } from './route';
import { DrawnTops } from './obstacles';
import { findBalloonSite, type SiteSearch } from './site';

/**
 * **The balloon's deck, placed in the park as built** — the one call `World`
 * makes, once the world phase has planted the park and the garlands are
 * strung, before the crowd.
 *
 * It reads what stands how tall (`obstacles.ts`), finds open lawn for the deck
 * (`site.ts`), and builds the ride there. The same park always gives the same
 * spot, because the search is a fixed, ordered list asked of a park that is
 * itself fixed, so the spot is saved with the park (`prebuilt/answers.ts`). Null — no balloon on this park — if no spot on
 * the list is open, which an instrument reports (`scratch-balloon-site`).
 */

/** How far past the wall the drawn reading reaches, metres: the flight's widest swing and its sweep. */
const READ_MARGIN = OUT_PAST_THE_WALL + SWEEP_RADIUS + 10;
/** Over a rail, how tall its car and rider stand, metres. */
const SKYRIDE_CAR_TOP = 3.2;
const RAIL_RACE_CART_TOP = 2.8;
/** How far apart the rails are read, metres. */
const RAIL_STEP = 2;

interface RailRoute {
  readonly length: number;
  pointAt(distance: number): { readonly x: number; readonly y: number; readonly z: number };
}
interface LaneRoute {
  readonly length: number;
  readonly slotOffsets: readonly number[];
  pointAt(lane: number, distance: number): { readonly x: number; readonly y: number; readonly z: number };
}
type Group = { readonly group: Object3D };

/** What of the park under construction the deck is placed against. */
export interface BalloonPlacementWorld {
  readonly physics: Physics;
  readonly groundClaims: GroundClaims;
  readonly garden: Group;
  readonly scenery: Group;
  readonly fountain: Group;
  readonly fairyLights: Group;
  readonly lampPosts: Group;
  readonly treeLights: Group;
  readonly anchorPlots: Group;
  readonly stalls: Group & { interactZones(): readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[] };
  readonly facePaintStall: Group & { interactZones(): readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[] };
  readonly keychainShop: Group & { interactZones(): readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[] };
  readonly chipStall: Group & { interactZones(): readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[] };
  readonly coaster: Group & { readonly route: RailRoute };
  readonly railRace: Group & { readonly walkPastRoute: LaneRoute; readonly raceRoute: LaneRoute; interactZones(): readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[] };
  readonly entrance: Group;
  readonly thrillRides: readonly { tops(): readonly { readonly x: number; readonly y: number; readonly z: number }[]; sweptRoom(): readonly { readonly x: number; readonly y: number; readonly z: number }[] }[];
}

/** The last search, for an instrument to report — where the deck went, how many spots were tried, why the others were not. */
export let lastBalloonSearch: SiteSearch | null = null;

/** What stands how tall in the park as built, and where the Skyride's rails run — read once, asked by every late placement. */
export interface DrawnPark {
  readonly drawn: DrawnTops;
  readonly skyride: readonly { readonly x: number; readonly z: number }[];
}

/** Reads the finished park: the balloon's deck and the fireworks' picnic area (`fireworks/site.ts`) are both placed against it. */
export function readDrawnPark(world: BalloonPlacementWorld): DrawnPark {
  const drawn = new DrawnTops(PARK_BOUNDARY.extent, READ_MARGIN);
  drawn.read(
    [
      world.garden.group,
      world.scenery.group,
      world.fountain.group,
      world.fairyLights.group,
      world.lampPosts.group,
      world.treeLights.group,
      world.anchorPlots.group,
      world.stalls.group,
      world.facePaintStall.group,
      world.keychainShop.group,
      world.chipStall.group,
      // Not the railway's group: its train moves, so where it stands at build
      // is no obstacle anywhere; its fence, bridges and station are solid, so
      // the rays read them (`askSolids`), and its corridor is claimed ground.
      world.coaster.group,
      world.railRace.group,
      world.entrance.group,
    ],
    [],
  );
  // The rails round and over the park have no collider and boxes as wide as
  // the park: read point by point, each with what rides on it.
  const skyride: { x: number; z: number }[] = [];
  const route = world.coaster.route;
  for (let d = 0; d < route.length; d += RAIL_STEP) {
    const p = route.pointAt(d);
    drawn.addPoint(p.x, p.z, p.y + SKYRIDE_CAR_TOP);
    skyride.push({ x: p.x, z: p.z });
  }
  for (const ride of world.thrillRides) {
    for (const p of ride.tops()) drawn.addPoint(p.x, p.z, p.y);
    for (const p of ride.sweptRoom()) drawn.addRide(p.x, p.y, p.z);
  }
  for (const ring of [world.railRace.walkPastRoute, world.railRace.raceRoute]) {
    for (let lane = 0; lane < ring.slotOffsets.length; lane += 1) {
      for (let d = 0; d < ring.length; d += RAIL_STEP) {
        const p = ring.pointAt(lane, d);
        drawn.addPoint(p.x, p.z, p.y + RAIL_RACE_CART_TOP);
      }
    }
  }
  return { drawn, skyride };
}

/** Every tap target a late placement must keep off: the ones handed in, and the booths' and the Rail Race's. */
export function lateTapTargets(
  world: BalloonPlacementWorld,
  tapZones: readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[],
): { readonly x: number; readonly z: number; readonly pickRadius: number }[] {
  return [
    ...tapZones,
    ...world.stalls.interactZones(),
    ...world.facePaintStall.interactZones(),
    ...world.keychainShop.interactZones(),
    ...world.chipStall.interactZones(),
    ...world.railRace.interactZones(),
  ];
}

export function placeBalloon(
  world: BalloonPlacementWorld,
  tapZones: readonly { readonly x: number; readonly z: number; readonly pickRadius: number }[],
  park: DrawnPark,
): BalloonRide | null {
  const { drawn, skyride } = park;
  const site = savedAnswer('balloonSite', () => {
    const overhead = new DrawnTops(PARK_BOUNDARY.extent, READ_MARGIN);
    overhead.read([world.fairyLights.group, world.treeLights.group, world.coaster.group, world.railRace.group], []);
    lastBalloonSearch = findBalloonSite({
      physics: world.physics,
      claims: world.groundClaims,
      drawn,
      overhead,
      targets: lateTapTargets(world, tapZones),
      rails: skyride,
    });
    const found = lastBalloonSearch.site;
    return found && { x: found.x, z: found.z, facing: found.facing, booth: [...found.booth] as [number, number], stones: found.stones.map(([x, z]): [number, number] => [x, z]) };
  });
  if (!site) return null;
  // From here on the flight asks what is solid too, not only what is drawn.
  drawn.askSolids(world.physics);
  return new BalloonRide(world.physics, site, drawn);
}
