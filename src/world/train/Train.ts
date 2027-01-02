import { Group, type Object3D, type PointLight, Quaternion, Vector3 } from 'three';
import { PLAYER_RADIUS } from '../../core/constants';
import { clamp01 } from '../../core/mathUtils';
import type { FrameContext } from '../../core/types';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Physics } from '../../physics/Physics';
import type { RideCamera } from '../../core/RideCamera';
import type { TrainRoute } from './route';
import { TRACK_CLEARANCE } from './route';
import type { Station } from './station';
import { rideFrame } from '../rail/sweptRail';
import { SmokePuffs } from './puffs';
import {
  createCarriage,
  createLocomotive,
  CARRIAGE_LENGTH,
  CAR_FLOOR_Y,
  CAR_GAP,
  LOCO_LENGTH,
  SEAT_Y,
  type Locomotive,
  type TrainCar,
  type TrainLivery,
} from './trainModel';
import { CARRIAGE_BODY_HALF_WIDTH } from './trainDimensions';
import { carPieces, highestTop, widestHalf } from './trainBodies';
import { playChuff, playStationBell, playTrainWhistle, setTrainAudioCarry } from './trainSounds';
import type { TrainPassenger } from './service';
import type { OnTheLine } from './ParkTrain';
import type { Actor } from '../players';
import { aboard, lookWith, type Boarding, type Riders } from '../rides/aboard';
import { movesUp } from '../moveUp';

/**
 * **One train on the park's railway**: an engine and three open carriages,
 * its run round the loop, its stops, its seats and whoever is in them.
 *
 * The railway — the track, the stations, the bridges, the fence, and the
 * question of who is standing on the line — is `ParkTrain`'s, and there is
 * one of it. There are two of these on it (Jim, 19 Dec 2026: *"make it so
 * there are two trains on the train track, starting opposite from each
 * other"*), the same class twice with a different paint job, so everything one
 * does — stopping for her, calling at the stations, carrying her and her
 * companion and the children — the other does too.
 *
 * ### Riding is a seat-lock, not a moving floor
 *
 * The carriages are solid bodies in the physics world (`movingSolid`, posed
 * from each drawn carriage every frame), so standing on a stopped train is
 * solid ground and nobody falls through the floor.
 *
 * But a train doing 4 m/s round a 3-metre-radius bend would throw a standing
 * child off the back on every corner. So boarding hands the character to the
 * ride the same way the slide does: `beginRide`, a `setRidePose` every frame,
 * `endRide` when you get off. Input, collision and gravity all stop applying,
 * the camera follows as normal, and the ride cannot drop you.
 *
 * The children are carried the other way round, because a driver has no
 * business owning a position: the train writes a rider's x and z before
 * `NpcSystem` runs, and the seat supplies the y. Their own movement code then
 * stands down for the frame — `setCarriedPose`, the crowd's counterpart to
 * `Player.setRidePose`. See `NpcCharacter.setCarriedPose` for why it has to.
 */

/** Metres per second on the open stretches. About a brisk walking pace. */
const CRUISE_SPEED = 4.0;

const ACCELERATION = 1.7;
const BRAKING = 2.4;

/** Seconds spent at each station with the doors open. */
export const DWELL_SECONDS = 8;
/** …and the least, with somebody in the train behind waiting for the platform (`moveUp.ts`): time to hop off, or on. */
export const LEAST_DWELL_SECONDS = 3;

/**
 * **How far short of anyone on the line the train's nose stands**, metres —
 * from its buffer beam to the edge of her body. Jim, 19 Oct 2026: *"jumping
 * onto the train tracks sounds ok so long as the train stops if there's
 * someone on the tracks."* See `ParkTrain.keepClearOf`.
 */
export const TRAIN_STOPS_SHORT = 1.5;

/**
 * **How close a train's nose ever comes to the back of the train ahead**,
 * metres along the line. Closer than this and it holds back — brakes to stand
 * here, or waits at its station with the doors shut until the one ahead has
 * pulled away. Two trains on one loop must never meet; they start half the
 * loop apart, but each waits at every station and for anybody on the line,
 * so the gap between them changes all day.
 *
 * Short enough that both trains can stand at two neighbouring stations at
 * once: on seed 5 the two platforms are 19.1 m apart round a 150 m loop, which
 * leaves 6.2 m between one train's nose and the other's tail. It still
 * comes to a smooth stop there: from cruising that takes 3.3 m.
 */
export const TRAIN_KEEPS_BACK = 5;

/** A train this near the one standing at the platform it is coming to is waiting for that platform, metres: nose to tail. */
const NEARLY_IN = TRAIN_KEEPS_BACK + 4;

/** How far down the line the train looks for someone on it, metres: well past its stopping distance at cruise. */
const LOOK_AHEAD = 24;
/**
 * The hardest it ever brakes, metres per second per second: only for someone
 * who came onto the line closer than it could stop smoothly — still a stop
 * short of her, never a bump.
 */
