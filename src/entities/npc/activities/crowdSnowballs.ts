import type { Vector3 } from 'three';
import type { Rng } from '../../../core/mathUtils';
import type { SnowArm } from '../../SnowArm';

/** Somebody who can throw a snowball or be hit by one: her, or a child of the crowd. */
export interface Thrower {
  readonly position: Readonly<Vector3>;
  readonly arm: SnowArm;
  /** In the fight: throwing, and there to be thrown at. */
  fighting: boolean;
  /** Who has just hit her, until she has noticed. */
  hitBy: Thrower | null;
  /** One of those stood round her for `/snowballs`. */
  readonly invited: boolean;
}

/**
 * **The snowball fight, as the crowd knows it** (`activities/snowballFight.ts`).
 * `world/snowballs/Snowballs.ts` owns it, the snow and the balls, and registers
 * itself here; in a world with none nobody ever throws one.
 */
export interface CrowdSnowballs {
  readonly player: Thrower | null;
  /** There is a fight on: she has hit somebody and not long since thrown one. */
  readonly on: boolean;
  /** …but nobody throws yet: those `invited` stand round her until she hits one (`/snowballs`). */
  readonly waiting: boolean;
  /** The child whose feet these are, the very vector. */
  whose(feet: Readonly<Vector3>): Thrower | null;
  /** On snowy grass, where there is some to scoop. */
  onSnow(thrower: Thrower): boolean;
  /** Somebody in the fight for `thrower` to throw at: her as often as not. */
  target(thrower: Thrower, rng: Rng): Thrower | null;
  /** Is this somebody still there to be thrown at? */
  mayHit(target: Thrower): boolean;
  /** Somewhere on snowy grass a throw from `target`, on `thrower`'s side, or the snow nearest one who is not on any; false for nowhere. */
  spot(thrower: Thrower, target: Thrower, rng: Rng, into: { x: number; z: number }): boolean;
  /** Throws what is in her hand, `wide` metres to one side of them. False while there are enough in the air. */
  throwAt(thrower: Thrower, target: Thrower, wide: number): boolean;
  /** Whatever is in her hand crumbles. */
  crumble(thrower: Thrower): void;
}

let snowballs: CrowdSnowballs | null = null;

export function registerSnowballsForCrowd(fight: CrowdSnowballs | null): void {
  snowballs = fight;
}

export function crowdSnowballsNow(): CrowdSnowballs | null {
  return snowballs;
}
