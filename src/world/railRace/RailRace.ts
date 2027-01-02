import { Group, Vector3, type Object3D } from 'three';
import { PALETTE } from '../../core/palette';
import { Rng, damp } from '../../core/mathUtils';
import type { MouseCapture, PlayerControls } from '../../core/input';
import type { FrameContext, GameSystem } from '../../core/types';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';
import { createKid, type KidHandle } from '../../art/models/kid';
import { createConfetti, type Confetti } from '../../minigames/railRacer/confetti';
import { discoverSecret } from '../../state/secrets';
import type { Physics } from '../../physics/Physics';
import type { Actor, ParkPlayers } from '../players';
import { aboard, Riders, type Boarding } from '../rides/aboard';
import { createRailRaceExitCrowd, type RailRaceExitCrowd } from './exitCrowd';
import { RaceCamera, faceTurnTowardsCamera, type FaceTurn } from './camera';
import {
  BONK_SWAY,
  poseRailRaceRider,
  setRiderLegsVisible,
  riderLegsShow,
  finishReaction,
  RESULT_SECONDS,
  type RidePhase,
} from './duckPose';
import { RAIL_RACE_PLAN } from './plan';
import {
  buildRailRaceTrack,
  LANE_COLOURS,
  type RailRaceTrack,
  type SparkingSegment,
  type DecidedTrestles,
  type TrestleSpotFinder,
} from './track';
import type { Claim, GroundClaims } from '../../boot/groundClaims';
import { LANE_COUNT, PLAYER_LANE, RIDE_SCALE, type RailRaceRoute } from './route';
import { finishSeen, finishSkips, lateRiderAt, LATE_RIDER_SPEED, rollOut } from './finishShot';
import { createCart, SEAT_HEIGHT, type CartHandle } from './cart';
import { placeRaceCart, seatRaceRider } from './seat';
import { createSparks, type Sparks } from './sparks';
import {
  buildRailRaceStation,
  railRaceStationCarries,
  railRaceStationPier,
  railRaceStationPlacement,
  railRaceStationLamps,
  railRaceStationPlatform,
  type StationPier,
} from './station';
import { RAIL_RACE_STATION_FADE_GROUPS, RAIL_RACE_STATION_PLATFORM_NODES } from '../../art/models/railRaceStation';
import { pressZone, takenChip, type InteractZone } from '../interact';
import type { ModelThing } from '../../ui/thingIcon';
import type { RaceLevel } from './hazards';
import {
  HAZARD_LAYOUT,
  RACE_LAPS,
  PLAYER_BOOST_ADVANTAGE,
  RIVAL_SKILL,
  riderOnGrid,
  raceDistance,
  rivalBand,
  rivalInput,
  scheduleForLevel,
  stepRider,
  type Rider,
  type RiderInput,
} from './simulate';

/**
 * **The Rail Race** — four carts, four rails, one button, all the way round the
 * park.
 *
 * The reform of 31 July 2026, from the family's brief: a **side-on** race on
 * **four parallel tracks** that follow the **park's perimeter**, so the camera
 * looking in has the whole park as its backdrop; no steering, only hills, each
 * lane undulating independently; **duck bars** to release for, and **black
 * stretches** that spark if you power over them. It replaces the solver-grown
 * race coaster, which was a Sky Cruiser with barriers on it and a camera behind
 * the rider's head.
 *
 * The work is split four ways so that no one file has to be right about
 * everything:
 *
 * - `route.ts` — where the rails are, and why every lane is exactly as hard.
 * - `simulate.ts` — who wins. Pure arithmetic, so the build can race it.
 * - `track.ts` — the geometry, swept through the park's shared rail builder.
 * - `camera.ts` — the side-on rig.
 *
 * This file is the ride: it owns the carts, the riders, boarding, the countdown,
 * the finish, and the wiring out to the HUD.
 *
 * ## What makes it a Land of Good Places race
 *
 * - **You cannot fail.** A bonk is a wobble and lost speed. Sparks are a slow
 *   patch. There are no lives, no damage and no way to end a run early.
 * - **The rivals stay near you** — rubber-banded gently and asymmetrically, so a
 *   child who holds the whole way is chased and a child who never holds at all
 *   is waited for rather than lapped.
 * - **Everybody finishes.** Fourth place gets confetti and a kind sentence;
 *   first place gets three times as much, and a Cute-o-dex deed.
 */

/** Seconds of 3-2-1 before the carts are let go. */
const COUNTDOWN_SECONDS = 3;

/** How long a countdown digit (or "GO!") stays on screen. */
const COUNT_HOLD = 0.9;

/** Safety net: no race may run longer than this. Nobody has ever reached it. */
const RACE_TIME_LIMIT = 180;

/** The Cute-o-dex deed for winning. Registered in `state/secrets.ts`. */
const RACE_SECRET = 'secret.railRace';

/**
 * The three rivals, on the three inner lanes — who they *are*, not how well
 * they drive.
 *
 * How well they drive is `RIVAL_SKILL` in `simulate.ts`, beside the brains
 * that read it and the checker that races it. It used to be a fourth field
 * here, and that meant the balance check had to keep its own copy of the
 * tuning it was supposed to be proving — see `RIVAL_SKILL`'s own doc comment
 * for the 2 August 2026 re-tune against the tap-rate rework. Ordered
 * inside-out, so the nearest rival to the player is the sharpest one — the
 * cart she can actually see beside her is the one worth beating.
 *
 * No `cart` colour here any more — a rival's cart used to carry its own,
 * hand-picked colour, and it had drifted out of step with `track.ts`'s
 * `LANE_COLOURS`, the array that actually paints the rails. `buildCarts`
 * below now derives every cart's colour from `LANE_COLOURS[lane]` instead, so
 * a rival's cart always matches the rail she is riding, by construction.
 * `outfit` stays independent — what a rival wears is her own choice, not tied
 * to her rail.
 */
const RIVALS: readonly {
  readonly name: string;
  readonly outfit: number;
  /** Given here, not left to `createKid`'s default, so the little painted
   * head in the standings HUD can be the same colour as the child in the cart. */
  readonly hair: number;
  readonly hairStyle: 'short' | 'bob';
}[] = [
  { name: 'Pip', outfit: PALETTE.markerLemon, hair: 0x6b4a8f, hairStyle: 'short' },
  { name: 'Nell', outfit: PALETTE.markerMint, hair: 0xd2694a, hairStyle: 'bob' },
  { name: 'Otto', outfit: PALETTE.markerSky, hair: 0x4a3a52, hairStyle: 'short' },
];

/**
 * How far `poseRider()` drops the player when she is off the button, in this
 * ride's own pre-`RIDE_SCALE` metres — see the comment where it is used.
 *
 * Exported so `scripts/check-rail-race.mts` can pose a real kid in both states
 * and measure her head against a real duck bar with the ride's own number,
 * rather than a copy of it that could drift.
 */
export const DUCK_DROP = 0.5;

/**
 * How far the seat dips on the per-press pump/pedal bob, same pre-`RIDE_SCALE`
 * units as `DUCK_DROP` above (the cart's own group carries the `RIDE_SCALE`
 * multiply for both the rivals, via `kid.root` being its child, and the
 * player, via `poseRider()`'s own explicit multiply). Small — this is a quick
 * tactile "yes, that press landed", not a ducking-sized motion.
 */
const BOB_DROP = 0.12;

/** `Rider.boost` above which a rival's cart pose reads as "actively mashing". */
const PRESSING_POSE_THRESHOLD = 0.15;

/** Nobody is racing, so nobody turns — see `faceTurn`. */
const NO_FACE_TURN: FaceTurn = { body: 0, head: 0 };

/**
 * **The one owner of "this rider is having a bad time."**
 *
 * Both the frowning face and the turn towards the camera read *this*, and
 * nothing else. Jim, 5 August 2026: *"they need turn their head to the camera
 * only on sad expression, not all the time"* — so the two are now one feature
 * (she looks round at you **because** she is sad about it) and must not be
 * able to disagree about whether it is happening.
 *
 * That is not a stylistic preference here. The rule used to be written out
 * twice — once for the player's `railRaceFrown` and once for the rivals'
 * `setExpression` — as two copies of the same literal expression, which is
 * exactly the shape CLAUDE.md's most-repeated warning is about: two conditions
 * that agree today and drift the day one is edited. One function now, read by
 * every consumer.
 *
 * The two moments the family asked to be readable, unchanged: mid-wobble right
 * after a bonk, and while actively powering over a sparking black stretch. No
 * separate lockout timer is needed for the second — `simulate.ts` only sets
 * `sparking` while a rider is in a black zone *and* still mashing, so easing
 * off clears it by itself, which is the lesson.
 */
function riderIsSad(rider: Rider): boolean {
  return rider.sparking || rider.wobble > 0.2;
}

/**
 * Half-life of the turn towards the camera, in seconds.
 *
 * She *turns* to look at you as the frown lands and turns back as it clears; a
 * hard cut on a frame boundary reads as a glitch rather than a glance. Short
 * enough that the turn is plainly part of the bonk it belongs to — a bonk's
 * wobble runs 1.3 s (`WOBBLE_SECONDS`), so at this half-life she is most of the
 * way round well inside it.
 */
const SAD_TURN_HALF_LIFE = 0.12;