const HARDEST_BRAKING = 9;
/**
 * **How close to the line's middle a body may come before it is on the line**,
 * metres, beyond its own radius: the train's swept clearance
 * (`TRACK_CLEARANCE`, which every prop beside the railway keeps), so the train
 * stops for anybody it could touch — and touches nobody, so it can never push
 * her into a fence, a wall or a trap.
 *
 * Beside a platform the line runs straight and the train sweeps no wider than
 * its body, so there it is narrower, and asked two ways:
 *
 * - **ahead of the train**, a body is in its way once it reaches the engine's
 *   widest — the cab's eaves (`ParkTrain.platformAhead`) — and a hand: she may
 *   wait on the platform, but not with her toes over the edge;
 * - **beside it, standing**, only a body over it — its middle inside where
 *   the carriages' sides pass ({@link PLATFORM_BESIDE}), which is a body up on
 *   a carriage: a train pulling away slides past anybody touching its side,
 *   or leaning on it, and pushes nobody, so a child against a carriage, or one
 *   of the crowd idling at the platform's edge, does not hold it there.
 */
export const ON_THE_LINE = TRACK_CLEARANCE;
/** Ahead of the train beside a platform, a hand beyond the engine's widest (the cab's eaves). */
export const PLATFORM_HAND = 0.08;
/** Beside a standing train at a platform: a body's middle inside the carriages' sides — up on one. */
const PLATFORM_BESIDE = CARRIAGE_BODY_HALF_WIDTH;
/** How long the line must stay clear before the train toots for the next person on it. */
const TOOT_REARM_SECONDS = 3;
/** How often the driver toots again while somebody stays on the line: he keeps asking, and waits. */
const TOOT_AGAIN_SECONDS = 4;

/** Carriages, and therefore seats: two on each. */
export const CARRIAGE_COUNT = 3;
/** Seats on one train: two benches a carriage. */
export const SEATS_PER_TRAIN = CARRIAGE_COUNT * 2;

/** Seat 0 is always kept for the player; children take the rest. */
const PLAYER_SEAT = 0;
/**
 * **A second child's seat**: the bench behind player one's, in the next
 * carriage, facing the way the train goes as hers does. Kept for her always
 * (it is the companion's bench with one player, so no child of the crowd ever
 * had it).
 */
const SECOND_SEAT = 2;
/** With two children playing, where each one's companion sits: the two benches of the last carriage, behind them both. */
const SHARED_COMPANION_SEATS = [4, 5] as const;
/** The seat kept for player `index`. */
const seatOf = (index: number): number => (index === 0 ? PLAYER_SEAT : SECOND_SEAT);
/**
 * **Her companion's seat** — the bench right behind hers, in the next
 * carriage, facing her back (Jim, 19 Oct 2026: *"one rides on the seat
 * alongside the player"*). Not the bench facing her in her own carriage: she
 * rides in first person, and a pet as tall as she is sitting there would fill
 * her whole view of the line ahead — the family's own rule for the ferris
 * gondola. Kept for her companion like {@link PLAYER_SEAT} is for her, and it
 * costs the children nothing — four of them still ride ({@link MAX_NPC_RIDERS}).
 */
const COMPANION_SEAT = 2;
const MAX_NPC_RIDERS = 4;

/** How long after boarding before a movement key means "let me off". */
const BOARDING_GRACE = 1.2;

/** Metres of travel between chuffs. */
const CHUFF_INTERVAL = 1.5;

/** Beyond this the train cannot be heard at all. */
const AUDIBLE_RANGE = 42;

/**
 * **Where the engine's centre stands beyond a station's middle**, metres: the
 * train pulls up with its *carriages* alongside the platform, not its engine
 * — the whole point of standing on a platform is that a door arrives in front
 * of you.
 */
export const STOP_OFFSET = LOCO_LENGTH / 2 + CAR_GAP + (CARRIAGE_COUNT * CARRIAGE_LENGTH + (CARRIAGE_COUNT - 1) * CAR_GAP) / 2;

/** Where her eyes are over her seat, in first person. */
export const RIDER_EYE = { x: 0, y: 0.62, z: 0 } as const;

/** One child aboard: her seat, when she got on, her own view, and what her screen is told (`rides/aboard.ts`). */
interface Riding {
  readonly by: Actor;
  readonly seat: number;
  readonly boardedAt: number;
  readonly view: RideCamera | null;
  readonly boarding: Boarding;
}

interface Seat {
  /** Which car, and which of its seats. */
  readonly car: number;
  readonly index: number;
  taken: 'player' | 'npc' | null;
}

const _planForward = /* @__PURE__ */ new Vector3();
const _upOnScratch = /* @__PURE__ */ new Vector3();
/** A half turn about the carriage's own up: a bench facing back down it. */
// flat-ok: the carriage's own up — a local axis, composed onto its leant frame
const HALF_TURN = /* @__PURE__ */ new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
const _funnel = /* @__PURE__ */ new Vector3();

/**
 * **Which way a carriage is pointing, seen from above.** The object's own
 * forward axis flattened into the ground plane — true whatever the carriage is
 * doing, because it asks the matrix rather than a cached angle (a leant car's
 * Euler `.y` is neither its lean nor its heading). Models face `+Z`.
 */
