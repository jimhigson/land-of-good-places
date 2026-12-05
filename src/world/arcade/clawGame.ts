import {
  CLAW_CHUTE_RADIUS,
  CLAW_CHUTE_TOP_Y,
  CLAW_CHUTE_X,
  CLAW_CHUTE_Z,
  CLAW_DOOR_BOTTOM_Y,
  CLAW_DOOR_TOP_Y,
  CLAW_DOOR_X,
  CLAW_GLASS_MAX_X,
  CLAW_GLASS_MAX_Z,
  CLAW_GLASS_MIN_X,
  CLAW_GLASS_MIN_Z,
  CLAW_DOOR_OPEN,
  CLAW_LOWEST_Y,
  CLAW_MACHINE_HALF_Z,
  CLAW_PIT_FLOOR_Y,
  CLAW_PLAY_MAX_X,
  CLAW_PLAY_MAX_Z,
  CLAW_PLAY_MIN_X,
  CLAW_PLAY_MIN_Z,
  CLAW_PRIZE_RADIUS,
  CLAW_PRONG_CLOSED,
  CLAW_PRONG_GRIP,
  CLAW_REST_X,
  CLAW_REST_Y,
  CLAW_REST_Z,
} from './clawMachineDimensions';

/**
 * **A round of the claw machine (#825), as numbers** — no three.js, no DOM,
 * nothing but the claw, the capsules and the clock, so a test can play a
 * thousand rounds in a blink and `ClawMachine` only has to draw what this
 * says. Everything here is in the machine's own frame
 * (`clawMachineDimensions.ts`: origin on the floor at the footprint's middle,
 * +Z out through the glass towards her, +Y up).
 *
 * Jim, 2 December 2026: *"a claw machine is a good idea, where the camera
 * comes in and zooms in on the game, and it isn't too hard to win (not like
 * real life)"*.
 *
 * ## How a round goes
 *
 * 1. **Aim** — the claw hangs at its rest height and goes where she steers it
 *    ({@link ClawGame.steer}, screen-relative, from the stick or the keys) or
 *    glides to the spot she touched ({@link ClawGame.aimAt}). No timer: she is
 *    six, and she drops when she is ready.
 * 2. **Drop** — down it goes. If a capsule lies within {@link CLAW_GRAB_REACH}
 *    of where she dropped, the claw drifts over it on the way down (the
 *    machine is on her side), and stops with its tips level with the
 *    capsule's middle. Nothing in reach — she dropped it over the chute —
 *    and it goes all the way down and closes on nothing.
 * 3. **Close, lift, carry** — the prongs close, the claw rises with its
 *    capsule and carries it over to the chute by itself.
 * 4. **Most of the time, it drops in.** Down the chute, out of the prize door
 *    at the front, and up it pops in front of her and opens: the reveal.
 * 5. **Now and then, a near miss** — just short of the chute it slips, bounces
 *    on the rim and lands back in the pit. "So close!" She aims again.
 *
 * ## Generous, on purpose
 *
 * The odds are ONE number, {@link CLAW_WIN_CHANCE}: how often a capsule the
 * claw has hold of makes it into the chute. And a near miss is only ever
 * allowed straight after a win, never after another miss, so a child can never
 * lose twice in a row however the dice fall — over many rounds she wins
 * `1 / (2 − CLAW_WIN_CHANCE)` of the capsules she grabs (83% at 0.8). There is
 * no slip-and-drop physics deciding it; a real claw machine's odds are
 * exactly the frustration this is not.
 */

// ---------------------------------------------------------------- tuning

/**
 * **The odds, the one number**: the chance a capsule the claw has hold of
 * drops into the chute rather than slipping out at the rim. A slip is never
 * allowed twice running ({@link ClawGame}'s header), whatever this says.
 */
export const CLAW_WIN_CHANCE = 0.8;

