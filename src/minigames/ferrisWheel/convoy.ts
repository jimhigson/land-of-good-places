import { lerp } from '../../core/mathUtils';
import { CAR_COUNT } from './carPlan';
import { SPACE_FROM, SPACE_TO, TURN_FROM, TURN_ON_FROM, flightHeight, thrust } from './flight';
import { TURN_SPEED, eased, turnedAt } from './wheelPace';

/**
 * **The other children's cars fly too** (Jim, 28 Dec 2026: *"The other cars
 * should also fly up as they get to the top while riding the ride"*): each lets
 * go as the wheel brings it to the top, goes up on its own fire to a place of
 * its own over the wheel, and there it waits and climbs with her. While she is
 * away the wheel goes on round, so those that were behind her are the ones
 * still to come down when she is back, each onto its own bar as that comes to
 * the top.
 *
 * Every height is her own flight's (`flight.ts`). Where they wait is this
 * far from the straight line she goes up and down, so none ever comes near her;
 * and nobody is out there in space, where the show is. No `three`.
 *
 * In the wheel's own frame: the hub in the middle, the axle along `X`, `Y` up,
 * the top of the wheel going towards `-Z`.
 */

/** The half of the ride when nobody can see the wheel. */
const UNSEEN = (SPACE_FROM + SPACE_TO) / 2;
/** To its place over the wheel, or back from there, seconds; and how much later it sets off sideways and begins to rock: it hangs between the rims, and goes straight up until it is out of them. */
const GOING = 7;
const ASIDE_AFTER = 3.4;
/** How long it goes on with the wheel's own pace after it lets go. */
const COASTS = 3;
const ARMS_SECONDS = 1.1;

interface Turn {
  /** Lets go then, or hooks on then. */
  readonly at: number;
  readonly back: boolean;
  /** How fast the wheel is going round just then, radians a second. */
  readonly pace: number;
  /** Where it waits, from the bar at the top: `across` is away from the side she is watched from. */
  readonly across: number;
  readonly up: number;
  readonly along: number;
  /** How far behind her it goes up and comes down, seconds. */
  readonly late: number;
}

const EIGHTH = (Math.PI * 2) / CAR_COUNT;
const goes = (at: number, pace: number, across: number, up: number, along: number, late: number): Turn => ({ at, back: false, pace, across, up, along, late });
const comes = (at: number, across: number, up: number, along: number, late: number): Turn => ({ at, back: true, pace: TURN_SPEED, across, up, along, late });

/** By how many places ahead of hers a car is on the wheel. */
const TURNS: readonly (Turn | null)[] = [
  null,
  goes(TURN_FROM + turnedAt(EIGHTH * 3), TURN_SPEED, 12, 9, 14, 0.34),
  goes(TURN_FROM + turnedAt(EIGHTH * 2), TURN_SPEED, 8, 8, -15, 0.12),
  goes(TURN_FROM + turnedAt(EIGHTH), TURN_SPEED, 1, 12, 18, 0.42),
  // At the top as she gets in: the first to go, off a wheel that stands still.
  goes(TURN_FROM - 0.3, 0, 17, 15, 3, 0.26),
  comes(TURN_ON_FROM + turnedAt(EIGHTH * 3), 1, 20, -23, 0.3),
  comes(TURN_ON_FROM + turnedAt(EIGHTH * 2), -8, 14, -16, 0.2),
  comes(TURN_ON_FROM + turnedAt(EIGHTH), 8, 9, -15, 0.1),
];

export interface Flyer {
  /** The bar it hangs from when it hangs, from the wheel's hub. */
  x: number;
  y: number;
  z: number;
  /** How much of the wheel's swing is in it: 1 on its bar, 0 flying. */
  hangs: number;
  /** How much it flies in its own kind's way (`manner`). */
  much: number;
  burn: number;
}

/** Whether the car `ahead` places before hers is off the wheel at `clock`, and where. `side`: the side she is watched from; `climb`: how far up her flight goes, metres. */
export function awayAt(ahead: number, clock: number, side: number, climb: number, radius: number, into: Flyer): boolean {
  const turn = TURNS[ahead];
  if (!turn) return false;
  const since = turn.back ? turn.at - clock : clock - turn.at;
  if (since <= 0 || clock > UNSEEN !== turn.back) return false;
  const aside = eased((since - ASIDE_AFTER) / GOING);
  // It coasts on a little with the wheel, slower and slower; a car coming back is brought up to its pace.
  const x = Math.min(1, since / COASTS);
  const coasted = turn.pace * radius * COASTS * (x - x ** 4 * (x * x - 3 * x + 2.5));
  into.x = -side * turn.across * aside;
  into.y = radius + turn.up * eased(since / GOING) + flightHeight(clock - turn.late) * climb;
  into.z = turn.along * aside + (turn.back ? coasted : -coasted);
  into.hangs = 1 - eased(since / 1.5);
  into.much = eased((since - ASIDE_AFTER) / 4);
  into.burn = Math.max(lerp(1, 0.5, eased((since - 2) / 3)), thrust(clock)) * eased((since + 0.15) / 0.8);
  return true;
}

/** How far the arms over that car's place are open: before it goes, while it is away, and until it is back. */
export function barOpen(ahead: number, clock: number): number {
  const turn = TURNS[ahead];
  if (!turn || clock > UNSEEN !== turn.back) return 0;
  return turn.back ? 1 - eased((clock - turn.at) / ARMS_SECONDS) : eased((clock - turn.at) / ARMS_SECONDS + 1);
}
