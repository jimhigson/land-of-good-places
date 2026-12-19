import type { Vector3 } from 'three';

/**
 * **The pit, as the crowd knows it**: its middle in the world, and the
 * player's own kick. Registered by `Building` once the pit is in the world.
 *
 * Its own module, the one owner of where the crowd thinks the pit is, because
 * two things ask: the pit's own play (`ballPitPlay.ts`), which goes in, and
 * every other straight walk (`errand.ts`), which keeps out.
 */
export interface CrowdBallPit {
  readonly x: number;
  readonly z: number;
  /** `BallPit.kick`: sends the balls in front of `feet` along `forward` flying; how many flew. */
  kick(feet: Vector3, forward: Vector3): number;
}

let crowdBallPit: CrowdBallPit | null = null;

/** Called by `Building` once its ball pit is in the world (and with `null` when it goes). */
export function registerBallPitForCrowd(pit: CrowdBallPit | null): void {
  crowdBallPit = pit;
}

/** The pit the crowd was told about, or `null` in a world with none (a check that builds a crowd and no park). */
export function crowdBallPitNow(): CrowdBallPit | null {
  return crowdBallPit;
}