/**
 * **A bonk shoves you down into the cart**, and this is how much of
 * {@link DUCK_DROP} it is worth at a given {@link Rider.wobble}.
 *
 * Jim, riding it on 5 August 2026: *"their head just passes through the
 * bonkers like a ghost which looks very bad"*. He is right, and the reason is
 * that a duck bar has no collider of any kind — a bonk is decided by button
 * state at the crossing (`hazards.ts`'s header says so outright), and nothing
 * anywhere compared the bar's height to a head's.
 *
 * That had **two** causes, and this is only the second of them. The first was
 * that the bar was hung far too low to begin with: at the old clearance its
 * underside sat 1.54 m *below* the top of a ducked head, so it went through her
 * whichever way she played the moment — fixed in `hazards.ts`, where
 * `DUCK_CLEARANCE_AT_PARK_SCALE` is now derived from head heights that are
 * actually right.
 *
 * What is left after that is the moment of the bonk itself. Rather than grow a
 * collider for a hazard that is deliberately decided by input, the response
 * becomes *physical*: the bar knocks her down into the seat, exactly as far as
 * ducking would have. That is the drop the clearance is now sized against — a
 * ducked head top clears the bar's underside by 0.26 m — so it needs no second
 * number of its own, and the bar sweeps over her instead of through her. Being
 * knocked into the same place ducking would have put you is also the joke: duck
 * yourself, or the bar will do it for you.
 *
 * Full drop while the wobble is fresh, easing back up as it fades — down for
 * about 0.7 s of {@link WOBBLE_SECONDS}' 1.3, so it reads as a shove and a
 * recovery rather than a second, slower duck. The curve is the *only* thing
 * timing this; there is no separate lockout to fall out of step with.
 */
function knockdown(wobble: number): number {
  return Math.max(0, Math.min(1, (wobble - 0.45) / 0.3));
}

/**
 * What the race wants said on screen, for whoever is holding the DOM.
 *
 * `RailRace` lives in `World` and has no business knowing about `uiRoot`; the
 * train's `onRideChange` set the precedent and this is the same shape. `Game`
 * wires it to `ui/RaceHud.ts`.
 */
export type RaceMoment =
  /** Boarding: who is racing, in cart order. The HUD builds its heads from this. */
  | { readonly kind: 'start'; readonly racers: readonly RaceRacer[] }
  /**
   * "Which level?" — shown the moment she boards, before the countdown even
   * starts (see `chooseLevel`), and cleared the instant she picks one. This
   * is also where the "tap fast to win" instructions live: read while she's
   * deciding, rather than a separate pill flashed during 3-2-1, which is a
   * moment she is watching the track, not the text.
   */
  | { readonly kind: 'levelSelect'; readonly shown: boolean }
  /** With two playing: the level her own stick or keys are on, which her use button picks. */
  | { readonly kind: 'levelPick'; readonly level: RaceLevel }
  /**
   * Raised once, the instant `chooseLevel` picks a hazard composition and the
   * countdown starts — the controls reminder's cue. Deliberately its own
   * moment rather than piggybacked on `count`'s first tick: `count` fires
   * again every second while this must fire exactly once, whichever level
   * she picked.
   */
  | { readonly kind: 'controls' }
  /**
   * The running order changed: racer indices (into the `start` list), leader
   * first. Raised only when it actually changes, not every frame.
   */
  | { readonly kind: 'standings'; readonly order: readonly number[] }
  /** A countdown digit, "GO!", or `null` to clear it. */
  | { readonly kind: 'count'; readonly text: string | null }
  | { readonly kind: 'lap'; readonly lap: number; readonly of: number }
  /** The player hit a duck bar. Never raised for a rival's bonk — see `driveRiders`. */
  | { readonly kind: 'bonk' }
  /** She is over the line: the head-on shot (`finishShot.ts`) is up, and the card comes after it. */
  | { readonly kind: 'finish' }
  | { readonly kind: 'result'; readonly won: boolean }
  | { readonly kind: 'end' };

/**
 * `levelSelect` sits between boarding and the countdown: everybody is at the
 * line, the ride view is up, but nothing moves until `chooseLevel` picks a
 * hazard composition and starts the clock.
 *
 * The list itself lives in `duckPose.ts`, beside {@link riderLegsShow} and
 * {@link cheerAt}, the two rules derived from it — so there is one list, not a
 * copy here and a copy the checks test against.
 */
type Phase = RidePhase;

/**
 * One racer, as the HUD needs them.
 *
 * Deliberately the shape `minigames/portraitStrip.ts` already takes, so
 * `Game` hands it straight across without a mapping step in between — the
 * same reason a route *is* a `RailSampler` in `rail/sweptRail.ts`.
 */
export interface RaceRacer {
  readonly name: string;
  readonly hair: number;
  readonly accent: number;
  readonly isPlayer: boolean;
}

interface Cart {
  readonly rider: Rider;
  readonly group: Group;
  readonly cart: CartHandle;
  readonly isPlayer: boolean;
  /** The child aboard. Null for the player's cart, and in a headless park. */
  readonly kid: KidHandle | null;
  /**
   * How far round towards the camera this rider currently is, 0..1 — the eased
   * form of {@link riderIsSad}, and the *only* thing that scales the turn. See
   * {@link SAD_TURN_HALF_LIFE}.
   */
  sad: number;
  /**
   * The cart's heading. Read this, never `group.rotation.y` — once the cart's
   * quaternion carries a lean, the Euler three.js decomposes out of it mixes
   * the lean, the yaw and the pitch, and its `.y` is none of the three.
   */
  yaw: number;
  /** The cart's pitch with the hill, for the same reason as {@link yaw}. */
  pitch: number;
}

/**
 * One of the ride's two rings: the geometry, and the route it was built from.
 *
 * See `route.ts`'s header. Both are built once, at park load — **never** when a
 * race starts. Rebuilding a 400 m loop of swept rail, trestles and duck bars
 * mid-game would mean a mesh rebuild and the collection that follows it, in the
 * one moment a six-year-old has just pressed the button and is watching.
 */
interface Ring {
  readonly route: RailRaceRoute;
  readonly track: RailRaceTrack;
}

/** What the platform prompt calls the ride: the name, which says there is somebody to beat. */
const RAIL_RACE_TITLE = 'The Rail Race!';

/**
 * How near the platform's middle she is offered the ride, in plan: the
 * platform runs some 4.5 m from the wall to the track and is 3.8 m wide, so
 * this is the platform and the bridge's last stride, never the top landing
 * 8 m back along it.
 */
const PLATFORM_STAND_RADIUS = 2.6;

/**
 * The rainbow ring the prompt is outlined by, on the platform's deck where she
 * stands to be offered the ride: inside the platform's 3.8 m width.
 */
const PLATFORM_RING_RADIUS = 1.2;


/** The middle of a seated rider's face over the rails, at park scale, and the arrow's place over her hat. */
const FACE_UP = 2.2;
const OVER_HER = 3.5;
/** A rival hides what is behind his head, his body or his cart: balls of this size at these heights, at park scale. */
const HIDING_UP: readonly number[] = [2.25, 1.5, 0.8];
const HIDING_RADIUS = 0.5;
/** How long she has to have been hidden, or in view, before the arrow follows. */
const HIDDEN_MOMENT = 0.2;
const _face = /* @__PURE__ */ new Vector3();
const _look = /* @__PURE__ */ new Vector3();
const _near = /* @__PURE__ */ new Vector3();

/**
 * A cart in her lane's colour, from the builder every cart on the track is
 * built with: what the ride's chip and the park map picture it as.
 */
export function createOwnCart(): CartHandle {
  return createCart(LANE_COLOURS[PLAYER_LANE] ?? PALETTE.markerMint);
}

/** **The Rail Race's chip is a picture of a cart** (`ui/thingIcon.ts`). */
const RAIL_RACE_CART_THING: ModelThing = {
  kind: 'model',
  id: 'ride:railRace:cart',
  build: () => {
    const cart = createOwnCart();
    return { root: cart.root, height: 1, dispose: () => cart.dispose() };
  },
};

export class RailRace implements GameSystem {
  readonly name = 'railRace';
  readonly group = new Group();
  /**
   * The station — tower, stairs, bridge and platform over the wall — under
   * {@link group}. Its own handle because it fades out of her way when it
   * hides her, like the big buildings (`Game` registers it with `FoliageFade`).
   */
  readonly station: Group;
  /**
   * Where she stands on the station's platform, and faces there: the ride
   * prompt is here, and a race sets her back down here (`station.ts`).
   */
  readonly platform: { readonly x: number; readonly y: number; readonly z: number; readonly facing: number };
  /** How the platform was fitted to the track on this park (`station.ts`'s `railRaceStationPier`). */
  readonly pier: StationPier;
  /** The feet of the station's street lamps, in the world: the first {@link platformLamps} are on the platform, and come and go with it. */
  readonly lampFeet: readonly Vector3[];
  readonly platformLamps: number;

  /** The middle of the station's tower on the ground, as built — where the park map draws the ride. */
  stationAt(): { readonly x: number; readonly z: number } {
    return { x: this.station.position.x, z: this.station.position.z };
  }