/** How far from where she dropped the claw will reach to find a capsule, metres. Generous: the pit is laid so nearly everywhere is in reach. */
export const CLAW_GRAB_REACH = 0.3;
/** Metres a second the claw travels while she steers it, at full stick. The whole case in under two seconds. */
export const CLAW_AIM_SPEED = 0.6;
/** Metres a second the claw goes down. */
export const CLAW_DROP_SPEED = 0.5;
/** Metres a second it drifts across onto its capsule on the way down. */
export const CLAW_HOMING_SPEED = 0.6;
/** Seconds for the prongs to close. */
export const CLAW_CLOSE_SECONDS = 0.5;
/** Seconds for the prongs to open again. */
export const CLAW_OPEN_SECONDS = 0.35;
/** Metres a second it rises. */
export const CLAW_LIFT_SPEED = 0.4;
/** Metres a second it carries its capsule to the chute, and goes home afterwards. */
export const CLAW_CARRY_SPEED = 0.45;
/** How far short of the chute's middle a near miss lets go, metres. */
export const CLAW_SLIP_SHORT = 0.16;
/** Gravity for a falling capsule, metres a second squared — a touch floaty, it is a toy. */
const CAPSULE_GRAVITY = 6;
/** Seconds from a capsule vanishing into the chute to it nosing out of the prize door. */
const CHUTE_SECONDS = 0.45;
/** Seconds for it to slide out of the door. */
const DOOR_SECONDS = 0.4;
/** Seconds for its hop up to where it opens. */
const HOP_SECONDS = 0.6;
/** Seconds the reveal holds before the round is over and the camera goes home. */
export const CLAW_REVEAL_SECONDS = 3.2;
/** Seconds into the reveal the capsule pops open. */
export const CLAW_REVEAL_OPEN_AT = 0.5;

/**
 * How far below the claw's pivot its open prongs' tips hang: at
 * `CLAW_LOWEST_Y` they touch the pit floor. A capsule is gripped with its
 * middle level with the tips (`CLAW_PRONG_GRIP`'s definition), so this is also
 * how far below the pivot a held capsule's middle rides.
 */
export const CLAW_TIP_DROP = CLAW_LOWEST_Y - CLAW_PIT_FLOOR_Y;

/** Where a capsule opens for her: in front of the ledge, over the prize door, at about her eye's height. Machine-local. */
export const CLAW_REVEAL_POINT = { x: CLAW_DOOR_X * 0.5, y: 1.5, z: CLAW_MACHINE_HALF_Z + 0.16 } as const;

// ---------------------------------------------------------------- the pit

/** How close to the chute's wall a capsule may lie, metres. */
const CHUTE_MARGIN = 0.02;

/**
 * **The capsules' spots in the pit** — a grid over the play volume, a capsule
 * and a gap apart, minus any spot whose capsule would sit on the chute's wall.
 * Laid so nearly every point she can drop on is within {@link CLAW_GRAB_REACH}
 * of one (`test/arcade/clawGame.test.ts` measures how nearly).
 */
export function clawCapsuleSpots(): { x: number; z: number }[] {
  const spots: { x: number; z: number }[] = [];
  const columns = 4;
  const rows = 3;
  const insetX = 0.12;
  const insetZ = 0.08;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = CLAW_PLAY_MIN_X + insetX + ((CLAW_PLAY_MAX_X - CLAW_PLAY_MIN_X - 2 * insetX) * column) / (columns - 1);
      const z = CLAW_PLAY_MIN_Z + insetZ + ((CLAW_PLAY_MAX_Z - CLAW_PLAY_MIN_Z - 2 * insetZ) * row) / (rows - 1);
      if (Math.hypot(x - CLAW_CHUTE_X, z - CLAW_CHUTE_Z) < CLAW_CHUTE_RADIUS + CLAW_PRIZE_RADIUS + CHUTE_MARGIN) continue;
      spots.push({ x, z });
    }
  }
  return spots;
}

// ---------------------------------------------------------------- state

export type ClawPhase =
  /** She steers; Drop is waiting. */
  | 'aim'
  /** Going down. */
  | 'drop'
  /** The prongs closing at the bottom. */
  | 'close'
  /** Coming up. */
  | 'lift'
  /** Carrying a capsule to the chute. */
  | 'carry'
  /** Over the chute, opening. */
  | 'release'
  /** Going home to its rest spot, empty. */
  | 'home'
  /** A capsule won: down the chute, out of the door and up in front of her, opening. */
  | 'reveal'
  /** The round was won and the reveal is over: the game is done. */
  | 'done';

