import { Vector3 } from 'three';
import { GRAVITY, PLAYER_LONGEST_STEP } from '../../core/constants';
import { CharacterBody, DEFAULT_RULES } from '../../physics/CharacterBody';
import type { BodyShape, Physics } from '../../physics/Physics';

/**
 * **The body of anybody the game walks for her: a child of the crowd, a pet.**
 *
 * It is her body — the same `CharacterBody`, the same character controller,
 * the same rules: gravity, the step she walks up, the steepest slope, the
 * skin it keeps from everything. It is solid to her, to everybody else and to
 * the world, and it never ends a move inside anything.
 *
 * What a crowd adds is how often it asks the controller. A controller's move
 * costs about 90 µs on the park's ground (`scripts/physics/crowd-lab2.mts`),
 * and the park has two dozen children and their pets walking about it: twenty
 * times what one frame may spend on everybody's collision (Jim: a tenth of a
 * frame). Almost all of those moves are a child walking open ground, meeting
 * nothing. So each step first asks the world the cheap question
 * (`Physics.restsAt`: the floor under where the step ends, and whether the
 * body fits there, ~7 µs), and takes the step when the answer is yes. Anything
 * else — a kerb to step up, a wall, somebody in the way, a hop, a fall — is
 * the controller's move, exactly as hers is.
 *
 * Standing still on the ground asks nothing at all, once the body has come
 * to rest: nothing walked, so nothing changed, and anything that moves into a
 * body standing still pushes it out of the way after the world's step
 * (`CharacterBody.afterStep`). Coming to rest is the controller's: the frame
 * a hop lands leaves the body a little over the ground (3.6 cm, measured by
 * `check:npc-hop`), and the next move settles it — so a body is only at rest
 * after a move that did not move it.
 */

/**
 * How far up or down the floor at the end of a quick step may be from where
 * the body stands, metres: a slope walked for a frame or two. A bigger rise is
 * a kerb, and the controller steps it; a bigger drop, and it walks off.
 */
const QUICK_CLIMB = 0.12;

/** Speeds under this, metres a second, are standing still. */
const STILL = 1e-3;

/** A controller move shorter than this, metres, has left the body where it was: at rest. */
const AT_REST = 1e-3;

const _walk = /* @__PURE__ */ new Vector3();
const _before = /* @__PURE__ */ new Vector3();

/** The most moves one frame's walk is cut into. */
const MOST_STRIDES = 12;

export class CrowdBody {
  readonly body: CharacterBody;
  readonly shape: BodyShape;
  readonly physics: Physics;
  /** At rest on what holds it up: a quick step, or a controller move that went nowhere. */
  private resting = false;
  /** Held where it is by {@link hold} last, and nothing else since: held again, it is carried along rather than put down. */
  private held = false;
  /** How many moves were quick, and how many the controller's — for the checks and `crowd-cost.mts`. */
  static readonly counts = { quick: 0, swept: 0, still: 0 };

  constructor(physics: Physics, shape: BodyShape, what: string) {
    this.physics = physics;
    this.shape = shape;
    this.body = new CharacterBody(physics, shape, what);
  }

  /** Its feet. */
  get feet(): Readonly<Vector3> {
    return this.body.feet;
  }

  /**
   * **The walk it made, as a walk is asked for**: world metres a second over
   * the ground, written into `out`'s x and z — the way its last move went, at
   * the speed it covered the ground. Not `body.velocity`'s own x and z: out in
   * the park up leans, and the part of a walk along a leaning ground that is
   * not across the world's x and z is still ground walked. Read back as next
   * frame's walk, the plain x and z lost a fifth of the speed a frame at
   * 120 m out (`check:npc-hop`: an outward walk covered 0.70 of what it was
   * asked).
   *
   * Never faster than `asked`, the walk it was given: a move that met
   * something walks less, but a step up a kerb carries the body forward onto
   * its top in one frame, and that lift is not speed it chose — read back, it
   * flung a child off a kerb at 13 m/s (`check:jitter`, 8 Dec 2026).
   */
  walkedOver(out: Vector3, asked: number): Vector3 {
    const v = this.body.velocity;
    const up = this.body.up;
    const along = v.x * up.x + v.y * up.y + v.z * up.z;
    const speed = Math.min(asked, Math.hypot(v.x - up.x * along, v.y - up.y * along, v.z - up.z * along));
    const plan = Math.hypot(v.x, v.z);
    if (plan < 1e-9) return out.set(0, 0, 0);
    return out.set((v.x / plan) * speed, 0, (v.z / plan) * speed);
  }

  /** In the air: not held up by anything, or on its way up. */
  get airborne(): boolean {
    return !this.body.grounded || this.body.vUp > 0;
  }

  get enabled(): boolean {
    return this.body.isEnabled;
  }

  /**
   * Out of the world while something else holds it (a tree, a bus seat, a
   * carriage), or back in. Back in, it is stood where it is now held.
   */
  setEnabled(enabled: boolean): void {
    this.body.setEnabled(enabled);
    this.held = false;
    if (!enabled) this.resting = false;
  }

  /** Stood with its feet at `(x, y, z)`, at rest, with no question asked: a seat it is held on. */
  hold(x: number, y: number, z: number): void {
    this.body.place(x, y, z, this.held);
    this.held = true;
    this.resting = false;
  }

  /**
   * **Put down somewhere** — born, through a door, off the railway: on the
   * floor nearest `(x, y, z)` that it fits on, out to `reach` metres
   * (`Physics.standingSpot`), or, with nowhere that fits, at `(x, y, z)`
   * itself to fall from there. Returns where its feet are.
   */
  putDown(x: number, y: number, z: number, reach = 1.5): Readonly<Vector3> {
    const spot = this.physics.standingSpot(this.shape, x, y, z, reach, { exclude: this.body.collider });
    this.held = false;
    if (spot) {
      this.body.place(spot.x, spot.y, spot.z);
      this.body.grounded = true;
      this.body.supported = true;
    } else {
      this.body.place(x, y, z);
    }
    this.resting = spot !== null;
    return this.body.feet;
  }

