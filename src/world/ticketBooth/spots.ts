import { BUILT_SOLID_MARGIN, CAMERA_FACING_YAW, DOORMAT_LEAD, PLAYER_RADIUS, SPUR_PAVED_REACH, WALKABLE_GAP, PATH_KERB_OVERHANG } from '../../core/constants';
import type { Claim } from '../../boot/groundClaims';
import { TICKET_BOOTH_BOX } from '../../minigames/boothFootprint';
import {
  RIDE_SIGN_WIDTH,
  TICKET_BOOTH_AWNING,
  TICKET_BOOTH_DEPTH,
  TICKET_BOOTH_LEDGE,
  TICKET_BOOTH_PLINTH_PROUD,
  TICKET_BOOTH_STAND,
  TICKET_BOOTH_WIDTH,
} from './dimensions';

/**
 * **Where a ride's ticket booth may stand: beside the ride, where its path
 * ends.** Jim, 26 Dec 2026: *"If there's an entrance it needs to be more
 * obvious like a ticket booth and right next to the attraction itself."*
 *
 * {@link boothSpots} lists every spot that keeps the rule, best first. The
 * stalls' builder (`procgen/world/stallBuilder.ts`) takes the first one the
 * park has room for, and refuses the park if there is none.
 */

/** What a ride draws on the ground, for a booth to stand beside. Sizes round its plot's middle, metres. */
export type RideEdge =
  | { readonly kind: 'circle'; readonly radius: number; readonly gap: number }
  | { readonly kind: 'rect'; readonly halfX: number; readonly halfZ: number; readonly gap: number };

/**
 * The rides whose booth the generator places, and how near their edge it may
 * stand: a lawn or a deck she walks over needs no way round between, a wall does.
 */
export const BOOTH_RIDES = {
  // The light posts round the rink (`minigames/dodgems/plot.ts`).
  dodgems: { kind: 'circle', radius: 9.45, gap: WALKABLE_GAP + 0.1 },
  // The mown lawn (`minigames/waterFight/plot.ts`).
  waterFight: { kind: 'rect', halfX: 12, halfZ: 11, gap: 0.4 },
} as const satisfies Record<string, RideEdge>;

export type BoothRideId = keyof typeof BOOTH_RIDES;

export function hasTicketBooth(stallId: string): stallId is BoothRideId {
  return Object.hasOwn(BOOTH_RIDES, stallId);
}

/** The farthest a booth may stand from its ride's drawn edge, metres. */
export const BOOTH_NEAR_RIDE = 4.1;
/** The farthest she walks from the end of the ride's path to the booth's window, metres. */
export const BOOTH_NEAR_PATH = 9;
/** How far in front of the booth the lawn is kept clear, so the camera and she both see its window and its board. */
export const BOOTH_VIEW = 7;

/** The paving from the end of the ride's path to its booth. */
export const BOOTH_PATH_WIDTH = 2;

/** The grid the spots are tried on, metres. */
const GRID = 0.25;

type Point = readonly [number, number];

/** The way every booth faces: the camera. */
export const BOOTH_FACING = CAMERA_FACING_YAW;
const OUT: Point = [Math.sin(BOOTH_FACING), Math.cos(BOOTH_FACING)];

export function boothStand([x, z]: Point): Point {
  return [x + OUT[0] * TICKET_BOOTH_STAND, z + OUT[1] * TICKET_BOOTH_STAND];
}

/** How far a point is from the ground a booth at `at` fills, metres; 0 inside it. The ledge is its front: the awning is over her head. */
export function distanceToBooth(at: Point, [x, z]: Point, front = TICKET_BOOTH_LEDGE): number {
  const dx = x - at[0];
  const dz = z - at[1];
  const across = Math.abs(dx * OUT[1] - dz * OUT[0]) - TICKET_BOOTH_WIDTH / 2 - TICKET_BOOTH_PLINTH_PROUD;
  const out = dx * OUT[0] + dz * OUT[1];
  const along = Math.max(out - TICKET_BOOTH_DEPTH / 2 - front, -out - TICKET_BOOTH_DEPTH / 2 - TICKET_BOOTH_PLINTH_PROUD);
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)); // flat-ok: a few metres of lawn
}

/** The booth's corners and edge middles, plan. */
function outline(at: Point): Point[] {
  const half = TICKET_BOOTH_WIDTH / 2 + TICKET_BOOTH_PLINTH_PROUD;
  const front = TICKET_BOOTH_DEPTH / 2 + TICKET_BOOTH_AWNING;
  const back = -TICKET_BOOTH_DEPTH / 2 - TICKET_BOOTH_PLINTH_PROUD;
  return [-1, -0.5, 0, 0.5, 1].flatMap((s) => [back, 0, front].map((l): Point => [at[0] + s * half * OUT[1] + l * OUT[0], at[1] - s * half * OUT[0] + l * OUT[1]]));
}