  /**
   * **The station's parts that fade out of the camera's way apart** (`Game`
   * registers each with `FoliageFade`), each with whether she is standing on
   * it — a part she is on never fades (`station.ts`'s `railRaceStationCarries`).
   */
  stationFadeParts(): { readonly root: Object3D; readonly carries: (x: number, y: number, z: number) => boolean }[] {
    const placement = railRaceStationPlacement();
    return [...RAIL_RACE_STATION_FADE_GROUPS.keys()].map((name) => {
      const root = this.station.getObjectByName(name);
      if (!root) throw new Error(`railRace: the station has no '${name}' to fade`);
      const at = { x: 0, y: 0, z: 0 };
      return {
        root,
        carries: (x: number, y: number, z: number) => {
          at.x = x;
          at.y = y;
          at.z = z;
          return railRaceStationCarries(name, at, this.pier, placement);
        },
      };
    });
  }
  /**
   * The platform prompt's press: `Game` wires it to `MiniGameHost.enter`, the
   * same gate every ride's chip goes through, which boards this ride by its id
   * (`World.boardStallRide`).
   */
  onPlatformPress: (() => void) | null = null;
  /**
   * The ring this race is run on, and how many lanes it has.
   *
   * Exposed rather than left implicit so that anything measuring the built park
   * can reach them **through the world** — `test/procgen/invariants.ts` must not
   * import `railRace/plan.ts` directly, because that pulls in `parkManifest`
   * at module load and would fix the park seed before the harness has set it.
   * (It did exactly that on the first attempt: four of the five seed suites
   * built the canonical park instead of their own.)
   */
  readonly route = RAIL_RACE_PLAN.raceRing;
  /**
   * The ring the rivals idle round at park scale, and the ring a race is run
   * on at toy scale — both exposed for the same reason `route` is: an
   * invariant has to be able to measure them **through the built world**
   * rather than by importing `railRace/plan.ts`.
   */
  readonly walkPastRoute = RAIL_RACE_PLAN.walkPastRing;
  readonly raceRoute = RAIL_RACE_PLAN.raceRing;
  /**
   * Each ring's support claims, in the order they were committed under
   * {@link RAIL_RACE_FEATURE} (walk-past first): `test/procgen/parkFacts.ts`
   * compares a ring's drawn supports to its own slice of the one feature.
   */
  readonly supportClaims: { readonly walkPast: readonly Claim[]; readonly race: readonly Claim[] };
  /** Both rings' trestles by ring name, as a park file records them. */
  get trestles(): Readonly<Record<string, DecidedTrestles>> {
    return {
      [this.walkPastRing.track.group.name]: this.walkPastRing.track.trestles,
      [this.raceRing.track.group.name]: this.raceRing.track.trestles,
    };
  }
  /**
   * The duck bars each ring lost to the road rule (slot and lane) — see
   * `RailRaceTrack.barsLostToRoad`. The fairness invariant reads it: the race
   * happens on the ride-scale ring, which loses none; the walk-past ring's
   * count per lane is the race ring's minus exactly these, each said aloud.
   */
  readonly barsLostToRoad: {
    readonly walkPast: readonly { readonly slot: number; readonly lane: number }[];
    readonly race: readonly { readonly slot: number; readonly lane: number }[];
  };
  readonly laneCount = LANE_COUNT;
  /** The side-on view leaves her model on screen: watching her duck is the game. */
  readonly playerStaysVisible = true;

  /** She is over the line, and nothing more is asked of her: she may take a selfie. */
  get pastTheLine(): boolean {
    return this.phase === 'finishing' && this.riding;
  }

  /** Named `rideView` to match every other ride in `World`. */
  rideView: RaceCamera | null = null;
  /** Told, while a rival is in front of her in the picture, the place over her head (screen, -1..1); `null` when she is in view. */
  onHidden: ((at: Vector3 | null) => void) | null = null;
  /** Above 0 while the arrow is up; how sure of it, in seconds. */
  private hiddenFor = 0;
  /**
   * `Game`'s boarding wipe. `cut`, on the way on, is what must change only
   * once the iris is shut — `Game` runs it at the wipe's midpoint; with
   * nobody listening it is run at once.
   */
  onRideChange: ((riding: boolean, cut?: () => void) => void) | null = null;
  /** The race's on-screen framing. Wired by `Game` to `ui/RaceHud.ts`. */
  onRaceMoment: ((moment: RaceMoment) => void) | null = null;
  /**
   * The touch half of the tap-rate control, read *alongside* the keyboard and
   * mouse, never instead of them — same reason the old `raceHold` existed:
   * `Game.screenIsBusy()` hides the on-screen buttons while a ride has hold of
   * you, which is fatal here, where a finger is the only way a phone can play
   * at all. Wired by `Game` to `ui/RaceHud.ts`, whose whole-screen pad now
   * tells a tap (this) apart from a drag-down-and-hold (`touchDucking` below).
   *
   * Drained once a frame, not read as a level: a boost press is a discrete
   * event, and a finger can tap faster than a frame, so `RaceHud` queues them
   * and this call empties the queue rather than losing everything but the
   * last one still down.
   */
  takeTouchBoostPresses: (() => number) | null = null;
  /** The touch half of duck: true for as long as a finger is dragged down and held. */
  touchDucking: (() => boolean) | null = null;

  /** The ring the rivals live on between races. Always visible; always solid. */
  private readonly walkPastRing: Ring;
  /** The station's platform, out over the race ring's lanes: shown only with {@link walkPastRing}. */
  private readonly platformParts: Object3D[] = [];
  /** The ring a race is run on. Visible only between `requestBoard` and `arrive`. */
  private readonly raceRing: Ring;
  /**
   * Whichever of the two is live right now. **Exactly one ever is** — the two
   * rings are concentric, so this is the whole mutual-exclusion rule and it
   * lives in one place ({@link setActiveRing}).
   */
  private activeRing: Ring;
  private readonly sparks: Sparks;
  private readonly carts: Cart[] = [];
  /** Whether the carts' headlamps are on — {@link lightsTheScene}. */
  private headlampsLit = false;

  /**
   * The rival kids in the carts, for `world/parkStatics.ts`: each is merged a
   * moving part at a time — the body, the head, each arm and each leg, every
   * node {@link animate} writes a pose to — so the parts that ride
   * together draw together, and the face, whose map the expression swaps, is
   * left drawing itself.
   */
  get rivalKids(): readonly KidHandle[] {
    return this.carts.flatMap((cart) => (cart.kid ? [cart.kid] : []));
  }

  /**
   * **The race lights the park its own way while it runs**: eight headlamp
   * spot lights, a light count the park never has otherwise, and every
   * program's key holds the light counts. So the park's shader warm-up
   * (`Game.parkWarmup`), which keys the park's programs on its own two
   * lightings, waits while this is true (`World.rideLightsTheScene`).
   */
  get lightsTheScene(): boolean {
    return this.headlampsLit;
  }
  private readonly rng = new Rng(0x7a11ed);

  /** Who is playing, whichever way it was told (`rides/aboard.ts`). */
  private readonly who = new Riders();
  /** The child in the player's cart: one at a time, first come, first served. Null between races. */
  private rider: Actor | null = null;
  /** The child it has, else player one: every line below that says `this.player` means her. */
  private get player(): Player | null {
    return (this.rider ?? this.who.first)?.player ?? null;
  }
  /** Who is racing, or would be: the child in the cart, else player one. For whoever holds her screen. */
  get racer(): Actor | null {
    return this.rider ?? this.who.first;
  }
  /** What her screen is told of her ride while she races (`game/session/RideScreens.ts`). */
  private boarding: Boarding | null = null;
  /** With two playing, the level her stick or keys are on at the level choice, and whether they are still pushed. */
  private picking: RaceLevel = 1;
  private pushed = false;
  private givePanel: (() => void) | null = null;
  /** Cached off `FrameContext` every `update()`, so `requestBoard`/`arrive` — which
   *  are called from outside the frame loop — can reach the input system too. */
  private input: (PlayerControls & MouseCapture) | null = null;
  private riding = false;
  private phase: Phase = 'waiting';
  private countdown = 0;
  private countHold = 0;
  private raceTime = 0;
  /** Seconds left of the result card, or `null` while everybody is still being shown past the line. */
  private resultTimer: number | null = null;
  /** Seconds since anything was last pressed, for {@link finishSkips}. */
  private sincePress = 0;
  private finishedCount = 0;
  private confetti: Confetti | null = null;
  private ducking = false;
  /**
   * The hazard composition for the race in progress — chosen once, in
   * `chooseLevel`, before the countdown, and reset to the calm level-1
   * default in `arrive()`. Also what the idling rivals race against between
   * races (see `driveIdleRivals`), so the ring is quiet until somebody
   * actually picks a level.
   */
  private activeLevel: RaceLevel = 1;
  private activeSchedule = scheduleForLevel(1);
  /** Look-alike rivals who stand about at the exit when a race lets you off. */
  private readonly exitCrowd: RailRaceExitCrowd;
  /** The running order last sent to the HUD, so it is only sent on a change. */
  private standings: number[] = [];

