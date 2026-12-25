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

/** A stretch of the course to gasp or to laugh along, metres round it. */
export interface RideThrill {
  readonly from: number;
  readonly to: number;
  readonly feel: 'gasp' | 'cheer';
}

/** Pointing down this steeply (the car's nose over level), or leant over past upright, is a thrill. */
const STEEP = -0.3;
const OVER = 0.35;
/** Seconds arms stay up, laughing, once the thrill is over. */
const AFTERGLOW = 1.6;

/**
 * **What the ride feels like, read off the train itself** (#1073): holding on
 * and grinning until it drops or turns over, then arms up, eyes wide and
 * mouth open, then laughing at the bottom. One mood for a whole train; a ride
 * whose cars go round apart has one for each. A ride may say where its thrills
 * are instead ({@link RideThrill}), and then only those count.
 */
export class RideMoods {
  private since = Infinity;
  private readonly way = new Vector3();
  now: RideMood = HOLDING_ON;
  private readonly thrills: readonly RideThrill[] | undefined;

  constructor(thrills?: readonly RideThrill[]) {
    this.thrills = thrills;
  }

  /** `turn` is the car's, in a frame whose up is the ground's; `along`, metres round the course. */
  update(turn: Quaternion, along: number, moving: boolean, dt: number): RideMood {
    if (this.thrills) {
      const here = moving ? this.thrills.find((each) => along >= each.from && along < each.to) : undefined;
      this.since = here?.feel === 'gasp' ? 0 : here ? Math.min(this.since, AFTERGLOW / 2) : this.since + dt;
      return this.feel();
    }
    const down = this.way.set(0, 0, 1).applyQuaternion(turn).y < STEEP;
    // flat-ok: the car's own up, in the ride's flat design.
    const over = this.way.set(0, 1, 0).applyQuaternion(turn).y < OVER;
    this.since = moving && (down || over) ? 0 : this.since + dt;
    return this.feel();
  }

  private feel(): RideMood {
    this.now = this.since === 0 ? SCREAMING : this.since < AFTERGLOW ? LAUGHING : HOLDING_ON;
    return this.now;
  }
}