export function planYawOf(object: Object3D): number {
  object.getWorldDirection(_planForward);
  return Math.atan2(_planForward.x, _planForward.z);
}

/**
 * **What a train asks of the railway it runs on** — `ParkTrain`, which owns
 * the line and everybody on it.
 */
export interface Railway {
  readonly route: TrainRoute;
  readonly stations: readonly Station[];
  /** Who is playing: every child may ride, each in her own seat. Nobody in a headless park. */
  readonly riders: Riders;
  /** Ahead of the train beside a platform, how far off the line's middle a body is in its way. */
  readonly platformAhead: number;
  /** A child's first-person view, mounted in whichever train she boards: one each, or null in a park with no screen. */
  viewFor(by: Actor): RideCamera | null;
  /** Player one got on or off. Another child's screen asks `rides/aboard.ts`. */
  readonly onRideChange: ((riding: boolean) => void) | null;
  /** Everybody the trains look out for. */
  lookout(): Iterable<OnTheLine>;
  nearLine(x: number, y: number, z: number): { at: number; lateral: number; onPlatform: boolean } | null;
  /** How far `train`'s nose is from the back of the nearest other train ahead of it, metres: `Infinity` with none. */
  gapAhead(train: Train): number;
  /** The train waiting for the platform `train` stands at, or `null`. */
  behind(train: Train): Train | null;
}

export class Train {
  readonly group = new Group();
  readonly locomotive: Locomotive;
  readonly carriages: TrainCar[] = [];
  readonly cars: TrainCar[] = [];
  /** How far behind the locomotive's centre each car rides. */
  readonly carOffsets: number[] = [];
  /** The locomotive's centre, beyond a station's middle, when it stands there: its carriages along the platform. */
  readonly stopOffset: number;
  /** Nose to tail, metres. */
  readonly length: number;
  /** The highest any of its cars stands, car-local metres. */
  readonly top: number;
  /** The engine's widest half, as drawn — the cab's eaves. */
  readonly widest: number;

  /** Distance of the *locomotive's centre* along the route. */
  distance: number;
  speed = 0;

  private readonly line: Railway;
  private readonly route: TrainRoute;
  private readonly puffs = new SmokePuffs();
  private readonly seats: Seat[] = [];
  /** The children carried last frame, by seat number — see {@link carryPassengers}. */
  private readonly aboard = new Map<NpcCharacter, number>();
  /** Whether it has tooted for whoever is on the line now, how long since, and how long the line has been clear. */
  private tooted = false;
  private sinceToot = 0;
  private clearFor = Infinity;
  private dwellRemaining = 0;
  private stoppedStop: number | null = null;
  private nextStop = 0;
  /** Seconds it has stood still behind the train ahead, short of its platform. */
  private heldFor = 0;
  private chuffCarry = 0;
  private wheelSpin = 0;
  /** How loud it is where she is, 0..1 — every noise it makes is played at this. */
  private carry = 1;

  /** The children aboard, each in her own seat: player one's first if she is among them. */
  private readonly riding: Riding[] = [];
  /** Set on alighting, a child each; cleared when the train pulls out, so you get a moment. */
  private readonly boardingLocked = new Set<Actor>();
  /** Where player one's eye rides: a mount in her seat's carriage, once she is given. */
  seatMount: Group | null = null;
  /** Where each kept seat's eye rides, by seat number: made when first sat in. */
  private readonly seatMounts: (Group | undefined)[] = [];

  private readonly point = new Vector3();
  private readonly tangent = new Vector3();
  private readonly carUp = new Vector3();
  private readonly seatWorld = new Vector3();

  /**
   * Whoever rides the train is held by one of these, a child each — and let go
   * by getting off: at the platform it is standing at, or, mid-journey, at the
   * next one's stand.
   */
  private holderFor(by: Actor): RideHolder {
    return {
      holding: 'the train',
      letGo: () => {
        const riding = this.ridingOf(by);
        if (riding) this.alight(riding);
      },
      // Her companion, on the bench behind hers ({@link COMPANION_SEAT}).
      companion: { beside: (seat) => this.companionSeatPose(seat, by) },
    };
  }

  /** `by`'s ride on this train, or null. */
  private ridingOf(by: Actor | null): Riding | null {
    if (!by) return null;
    for (const riding of this.riding) if (riding.by === by) return riding;
    return null;
  }