  constructor(physics: Physics, groundClaims: GroundClaims, findSpots: TrestleSpotFinder) {
    this.group.name = 'railRace';

    // Both rings, built here and never again — see {@link Ring}. Level-
    // independent, as `HAZARD_LAYOUT`'s own doc comment explains: a ring's
    // hazard geometry is built once, in full, whichever level ends up chosen;
    // `setHazardLevel` only ever toggles its visibility.
    //
    // **One rail race, two scales, one feature.** Jim, 7 Sep 2026: *"either
    // the small one or the big one is shown — it is purely a visual trick,
    // they never occupy the world at the same time."* So each ring's supports
    // ask the park's one registry where they may stand as `RAIL_RACE_FEATURE`
    // (stage 3, step 2 of `docs/DESIGN-round-robin-generation.md`), which
    // means neither ring is ever an obstacle to the other, and both rings'
    // claims are committed together, once, below — the road and anything
    // placed later see the union. Order matters for one thing only: the
    // walk-past ring's *colliders* (what a child on foot walks into) are
    // registered after BOTH rings have found their ground, so the race ring's
    // search never meets them through the unmigrated collision predicate.
    //
    // **The two rings differ in whether they respect the road**, and that is
    // sound rather than an exemption for the same reason the one feature is:
    // they are never in the world together. Jim, 7 Sep 2026: "make the big
    // version have all its legs, but the normal version can have them
    // selectively." The walk-past ring is there while the bus drives, so it
    // skips its legs over the road; the ride ring exists only mid-race, when
    // the bus is gone, so it keeps every leg (`RailRaceTrackOptions.
    // respectsRoad`). If the rings were ever co-present, both changes would be
    // wrong together — and `check:swept-bus` sweeps the walk-past ring alone,
    // by name, for the same reason.
    this.walkPastRing = {
      route: RAIL_RACE_PLAN.walkPastRing,
      track: buildRailRaceTrack(RAIL_RACE_PLAN.walkPastRing, HAZARD_LAYOUT, physics, {
        ringName: 'railRace:walk-past-ring',
        respectsRoad: true,
        groundClaims,
        findSpots,
        // No finish rainbow here — see `RailRaceTrackOptions.showArch` (#299).
        showArch: false,
      }),
    };
    this.raceRing = {
      route: RAIL_RACE_PLAN.raceRing,
      track: buildRailRaceTrack(RAIL_RACE_PLAN.raceRing, HAZARD_LAYOUT, physics, {
        ringName: 'railRace:race-ring',
        respectsRoad: false,
        groundClaims,
        findSpots,
        showArch: true,
      }),
    };
    this.supportClaims = {
      walkPast: this.walkPastRing.track.claims,
      race: this.raceRing.track.claims,
    };
    this.barsLostToRoad = {
      walkPast: this.walkPastRing.track.barsLostToRoad,
      race: this.raceRing.track.barsLostToRoad,
    };
    // The claims are committed by the world phase's builder (`worldPhase.ts`),
    // as the increment this ride is — not here, so `back()` can withdraw them.
    this.walkPastRing.track.registerCollision();
    for (const ring of [this.walkPastRing, this.raceRing]) {
      ring.track.setHazardLevel(this.activeLevel);
      // **Never drawn together** — {@link setActiveRing} shows exactly one.
      // Declared on the groups so a sweep that ignores `visible` (it must: most
      // of the game is hidden at build time) can still tell that two faces from
      // the two rings never meet on screen. See `SHOWN_ALONE` in
      // `scripts/coplanar-sweep.mts`, the only reader.
      ring.track.group.userData['shownAlone'] = { set: 'railRace:ring', member: ring.track.group.name };
      this.group.add(ring.track.group);
    }
    this.activeRing = this.walkPastRing;

    this.sparks = createSparks();
    this.group.add(this.sparks.root);

    this.buildCarts();

    this.confetti = createConfetti();
    this.group.add(this.confetti.root);

    this.exitCrowd = createRailRaceExitCrowd(physics);
    this.group.add(this.exitCrowd.root);

    // The station: back-and-forth stairs up to a platform over the park wall
    // (Jim, 16 Dec 2026), the ride prompt on the platform (17 Dec), and the
    // platform running right up to the track it boards from (17 Dec). Last, so
    // a ring refused above has registered nothing of it.
    const pier = railRaceStationPier(RAIL_RACE_PLAN.walkPastRing);
    this.pier = pier;
    this.station = buildRailRaceStation(physics, pier);
    this.group.add(this.station);
    this.platform = railRaceStationPlatform(pier);
    const lamps = railRaceStationLamps(pier);
    this.lampFeet = [...lamps.platform, ...lamps.landing];
    this.platformLamps = lamps.platform.length;
    // The platform hangs over the race ring's lanes, so it is shown with the
    // walk-past ring and hidden with it ({@link setActiveRing}) — a race's
    // carts would drive through it. Declared on the parts, as the rings are,
    // so the coplanar sweep knows the two are never on screen together.
    for (const name of RAIL_RACE_STATION_PLATFORM_NODES) {
      const part = this.station.getObjectByName(name);
      if (!part) throw new Error(`railRace: the station has no '${name}' to show with the walk-past ring`);
      part.userData['shownAlone'] = { set: 'railRace:ring', member: this.walkPastRing.track.group.name };
      this.platformParts.push(part);
    }

    this.setActiveRing(this.walkPastRing);
  }

  /** Is the station's platform there to stand on? Not while a race runs on the big ring, through where it is. */
  get platformShown(): boolean {
    return this.activeRing === this.walkPastRing;
  }

  /**
   * Puts one ring on show and takes the other off, and moves every cart and
   * rider onto it.
   *
   * **The rivals are relocated, not duplicated.** These are the same three
   * `Cart` objects with the same `Rider` state and the same `KidHandle` — all
   * that changes is which route `placeCarts` reads and how big the cart group
   * is drawn. `travelled` carries across untouched, because both rings share
   * one arc length and one start distance (`route.ts`). A second, parallel set
   * of rivals kept "in sync" with the first is exactly how you end up with two
   * copies of Pip idling in two places the first time a swap is missed; there
   * is only ever one Pip.
   *
   * This is also the one and only place a cart's `scale` is written. It used to
   * be set once in `buildCarts()` and never touched again, which is why the
   * rivals were 2.5x life-size to anybody walking past between races — the bug
   * that started all this.
   */
  private setActiveRing(ring: Ring): void {
    this.activeRing = ring;
    this.walkPastRing.track.group.visible = ring === this.walkPastRing;
    this.raceRing.track.group.visible = ring === this.raceRing;
    for (const part of this.platformParts) part.visible = ring === this.walkPastRing;
    for (const cart of this.carts) cart.group.scale.setScalar(ring.route.scale);
    this.placeCarts();
  }

  private buildCarts(): void {
    // The rivals ride the inner lanes; the player rides the outermost, nearest
    // the camera, where nothing can ever be drawn in front of her. Each cart's
    // colour comes from `LANE_COLOURS[lane]` — the same array that paints the
    // rails — so a cart can never be a different colour from its own rail.
    RIVALS.forEach((rival, index) => {
      const cart = createCart(LANE_COLOURS[index] ?? PALETTE.markerPink);
      const group = cart.root;
      const kid = createKid({ outfit: rival.outfit, hairStyle: rival.hairStyle });
      // Local to this group, whose scale is the ring's (see `setActiveRing`)
      // and applies to the cart and the kid sitting in it together — so this
      // is the cart's own SEAT_HEIGHT, not the player's world-space
      // `poseRider()` version of the same fact.
      kid.root.position.y = SEAT_HEIGHT;
      kid.setExpression('happy');
      // A handle on a driven subtree: she bobs, turns into the bends and
      // changes face as she races, so the browser's static passes leave her
      // live while the cart she sits in is merged (`world/staticBatch.ts`).
      kid.root.userData.rides = true;
      group.add(kid.root);
      // No scale here. A cart is sized by the ring it is currently on, and
      // only by `setActiveRing` — see that method for the bug this fixes.
      this.group.add(group);
      this.carts.push({ rider: riderOnGrid(index, this.activeRing.route.scale), group, cart, isPlayer: false, kid, sad: 0, yaw: 0, pitch: 0 });
    });

    // Hers can be a flat-bed, for a child in a wheelchair (`requestBoard`).
    const playerCart = createCart(LANE_COLOURS[PLAYER_LANE] ?? PALETTE.markerMint, { flatBed: true });
    const group = playerCart.root;
    this.group.add(group);
    this.carts.push({
      rider: riderOnGrid(PLAYER_LANE, this.activeRing.route.scale),
      group,
      cart: playerCart,
      isPlayer: true,
      kid: null,
      sad: 0,
      yaw: 0,
      pitch: 0,
    });
  }

  /** Lazily, as the train does: the headless park has no player and no DOM. */
  attachPlayer(player: Player): void {
    this.who.attachFirst(player);
    this.rideView ??= new RaceCamera(RAIL_RACE_PLAN.raceRing);
  }

  /** The park's list: whichever child presses on the platform races, one at a time. */
  attachPlayers(players: ParkPlayers): void {
    this.who.attach(players);
  }

  /** Her own controls: the frame's are player one's. */
  private controls(context: FrameContext): PlayerControls | null {
    return (this.rider?.index ?? 0) === 0 ? context.input : (this.rider?.controls ?? null);
  }

  /** Whoever races is held by this — and let go by arriving back at the booth now. */
  private readonly holder: RideHolder = {
    holding: 'the Rail Race',
    letGo: () => this.arrive(),
    // Her companion rides on the cart's own pet perch, beside her seat — the
    // place the cart was built with for one (`cart.ts`, `CartHandle.perchTop`;
    // in front of her on the flat-bed).
    companion: { beside: (seat) => this.companionSeat(seat) },
  };

  /** Scratch for {@link companionSeat}. */
  private readonly perch = new Vector3();

  /** The perch beside her in her own cart, this frame: on it, leant and turned as the cart is. */
  private companionSeat(seat: CompanionSeat): boolean {
    if (!this.riding) return false;
    const cart = this.me.group;
    cart.updateMatrixWorld();
    cart.localToWorld(this.me.cart.perchTop(this.perch));
    seat.x = this.perch.x;
    seat.y = this.perch.y;
    seat.z = this.perch.z;
    seat.facing = this.me.yaw;
    seat.turn.copy(cart.quaternion);
    return true;
  }

  /**
   * **The ride prompt, on the station's platform.** Jim, 17 Dec 2026: *"just
   * walking up the steps and onto the platform should provide a 'ride it'
   * option."* One zone, at the platform's deck: she has to have climbed to be
   * offered it, because `Selection` counts a zone as stood at only within
   * `ZONE_HEIGHT_TOLERANCE` of its height, and {@link PLATFORM_STAND_RADIUS}
   * round the platform (`reachX/reachZ`) keeps it to the platform and the
   * bridge's last stride. Offered only while the ride is waiting for her.
   *
   * Its stand — where a tap on the station, its chip, or the map walks her —
   * is the platform itself, so the walk climbs the stairs and the press
   * lands when she gets there. Jim, 18 Dec 2026: *"clicking the rail race
   * button no longer works - the player runs down the stairs and doesn't
   * enter the race. they should run up to the top of the stairs and enter the
   * race."* It stood at the foot while the walk lattice could not climb a
   * stair that doubles back; it can now (`NavGrid`'s sub-cell stand test).
   */
  interactZones(_by?: Actor): InteractZone[] {
    const { x, y, z } = this.platform;
    // One child at a time (the cart is one seat, and the race is one child's to drive): while it has one, the
    // other, stood on the platform, is told plainly that hers is the next turn. Her chip presses nothing.
    if (this.riding && this.who.shared) {
      const told = { id: 'railRace:platform', label: RAIL_RACE_TITLE, x, y, z, pickRadius: PLATFORM_RING_RADIUS, standX: x, standY: y, standZ: z, reachX: x, reachZ: z, standRadius: PLATFORM_STAND_RADIUS };
      return [{ ...told, everyone: true, actions: () => takenChip('Your turn next!', 'cart') }];
    }
    if (this.riding || this.phase !== 'waiting') return [];
    return [
      pressZone(
        {
          id: 'railRace:platform',
          label: RAIL_RACE_TITLE,
          x,
          y,
          z,
          pickRadius: PLATFORM_RING_RADIUS,
          standX: x,
          standY: y,
          standZ: z,
          reachX: x,
          reachZ: z,
          standRadius: PLATFORM_STAND_RADIUS,
          // Whoever presses is the one who races (`press`).
          everyone: true,
          // No `highlight`, so GAME_DESIGN.md's HIGHLIGHT RULE is met by the
          // zone's own rainbow ring on the platform's deck (`interact.ts`).
          // The station is the way up, not the thing she presses: outlining
          // the whole tower, stairs and platform was too much (Jim, 17 Dec
          // 2026: "the whole thing getting outlines is too much").
        },
        (by) => this.press(by),
        'cart',
        RAIL_RACE_TITLE,
        () => RAIL_RACE_CART_THING,
      ),
    ];
  }

