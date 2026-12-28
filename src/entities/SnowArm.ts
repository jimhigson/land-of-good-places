import type { Object3D } from 'three';
import { clamp01, lerp, smoothstep } from '../core/mathUtils';

/**
 * **A snowball in somebody's right hand**: bending to scoop it, holding it, and
 * the swing that throws it. Hers and every child's, posed the same way over
 * whatever the walk has written, so neither ever stops anybody moving.
 *
 * `world/snowballs/Snowballs.ts` runs the clock, draws the ball and throws it.
 */

const SCOOP_SECONDS = 0.6;
/** Her hand is in the snow, and comes up with the ball. */
const GRABS_AT = 0.28;
const FLING_SECONDS = 0.5;
/** Her arm is back as far as it goes… */
const WOUND_AT = 0.13;
/** …and lets go, on the way over. */
const LETS_GO_AT = 0.21;
const THROUGH_AT = 0.29;
/** This much of a run and she no longer bends for it, only reaches. */
const NO_BEND = 0.5;

/** The parts of a rig it moves. */
export interface SnowRig {
  readonly body: Object3D;
  readonly head: Object3D;
  readonly leftArm: Object3D;
  readonly rightArm: Object3D;
}

export class SnowArm {
  /** There is a snowball in this hand. */
  ball = false;
  private doing: 'nothing' | 'scoop' | 'fling' = 'nothing';
  private time = 0;
  /** How far up it is held, 0..1. */
  private held = 0;

  /** Mid-scoop or mid-throw. */
  get busy(): boolean {
    return this.doing !== 'nothing';
  }

  /** The hand is taken: with a ball, or on its way to one. */
  get taken(): boolean {
    return this.ball || this.busy;
  }

  scoop(): void {
    if (this.taken) return;
    this.doing = 'scoop';
    this.time = 0;
  }

  fling(): void {
    if (!this.ball || this.busy) return;
    this.doing = 'fling';
    this.time = 0;
  }

  /** The hand is wanted for something else. */
  letGo(): void {
    this.ball = false;
    this.doing = 'nothing';
  }

  /** `'scooped'` and `'thrown'` on the frame the ball arrives and leaves. */
  update(dt: number): 'scooped' | 'thrown' | null {
    this.held = clamp01(this.held + (this.ball && this.doing !== 'scoop' ? dt : -dt) / 0.15);
    if (this.doing === 'nothing') return null;
    const was = this.time;
    this.time += dt;
    const scooping = this.doing === 'scoop';
    if (this.time >= (scooping ? SCOOP_SECONDS : FLING_SECONDS)) this.doing = 'nothing';
    const at = scooping ? GRABS_AT : LETS_GO_AT;
    if (was >= at || this.time < at) return null;
    this.ball = scooping;
    return scooping ? 'scooped' : 'thrown';
  }

  /** Over the pose the walk has just written. A negative `rotation.x` brings a limb forwards. */
  pose({ body, head, leftArm, rightArm }: SnowRig, gait: number): void {
    const t = this.time;
    if (this.held > 0) {
      rightArm.rotation.x = lerp(rightArm.rotation.x, -1.05, this.held);
      rightArm.rotation.z = lerp(rightArm.rotation.z, -0.2, this.held);
    }
    if (this.doing === 'scoop') {
      const down = Math.min(smoothstep(0, GRABS_AT * 0.85, t), 1 - smoothstep(GRABS_AT, SCOOP_SECONDS, t));
      const bend = down * (1 - 0.7 * clamp01(gait / NO_BEND));
      body.rotation.x -= 0.8 * bend;
      head.rotation.x -= 0.25 * bend;
      rightArm.rotation.x -= 0.65 * down;
      leftArm.rotation.x += 0.5 * bend;
    } else if (this.doing === 'fling') {
      const back = smoothstep(0, WOUND_AT, t);
      const over = smoothstep(WOUND_AT, THROUGH_AT, t);
      const on = 1 - smoothstep(THROUGH_AT + 0.05, FLING_SECONDS, t);
      rightArm.rotation.x = lerp(rightArm.rotation.x, lerp(lerp(-1.05, -3.5, back), -0.5, over), on);
      rightArm.rotation.z = lerp(rightArm.rotation.z, -0.35, on);
      leftArm.rotation.x -= 0.9 * back * (1 - over) * on;
      body.rotation.x += (0.16 * back - 0.42 * over) * on;
    }
  }
}
