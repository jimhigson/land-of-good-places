import { Vector3 } from 'three';
import { GRAVITY } from '../core/constants';
import { DEG } from '../core/mathUtils';

/**
 * **What pushes her about in the air, with her jet pack on**: its thrust along the way she leans, her weight and the air's
 * drag, summed as forces on her mass and stepped finely. Jim, 31 December 2026: *"moving with jetpack should mean
 * leaning into the direction of travel, not away from it and not bobbing about, also, use real physics for the jetpack"*.
 *
 * She leans, and the pack, which is on her back, pushes her that way: speed builds and fades with her weight behind it.
 * The stick says how fast she would like to go; she leans as far as that takes, never past {@link LEAN_MOST}. Letting go
 * she leans back a little and drifts to a stop. Straight up and down she burns as much as the climb or the way down asks.
 *
 * Where that takes her is swept through the world by Rapier's own character controller (`CharacterBody.move`), and what
 * she meets takes her speed from her there. Not a dynamic body: one of those can be wedged, spun or thrown by a contact,
 * and would have to be handed over at every take-off and landing; she has one body, on the ground and off it.
 */

/** Her mass with the pack on, kilograms. */
const MASS = 30;
/** The air's drag, newtons for each metre a second: at a walk's pace through the air she leans 21° to hold it, at a sprint's 30°. */
const DRAG = 26;
/** And broadside to it, for whatever of her speed is not the way she steers: letting go, or turning, she soon stops going the old way. */
const BROADSIDE = 85;
/** The hardest the pack pushes, newtons. */
const THRUST_MOST = 1500;
/** The furthest she leans, getting up to speed, and leaning back to stop. */
const LEAN_MOST = Math.tan(30 * DEG);
const LEAN_BACK_MOST = Math.tan(20 * DEG);
/** How quickly she wants the speed she asks for, 1/seconds, and how quickly she leans, its half-life in seconds. */
const EAGER = 4;
const LEAN_HALF_LIFE = 0.07;
/** The same for up and down. */
const EAGER_UP = 8;
/** The finest step, seconds: at 30 pictures a second or 120 she flies the same. */
const STEP = 1 / 240;

export class JetpackFlight {
  /** How she leans, as the tangent of the angle, along the ground (`x`, `z`). */
  readonly lean = new Vector3();
  /** Her mean speed along the ground over the last {@link advance}, metres a second: what her body is moved by. */
  readonly mean = new Vector3();
  /** Her speed upwards at its end. */
  rises = 0;

  /**
   * `dt` seconds on: `velocity` along the ground, changed in place, wanting `want`; going up at `up` and wanting `wantUp`,
   * with no more than `lift` and `drop` metres a second² either way.
   */
  advance(dt: number, velocity: Vector3, want: Readonly<Vector3>, up: number, wantUp: number, lift: number, drop: number): void {
    const { lean, mean } = this;
    const steps = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / steps;
    const eases = 1 - Math.pow(2, -h / LEAN_HALF_LIFE);
    const stopping = want.x * want.x + want.z * want.z < velocity.x * velocity.x + velocity.z * velocity.z - 1;
    const furthest = stopping ? LEAN_BACK_MOST : LEAN_MOST;
    mean.set(0, 0, 0);
    const asks = Math.hypot(want.x, want.z);
    const alongX = asks > 1e-3 ? want.x / asks : 0;
    const alongZ = asks > 1e-3 ? want.z / asks : 0;
    this.rises = up;
    for (let i = 0; i < steps; i += 1) {
      // Up: her weight held, and as much more or less as the climb asks.
      const climb = Math.max(-drop, Math.min(lift, (wantUp - this.rises) * EAGER_UP));
      const upward = Math.max(0, Math.min(THRUST_MOST, MASS * (GRAVITY + climb)));
      this.rises += (upward / MASS - GRAVITY) * h;
      // Along: the lean that gives the push she wants, and holds it against the air.
      let x = (MASS * EAGER * (want.x - velocity.x) + DRAG * want.x) / Math.max(upward, MASS * 4);
      let z = (MASS * EAGER * (want.z - velocity.z) + DRAG * want.z) / Math.max(upward, MASS * 4);
      const far = Math.hypot(x, z);
      if (far > furthest) {
        x *= furthest / far;
        z *= furthest / far;
      }
      lean.x += (x - lean.x) * eases;
      lean.z += (z - lean.z) * eases;
      const along = Math.max(0, velocity.x * alongX + velocity.z * alongZ);
      const airX = DRAG * along * alongX + BROADSIDE * (velocity.x - along * alongX);
      const airZ = DRAG * along * alongZ + BROADSIDE * (velocity.z - along * alongZ);
      velocity.x += ((upward * lean.x - airX) / MASS) * h;
      velocity.z += ((upward * lean.z - airZ) / MASS) * h;
      mean.x += velocity.x * h;
      mean.z += velocity.z * h;
    }
    mean.multiplyScalar(1 / dt);
  }

  /** Off the pack: upright again. */
  rest(dt: number): void {
    this.lean.multiplyScalar(Math.pow(2, -dt / LEAN_HALF_LIFE));
  }
}