  /** The platform's press, for whoever pressed: player one through the game's own gate, another child straight on. */
  private press(by?: Actor): void {
    const her = this.who.or(by);
    if (!her || her.index === 0) this.onPlatformPress?.();
    else this.requestBoard(her);
  }

  /** The platform prompt's press lands here, through `MiniGameHost.enter`; so does `/rail-race`. Asked bare it is player one's. */
  requestBoard(by?: Actor): boolean {
    const her = this.who.or(by);
    if (this.riding || !her || this.phase !== 'waiting') return false;
    this.rider = her;
    if (!this.player) return false;
    const first = her.index === 0;
    this.riding = true;
    this.player.beginRide(this.holder);
    // **In her wheelchair, on the flat-bed.** Jim, 19 Dec 2026: *"on riding
    // the rail race there shuld be a special flat-bed cart that the wheelchair
    // can ride on"*. She stays in her chair, her bag on its back, and her cart
    // is the flat-bed for this race instead of the tub.
    const inChair = this.player.usesWheelchair;
    this.player.ridesInChair = inChair;
    this.me.cart.setFlatBed(inChair);
    // RIDE_SCALE scales her own live model too, not just the decorative
    // rivals — reset in arrive() so she is her normal size again once she is
    // walking around the park.
    this.player.model.root.scale.setScalar(RIDE_SCALE);
    // Headlamps on for the race, and only for the race. They are real
    // `SpotLight`s (Jim, 1 August 2026) and the park has no other dynamic
    // lights at all, so four idling carts must not leave eight of them burning
    // in every material in the park — see `cart.ts`'s `HEADLAMP_RANGE`.
    //
    // **At the cut, behind the shut iris — not at the press.** Eight more
    // lights is a new light count, and the light count is part of every
    // material's program: switched on here, every frame of the closing iris
    // drew the park with them and linked its programs one by one — 15 at the
    // press, a 127 ms frame she watched (measured on the shipped build). At
    // the cut nobody sees the frame that asks for them, and the iris holds
    // shut until they are linked (`core/viewWarmup.ts`).
    const lampsOn = (): void => {
      for (const cart of this.carts) cart.cart.setHeadlamps(true);
      this.headlampsLit = true;
    };
    // The game's own iris and camera are player one's; another child's picture is her screen's to change.
    if (first && this.onRideChange) this.onRideChange(true, lampsOn);
    else lampsOn();
    const view = this.rideView;
    this.boarding = aboard.board(her, {
      camera: view?.camera ?? null,
      vehicle: this.me,
      showsHer: true,
      end: () => {
        this.onRaceMoment?.({ kind: 'end' });
        this.arrive();
      },
      // The rig stands where the shape of her picture says: her half's, with two playing.
      fit: (shape) => view?.resize(shape, 1),
    });

    // Everybody back to the line. Nothing moves until she picks a level and
    // the countdown runs out — a race that has already started when the
    // camera arrives is a race a six-year-old has already lost.
    for (const cart of this.carts) {
      // Onto the race ring's grid: it is drawn at `RIDE_SCALE`, so its gaps are too.
      const fresh = riderOnGrid(cart.rider.lane, this.raceRing.route.scale);
      Object.assign(cart.rider, fresh);
    }
    this.phase = 'levelSelect';
    this.raceTime = 0;
    this.finishedCount = 0;
    this.ducking = false;
    // Up onto the race ring: the big one appears, the little one goes away, and
    // the three rivals come with her. Both rings were built at park load, so
    // this is two `visible` flags and a scale, not a rebuild. It is hidden
    // behind the boarding iris either way — she never sees the swap, only that
    // the ring she is on is suddenly enormous.
    this.setActiveRing(this.raceRing);
    this.rideView?.reset(0);
    // The right mouse button is the desktop duck control for the whole race —
    // see `InputSystem.setMouseCaptureActive`'s own doc comment for why this
    // is scoped to the ride rather than a park-wide suppression of the
    // context menu.
    if (first) this.input?.setMouseCaptureActive(true);
    this.standings = [];
    this.onRaceMoment?.({ kind: 'start', racers: this.racers() });
    this.updateStandings();
    this.onRaceMoment?.({ kind: 'levelSelect', shown: true });
    // With two playing nobody can be sure of a mouse: her stick or keys choose, and her use button picks.
    if (this.who.shared) {
      this.picking = 1;
      this.pushed = true;
      this.onRaceMoment?.({ kind: 'levelPick', level: this.picking });
      this.givePanel = her.screen?.takeControls({ press: () => void this.chooseLevel(this.picking) }) ?? null;
    }
    return true;
  }

  /** The level choice with two playing: up and down with her own stick or keys, her hop or use button to pick. */
  private pickLevel(context: FrameContext): void {
    const controls = this.controls(context);
    if (!controls || !this.who.shared) return;
    const push = Math.abs(controls.moveY) > 0.5 ? -Math.sign(controls.moveY) : Math.abs(controls.moveX) > 0.5 ? Math.sign(controls.moveX) : 0;
    if (push !== 0 && !this.pushed) {
      this.picking = Math.max(1, Math.min(3, this.picking + push)) as RaceLevel;
      this.onRaceMoment?.({ kind: 'levelPick', level: this.picking });
    }
    this.pushed = push !== 0;
    if (controls.justPressed('jump')) this.chooseLevel(this.picking);
  }

  /**
   * The level-select screen's own choice lands here. Builds the schedule for
   * the chosen level, arms the track's hazard geometry to match, and starts
   * the countdown — the tail end of what `requestBoard` used to do in one go
   * before there was a choice to make first.
   */
  chooseLevel(level: RaceLevel): boolean {
    if (this.phase !== 'levelSelect') return false;
    this.givePanel?.();
    this.givePanel = null;
    this.activeLevel = level;
    this.activeSchedule = scheduleForLevel(level);
    for (const ring of [this.walkPastRing, this.raceRing]) ring.track.setHazardLevel(level);
    this.onRaceMoment?.({ kind: 'levelSelect', shown: false });
    // Fired here, not in the countdown branch of `update()`: this is the one
    // moment she has just committed to racing but nothing has moved yet,
    // which is the point in `RaceMoment.controls`'s own doc comment about not
    // being missed on the way past.
    this.onRaceMoment?.({ kind: 'controls' });
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_SECONDS;
    this.emitCount(String(COUNTDOWN_SECONDS));
    return true;
  }

  /**
   * Everybody in the race, in cart order — the order every `standings` index
   * afterwards refers to.
   *
   * The player rides as herself: her own hair colour off the save, exactly as
   * the dodgems do it, so the head at the top of the screen is recognisably
   * hers. Accents come from `LANE_COLOURS`, the same array that paints the
   * rails and the carts, so "my colour" is one fact from the
   * rail under her all the way up to the portrait in the corner.
   */
  private racers(): RaceRacer[] {
    const hair = this.racer?.store.get().player.hairColour ?? PALETTE.markerPink;
    return this.carts.map((cart, index) => {
      const accent = LANE_COLOURS[cart.rider.lane] ?? PALETTE.markerPink;
      const rival = RIVALS[index];
      return cart.isPlayer || !rival
        ? { name: 'You', hair, accent, isPlayer: true }
        : { name: rival.name, hair: rival.hair, accent, isPlayer: false };
    });
  }