/** How far outside the ride's drawn edge a point is, metres; negative inside. */
export function outsideRide(edge: RideEdge, centre: Point, [x, z]: Point): number {
  const dx = x - centre[0];
  const dz = z - centre[1];
  if (edge.kind === 'circle') return Math.hypot(dx, dz) - edge.radius; // flat-ok: one plot's own ground
  const ox = Math.abs(dx) - edge.halfX;
  const oz = Math.abs(dz) - edge.halfZ;
  return ox > 0 || oz > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) : Math.max(ox, oz); // flat-ok: one plot's own ground
}

/** How far a booth at `at` stands from its ride's drawn edge, metres. */
export function boothToRide(edge: RideEdge, centre: Point, at: Point): number {
  return Math.min(...outline(at).map((p) => outsideRide(edge, centre, p)));
}

function* along(a: Point, b: Point): Generator<Point> {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2)); // flat-ok: a few metres of lawn
  for (let i = 0; i <= steps; i += 1) yield [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps];
}

/** How much of its paving may lap the ride's edge, metres: the pale kerb. */
const KERB = 0.15;

/** From the middle of a walk to the booth: half its paving, pale kerb and all, so none of it runs in under the booth or its awning. */
const PAVED_CLEAR = BOOTH_PATH_WIDTH / 2 + PATH_KERB_OVERHANG;

/**
 * What the router keeps between any paving's edge and a booth's walls
 * (`paths.ts`'s `distanceToBuiltSolids`), metres. A spot that leaves less is
 * refused by the router every time, and the whole layout with it.
 * The 5 cm is how far the drawn curve cuts a corner of the walk.
 */
const ROUTER_CLEAR = TICKET_BOOTH_BOX.wallHalfThickness + BUILT_SOLID_MARGIN + 0.05;

/** Is a walk's paving beside the ride all the way, never over it, and clear of the booth itself? */
function walkIsOpen(edge: RideEdge, centre: Point, at: Point, route: readonly Point[]): boolean {
  return route.every((p, i) => {
    const from = route[i - 1];
    if (from === undefined) return true;
    for (const q of along(from, p)) {
      if (outsideRide(edge, centre, q) < BOOTH_PATH_WIDTH / 2 - KERB || distanceToBooth(at, q, TICKET_BOOTH_AWNING) < PAVED_CLEAR || distanceToBooth(at, q) < PAVED_CLEAR + ROUTER_CLEAR) return false;
    }
    return true;
  });
}

/**
 * The paving to a booth: straight on from the end of the ride's path to where
 * she stands at the window, or, where that would run over the ride or through
 * the booth, on until abreast of the window and then across.
 */
export function boothApproach(edge: RideEdge, centre: Point, entrance: Point, at: Point): readonly Point[] {
  const stand = boothStand(at);
  if (walkIsOpen(edge, centre, at, [entrance, stand])) return [entrance, stand];
  const inward = towards(entrance, centre);
  const ahead = (stand[0] - entrance[0]) * inward[0] + (stand[1] - entrance[1]) * inward[1];
  const abreast: Point = [entrance[0] + inward[0] * Math.max(ahead, 0), entrance[1] + inward[1] * Math.max(ahead, 0)];
  return [entrance, abreast, stand].filter((p, i, all) => i === 0 || flatDistance(p, all[i - 1] as Point) > 0.05);
}

function towards(a: Point, b: Point): Point {
  const reach = flatDistance(a, b) || 1;
  return [(b[0] - a[0]) / reach, (b[1] - a[1]) / reach];
}

const flatDistance = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]); // flat-ok: one plot's own ground

function lengthOf(route: readonly Point[]): number {
  return route.reduce((sum, p, i) => (i === 0 ? 0 : sum + flatDistance(route[i - 1] as Point, p)), 0);
}

/**
 * **The rule, asked of one spot**: null if a booth may not stand there, else
 * its cost, lower being nearer the ride and the end of its path. It stands
 * beside the ride, out of its way in, with nothing of itself in the walk from
 * the path's end to its window.
 */