/** Where a capsule is in its life. */
export type CapsuleState = 'pit' | 'held' | 'falling' | 'chute' | 'door' | 'hop' | 'open';

export interface ClawCapsule {
  /** Which capsule this is: its index in the pit, so the view keeps one mesh per capsule. */
  readonly index: number;
  /** Its colour pair, an index into the view's table. */
  readonly colour: number;
  x: number;
  y: number;
  z: number;
  state: CapsuleState;
  /** Metres a second, while it falls. */
  vy: number;
  /** Seconds into its current state, for the scripted parts of its journey. */
  t: number;
  /** Where it lands after a near miss — `null` otherwise. */
  landX: number;
  landZ: number;
}

/** Something that happened this step, for the view to play a sound or show a word. */
export type ClawEvent =
  | { readonly kind: 'dropped' }
  | { readonly kind: 'grabbed'; readonly capsule: number }
  | { readonly kind: 'empty' }
  | { readonly kind: 'slipped'; readonly capsule: number }
  | { readonly kind: 'landed'; readonly capsule: number }
  | { readonly kind: 'in-the-chute'; readonly capsule: number }
  | { readonly kind: 'out-of-the-door'; readonly capsule: number }
  | { readonly kind: 'opened'; readonly capsule: number }
  | { readonly kind: 'won'; readonly capsule: number }
  | { readonly kind: 'ready' };

export interface ClawGameOptions {
  /** A capsule's middle's height, lying on the pile in the pit. */
  readonly capsuleY: number;
  /** `[0, 1)`, for the odds. `Math.random` in the game; a seeded one in the tests. */
  readonly random: () => number;
  /** How many colours the view has for capsules. */
  readonly colours: number;
}

/**
 * **One machine's game**: the claw, the capsules, whose turn it is to slip.
 * Stepped by {@link update}; steered by {@link steer} / {@link aimAt}; dropped
 * by {@link drop}.
 */
export class ClawGame {
  phase: ClawPhase = 'aim';
  /** The claw's centre line and its pivot's height (the `claw` node's origin). */
  clawX = CLAW_REST_X;
  clawZ = CLAW_REST_Z;
  clawY = CLAW_REST_Y;
  /** How far the prongs are turned towards shut, radians (0 open, `CLAW_PRONG_CLOSED` shut). */
  prong = 0;
  /** The capsule the claw has hold of, or is going down for. */
  target: ClawCapsule | null = null;
  readonly capsules: ClawCapsule[];
  /** Rounds dropped, and capsules won — for the checks. */
  drops = 0;
  wins = 0;
  slips = 0;
  /** Seconds into the current phase. */
  phaseTime = 0;

  private readonly options: ClawGameOptions;
  /** The last round that had hold of a capsule slipped it: this one may not. */
  private lastSlipped = false;
  /** This round's capsule will slip at the rim. Decided when the claw takes hold. */
  private willSlip = false;
  /** Where she is steering: a unit-ish direction (machine-local x, z), or a spot to glide to. */
  private steerX = 0;
  private steerZ = 0;
  private aimTarget: { x: number; z: number } | null = null;
  /** Where the claw was when she pressed Drop: where it went down. */
  private dropX = 0;
  private dropZ = 0;
  private readonly events: ClawEvent[] = [];
  /** Events raised between steps (a Drop pressed), handed out with the next step's. */
  private readonly queued: ClawEvent[] = [];

  /** Where each capsule lies when the pit is laid out ({@link reset}): by index. */
  private readonly spots: readonly { readonly x: number; readonly z: number }[] = clawCapsuleSpots();

  constructor(options: ClawGameOptions) {
    this.options = options;
    this.capsules = this.spots.map((spot, index) => ({
      index,
      colour: index % Math.max(1, options.colours),
      x: spot.x,
      y: options.capsuleY,
      z: spot.z,
      state: 'pit',
      vy: 0,
      t: 0,
      landX: spot.x,
      landZ: spot.z,
    }));
  }