  /**
   * Works out who is currently winning, and tells the HUD when that changes.
   *
   * **There was no such thing as a live position before this.** `Rider.place`
   * was only ever written as somebody crossed the line, so for the whole race
   * up to that point nothing in the game knew who was ahead — which is
   * exactly what the family asked to see (1 August 2026).
   *
   * `travelled` alone is the whole ranking rule: it counts from the lights and
   * never resets at a lap, so "most laps, then furthest round this one" is
   * simply the largest number. Riders who have already finished are held
   * above everyone still going, in the order they actually crossed, so a
   * leader cannot appear to drop to fourth the instant she stops moving.
   *
   * Four riders sorted every frame is nothing; the *emit* is what is guarded,
   * because rebuilding four labels sixty times a second would be silly and
   * the order changes only a handful of times a race.
   */
  private updateStandings(): void {
    const ranked = this.carts
      .map((cart, index) => ({ index, rider: cart.rider }))
      .sort((a, b) => {
        if (a.rider.finished !== b.rider.finished) return a.rider.finished ? -1 : 1;
        if (a.rider.finished && b.rider.finished) return a.rider.place - b.rider.place;
        return b.rider.travelled - a.rider.travelled;
      })
      .map((entry) => entry.index);

    if (
      ranked.length === this.standings.length &&
      ranked.every((racer, place) => this.standings[place] === racer)
    ) {
      return;
    }
    this.standings = ranked;
    this.onRaceMoment?.({ kind: 'standings', order: ranked });
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    // **A paused park is not a frame of animation.** `dt` is zero while the
    // pause menu is up and while `/view` holds the clock, and everything below
    // is either time-driven or a repaint of what is already on screen — so
    // running it spends a full frame's worth of buffer uploads to redraw an
    // identical picture. Nothing here has a side effect a paused game needs.
    if (dt <= 0) return;
    this.input = context.input;

    // The countdown digit ticks off the screen on its own clock, so it keeps
    // running through the change from counting down to racing — "GO!" is raised
    // as the carts are let go and clears a beat later.
    if (this.countHold > 0) {
      this.countHold -= dt;
      if (this.countHold <= 0) this.onRaceMoment?.({ kind: 'count', text: null });
    }

    switch (this.phase) {
      case 'levelSelect':
        // Everybody sits at the line while she decides — `chooseLevel` moves
        // the phase on. Nothing to step here.
        this.pickLevel(context);
        break;

      case 'countdown': {
        const before = Math.ceil(this.countdown);
        this.countdown -= dt;
        const now = Math.ceil(this.countdown);
        if (now !== before && now >= 1) this.emitCount(String(now));
        if (this.countdown <= 0) {
          this.phase = 'racing';
          this.emitCount('GO!');
          this.onRaceMoment?.({ kind: 'lap', lap: 1, of: RACE_LAPS });
        }
        break;
      }

      case 'racing': {
        this.raceTime += dt;
        this.driveRiders(context, true);
        this.updateStandings();
        if (this.me.rider.finished || this.raceTime > RACE_TIME_LIMIT) this.finishRace();
        break;
      }

      case 'finishing': {
        // The rivals carry on across the line into the picture — a race that
        // freezes the moment you finish feels like it was never really running.
        this.raceTime += dt;
        const input = this.controls(context);
        const pressed =
          (this.takeTouchBoostPresses?.() ?? 0) > 0 || input?.anyPress === true || (input?.pointerPress ?? null) !== null;
        this.driveRiders(context, false);
        this.updateStandings();
        if (this.resultTimer === null) {
          const since = this.raceTime - this.me.rider.finishTime;
          const everybodyIn = this.carts.every((cart) => cart.rider.finished);
          const lastIn = everybodyIn
            ? this.raceTime - Math.max(...this.carts.map((cart) => cart.rider.finishTime))
            : null;
          if (finishSeen(since, lastIn) || (pressed && finishSkips(since, this.sincePress))) {
            this.showResult();
          }
          this.sincePress = pressed ? 0 : this.sincePress + dt;
          break;
        }
        this.resultTimer -= dt;
        if (this.resultTimer <= 0) {
          this.onRaceMoment?.({ kind: 'end' });
          this.arrive();
        }
        break;
      }

      case 'waiting':
        // Nobody is racing, but the rivals do not know that — they carry on
        // round the ring exactly like the train does with an empty carriage.
        // See {@link driveIdleRivals}.
        this.driveIdleRivals(context);
        break;
    }

    this.placeCarts();
    this.animate(dt, elapsed);
    // Paper keeps falling after the race is over and after she has been set
    // down, so these are ticked outside every phase test — and so does the
    // little crowd at the exit, which by definition only exists once the race
    // has handed control back and the phase is `'waiting'` again.
    this.confetti?.update(dt);
    this.exitCrowd.update(dt);
    if (this.phase === 'finishing') this.rideView?.showFinish();
    else {
      this.rideView?.update(this.me.rider.travelled, dt);
    }
    this.pointAtHer(dt);
    this.poseRider();
  }

  /** One frame of everybody's physics. */
  private driveRiders(context: FrameContext, playerDrives: boolean): void {
    const { dt } = context;
    const me = this.me.rider;

    // Drained every frame regardless of `playerDrives`, so a tap that landed
    // while the result card was up cannot queue up and fire late once she
    // boards again.
    const touchPresses = this.takeTouchBoostPresses?.() ?? 0;

    for (const cart of this.carts) {
      const rider = cart.rider;
      let riderInput: RiderInput;
      let band = 1;

      if (cart.isPlayer) {
        // Mash Space or the left mouse button, or tap the screen — see
        // `actions.ts`'s `boost`/`duck` and `RaceHud`'s touch pad.
        const input = this.controls(context);
        riderInput = playerDrives && input
          ? {
              pressed: input.justPressed('jump') || input.justPressed('boost') || touchPresses > 0,
              ducking: input.isDown('duck') || this.touchDucking?.() === true,
            }
          : { pressed: false, ducking: false };
      } else {
        riderInput = rivalInput(rider, this.activeSchedule, dt, skillOf(rider), this.rng);
        // Rubber band: catching up is easier than running away — see
        // `rivalBand`'s own doc comment for why this is asymmetric on both
        // axes rather than the old flat ±22%.
        band = rivalBand(me.travelled - rider.travelled);
      }

      const events = stepRider(
        this.activeRing.route,
        rider,
        this.activeSchedule,
        riderInput,
        dt,
        band,
        cart.isPlayer ? PLAYER_BOOST_ADVANTAGE : 1,
      );

      if (cart.isPlayer) {
        this.ducking = rider.ducking;
        // Same "that hurt" moments as the rivals get (see `poseRider` below),
        // but for her own face, which nothing in this file otherwise touches —
        // her cart carries no `kid`, only the live `Player` model riding it.
        // Cleared in `arrive()` so it can never outlive the ride.
        if (this.player) this.player.railRaceFrown = riderIsSad(rider);
        if (events.bonked) {
          this.confetti?.burst(cart.group.position.x, cart.group.position.y + 1.4, cart.group.position.z, 10, 0.55);
          // Only the player's own bonk gets a message — a rival's bonk has no
          // action for her to take and would just be noise (unlike the sparks,
          // which are meant to be visible so she can learn from watching them).
          this.onRaceMoment?.({ kind: 'bonk' });
        }
        if (events.lap > 0) {
          this.onRaceMoment?.({ kind: 'lap', lap: events.lap, of: RACE_LAPS });
        }
      }

      if (events.finishedNow) {
        this.finishedCount += 1;
        rider.place = this.finishedCount;
        rider.finishTime = this.raceTime;
        this.overTheLine(cart);
      }
    }
  }

  /** Paper for everybody as they cross, three times as much for whoever won — and nobody takes a bonk past the line. */
  private overTheLine(cart: Cart): void {
    const { rider } = cart;
    rider.wobble = 0;
    rider.sparking = false;
    rider.ducking = false;
    const at = cart.group.position;
    const won = rider.place === 1;
    this.confetti?.burst(at.x, at.y + 1.6, at.z, won ? 90 : 30, won ? 1.2 : 0.9);
  }

  /**
   * Keeps the rivals circling the ring whenever nobody is racing.
   *
   * The park train never stops going round just because nobody boarded it
   * (`ParkTrain.drive` runs every frame regardless); this is the same idea
   * for the Rail Race. It drives the three rival carts through the exact
   * `stepRider` physics a real race uses — not a canned loop animation — and
   * only the rivals: the player's own cart has nobody in it and stays parked
   * at the line until {@link requestBoard} is pressed, which already resets
   * every rider (including these) to a fresh start line for the real thing.
   *
   * A rival that reaches the finish line here is not "done" the way a real
   * race ends it — there is no result card and nobody to show it to — so
   * rather than freezing at the line (`stepRider` would, via `rider.finished`)
   * it is quietly wrapped back into lap one and carries on at whatever speed
   * it already had, for a seamless join rather than a stop-start.
   */
  private driveIdleRivals(context: FrameContext): void {
    const { dt } = context;
    const route = this.activeRing.route;
    for (const cart of this.carts) {
      if (cart.isPlayer) continue;
      const rider = cart.rider;
      stepRider(
        route,
        rider,
        this.activeSchedule,
        rivalInput(rider, this.activeSchedule, dt, skillOf(rider), this.rng),
        dt,
      );
      if (rider.finished) {
        rider.travelled %= route.length;
        rider.finished = false;
        rider.barCursor = 0;
        rider.zoneCursor = 0;
      }
    }
  }

  /**
   * Crossing the line.
   *
   * Won if nobody else got there first. Winning is a Cute-o-dex deed and a
   * shower of paper; losing is a card that says "so close!" and asks her to go
   * again, because this is Land of Good Places and being told you lost is how a
   * six-year-old learns to stop pressing the thing.
   */
  private finishRace(): void {
    const me = this.me.rider;
    if (!me.finished) {
      // Ran out of time. Give her the line rather than the clock.
      me.finished = true;
      me.travelled = raceDistance(this.activeRing.route);
      this.finishedCount += 1;
      me.place = this.finishedCount;
      me.finishTime = this.raceTime;
      this.overTheLine(this.me);
    }
    this.phase = 'finishing';
    this.resultTimer = null;
    this.sincePress = 0;
    if (this.player) this.player.railRaceFrown = false;
    for (const cart of this.carts) cart.cart.lightFace(true);
    // Whoever is far behind, up to the last stretch: see `lateRiderAt`.
    const finishAt = raceDistance(this.activeRing.route);
    this.carts
      .map((cart) => cart.rider)
      .filter((rider) => !rider.finished)
      .sort((a, b) => b.travelled - a.travelled)
      .forEach((rider, index) => {
        const at = lateRiderAt(finishAt, index + 1);
        if (rider.travelled >= at) return;
        rider.travelled = at;
        rider.speed = Math.max(rider.speed, LATE_RIDER_SPEED);
        // The bars she never got to are not all hers at once.
        const bars = this.activeSchedule.barCrossingsByLane[rider.lane] ?? [];
        while (rider.barCursor < bars.length && (bars[rider.barCursor] ?? Infinity) <= at) rider.barCursor += 1;
      });
    this.onRaceMoment?.({ kind: 'finish' });
  }

  /** Everybody has been seen: the card, over the same picture. */
  private showResult(): void {
    this.resultTimer = RESULT_SECONDS;
    const won = this.me.rider.place === 1;
    this.onRaceMoment?.({ kind: 'result', won });
    if (won) discoverSecret(RACE_SECRET, this.racer?.store);
  }