export function boothSpotCost(edge: RideEdge, centre: Point, entrance: Point, at: Point): number | null {
  const gap = boothToRide(edge, centre, at);
  if (gap < edge.gap || gap > BOOTH_NEAR_RIDE) return null;
  const route = boothApproach(edge, centre, entrance, at);
  const walk = lengthOf(route);
  if (walk > BOOTH_NEAR_PATH) return null;
  if (!walkIsOpen(edge, centre, at, route)) return null;
  const inward = towards(entrance, centre);
  const lead: Point = [entrance[0] - inward[0] * DOORMAT_LEAD, entrance[1] - inward[1] * DOORMAT_LEAD];
  for (const p of along(lead, centre)) if (distanceToBooth(at, p) < SPUR_PAVED_REACH + ROUTER_CLEAR) return null;
  // Level with the path's end or past it, where nothing else is laid, before anywhere behind.
  const behind = Math.max(0, (entrance[0] - at[0]) * inward[0] + (entrance[1] - at[1]) * inward[1]);
  return walk + 2 * gap + 2 * behind;
}

/** Every spot a ride's booth may take, best first ({@link boothSpotCost}). */
export function boothSpots(edge: RideEdge, centre: Point, entrance: Point): readonly Point[] {
  const spots: { at: Point; cost: number }[] = [];
  const cells = Math.ceil((BOOTH_NEAR_PATH + TICKET_BOOTH_STAND) / GRID);
  for (let i = -cells; i <= cells; i += 1) {
    for (let k = -cells; k <= cells; k += 1) {
      const at: Point = [entrance[0] + i * GRID, entrance[1] + k * GRID];
      const cost = boothSpotCost(edge, centre, entrance, at);
      if (cost !== null) spots.push({ at, cost });
    }
  }
  return spots.sort((a, b) => a.cost - b.cost).map(({ at }) => at);
}

/**
 * The ground a booth keeps open: in front of its window and board as far as
 * {@link BOOTH_VIEW}, the walk to it from the end of the ride's path, and the
 * way round it.
 * Paving is welcome on it, and nothing that stands is.
 */
export function boothOpenGround(at: Point, route: readonly Point[]): readonly Claim[] {
  const view = boothView(at);
  const clear = PLAYER_RADIUS + 0.1;
  const side = TICKET_BOOTH_WIDTH / 2 + TICKET_BOOTH_PLINTH_PROUD + clear;
  const front = TICKET_BOOTH_DEPTH / 2 + TICKET_BOOTH_AWNING + clear;
  const back = -TICKET_BOOTH_DEPTH / 2 - TICKET_BOOTH_PLINTH_PROUD - clear;
  const corner = (s: number, l: number): Point => [at[0] + s * OUT[1] + l * OUT[0], at[1] - s * OUT[0] + l * OUT[1]];
  const round = [corner(-side, front), corner(side, front), corner(side, back), corner(-side, back)];
  return [
    ...round.map((a, i): Claim => {
      const b = round[(i + 1) % 4] as Point;
      return { kind: 'walkable', shape: { shape: 'capsule', x1: a[0], z1: a[1], x2: b[0], z2: b[1], halfWidth: PLAYER_RADIUS } };
    }),
    { kind: 'walkable', shape: { shape: 'capsule', x1: view.from[0], z1: view.from[1], x2: view.to[0], z2: view.to[1], halfWidth: view.half } },
    ...route.slice(1).map((p, i): Claim => {
      const a = route[i] as Point;
      return { kind: 'walkable', shape: { shape: 'capsule', x1: a[0], z1: a[1], x2: p[0], z2: p[1], halfWidth: PLAYER_RADIUS } };
    }),
  ];
}

/** The lawn between a booth's front and the camera, as wide as its board: a run from its awning out to {@link BOOTH_VIEW}. */
export function boothView(at: Point): { readonly from: Point; readonly to: Point; readonly half: number } {
  const half = RIDE_SIGN_WIDTH / 2;
  const from = TICKET_BOOTH_DEPTH / 2 + TICKET_BOOTH_AWNING + half + 0.1;
  return {
    from: [at[0] + OUT[0] * from, at[1] + OUT[1] * from],
    to: [at[0] + OUT[0] * (BOOTH_VIEW - half), at[1] + OUT[1] * (BOOTH_VIEW - half)],
    half,
  };
}

/** How far in front of a booth something hung at the board's height still hides its front from the camera, metres. */
const HIDES_WITHIN = 5;

/** Would something hung over `p`, no higher than the booth's board, come between that booth and the camera? */
export function hidesBooth(at: Point, p: Point): boolean {
  const dx = p[0] - at[0];
  const dz = p[1] - at[1];
  const out = dx * OUT[0] + dz * OUT[1];
  return out > 0 && out < HIDES_WITHIN && Math.abs(dx * OUT[1] - dz * OUT[0]) < RIDE_SIGN_WIDTH / 2 + 0.2;
}