  /**
   * **Every capsule lying on its own spot in the pit**, as {@link reset} lays
   * them — the layout the view bakes for a machine standing still
   * (`ClawMachine.standingStill`). False after a near miss leaves one on the
   * rim, until the pit is laid out again.
   */
  get capsulesHome(): boolean {
    return this.capsules.every((capsule) => {
      const spot = this.spots[capsule.index];
      return capsule.state === 'pit' && !!spot && capsule.x === spot.x && capsule.z === spot.z && capsule.y === this.options.capsuleY;
    });
  }

  /** The capsule being revealed, once one has been won this round. */
  get won(): ClawCapsule | null {
    return this.capsules.find((capsule) => capsule.state === 'door' || capsule.state === 'hop' || capsule.state === 'open' || capsule.state === 'chute') ?? null;
  }

  /**
   * **Steer the claw** — a direction in the machine's own frame (x across,
   * z towards her), at most length 1, from the stick or the keys turned
   * screen-relative by the caller. Zero stops it. Steering cancels a spot
   * she touched.
   */
  steer(x: number, z: number): void {
    const length = Math.hypot(x, z);
    const scale = length > 1 ? 1 / length : 1;
    this.steerX = x * scale;
    this.steerZ = z * scale;
    if (length > 0) this.aimTarget = null;
  }

  /** **Glide the claw to a spot** she touched, machine-local — clamped into where it can go. */
  aimAt(x: number, z: number): void {
    this.aimTarget = { x: clamp(x, CLAW_PLAY_MIN_X, CLAW_PLAY_MAX_X), z: clamp(z, CLAW_PLAY_MIN_Z, CLAW_PLAY_MAX_Z) };
  }

  /** Can she press Drop right now? */
  get canDrop(): boolean {
    return this.phase === 'aim';
  }

  /** **Drop the claw.** Only while aiming; returns whether it went. */
  drop(): boolean {
    if (this.phase !== 'aim') return false;
    this.drops += 1;
    this.dropX = this.clawX;
    this.dropZ = this.clawZ;
    this.aimTarget = null;
    this.steerX = 0;
    this.steerZ = 0;
    // The machine is on her side: the nearest capsule within reach of where
    // she dropped is the one it goes down for.
    let best: ClawCapsule | null = null;
    let bestDistance = CLAW_GRAB_REACH;
    for (const capsule of this.capsules) {
      if (capsule.state !== 'pit') continue;
      const distance = Math.hypot(capsule.x - this.dropX, capsule.z - this.dropZ);
      if (distance <= bestDistance) {
        best = capsule;
        bestDistance = distance;
      }
    }
    this.target = best;
    this.enter('drop');
    this.queued.push({ kind: 'dropped' });
    return true;
  }

  /**
   * **One step of `dt` seconds**, returning what happened in it (the view
   * plays a sound or shows a word for each). The list is reused: read it
   * before the next call.
   */
  update(dt: number): readonly ClawEvent[] {
    this.events.length = 0;
    for (const event of this.queued) this.events.push(event);
    this.queued.length = 0;
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.phaseTime += step;
    switch (this.phase) {
      case 'aim':
        this.updateAim(step);
        break;
      case 'drop':
        this.updateDrop(step);
        break;
      case 'close':
        this.updateClose();
        break;
      case 'lift':
        this.updateLift(step);
        break;
      case 'carry':
        this.updateCarry(step);
        break;
      case 'release':
        this.updateRelease(step);
        break;
      case 'home':
        this.updateHome(step);
        break;
      case 'reveal':
        this.updateHome(step);
        break;
      case 'done':
        break;
    }
    this.updateCapsules(step);
    return this.events;
  }

  // ------------------------------------------------------------ the claw

  private enter(phase: ClawPhase): void {
    this.phase = phase;
    this.phaseTime = 0;
  }

  private updateAim(dt: number): void {
    const target = this.aimTarget;
    if (target) {
      if (moveTowards(this, target.x, target.z, CLAW_AIM_SPEED * dt)) this.aimTarget = null;
      return;
    }
    this.clawX = clamp(this.clawX + this.steerX * CLAW_AIM_SPEED * dt, CLAW_PLAY_MIN_X, CLAW_PLAY_MAX_X);
    this.clawZ = clamp(this.clawZ + this.steerZ * CLAW_AIM_SPEED * dt, CLAW_PLAY_MIN_Z, CLAW_PLAY_MAX_Z);
  }