  /**
   * **Put down where it fits, or nowhere**: at the floor it fits on nearest
   * `(x, y, z)` within `reach`, clear of everybody — or, when there is none,
   * left as it was and `null`. ({@link putDown} stands it on the point itself
   * then, inside whoever is there: three companions put down that way inside
   * her in a 1.0 m niche shoved her 0.7-1.3 m in a frame, #891.)
   */
  putDownIfRoom(x: number, y: number, z: number, reach = 1.5): Readonly<Vector3> | null {
    const spot = this.physics.standingSpot(this.shape, x, y, z, reach, { exclude: this.body.collider });
    if (!spot) return null;
    this.held = false;
    this.body.place(spot.x, spot.y, spot.z);
    this.body.grounded = true;
    this.body.supported = true;
    this.resting = true;
    return this.body.feet;
  }

  /**
   * **One frame of walking**: at `(vx, vz)` world metres a second over the
   * ground, `hop` metres a second up if it jumps this frame (from anything
   * that holds it up). Its feet are where the move took it, and
   * `body.velocity` is the walk it actually made.
   */
  walk(vx: number, vz: number, dt: number, hop = 0): void {
    const body = this.body;
    if (!body.isEnabled || dt <= 0) return;
    this.held = false;
    if (hop > 0 && body.supported) body.vUp = hop;
    const speed = Math.hypot(vx, vz);
    if (body.grounded && body.vUp === 0) {
      if (speed < STILL && this.resting) {
        CrowdBody.counts.still += 1;
        body.velocity.set(0, 0, 0);
        return;
      }
      // **Only a step no longer than its own radius is taken without a
      // sweep**: anything solid it could cross in so short a step overlaps
      // the body where the step ends, and `restsAt` refuses it there. A
      // longer one is the controller's swept move. Asked 700 m/s for one
      // frame (a companion aimed at its place 25 m on round a bend of her
      // line, check:tap-dash, 12 Dec 2026, seed 5), a pet took the whole
      // 23 m as one quick step, through the side of a railway bridge.
      if (speed >= STILL && speed * dt <= this.shape.radius && this.quickStep(vx, vz, speed, dt)) {
        CrowdBody.counts.quick += 1;
        this.resting = true;
        return;
      }
    }
    CrowdBody.counts.swept += 1;
    _before.copy(body.feet);
    // **A long frame's walk is taken in strides**, as hers is (`frameStrides.ts`):
    // on a dash a companion walks 3 m in a frame, and in one move that long the
    // step up onto a low wall is tried once, from metres short of it, and over
    // to metres past it. So it was not stepped onto but slid along: the ball
    // pit's wall held one for four frames at its corner, 12 m behind her
    // (check:tap-dash, 28 Dec 2026, seed 5).
    const strides = Math.min(MOST_STRIDES, Math.max(1, Math.ceil((speed * dt) / PLAYER_LONGEST_STEP)));
    for (let i = 0; i < strides; i += 1) {
      body.velocity.set(vx, 0, vz);
      body.move(dt / strides, GRAVITY);
    }
    this.resting = body.grounded && body.vUp === 0 && _before.distanceToSquared(body.feet) < AT_REST * AT_REST;
  }

  /**
   * **One frame of flying**: at `flight`, world metres a second in all three
   * ways, with nothing pulling it down — swept through the world like a walk,
   * so it is stopped by whatever it meets. `flight` is then what it made of it.
   */
  fly(flight: Vector3, dt: number): void {
    const body = this.body;
    if (!body.isEnabled || dt <= 0) return;
    this.held = false;
    this.resting = false;
    const strides = Math.min(MOST_STRIDES, Math.max(1, Math.ceil((flight.length() * dt) / PLAYER_LONGEST_STEP)));
    _before.copy(body.feet);
    for (let i = 0; i < strides; i += 1) {
      const rise = flight.dot(body.up);
      body.velocity.copy(flight).addScaledVector(body.up, -rise);
      body.vUp = rise;
      body.move(dt / strides, 0);
    }
    flight.subVectors(body.feet, _before).divideScalar(dt);
  }

  /** Back at rest where this frame's walk began, `from`: a step not taken. */
  stepBack(from: Readonly<Vector3>): void {
    this.body.place(from.x, from.y, from.z);
    this.body.velocity.set(0, 0, 0);
    this.resting = false;
  }

  /** The walk taken without a sweep, if the world says the body fits where it ends. */
  private quickStep(vx: number, vz: number, speed: number, dt: number): boolean {
    const body = this.body;
    const up = body.up;
    // Laid onto the ground at its own speed, as the controller lays it.
    _walk.set(vx, 0, vz).addScaledVector(up, -(vx * up.x + vz * up.z));
    const laid = _walk.length();
    if (laid < 1e-9) return false;
    _walk.multiplyScalar(speed / laid);
    const f = body.feet;
    const spot = this.physics.restsAt(
      this.shape,
      f.x + _walk.x * dt,
      f.y + _walk.y * dt,
      f.z + _walk.z * dt,
      QUICK_CLIMB,
      DEFAULT_RULES.maxClimbDeg,
      { exclude: body.collider },
    );
    if (!spot) return false;
    body.place(spot.x, spot.y, spot.z);
    body.grounded = true;
    body.supported = true;
    body.ground = spot.floor;
    body.velocity.copy(_walk);
    return true;
  }

  dispose(): void {
    this.body.dispose();
  }
}
