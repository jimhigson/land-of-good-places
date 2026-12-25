import { Vector3, type Quaternion } from 'three';
import type { Expression } from '../../art/style/faces';

/** How everybody on a big ride holds themselves and looks just now. */
export interface RideMood {
  readonly posture: 'braced' | 'thrilled';
  readonly face: Expression;
}

const HOLDING_ON: RideMood = { posture: 'braced', face: 'happy' };
const SCREAMING: RideMood = { posture: 'thrilled', face: 'surprised' };
const LAUGHING: RideMood = { posture: 'thrilled', face: 'happy' };

/** Pointing down this steeply (the car's nose over level), or leant over past upright, is a thrill. */
const STEEP = -0.3;
const OVER = 0.35;
/** Seconds arms stay up, laughing, once the thrill is over. */
const AFTERGLOW = 1.6;

/**
 * **What the ride feels like, read off the train itself** (#1073): holding on
 * and grinning until it drops or turns over, then arms up, eyes wide and
 * mouth open, then laughing at the bottom. One mood for the whole train, and
 * the same rule for every big ride.
 */
export class RideMoods {
  private since = Infinity;
  private readonly way = new Vector3();
  now: RideMood = HOLDING_ON;

  /** `turn` is the train's, in a frame whose up is the ground's. */
  update(turn: Quaternion, moving: boolean, dt: number): RideMood {
    const down = this.way.set(0, 0, 1).applyQuaternion(turn).y < STEEP;
    const over = this.way.set(0, 1, 0).applyQuaternion(turn).y < OVER;
    this.since = moving && (down || over) ? 0 : this.since + dt;
    this.now = this.since === 0 ? SCREAMING : this.since < AFTERGLOW ? LAUGHING : HOLDING_ON;
    return this.now;
  }
}