  /**
   * @param start where along the loop its engine's centre starts, metres
   * @param standing the station it starts standing at, doors open — or `null`, running
   */
  constructor(line: Railway, physics: Physics, livery: TrainLivery, start: number, standing: number | null) {
    this.line = line;
    this.route = line.route;
    this.group.name = 'train';

    // The cars themselves hang straight in the railway's group (`ParkTrain`),
    // where the static passes find them by name; this group holds its smoke.
    this.locomotive = createLocomotive(livery);
    this.cars.push(this.locomotive);
    for (let i = 0; i < CARRIAGE_COUNT; i += 1) {
      const carriage = createCarriage(livery.carriages[i % livery.carriages.length]!, i);
      this.carriages.push(carriage);
      this.cars.push(carriage);
      for (let seat = 0; seat < carriage.seats.length; seat += 1) this.seats.push({ car: i, index: seat, taken: null });
    }
    this.group.add(this.puffs.group);
    this.stopOffset = STOP_OFFSET;
    this.carOffsets.push(0);
    for (let i = 0; i < CARRIAGE_COUNT; i += 1) {
      this.carOffsets.push(LOCO_LENGTH / 2 + CAR_GAP + CARRIAGE_LENGTH / 2 + i * (CARRIAGE_LENGTH + CAR_GAP));
    }
    this.length = LOCO_LENGTH / 2 + (this.carOffsets[this.carOffsets.length - 1] ?? 0) + CARRIAGE_LENGTH / 2;

    this.distance = this.route.wrap(start);
    if (standing !== null) {
      this.dwellRemaining = DWELL_SECONDS;
      this.stoppedStop = standing;
      this.nextStop = (standing + 1) % Math.max(1, line.stations.length);
    } else {
      this.nextStop = this.firstStopAhead();
    }

    // **Solid, as drawn** (Jim, 19 Oct 2026: *"also solid trains"*): every
    // car as drawn, posed by its own matrix at every step. She bumps its sides
    // and ends, never walks through it, and may jump up onto it while it
    // stands. It never pushes anybody: it stands while anybody is beside it or
    // up on it (`wayAhead`).
    let top = 0;
    let widest = 0;
    for (const car of this.cars) {
      const pieces = carPieces(car.root);
      physics.movingSolid(car.root, 'mesh', car === this.locomotive ? 'train engine' : 'train carriage');
      top = Math.max(top, highestTop(pieces));
      if (car === this.locomotive) widest = widestHalf(pieces);
    }
    this.top = top;
    this.widest = widest;

    this.placeCars();
  }

  /** The first station whose stop is ahead of where it stands now. */
  private firstStopAhead(): number {
    let best = 0;
    let bestGap = Infinity;
    for (let i = 0; i < this.line.stations.length; i += 1) {
      const station = this.line.stations[i]!;
      const gap = this.route.forwardGap(this.distance, this.route.wrap(station.distance + this.stopOffset));
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    return best;
  }

  /** Where the train's nose is along the route, metres — its buffer beam. */
  noseDistance(): number {
    return this.route.wrap(this.distance + LOCO_LENGTH / 2);
  }

  /** Where its tail is along the route, metres — the back of its last carriage. */
  tailDistance(): number {
    return this.route.wrap(this.noseDistance() - this.length);
  }

  /** How fast it is going, metres a second. */
  get runningSpeed(): number {
    return this.speed;
  }

  /** The stop it is standing at right now, or `null` while it moves. */
  stoppedAt(): number | null {
    return this.stoppedStop;
  }

  /** Is it on its way in to this stop, and close behind the train standing there? */
  waitsFor(stop: number): boolean {
    return this.stoppedStop === null && this.nextStop === stop && this.line.gapAhead(this) <= NEARLY_IN;
  }

  /** Is it time to shut the doors early, for the train behind to come in (`moveUp.ts`)? */
  private movesUp(): boolean {
    if (this.dwellRemaining > DWELL_SECONDS - LEAST_DWELL_SECONDS || this.riding.length > 0) return false;
    const next = this.line.behind(this);
    if (!next) return false;
    const behind = next.riding.length > 0 ? 'her' : next.seats.some((seat) => seat.taken === 'npc') ? 'children' : null;
    // Getting on or off a train is all at once: nobody is ever half way.
    return movesUp({ behind, waited: next.heldFor, boarding: false, offered: null });
  }

  /** True while player one is aboard. */
  get isRiding(): boolean {
    return this.ridingOf(this.line.riders.first) !== null;
  }

  /** True while `by` is aboard. */
  carries(by: Actor): boolean {
    return this.ridingOf(by) !== null;
  }

  /**
   * **How high `(x, y, z)` is in the frame of this train's car that spans
   * `at`** along the line — over its datum, along its own up: where its tops
   * are measured. `null` where none of its cars spans `at`.
   */
  heightOnCar(at: number, x: number, y: number, z: number): number | null {
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      const half = (car === this.locomotive ? LOCO_LENGTH : CARRIAGE_LENGTH) / 2;
      let along = this.route.wrap(at - (this.distance - (this.carOffsets[i] ?? 0)));
      if (along > this.route.length / 2) along -= this.route.length;
      if (Math.abs(along) > half) continue;
      const root = car.root;
      const up = this.carUp.set(0, 1, 0).applyQuaternion(root.quaternion); // flat-ok: the car's own +Y, turned onto its pose
      return (x - root.position.x) * up.x + (y - root.position.y) * up.y + (z - root.position.z) * up.z;
    }
    return null;
  }