  private updateDrop(dt: number): void {
    const target = this.target;
    const bottom = target ? target.y + CLAW_TIP_DROP : CLAW_LOWEST_Y;
    if (target) moveTowards(this, target.x, target.z, CLAW_HOMING_SPEED * dt);
    this.clawY = Math.max(bottom, this.clawY - CLAW_DROP_SPEED * dt);
    const over = !target || Math.hypot(target.x - this.clawX, target.z - this.clawZ) < 1e-4;
    if (this.clawY <= bottom && over) this.enter('close');
  }

  private updateClose(): void {
    const shut = this.target ? CLAW_PRONG_GRIP : CLAW_PRONG_CLOSED;
    this.prong = shut * Math.min(1, this.phaseTime / CLAW_CLOSE_SECONDS);
    if (this.phaseTime < CLAW_CLOSE_SECONDS) return;
    const target = this.target;
    if (target) {
      target.state = 'held';
      // The odds, once, the moment it has hold: never two slips running.
      this.willSlip = !this.lastSlipped && this.options.random() >= CLAW_WIN_CHANCE;
      this.events.push({ kind: 'grabbed', capsule: target.index });
    }
    this.enter('lift');
  }

  private updateLift(dt: number): void {
    this.clawY = Math.min(CLAW_REST_Y, this.clawY + CLAW_LIFT_SPEED * dt);
    if (this.clawY < CLAW_REST_Y) return;
    if (this.target) this.enter('carry');
    else {
      this.events.push({ kind: 'empty' });
      this.enter('release');
    }
  }

  private updateCarry(dt: number): void {
    const arrived = moveTowards(this, CLAW_CHUTE_X, CLAW_CHUTE_Z, CLAW_CARRY_SPEED * dt);
    const target = this.target;
    if (target && this.willSlip && Math.hypot(CLAW_CHUTE_X - this.clawX, CLAW_CHUTE_Z - this.clawZ) <= CLAW_SLIP_SHORT) {
      this.slip(target);
      return;
    }
    if (arrived) this.enter('release');
  }

  /** **A near miss**: it lets go just short of the chute, and the capsule lands on the rim's pit side. */
  private slip(capsule: ClawCapsule): void {
    this.slips += 1;
    this.lastSlipped = true;
    this.willSlip = false;
    this.target = null;
    capsule.state = 'falling';
    capsule.vy = 0;
    capsule.t = 0;
    const land = this.rimLanding(capsule);
    capsule.landX = land.x;
    capsule.landZ = land.z;
    this.events.push({ kind: 'slipped', capsule: capsule.index });
    this.enter('release');
  }

  /**
   * Where a slipped capsule comes to rest: on the pit's side of the chute's
   * wall, on the line from the chute through where it let go, turned round the
   * chute until it overlaps no other capsule and is inside the glass.
   */
  private rimLanding(capsule: ClawCapsule): { x: number; z: number } {
    const reach = CLAW_CHUTE_RADIUS + CLAW_PRIZE_RADIUS + CHUTE_MARGIN;
    const start = Math.atan2(capsule.z - CLAW_CHUTE_Z, capsule.x - CLAW_CHUTE_X);
    let fallback: { x: number; z: number } | null = null;
    for (let turn = 0; turn <= 12; turn += 1) {
      const angle = start + (turn % 2 === 0 ? 1 : -1) * Math.ceil(turn / 2) * (Math.PI / 12);
      const x = CLAW_CHUTE_X + Math.cos(angle) * reach;
      const z = CLAW_CHUTE_Z + Math.sin(angle) * reach;
      const inside =
        x - CLAW_PRIZE_RADIUS >= CLAW_GLASS_MIN_X && x + CLAW_PRIZE_RADIUS <= CLAW_GLASS_MAX_X && z - CLAW_PRIZE_RADIUS >= CLAW_GLASS_MIN_Z && z + CLAW_PRIZE_RADIUS <= CLAW_GLASS_MAX_Z;
      if (!inside) continue;
      fallback ??= { x, z };
      const clear = this.capsules.every((other) => other === capsule || other.state !== 'pit' || Math.hypot(other.x - x, other.z - z) >= 2 * CLAW_PRIZE_RADIUS);
      if (clear) return { x, z };
    }
    return fallback ?? { x: capsule.x, z: capsule.z };
  }

