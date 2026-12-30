import type { Physics } from '../../physics/Physics';
import { paddlingPools } from '../../minigames/waterFight/plot';
import { PARK_BOUNDARY } from '../boundary';
import { groundRadiusAt } from '../terrain';
import type { ObstacleTops } from './route';

/**
 * **Where a parachute may come down — the one owner.** Her own landing, each
 * pet's, the descent's steering towards one, and the instrument that checks
 * every landing (`scripts/check-parachute.mts`) all ask this, and nothing else
 * decides it.
 *
 * Jim, 21 Dec 2026, jumping out of the hot air balloon: a soft landing on
 * walkable ground inside the park — never on a roof, in water, on a ride's
 * track or outside the boundary. So a spot is a landing spot when:
 *
 * 1. **it is in the park**, {@link LANDING_INSIDE_THE_WALL} in from the wall;
 * 2. **nothing drawn stands there** taller than {@link KNEE_HIGH} within the
 *    room the body needs — roofs and buildings, trees, lamps, and the rides'
 *    tracks, which the balloon's reading of the park writes in point by point
 *    with what rides on them (`placement.ts`: the Skyride's rail with its car,
 *    the Rail Race's lanes with their carts); and
 * 3. **the ground there is open**: nothing solid in a column on it
 *    (`Physics.groundClear`) — the fountain's basin and every pool's rim and
 *    lawn, a bench, a deck, and the railway's corridor, a sensor that no body
 *    meets and nothing is put on.
 *
 * Then {@link Player.endRide} puts her down there through the put-down rule
 * (`world/dismount.ts`) like any other exit, which also proves she fits and can
 * walk away; on a spot this accepts it hands her back exactly where asked.
 *
 * {@link nearestLanding} is the backtrack, as every generator here does it: a
 * spot that will not do is never accepted, the next nearest is tried.
 */

export interface LandingAsk {
  readonly physics: Physics;
  readonly drawn: ObstacleTops;
}

/** How far in from the park's wall a landing must be, metres. */
export const LANDING_INSIDE_THE_WALL = 3;
/** The open ground she needs round her feet to land, metres: her body and a margin. */
export const LANDING_ROOM = 0.9;
/** The same for a pet: a smaller body, a smaller patch. */
export const PET_LANDING_ROOM = 0.6;
/** Nothing drawn within the room may stand taller than this over the ground, metres: a tuft, a kerb, a flower. */
export const KNEE_HIGH = 0.5;
/** How tall a column on the ground must be clear of solids, metres: her height and some. */
const COLUMN = 3;
/** The rings {@link nearestLanding} searches are this far apart, metres. */
const RING_STEP = 0.75;

/** Why nobody may come down at (x, z), or null if they may. */
export function landingRefusal(ask: LandingAsk, x: number, z: number, room = LANDING_ROOM): string | null {
  if (!PARK_BOUNDARY.contains(x, z) || PARK_BOUNDARY.distanceToEdge(x, z) < LANDING_INSIDE_THE_WALL) return 'outside the park';
  if (!ask.physics.groundClear(x, z, room, COLUMN)) return 'something solid there';
  if (ask.drawn.underRide(x, z, room)) return 'a ride passes over it';
  // A pool's rim is solid and its middle is not, so a pet fits in there. The plot is bent on to the ball: a hand's breadth more.
  if (paddlingPools().some((pool) => Math.hypot(pool.x - x, pool.z - z) < pool.radius + room + 0.25)) return 'in a paddling pool';
  const top = ask.drawn.topUnder(x, z, room);
  if (Number.isFinite(top) && top > groundRadiusAt(x, z) + KNEE_HIGH) return 'something drawn there';
  return null;
}

/** A spot nobody else is landing on: kept {@link LandingKeepOff.apart} metres from each. */
export interface LandingKeepOff {
  readonly spots: readonly { readonly x: number; readonly z: number }[];
  readonly apart: number;
}

/**
 * **The nearest landing spot to (x, z)**, out to `reach` metres: (x, z) itself
 * when it will do, otherwise rings of {@link RING_STEP} round it, nearest
 * first, each started on the bearing back towards where she came from
 * (`towards`, if given) so a tie goes the short way. Null when there is none
 * within reach.
 */
export function nearestLanding(
  ask: LandingAsk,
  x: number,
  z: number,
  reach: number,
  room = LANDING_ROOM,
  keepOff: LandingKeepOff | null = null,
  towards: { readonly x: number; readonly z: number } | null = null,
): { x: number; z: number } | null {
  const free = (px: number, pz: number): boolean =>
    keepOff === null || keepOff.spots.every((spot) => Math.hypot(spot.x - px, spot.z - pz) >= keepOff.apart);
  if (free(x, z) && landingRefusal(ask, x, z, room) === null) return { x, z };
  const start = towards ? Math.atan2(towards.x - x, towards.z - z) : 0;
  for (let r = RING_STEP; r <= reach + 1e-9; r += RING_STEP) {
    const count = Math.max(6, Math.ceil((2 * Math.PI * r) / RING_STEP));
    for (let k = 0; k < count; k += 1) {
      // Alternately either side of the start bearing, so the nearest of the ring to it comes first.
      const turn = (Math.ceil(k / 2) * (k % 2 === 1 ? 1 : -1) * 2 * Math.PI) / count;
      const px = x + Math.sin(start + turn) * r;
      const pz = z + Math.cos(start + turn) * r;
      if (free(px, pz) && landingRefusal(ask, px, pz, room) === null) return { x: px, z: pz };
    }
  }
  return null;
}