  /**
   * **How far the nose may still run before it must stand, metres** —
   * `Infinity` while the line ahead is clear: to {@link TRAIN_STOPS_SHORT}
   * short of the nearest body on the line within {@link LOOK_AHEAD}, or 0 for
   * one already alongside the train, between its nose and its tail. Then it
   * does not move at all: it never pushes anybody anywhere.
   */
  private wayAhead(): number {
    const nose = this.noseDistance();
    const length = this.length;
    const loco = this.locomotive.root.position;
    let way = Infinity;
    for (const body of this.line.lookout()) {
      // Nowhere near the train at all: not worth finding on the route.
      if (Math.hypot(body.x - loco.x, body.z - loco.z) > LOOK_AHEAD + length + body.radius) continue;
      const near = this.line.nearLine(body.x, body.y, body.z);
      if (!near) continue;
      const at = near.at;
      const beside = this.route.forwardGap(this.route.wrap(nose - length), at) <= length + body.radius;
      const reach = near.onPlatform ? (beside ? PLATFORM_BESIDE : this.line.platformAhead + body.radius) : ON_THE_LINE + body.radius;
      if (near.lateral > reach) continue;
      const ahead = this.route.forwardGap(nose, at);
      if (beside) return 0;
      if (ahead > LOOK_AHEAD + body.radius + TRAIN_STOPS_SHORT) continue;
      way = Math.min(way, Math.max(0, ahead - body.radius - TRAIN_STOPS_SHORT));
    }
    return way;
  }

  /** The fastest the train may go with `way` metres left before it must stand: a smooth stop, or the hardest it brakes for one it saw late. */
  private speedFor(way: number, dt: number): number {
    if (way <= 0.01) return 0;
    const smooth = Math.sqrt(2 * BRAKING * way);
    if (this.speed <= smooth) return smooth;
    const braking = Math.min(HARDEST_BRAKING, (this.speed * this.speed) / (2 * way));
    return Math.max(0, this.speed - braking * dt);
  }

  /**
   * "Get on, please" — true once she is aboard. Every gate is checked here:
   * this train is standing at the platform she is on, her seat is free, and
   * she has not just got off it (`boardingLocked`, until it pulls out).
   */
  requestBoard(player: Player, elapsed: number, standsOn: (station: Station) => boolean): boolean {
    // Whose body it is: player one's where the park has no list that knows her (a check's stand-in).
    const by = this.line.riders.players?.of(player) ?? this.line.riders.first;
    if (!by) return false;
    const seatNumber = seatOf(by.index);
    const seat = this.seats[seatNumber];
    if (!seat) return false;
    if (this.stoppedStop === null || this.boardingLocked.has(by) || seat.taken !== null) return false;
    if (player.riding) return false; // already on a slide, or in the lift

    const station = this.line.stations[this.stoppedStop];
    if (!station || !standsOn(station)) return false;

    seat.taken = 'player';
    // Her eye goes into this train's seat: one view a child, mounted in whichever train she boards.
    const view = this.line.viewFor(by);
    const mount = by.index === 0 ? this.seatMount : this.mountAt(seatNumber);
    if (view && mount) view.mountOn(mount, RIDER_EYE);
    lookWith(view, by, this.line.riders.shared);
    const riding: Riding = {
      by,
      seat: seatNumber,
      boardedAt: elapsed,
      view,
      // The train itself is the vehicle: two children on one train are in one picture.
      boarding: { camera: view?.camera ?? null, vehicle: this, showsHer: view === null, end: () => this.endRide(by), fit: (shape) => view?.resize(shape, 1) },
    };
    // Player one first, so the first child's view is the one asked.
    if (by.index === 0) this.riding.unshift(riding);
    else this.riding.push(riding);
    aboard.board(by, riding.boarding);
    player.beginRide(this.holderFor(by));
    this.sound(playStationBell);
    view?.board();
    if (by.index === 0) this.line.onRideChange?.(true);
    return true;
  }

  /** "Get off", while she rides and it stands at `stop`'s platform. `by`: player one where none is named. */
  canAlightAt(stop: number, by: Actor | null = this.line.riders.first): boolean {
    return this.stoppedStop === stop && this.ridingOf(by) !== null;
  }

  /**
   * "Let me off", any time (Jim, 17 Dec 2026: *"the same for the train (train
   * goes instantly to the next station)"*). Between platforms the train is in
   * at the next one at once — unless that would put it too close behind the
   * train ahead, when it stays where it is and she is set down at the next
   * platform anyway. Standing at one, it stays.
   */
  endRide(by: Actor | null = this.line.riders.first): void {
    const riding = this.ridingOf(by);
    if (!riding) return;
    if (this.stoppedStop === null) {
      const target = this.line.stations[this.nextStop];
      const jump = target ? this.route.forwardGap(this.distance, this.route.wrap(target.distance + this.stopOffset)) : 0;
      // The train ahead is in the way of the jump, or another child is riding
      // on and the train is not hers to hurry: she gets off at the next
      // platform; this train runs on there in its own time.
      if (this.riding.length > 1 || jump + TRAIN_KEEPS_BACK > this.line.gapAhead(this)) {
        this.alight(riding, false);
        return;
      }
      this.arriveAtNextStop();
      this.placeCars();
    }
    this.alight(riding);
  }