  private updateRelease(dt: number): void {
    this.prong = Math.max(0, this.prong - (CLAW_PRONG_CLOSED / CLAW_OPEN_SECONDS) * dt);
    const target = this.target;
    if (target && target.state === 'held') {
      // Over the chute: let go, and in it drops.
      target.state = 'falling';
      target.vy = 0;
      target.t = 0;
      target.landX = CLAW_CHUTE_X;
      target.landZ = CLAW_CHUTE_Z;
    }
    if (this.phaseTime < CLAW_OPEN_SECONDS) return;
    this.prong = 0;
    if (target) {
      this.lastSlipped = false;
      this.enter('reveal');
    } else {
      this.enter('home');
    }
  }

  /** Back to the rest spot, prongs open; then she aims again (a miss) or the reveal finishes (a win). */
  private updateHome(dt: number): void {
    this.prong = Math.max(0, this.prong - (CLAW_PRONG_CLOSED / CLAW_OPEN_SECONDS) * dt);
    const home = moveTowards(this, CLAW_REST_X, CLAW_REST_Z, CLAW_CARRY_SPEED * dt);
    if (this.phase === 'home' && home && this.prong === 0) {
      this.target = null;
      this.enter('aim');
      this.events.push({ kind: 'ready' });
    }
  }

  // ------------------------------------------------------------ the capsules

  private updateCapsules(dt: number): void {
    for (const capsule of this.capsules) {
      const before = capsule.t;
      capsule.t += dt;
      switch (capsule.state) {
        case 'pit':
          break;
        case 'held':
          capsule.x = this.clawX;
          capsule.z = this.clawZ;
          capsule.y = this.clawY - CLAW_TIP_DROP;
          break;
        case 'falling':
          this.fall(capsule, dt);
          break;
        case 'chute':
          if (capsule.t >= CHUTE_SECONDS) this.capsuleEnters(capsule, 'door');
          break;
        case 'door': {
          const s = Math.min(1, capsule.t / DOOR_SECONDS);
          capsule.x = CLAW_DOOR_X;
          capsule.y = DOOR_MIDDLE_Y;
          capsule.z = CLAW_MACHINE_HALF_Z - 0.12 + s * 0.28;
          if (s >= 1) {
            this.events.push({ kind: 'out-of-the-door', capsule: capsule.index });
            this.capsuleEnters(capsule, 'hop');
          }
          break;
        }
        case 'hop': {
          const s = Math.min(1, capsule.t / HOP_SECONDS);
          const fromZ = CLAW_MACHINE_HALF_Z + 0.16;
          capsule.x = lerp(CLAW_DOOR_X, CLAW_REVEAL_POINT.x, s);
          capsule.z = lerp(fromZ, CLAW_REVEAL_POINT.z, s);
          // Up in an arc, over the top, and settles at the reveal point.
          capsule.y = lerp(DOOR_MIDDLE_Y, CLAW_REVEAL_POINT.y, smooth(s)) + Math.sin(s * Math.PI) * 0.35;
          if (s >= 1) this.capsuleEnters(capsule, 'open');
          break;
        }
        case 'open':
          // Opened on the frame its clock crosses the moment: the clock as it was and as it is now,
          // never the clock less `dt`. Taken back off, `dt` can land exactly on the moment in floating
          // point, and then no frame crosses. On frame times shaped like a 60 Hz screen's that was about
          // half of all wins, revealed with the capsule shut and no prize; and the same rounding the
          // other way could open it twice, on two frames running (#851, `clawGame.test.ts`). The clock
          // only goes up, so exactly one frame has the one before the moment and the other at or after it.
          if (before < CLAW_REVEAL_OPEN_AT && capsule.t >= CLAW_REVEAL_OPEN_AT) this.events.push({ kind: 'opened', capsule: capsule.index });
          if (capsule.t >= CLAW_REVEAL_SECONDS && this.phase !== 'done') {
            this.wins += 1;
            this.events.push({ kind: 'won', capsule: capsule.index });
            this.enter('done');
          }
          break;
      }
    }
  }

