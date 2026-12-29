import type { CarKind } from './carPlan';
import { eased, turnSeconds, turned } from './wheelPace';

/**
 * **Where her car is at every moment of the ride**, and how each kind flies.
 *
 * Jim, 28 Dec 2026: *"I think it needs to be the car that goes into space, not
 * the whole wheel"*, and *"the ascent should initially be normal rotation of
 * the wheel"*. So: once round the wheel's back at its own pace, let go at the
 * top, up into space alone, down again onto the same bar, and round to the
 * launch pad. Everything the ride does is timed from here. No `three`.
 */

const HALF_TURN = turnSeconds(Math.PI);
/** The arms of the bar swing out of her way, or back under the hanger. */
const ARMS_SECONDS = 1.1;

/** Seconds of the ride's clock. */
export const TURN_FROM = 3;
export const TOP_AT = TURN_FROM + HALF_TURN;
export const LET_GO_AT = TOP_AT + ARMS_SECONDS + 0.2;
export const SPACE_FROM = LET_GO_AT + 16;
export const SPACE_TO = SPACE_FROM + 34;
export const HOOK_AT = SPACE_TO + 14;
export const TURN_ON_FROM = HOOK_AT + ARMS_SECONDS + 0.2;
export const BOTTOM_AT = TURN_ON_FROM + HALF_TURN;
export const RIDE_END = BOTTOM_AT + 1.5;

/** How far round the wheel her car has come, radians: 0 at the launch pad, half a turn all the while she is away. */
export function wheelTurn(clock: number): number {
  return turned(clock - TURN_FROM, Math.PI) + turned(clock - TURN_ON_FROM, Math.PI);
}

/** How far she has flown from the top of the wheel, 0 on it and 1 in space. */
export function flightHeight(clock: number): number {
  return eased((clock - LET_GO_AT) / (SPACE_FROM - LET_GO_AT)) - eased((clock - SPACE_TO) / (HOOK_AT - SPACE_TO));
}

/** How fast her car climbs, in flights a second: below 0 on the way down. */
export function climbing(clock: number): number {
  return (flightHeight(clock + 0.05) - flightHeight(clock - 0.05)) / 0.1;
}

/**
 * How hard her boosters burn, 0 to 1: letting go, all the way up, and on the way
 * down to slow it before it hooks on. In space they are out.
 */
export function thrust(clock: number): number {
  const up = Math.min(eased((clock - LET_GO_AT + 0.4) / 0.9), 1 - eased((clock - SPACE_FROM + 5) / 4));
  const down = Math.min(eased((clock - SPACE_TO - 5) / 2.5), 1 - eased((clock - HOOK_AT + 2.2) / 2));
  return Math.max(0, up, down * 0.8);
}

/** How much of the air a car goes through it takes its fire's smoke along with it. */
export const FIRE_LEFT_BEHIND = 0.7;

/** From when to when she sees her car from outside: let go, rising off the wheel, until the clouds close round it. */
export const OUTSIDE_FROM = LET_GO_AT - 0.6;
export const OUTSIDE_TO = LET_GO_AT + 7;
export function seenFromOutside(clock: number): boolean {
  return clock >= OUTSIDE_FROM && clock < OUTSIDE_TO;
}

/** How far the arms that hold her car are open. */
export function armsOpen(clock: number): number {
  return eased((clock - TOP_AT) / ARMS_SECONDS) - eased((clock - HOOK_AT) / ARMS_SECONDS);
}

/** She is off the wheel. */
export function flying(clock: number): boolean {
  return clock > LET_GO_AT && clock < HOOK_AT;
}

/** She is where she got in. */
export function atTheFoot(clock: number): boolean {
  return clock <= TURN_FROM || clock >= BOTTOM_AT;
}

/** How a flying car moves about its own middle: metres up, and radians about `X` and about `Z`. */
export interface Manner {
  bob: number;
  nod: number;
  roll: number;
}

/** How much her car flies in its kind's own way: none of it is there when she lets go or hooks on. */
export function herManner(clock: number): number {
  return eased((clock - LET_GO_AT - 1) / 4) - eased((clock - HOOK_AT + 5) / 4);
}

/** Each kind flies in its own way, `much` of it, 0 to 1. */
export function manner(kind: CarKind, clock: number, much: number, into: Manner): Manner {
  into.bob = 0;
  into.nod = 0;
  into.roll = 0;
  switch (kind) {
    case 'rocket': {
      into.nod = -0.03 * much;
      into.bob = 0.03 * Math.sin(clock * 1.1) * much;
      break;
    }
    case 'saucer':
      // A plate settling: the tilt goes round.
      into.nod = 0.035 * Math.sin(clock * 1.9) * much;
      into.roll = 0.035 * Math.cos(clock * 1.9) * much;
      into.bob = 0.05 * Math.sin(clock * 0.95) * much;
      break;
    case 'planet':
      into.roll = 0.03 * Math.sin(clock * 0.45) * much;
      into.bob = 0.14 * Math.sin(clock * 0.7) * much;
      break;
    case 'moon':
      // A cradle.
      into.nod = 0.045 * Math.sin(clock * 0.8) * much;
      into.bob = 0.1 * Math.sin(clock * 0.5) * much;
      break;
  }
  return into;
}