  /** "Get off, please." Ignored while the train is moving — there is nowhere to step. */
  requestAlight(by: Actor | null = this.line.riders.first): void {
    const riding = this.ridingOf(by);
    if (!riding || this.stoppedStop === null) return;
    this.alight(riding);
  }

  /** Its run along the loop, this frame: speed, the stations, the line ahead. */
  drive(dt: number, playerPosition: { readonly x: number; readonly z: number }): void {
    const toPlayer = Math.hypot(this.locomotive.root.position.x - playerPosition.x, this.locomotive.root.position.z - playerPosition.z);
    this.carry = Math.pow(clamp01(1 - toPlayer / AUDIBLE_RANGE), 1.5);

    const way = this.wayAhead();
    if (Number.isFinite(way)) {
      this.clearFor = 0;
    } else {
      this.clearFor += dt;
      if (this.clearFor >= TOOT_REARM_SECONDS) this.tooted = false;
    }
    this.sinceToot += dt;
    if (this.dwellRemaining > 0) {
      this.dwellRemaining -= dt;
      if (this.movesUp()) this.dwellRemaining = 0;
      if (this.dwellRemaining > 0) return;
      // Doors closing: off it goes, as soon as the line ahead lets it — and
      // until it actually moves it is still standing at this platform, where
      // she may get on and off ({@link stoppedStop}, cleared below).
    }

    const target = this.line.stations[this.nextStop];
    if (!target) return;

    const stopDistance = this.route.wrap(target.distance + this.stopOffset);
    const remaining = this.route.forwardGap(this.distance, stopDistance);

    // v² = 2·a·s, solved for the speed a stop is still reachable from. Below a
    // metre out, creep in rather than crawling asymptotically towards it.
    const approach = Math.sqrt(2 * BRAKING * Math.max(0, remaining));
    const cruising = Math.min(CRUISE_SPEED, this.speed + ACCELERATION * dt);
    const forTheStation = Math.max(0.35, Math.min(cruising, approach));
    // Someone on the line ahead: stand short of them, and toot — and toot
    // again every few seconds for as long as they stay.
    const forTheLine = Number.isFinite(way) ? this.speedFor(way, dt) : Infinity;
    if (forTheLine < forTheStation && (!this.tooted || this.sinceToot >= TOOT_AGAIN_SECONDS)) {
      this.tooted = true;
      this.sinceToot = 0;
      this.sound(playTrainWhistle);
    }
    // The train ahead: hold back {@link TRAIN_KEEPS_BACK} behind it — or, at a
    // station, wait there — until it has drawn away. No toot: it is not in
    // the way, only ahead.
    const gap = this.line.gapAhead(this);
    const forTheTrainAhead = Number.isFinite(gap) ? this.speedFor(gap - TRAIN_KEEPS_BACK, dt) : Infinity;
    this.speed = Math.min(forTheStation, forTheLine, forTheTrainAhead);
    this.heldFor = this.speed <= 0 && this.stoppedStop === null && forTheTrainAhead <= 0 ? this.heldFor + dt : 0;
    // Standing still — at a platform, still standing at it: she may get on
    // (by standing there) and "Get off" stays on offer however long it waits.
    if (this.speed <= 0) return;

    // Moving: if it was standing at a platform, it has left it now.
    if (this.stoppedStop !== null) {
      this.stoppedStop = null;
      this.boardingLocked.clear();
      this.sound(playTrainWhistle);
    }

    const step = this.speed * dt;
    if (step >= remaining) {
      this.arriveAtNextStop();
      return;
    }

    this.distance = this.route.wrap(this.distance + step);
    this.wheelSpin += step;
    this.chuffCarry += step;
  }

  /** In at the next platform: standing at it, doors open for the dwell, the bell. */
  private arriveAtNextStop(): void {
    const target = this.line.stations[this.nextStop];
    if (!target) return;
    this.distance = this.route.wrap(target.distance + this.stopOffset);
    this.speed = 0;
    this.dwellRemaining = DWELL_SECONDS;
    this.stoppedStop = this.nextStop;
    this.nextStop = (this.nextStop + 1) % this.line.stations.length;
    this.sound(playStationBell);
  }