  private capsuleEnters(capsule: ClawCapsule, state: CapsuleState): void {
    capsule.state = state;
    capsule.t = 0;
  }

  /** A let-go capsule falls: into the chute when it is over it, back onto the pile when it slipped. */
  private fall(capsule: ClawCapsule, dt: number): void {
    capsule.vy -= CAPSULE_GRAVITY * dt;
    capsule.y += capsule.vy * dt;
    const intoChute = capsule.landX === CLAW_CHUTE_X && capsule.landZ === CLAW_CHUTE_Z;
    if (intoChute) {
      if (capsule.y < CLAW_CHUTE_TOP_Y - CLAW_PRIZE_RADIUS * 2) {
        this.events.push({ kind: 'in-the-chute', capsule: capsule.index });
        this.capsuleEnters(capsule, 'chute');
      }
      return;
    }
    // A slip: it was let go short of the chute, and drifts out onto the rim's pit side as it falls.
    const s = Math.min(1, capsule.t / 0.35);
    capsule.x = lerp(capsule.x, capsule.landX, s);
    capsule.z = lerp(capsule.z, capsule.landZ, s);
    const floor = this.options.capsuleY;
    if (capsule.y <= floor) {
      capsule.y = floor;
      // One little bounce, then it settles.
      if (capsule.vy < -1.2) capsule.vy = -capsule.vy * 0.35;
      else {
        capsule.vy = 0;
        capsule.x = capsule.landX;
        capsule.z = capsule.landZ;
        capsule.state = 'pit';
        this.events.push({ kind: 'landed', capsule: capsule.index });
      }
    }
  }

  /**
   * **A fresh machine for the next game**: every capsule back on its own spot
   * — the won one too (a new one, as far as she can tell), and any that
   * slipped onto the rim, so the pit never drifts lopsided over a long
   * afternoon — and the claw at rest. Called while the camera is away.
   */
  reset(): void {
    for (const capsule of this.capsules) {
      const spot = this.spots[capsule.index];
      if (!spot) continue;
      capsule.state = 'pit';
      capsule.x = spot.x;
      capsule.z = spot.z;
      capsule.y = this.options.capsuleY;
      capsule.vy = 0;
      capsule.t = 0;
    }
    this.target = null;
    this.prong = 0;
    this.clawX = CLAW_REST_X;
    this.clawZ = CLAW_REST_Z;
    this.clawY = CLAW_REST_Y;
    this.aimTarget = null;
    this.steerX = 0;
    this.steerZ = 0;
    this.enter('aim');
  }

  /**
   * **How open the prize door is**, radians about its hinge (negative swings
   * its bottom out towards her, to at most `CLAW_DOOR_OPEN`, which keeps it
   * inside the footprint): pushed open by a capsule coming out, and swinging
   * shut behind it.
   */
  get doorAngle(): number {
    const capsule = this.capsules.find((candidate) => candidate.state === 'door' || candidate.state === 'hop');
    if (!capsule) return 0;
    if (capsule.state === 'door') return -CLAW_DOOR_OPEN * Math.min(1, capsule.t / (DOOR_SECONDS * 0.4));
    return -CLAW_DOOR_OPEN * Math.max(0, 1 - capsule.t / 0.35);
  }
}

/** The middle of the prize door's opening: where a capsule comes out. */
const DOOR_MIDDLE_Y = Math.max(CLAW_DOOR_BOTTOM_Y + CLAW_PRIZE_RADIUS, (CLAW_DOOR_BOTTOM_Y + CLAW_DOOR_TOP_Y) / 2 - 0.02);

/** Moves the claw's centre line towards (x, z) by at most `step`; true once it is there. */
function moveTowards(claw: { clawX: number; clawZ: number }, x: number, z: number, step: number): boolean {
  const dx = x - claw.clawX;
  const dz = z - claw.clawZ;
  const distance = Math.hypot(dx, dz);
  if (distance <= step || distance < 1e-6) {
    claw.clawX = x;
    claw.clawZ = z;
    return true;
  }
  claw.clawX += (dx / distance) * step;
  claw.clawZ += (dz / distance) * step;
  return false;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