  /** Seconds since this rider crossed the line in the race that is finishing, or `null`. */
  private sinceFinish(rider: Rider): number | null {
    return this.phase === 'finishing' && rider.finished ? this.raceTime - rider.finishTime : null;
  }

  /** Raises a countdown digit and starts its clock. */
  private emitCount(text: string): void {
    this.onRaceMoment?.({ kind: 'count', text });
    this.countHold = COUNT_HOLD;
  }

  /**
   * **Whether riders' legs are drawn right now**, derived — never remembered.
   *
   * The rule itself is {@link riderLegsShow} in `duckPose.ts`, so `check:rail-race`
   * can put it through every phase; this only supplies the phase.
   */
  private get legsShow(): boolean {
    return riderLegsShow(this.phase);
  }

  /**
   * How far a rider facing `cartYaw` at `at` should turn towards the race
   * camera — see {@link FACE_TURN_MAX}.
   *
   * Read off the live camera every frame rather than written down as a bearing
   * of its own. `camera.ts` solves where the rig stands from the shape of the
   * window, and has been re-solved twice already on family feedback; a second
   * constant here saying "the camera is over there" is exactly the kind of
   * copy that goes quietly stale the next time it moves.
   *
   * Zero unless a race is actually on: the ambient rivals doing laps of the
   * walk-past ring between races are seen by the park's own fixed camera, and
   * turning them towards a race camera nobody is looking through would leave
   * three children riding round the park permanently facing sideways.
   */
  private faceTurn(cartYaw: number, at: Vector3, sadness: number): FaceTurn {
    const view = this.rideView;
    if (!view || this.activeRing !== this.raceRing) return NO_FACE_TURN;
    return faceTurnTowardsCamera(cartYaw, at, view.camera.position, sadness);
  }

  /**
   * **The tub leans with the ring, because the child in it already does.**
   *
   * `route.pointAt` has leaned its point onto the sphere since the ring was
   * converted, so the carts were already in the right *place*. Their
   * orientation was a plain Euler yaw and pitch, so they stayed bolt upright
   * over a ring that runs 58-110 m out and leans 15-30 degrees.
   *
   * That is what reopened Jim's 7 August report. `Player.setRidePose` ends in
   * `faceOnGround`, so the **rider** is stood on the local up; the tub she is
   * sitting in was not, and the difference swung her arms out through its side
   * — measured at **0.330 m** through, against a historical worst of 0.023 m.
   * The check's own message sends a reader to `BONK_SWAY` and `duckPose.ts`,
   * which is the wrong place: no pose value in this game is an order of
   * magnitude out. **Do not widen the cart.**
   *
   * `placeRaceCart` (`seat.ts`, which the check asks too) stands it square on
   * the rails as drawn (`railTurn`), and `seatRaceRider` hands her the cart's own
   * frame, so the two cannot lean differently. It writes the quaternion from
   * scratch, so this is safe to call every frame — an Euler assignment followed
   * by a pre-multiplied tilt is the compounding trap that had the player slowly
   * tumbling, and `world/up.ts` has the numbers.
   */
  private placeCarts(): void {
    const route = this.activeRing.route;
    for (const cart of this.carts) {
      const { rider } = cart;
      const since = this.sinceFinish(rider);
      const past = since === null ? 0 : rollOut(rider.lane, route.scale, rider.speed, since);
      const at = route.wrap(route.startDistance + rider.travelled + past);
      placeRaceCart(route, cart.rider.lane, at, cart.group, cart);
    }
  }

  /**
   * Shows where she is while a rival is in front of her: only a lane swap
   * (`laneSwaps.ts`) puts one between her and the camera.
   */
  private pointAtHer(dt: number): void {
    const camera = this.rideView?.camera;
    if (!camera || !this.riding || this.phase !== 'racing') {
      if (this.hiddenFor !== 0) this.onHidden?.(null);
      this.hiddenFor = 0;
      return;
    }
    const scale = this.activeRing.route.scale;
    const overRail = (group: Group, up: number, into: Vector3): Vector3 =>
      // flat-ok: the cart's own up, turned by its own quaternion
      into.set(0, up * scale, 0).applyQuaternion(group.quaternion).add(group.position);
    const face = overRail(this.me.group, FACE_UP, _face);
    const look = _look.copy(face).sub(camera.position);
    const far = look.length();
    look.divideScalar(far);
    const hidden = this.carts.some((cart) => {
      if (cart === this.me) return false;
      return HIDING_UP.some((up) => {
        const near = overRail(cart.group, up, _near).sub(camera.position);
        const along = near.dot(look);
        return along > 0 && along < far - scale * 0.5 && near.addScaledVector(look, -along).length() < HIDING_RADIUS * scale;
      });
    });
    // On after a moment and off after a moment, so a rival going by does not make it blink.
    const was = this.hiddenFor > 0;
    this.hiddenFor = hidden === was ? (was ? HIDDEN_MOMENT : -HIDDEN_MOMENT) : this.hiddenFor + (hidden ? dt : -dt);
    if (this.hiddenFor > 0) this.onHidden?.(overRail(this.me.group, OVER_HER, _near).project(camera));
    else if (was) this.onHidden?.(null);
  }

  private animate(dt: number, elapsed: number): void {
    const me = this.me.rider;
    const route = this.activeRing.route;

    // The warning lamps, driven off how far round this lap she is. Safe now
    // means "actively ducking" (the dedicated held control), not "not
    // holding the old accelerate button" — see `hazards.ts`'s header.
    const lapOffset = me.travelled % route.length;
    this.activeRing.track.setAlerts(lapOffset, me.ducking, elapsed);

    // Sparks fly off whichever carts are powering over a black stretch — the
    // rivals' too, which is how a child learns the rule by watching somebody
    // else get it wrong. But only *their* rail lights up: each cart's own
    // zone×lane, found from its own `zoneCursor`, not a ring-wide flag — a
    // rival sparking on the far side must not light up every black stretch in
    // the park, only the one they are actually standing on.
    const sparkingSegments: SparkingSegment[] = [];
    for (const cart of this.carts) {
      if (!cart.rider.sparking) continue;
      const at = cart.group.position;
      // Struck from under the cart, a few per frame rather than a burst: a
      // continuous shower for as long as the button is held.
      this.sparks.emit(at.x, at.y - 0.15, at.z, 2);
      // `sparkStretches` repeats `HAZARD_LAYOUT.zones` once per lap in the
      // same order, so the cursor modulo the lap's zone count is exactly the
      // zone this rider is in right now — the same fact `stepRider` used to
      // decide `sparking` in the first place, not a re-derived position match.
      const zoneIndex = cart.rider.zoneCursor % HAZARD_LAYOUT.zones.length;
      sparkingSegments.push({ zoneIndex, lane: cart.rider.lane });
    }
    this.activeRing.track.setSparking(sparkingSegments, elapsed);
    this.sparks.update(dt);

    // Wheels turn with distance travelled, not with `dt` — an absolute angle
    // off `Rider.travelled` rather than an accumulated one, so a fresh race
    // (which resets `travelled` to 0) resets the wheels too. See `cart.ts`.
    for (const cart of this.carts) cart.cart.spinWheels(cart.rider.travelled);

    // Ease every rider's turn towards the camera, the player's included — her
    // cart carries no `kid`, so this cannot live in the loop below. One eased
    // number per cart, driven by `riderIsSad` and nothing else.
    for (const cart of this.carts) {
      cart.sad = damp(cart.sad, riderIsSad(cart.rider) ? 1 : 0, SAD_TURN_HALF_LIFE, dt);
    }

    for (const cart of this.carts) {
      const kid = cart.kid;
      if (!kid) continue;
      kid.update(dt);
      const limbs = kid.limbs;
      // The pump/pedal bob: a quick dip on every fresh press, springing back
      // up between them (`Rider.bob`, see `simulate.ts`'s header) — the seat
      // itself moves, on top of whatever pose the arms are holding.
      // A rival's own duck, and the shove a bar gives one who forgot — both as
      // a **fold**, never a drop. `kid.root` stays at the seat; see
      // `duckPose.ts`. A rival is the one a watching child learns the rule
      // from, so a rival who ducks has to look like she is ducking.
      const fold = Math.max(cart.rider.ducking ? 1 : 0, knockdown(cart.rider.wobble));
      kid.root.position.y = SEAT_HEIGHT - cart.rider.bob * BOB_DROP;
      // Rivals turn towards the camera too — see `FACE_TURN_MAX`. A rival's
      // face is the one a watching child reads the rule off, so it is no more
      // use in profile than the player's is. `kid.root` is a child of the cart
      // group, so this local yaw simply adds to the cart's own.
      const turn = this.faceTurn(cart.yaw, cart.group.position, cart.sad);
      kid.root.rotation.y = turn.body;
      kid.head.rotation.y = turn.head;
      // Seated, always — she is aboard a cart whether or not she is ducking.
      // Applied before the arm chain below so that chain can still own the
      // arms while she is upright; the fold takes them over when it happens.
      // The pump rock rivals get too — a child reads the rhythm of the control
      // off the cart beside her as much as off her own.
      const since = this.sinceFinish(cart.rider);
      const reaction = since === null ? null : finishReaction(cart.rider.place, since);
      poseRailRaceRider(kid, { duck: fold, pump: cart.rider.bob, cheer: 0, ...reaction });
      setRiderLegsVisible(kid, this.legsShow);
      if (reaction) {
        kid.setExpression(reaction.face);
        continue;
      }
      if (fold > 0) {
        // Folded: `poseRailRaceRider` owns the whole pose, arms included.
      } else if (knockdown(cart.rider.wobble) > 0) {
        // Just bonked: hands over the head, chin tucked. Reads as "ow" from
        // the far side of the ring, which is where a child watching a rival
        // miss a bar is standing.
        limbs.rightArm.rotation.x = -2.2;
        limbs.rightArm.rotation.z = -0.35;
        limbs.leftArm.rotation.x = -2.2;
        limbs.leftArm.rotation.z = 0.35;
        kid.head.rotation.x = 0.7;
      } else if (cart.rider.ducking) {
        // Ducked: head down, arms tucked in.
        limbs.rightArm.rotation.x = -0.4;
        limbs.rightArm.rotation.z = 0;
        limbs.leftArm.rotation.x = -0.4;
        limbs.leftArm.rotation.z = 0;
        kid.head.rotation.x = 0.5;
      } else if (cart.rider.boost > PRESSING_POSE_THRESHOLD) {
        // Mashing: hands on the rail, leaning into it.
        limbs.rightArm.rotation.x = -1.2;
        limbs.rightArm.rotation.z = -0.2;
        limbs.leftArm.rotation.x = -1.2;
        limbs.leftArm.rotation.z = 0.2;
        kid.head.rotation.x = 0;
      } else {
        // Coasting: hands resting, nobody's pressing anything right now.
        limbs.rightArm.rotation.x = -0.7;
        limbs.rightArm.rotation.z = 0;
        limbs.leftArm.rotation.x = -0.7;
        limbs.leftArm.rotation.z = 0;
        kid.head.rotation.x = 0;
      }
      // Frown for the two moments the family asked to be readable from
      // watching a rival: mid-wobble right after a bonk, and while actively
      // powering over a sparking black stretch. No separate lockout timer is
      // needed for the second — `simulate.ts` only sets `sparking` while a
      // rider is in a black zone *and* still mashing (`sparkGuard > 0`), so
      // easing off clears the frown by itself, which is the lesson.
      kid.setExpression(riderIsSad(cart.rider) ? 'frown' : 'happy');
    }
  }