  /** Seats every car on the rails, facing the way it is going, leaning with the sleepers. */
  placeCars(): void {
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      if (!car) continue;
      const at = this.route.wrap(this.distance - (this.carOffsets[i] ?? 0));
      this.route.pointAt(at, this.point);
      this.route.tangentAt(at, this.tangent);
      car.root.position.copy(this.point);
      rideFrame(this.point, Math.atan2(this.tangent.x, this.tangent.z), 0, car.root.quaternion);
      // Wheels roll off distance travelled, so they never skate.
      for (const wheel of car.wheels) wheel.rotation.x = this.wheelSpin / 0.2;
      car.root.updateMatrixWorld();
    }
  }

  /**
   * Carries the children who are aboard this train — those whose seat number
   * is one of its own, from `firstSeat`. Called before `NpcSystem.update`, so a
   * rider's own movement code finds it has nowhere to go.
   */
  carryPassengers(characters: readonly NpcCharacter[], firstSeat: number): void {
    // **Off the train, onto the platform.** A child who gave her seat up last
    // frame is still standing where it was — inside a carriage, which is
    // solid — so she is carried one last step, to the platform beside her
    // seat, and walks off from there.
    for (const [character, seatNumber] of this.aboard) {
      const now = (character.driver as Partial<TrainPassenger>).trainSeat;
      if (now === seatNumber) continue;
      this.aboard.delete(character);
      const seat = this.seats[seatNumber - firstSeat];
      if (!seat) continue;
      this.seatPosition(seat, 0, character.position.y);
      let station: Station | null = null;
      let nearest = Infinity;
      for (const candidate of this.line.stations) {
        const gap = Math.hypot(candidate.standX - this.seatWorld.x, candidate.standZ - this.seatWorld.z);
        if (gap < nearest) {
          nearest = gap;
          station = candidate;
        }
      }
      if (!station) continue;
      this.route.pointAt(station.distance, this.point);
      character.setCarriedPose(this.seatWorld.x + station.standX - this.point.x, this.seatWorld.z + station.standZ - this.point.z);
    }
    for (const character of characters) {
      const seatNumber = (character.driver as Partial<TrainPassenger>).trainSeat;
      if (seatNumber === null || seatNumber === undefined) continue;
      const seat = this.seats[seatNumber - firstSeat];
      if (!seat || seat.taken !== 'npc') continue;
      this.aboard.set(character, seatNumber);
      // Feet on the carriage floor, seated — the same reference as hers.
      this.seatPosition(seat, 0, character.position.y);
      character.setCarriedPose(this.seatWorld.x, this.seatWorld.z);
    }
  }

  /** A child's seat on this train at `stop`, if it stands there with room: its own seat index, or `null`. */
  claimSeat(stop: number): number | null {
    if (this.stoppedStop !== stop) return null;
    let riders = 0;
    for (const seat of this.seats) if (seat.taken === 'npc') riders += 1;
    if (riders >= MAX_NPC_RIDERS) return null;
    for (let i = 0; i < this.seats.length; i += 1) {
      if (i === PLAYER_SEAT || i === COMPANION_SEAT) continue;
      // Two children playing: each one's companion has a bench of the last carriage.
      if (this.line.riders.shared && (i === SHARED_COMPANION_SEATS[0] || i === SHARED_COMPANION_SEATS[1])) continue;
      const seat = this.seats[i];
      if (seat && seat.taken === null && !this.upOn(seat.car)) {
        seat.taken = 'npc';
        return i;
      }
    }
    return null;
  }

  seatValid(seat: number): boolean {
    return this.seats[seat]?.taken === 'npc';
  }

  leaveSeat(seat: number): void {
    const entry = this.seats[seat];
    if (entry && entry.taken === 'npc') entry.taken = null;
  }

  /**
   * **Is she up on this carriage?** — standing in its tub, over its seats. A
   * child of the crowd never sits down on her: one put in the seat where she
   * stood once shouldered her off the carriage (`check:solids` clause 13).
   */
  private upOn(car: number): boolean {
    const carriage = this.carriages[car];
    if (!carriage) return false;
    const all = this.line.riders.all;
    for (let i = 0; i < all.length; i += 1) {
      const { player } = all[i]!;
      if (player.riding) continue;
      carriage.root.updateMatrixWorld();
      const local = carriage.root.worldToLocal(_upOnScratch.copy(player.position));
      if (Math.abs(local.x) <= CARRIAGE_BODY_HALF_WIDTH + PLAYER_RADIUS && Math.abs(local.z) <= CARRIAGE_LENGTH / 2 + PLAYER_RADIUS && local.y >= CAR_FLOOR_Y) return true;
    }
    return false;
  }

  /** Where a seat is in the world, with `lift` added to the floor height — asked of the carriage's own matrix. */
  private seatPosition(seat: Seat, lift: number, fallbackY: number): void {
    const car = this.carriages[seat.car];
    const local = car?.seats[seat.index];
    if (!car || !local) {
      this.seatWorld.set(0, fallbackY, 0);
      return;
    }
    car.root.updateMatrixWorld();
    this.seatWorld.set(local.x, CAR_FLOOR_Y + lift, local.z);
    car.root.localToWorld(this.seatWorld);
  }

  /** Where her companion sits this frame: on {@link COMPANION_SEAT}'s bench, facing the way that bench faces. */
  private companionSeatPose(seat: CompanionSeat, by: Actor): boolean {
    const entry = this.seats[this.line.riders.shared ? SHARED_COMPANION_SEATS[Math.min(by.index, 1)]! : COMPANION_SEAT];
    const car = entry ? this.carriages[entry.car] : undefined;
    const local = car && entry ? car.seats[entry.index] : undefined;
    if (!car || !local) return false;
    car.root.updateMatrixWorld();
    this.seatWorld.set(local.x, SEAT_Y, local.z);
    car.root.localToWorld(this.seatWorld);
    seat.x = this.seatWorld.x;
    seat.y = this.seatWorld.y;
    seat.z = this.seatWorld.z;
    const backwards = local.z > 0;
    seat.facing = planYawOf(car.root) + (backwards ? Math.PI : 0);
    seat.turn.copy(car.root.quaternion);
    if (backwards) seat.turn.multiply(HALF_TURN);
    return true;
  }

  /** Her eye's mount in her seat's carriage — made when she is given (`ParkTrain.attachPlayer`). */
  makeSeatMount(): Group | null {
    this.seatMount = this.mountAt(PLAYER_SEAT);
    return this.seatMount;
  }

  /** The eye's mount over seat `seatNumber`, in its carriage: made the first time it is asked for. */
  private mountAt(seatNumber: number): Group | null {
    const made = this.seatMounts[seatNumber];
    if (made) return made;
    const seat = this.seats[seatNumber];
    const car = seat ? this.carriages[seat.car] : undefined;
    const local = car?.seats[seat?.index ?? 0];
    if (!car || !local) return null;
    const mount = new Group();
    mount.position.set(local.x, SEAT_Y, local.z);
    car.root.add(mount);
    this.seatMounts[seatNumber] = mount;
    return mount;
  }

  /** While a child rides: her seat, the first-person look, and the hop that means "let me off". One turn a child aboard. */
  updateRider(context: FrameContext): void {
    for (let i = this.riding.length - 1; i >= 0; i -= 1) {
      const riding = this.riding[i]!;
      const { player } = riding.by;
      const seat = this.seats[riding.seat];
      if (!seat) continue;
      // Feet on the carriage floor, seated, as an NPC rider's.
      this.seatPosition(seat, 0, player.position.y);
      const car = this.carriages[seat.car];
      player.setRidePose(this.seatWorld.x, this.seatWorld.y, this.seatWorld.z, car ? planYawOf(car.root) : 0);
      riding.view?.update(context.dt, context.elapsed);
      const settled = context.elapsed - riding.boardedAt > BOARDING_GRACE;
      // A hop is the accelerator for the "Get off" chip; walking is not a way off.
      // Her own button: the frame's is player one's.
      const controls = riding.by.index === 0 ? context.input : riding.by.controls;
      if (settled && this.stoppedStop !== null && controls?.justPressed('jump')) this.alight(riding);
    }
  }

  /**
   * Off, onto the platform it stands at — or, let go mid-journey, the next one
   * along. `lock` keeps her from being put straight back on until it pulls
   * out; not when the train is not there to pull out.
   */
  private alight(riding: Riding, lock = true): void {
    const { by } = riding;
    const { player } = by;
    const seat = this.seats[riding.seat];
    if (seat) seat.taken = null;
    const at = this.riding.indexOf(riding);
    if (at >= 0) this.riding.splice(at, 1);
    aboard.leave(by, riding.boarding);
    if (lock) this.boardingLocked.add(by);
    else this.boardingLocked.delete(by);
    const station = this.line.stations[this.stoppedStop ?? this.nextStop] ?? null;
    // The platform stand is already a genuine exit — `train/plan.ts` solves it
    // clear of every plot — and `endRide`'s put-down rule still checks it.
    player.endRide(
      station
        ? { x: station.standX, y: station.surfaceY, z: station.standZ, facing: Math.atan2(-station.standX, -station.standZ) }
        : { x: player.position.x, y: player.position.y, z: player.position.z },
    );
    if (by.index === 0) this.line.onRideChange?.(false);
  }

  /** Chuffs and smoke, and its lamps after dark. */
  updateEffects(dt: number, glow: number): void {
    if (this.chuffCarry >= CHUFF_INTERVAL) {
      this.chuffCarry -= CHUFF_INTERVAL;
      const local = this.locomotive.funnelTip;
      this.locomotive.root.updateMatrixWorld();
      _funnel.set(local.x, local.y, local.z);
      this.locomotive.root.localToWorld(_funnel);
      this.puffs.emit(_funnel.x, _funnel.y, _funnel.z);
      setTrainAudioCarry(this.carry);
      playChuff(clamp01(this.speed / CRUISE_SPEED));
    }
    this.puffs.update(dt);
    for (const car of this.cars) for (const lamp of car.lamps) lamp.color.setScalar(glow);
  }

  /** How far the locomotive is from a point, metres, seen from above. */
  distanceTo(x: number, z: number): number {
    return Math.hypot(this.locomotive.root.position.x - x, this.locomotive.root.position.z - z);
  }

  /** The one headlight the railway has, into this engine's lamp. */
  carryHeadlight(light: PointLight): void {
    if (light.parent === this.locomotive.root) return;
    this.locomotive.root.add(light);
  }

  /** Plays one of its noises, as loud as it is where she is. */
  private sound(play: () => void): void {
    setTrainAudioCarry(this.carry);
    play();
  }

  dispose(): void {
    this.puffs.dispose();
  }
}