  /** Puts the player's model in her cart, ducking when she is off the button. */
  private poseRider(): void {
    if (!this.riding || !this.player) return;
    const cart = this.me.group;
    const rider = this.me.rider;
    // Ducking drops her into the cart, which is the thing the side view exists
    // to show. The wobble after a bonk shakes the seat a little, cosy not
    // punishing.
    //
    // Scaled by RIDE_SCALE — her own model is too (`requestBoard()`), so an
    // unscaled drop stayed the same fixed 0.5m while her seated head height
    // grew with everything else, and duck bars ended up sitting well below
    // her head in *both* held and ducked states (see DUCK_CLEARANCE_AT_PARK_SCALE in
    // hazards.ts). This and that value were picked together against her real
    // measured head height in both states, live, on 1 August 2026.
    //
    // Taken off the ring she is actually on rather than off `RIDE_SCALE`
    // directly. She only ever rides the race ring, so the number is the same —
    // but reading it from the ring is what stops this drifting the day a third
    // one exists, and it is the same rule every other size in this file now
    // follows.
    const rideScale = this.activeRing.route.scale;
    // Whichever is deeper: the duck she chose, or the one the bar just gave
    // her. Handed to `Player` as a number rather than posed here, because her
    // own animation rewrites the very transforms the fold needs — see
    // `Player.railRaceDuck` and `duckPose.ts`.
    // In her chair on the flat-bed her legs are in plain view on the deck,
    // with no tub round them to hide them from, so they stay.
    setRiderLegsVisible(this.player.model, this.legsShow || this.player.ridesInChair);
    // Everything her body is doing, stated at once. See `RiderPose` — four
    // things want `body.rotation.x` and handing them over one at a time is how
    // they end up fighting.
    const since = this.sinceFinish(rider);
    const reaction = since === null ? null : finishReaction(rider.place, since);
    this.player.railRaceRide = {
      duck: Math.max(this.ducking && this.phase === 'racing' ? 1 : 0, knockdown(rider.wobble)),
      pump: rider.bob,
      cheer: 0,
      ...reaction,
    };
    this.player.rideFace = reaction?.face ?? null;
    // Sideways across the tub, bounded by {@link BONK_SWAY} — she must not be
    // shaken out through the side of the cart she is sitting in.
    const wobble =
      rider.wobble > 0 ? Math.sin(rider.wobble * 34) * BONK_SWAY * rider.wobble : 0;
    // Round towards the camera far enough for her face to be worth painting —
    // see `FACE_TURN_MAX`. Most of it is the body's; the head takes the rest,
    // and is set below because `setRidePose` only owns the root.
    const cartYaw = this.me.yaw;
    const turn = this.faceTurn(cartYaw, cart.position, this.me.sad);
    this.player.model.head.rotation.y = turn.head;
    // Along the cart's own axes, not the world's — see `seat.ts`, which the
    // check seats her through too.
    seatRaceRider(this.player, cart, this.me, rideScale, wobble, turn.body, this.me.cart.riderHeight);
  }

  private arrive(): void {
    this.phase = 'waiting';
    if (this.riding && this.player) {
      this.riding = false;
      // Otherwise a frown caught mid-race would ride home with her forever —
      // `driveRiders` (the only place that sets it) stops running the moment
      // `phase` leaves 'racing'/'finishing'.
      this.player.railRaceFrown = false;
      // ...and the same for the turn towards the camera (`FACE_TURN_MAX`). The
      // eased `Cart.sad` that scales it is zeroed on every cart below, so
      // nobody is left standing at the station facing sideways.
      for (const cart of this.carts) cart.sad = 0;
      // Nothing else in the game ever writes `head.rotation.y`, so nothing
      // else would ever put it back: without this she walks around the park
      // for the rest of the session with her head cricked to one side. Exactly
      // the frown's own bug, one field along.
      this.player.model.head.rotation.y = 0;
      // ...and unfold her, or she walks the park permanently doubled over.
      // Back on her feet: `Player.animate` owns every transform the ride was
      // holding, from the very next frame, so this one line is the whole of
      // the restore. Nothing is stashed, so nothing can be stranded.
      this.player.railRaceRide = null;
      // Unconditional, whatever happened during the race — see
      // `setRiderLegsVisible` for the bug this shape exists to avoid.
      setRiderLegsVisible(this.player.model, true);
      // Back on the platform she boarded from, facing the bridge and the
      // stairs, to walk down herself (Jim, 17 Dec 2026) — checked by
      // `endRide`'s put-down rule (see `world/dismount.ts`).
      const { x: platformX, y: platformY, z: platformZ, facing } = this.platform;
      // Undo the RIDE_SCALE boarding scale-up now she's back on foot.
      this.player.model.root.scale.setScalar(1);
      // The tub again, for whoever boards next.
      this.me.cart.setFlatBed(false);
      this.player.endRide({ x: platformX, y: platformY, z: platformZ, facing });
      // Where the rule actually put her, for the party gathered round her.
      const { x, z } = this.player.position;
      const first = (this.rider?.index ?? 0) === 0;
      if (first) this.onRideChange?.(false);
      if (first) this.input?.setMouseCaptureActive(false);
      if (this.rider) aboard.leave(this.rider, this.boarding ?? undefined);
      this.boarding = null;
      this.givePanel?.();
      this.givePanel = null;

      // Pip, Nell and Otto turn up at the foot of the stairs (the ride's exit,
      // `RAIL_RACE_PLAN`), as though they had come down ahead of her, and
      // wander off into the park — read off the race that has this second
      // finished, so whoever actually won is the one cheering hardest. This
      // must happen *before* the reset below, which wipes `place`. They are
      // look-alikes rather than the racers themselves, and they are not solid;
      // `exitCrowd.ts` explains both at length.
      this.exitCrowd.show(
        RAIL_RACE_PLAN.exitX,
        RAIL_RACE_PLAN.exitZ,
        x,
        z,
        this.carts
          .filter((cart) => !cart.isPlayer)
          .map((cart, index) => ({
            outfit: RIVALS[index]?.outfit ?? PALETTE.markerLemon,
            hairStyle: RIVALS[index]?.hairStyle ?? 'short',
            place: cart.rider.place,
          })),
      );
    }
    // Everybody back to the line, so the ring looks ready rather than abandoned.
    this.headlampsLit = false;
    for (const cart of this.carts) {
      cart.cart.setHeadlamps(false);
      cart.cart.lightFace(false);
      Object.assign(cart.rider, riderOnGrid(cart.rider.lane, this.walkPastRing.route.scale));
    }
    // Back to the calm level-1 default between races — see `activeLevel`'s
    // own doc comment.
    this.activeLevel = 1;
    this.activeSchedule = scheduleForLevel(1);
    for (const ring of [this.walkPastRing, this.raceRing]) ring.track.setHazardLevel(1);
    // Back down onto the walk-past ring, at park scale, where Pip, Nell and
    // Otto go back to being three normal-sized children riding a normal-sized
    // coaster round the outside of the park. This is the line that fixes the
    // bug in Jim's screenshot.
    this.setActiveRing(this.walkPastRing);
    this.rider = null;
  }

  dispose(): void {
    for (const ring of [this.walkPastRing, this.raceRing]) ring.track.dispose();
    this.confetti?.dispose();
    this.exitCrowd.dispose();
    this.sparks.dispose();
    this.rideView?.dispose();
    for (const cart of this.carts) {
      cart.kid?.dispose?.();
      cart.cart.dispose();
    }
  }

  // ------------------------------------------------------------- internals

  private get me(): Cart {
    const cart = this.carts[this.carts.length - 1];
    if (!cart) throw new Error('Rail Race: no carts were built.');
    return cart;
  }
}

/**
 * Rival skill, by lane. Kept out of the hot loop's closure.
 *
 * The numbers themselves live in `simulate.ts` beside the brains that read
 * them, so `scripts/check-rail-race.mts` races the same rivals the browser
 * does rather than a second, driftable copy of their tuning.
 */
function skillOf(rider: Rider): number {
  return RIVAL_SKILL[rider.lane] ?? 0.7;
}
