import { Box3, Group, Object3D, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { PARADE_MEMBER_RADIUS } from '../../core/constants';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import type { ScreenPoint, TapPoint } from '../../core/input/PointerControls';
import type { BodyShape, Physics } from '../../physics/Physics';
import { DEFAULT_RULES } from '../../physics/CharacterBody';
import type { PetBedSpot, PetParadeLink } from '../../world/hotel/Hotel';
import type { PetSlideLink, RiderBody, SlideSeat, SlideSeatFor } from '../../world/slide/petRiders';
import type { SlidingLine, SlidingPet } from '../../world/flume/petSlides';

/** Scratch for `Parade.offScreen` and for falling in. */
const _screen = new Vector3();
const _join = new Vector3();
/** Scratch for {@link Parade.nearestRiderBody}, so a per-frame call allocates nothing. */
const SLIDE_BODY_BOX = new Box3();
import { shopItem, type ShopItem } from '../../world/building/shops/catalogue';
import type { LazyPart } from '../../world/LazyPart';
import { gameStore, walksInParade, type CharacterStore, type GameState, type InventoryItem } from '../../state';
import type { PetOutfit } from '../../state/types';
import type { CompanionRide, CompanionSeat, Player, RideHolder } from '../Player';
import { BUILDING_STEP_UP, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../core/constants';
import { PlayerTrail } from './trail';
import { BROWSE_ARRIVE_RADIUS, ParadeMember, type BedPhase, type PetTablePlace, type Taken } from './ParadeMember';
import { HerWay } from './herWay';
import { BushPlay, type BushesNear } from './bushPlay';
import type { Interest } from './interests';
import { segmentDistance } from './petFooting';
import { OFF_STAGE_BY, type Surroundings } from './petWander';
import { BackpackPeek } from './BackpackPeek';
import { MAX_PARADE_VISIBLE } from './paradeCap';
import { PetRoute } from './petRoute';
import type { NavGrid } from '../../world/NavGrid';
import type { RouteScheduler } from '../../world/routeScheduler';

/**
 * The parade of cute things.
 *
 * The family's favourite feature, and the point of the whole shopping trip:
 * everything you own that can walk falls in behind you in a single file line,
 * and everything else waits on her Cute-o-dex shelf and pops its head out of her bag now and
 * then. Balloons are the one exception: they are *held*, on a string
 * above the player, not walked — see `entities/HeldBalloon.ts` and this
 * file's own `isOut`, which excludes them outright.
 *
 * **How the line works.** The player leaves a breadcrumb trail (`trail.ts`) and
 * each member follows a point a fixed number of metres *back along that trail*,
 * not a point behind the player. That one decision buys almost everything:
 *
 * - the line goes round corners instead of cutting them, so it cannot clip
 *   through a wall or wade through the fountain;
 * - it goes up the stairs and the escalator, because the trail records the
 *   height the player's feet were at and the ground sampler (`groundNear`) snaps the follower to the
 *   same deck rather than to the grass twelve metres below;
 * - it forms up naturally from a standstill, because there is no trail to follow
 *   until the player walks.
 *
 * A spring settles each member onto its point, so the line has a lazy, springy
 * lag rather than moving like a train on rails.
 *
 * **Who is in it.** Toys and pets alike — `state/store.ts`'s
 * {@link walksInParade}, which is the *one* answer to "is this a companion?"
 * in the whole game: this file's own `isOut` asks it, and so does the hotel,
 * when it works out which of the things she owns gets a bed. (It is narrower
 * than `PARADE_KINDS`, which also lists `'balloon'` for the Cute-o-dex's "can
 * this come out?" question; a balloon is held on a string, never walked.)
 * Candy floss, ice cream, hats, stickers and eggs cannot walk either, so they
 * stay in the bag where {@link BackpackPeek} gives them something to do. The
 * thing in the player's hands is never also in the parade.
 */

/**
 * How many walk behind you at once.
 *
 * Read from {@link MAX_PARADE_VISIBLE} rather than written here, because
 * `main.ts`'s `?pets=N` needs the same number to warn that it is about to
 * grant more companions than can walk, and cannot import this file to get it.
 */
const MAX_VISIBLE = MAX_PARADE_VISIBLE;

/**
 * Seconds before the line shuffles, when you own more than fit.
 *
 * Chosen over "newest eight, always" so that a child who owns twenty things sees
 * all twenty over a few minutes of play. The order within the line stays
 * newest-first; it is the window onto that order that rotates, one place at a
 * time, so the change is a single toy swapping out rather than a whole new cast.
 */
const ROTATE_SECONDS = 22;

/** Gap between the player's heels and the first follower, in metres. */
const LEAD_GAP = 1.35;

/** Base gap between one follower and the next; model height is added to it. */
const BASE_GAP = 0.7;

/**
 * Collision radius for a follower. Small — they are toys.
 *
 * Kept in `core/constants.ts` because the hotel's pet-bed spacing has to leave
 * a companion room to walk between two beds, and that has to be *this* number
 * rather than a copy of it.
 */
const MEMBER_RADIUS = PARADE_MEMBER_RADIUS;

/** Seconds of stagger per place in the line when the hop ripples down it. */
const HOP_RIPPLE = 0.075;
/** Seconds between one pet's hop and the next's when the telly makes them jump (`cheerPetsAtPlaces`). */
const CHEER_STAGGER = 0.14;
/** And up to this much more, at random, so the row never bounces like clockwork. */
/** Out of the log flume's pool to its place in her line: no further than this in one hop, metres, and how high; and with her further off than this, it is put with her. */
const HOP_HOME = 9;
const HOP_HOME_HIGH = 1.5;
const HOP_HOME_FURTHEST = 26;
const CHEER_JITTER = 0.08;

/**
 * How far a companion's body may be from the player's own trail and still
 * count as **on the line**, in metres — issue #605.
 *
 * Not a taste number. Measured on the built hotel suite, as the distance from
 * each drawn body to the trail polyline (`PlayerTrail.distanceTo`, whose
 * comment carries the same figures):
 *
 * | | median | p90 | p99 | worst |
 * |---|---|---|---|---|
 * | following her about (8,965 samples) | 0.00 m | 0.045 m | 0.276 m | **0.366 m** |
 * | re-forming after a nap (4,460) | 0.00 m | 0.124 m | **2.441 m** | **5.926 m** |
 *
 * This sits between them with room on both sides: ~1.6x above the worst a
 * follower ever reached, and ~4x below the p99 of a companion that has been
 * put somewhere. It is deliberately **not** compared against the follow lag,
 * which is a different and much bigger number (median 0.87 m, worst 1.41 m) —
 * a follower lags *along* the trail, not away from it, and a threshold on lag
 * would fire on every stride while missing the case this exists for.
 */
const ON_LINE_RADIUS = 0.6;

/**
 * **How far short of the end of her line a companion whose place is past it
 * waits**, metres, at the most: its own spacing past the end, up to this. Near
 * enough the line's start to be on it as soon as she has walked its place out;
 * far enough that the companions waiting there are not all on the one point.
 */
const LINE_END_WAIT = 2;

/**
 * **Where her line forms up when she gets off a ride** ({@link Parade.formUpBehind}):
 * how far out a clear run is looked for, metres — three companions' worth of
 * line — and in steps of a little more than a trail crumb.
 */
const FORM_UP_REACH = 7;
const FORM_UP_STEP = 0.15;
/** The bearings tried, from straight behind her round to straight ahead. */
const FORM_UP_BEARINGS = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4, Math.PI];
/** As tall as the tallest of them stands (`PET_RENDER_HEIGHT` and a little). */
const FORM_UP_HEIGHT = 1.55;
/**
 * **Clear air between two bodies in her line**, metres, past their own widths:
 * a place in the line is never nearer her, or the one ahead, than their two
 * bodies and this. Formed up 1.13 m off her middle against 1.15 m of her body
 * and a kitten's, a companion started every run touching her (#891).
 */
const LINE_CLEARANCE = 0.1;

/** Moving faster than this with nothing asked of her (coasting to a stop, a scripted step), her velocity is still a way ahead, m/s. */
const COAST_SPEED = 0.5;

/** She has turned, once she faces this far off the way she did, radians; and has only just, for this long, seconds. */
const TURNED_BY = 0.35;
const JUST_TURNED = 0.3;
/** She has stopped, not paused, after this long: the next walk is counted from there, seconds. */
const STOPPED_SECONDS = 0.5;
/** Going round and round, this share of the ground she covers counts as distance walked. */
const ROUND_AND_ROUND = 1 / 3;
/** How often the park is asked what there is to look at near her, seconds, and how far out, metres. */
const NOTICE_SECONDS = 1.5;
const NOTICE_REACH = 16;
/** Further back along her line than this from its place, a pet runs along the line, not straight at it, metres; and how far on along it. */
const RUN_ALONG = 3.5;
const RUN_ALONG_AIM = 3;
/** Further than this from the furthest it has come along the line, it has been moved: it starts again from the nearest of it, metres. */
const KEEP_REACHED = 2;
/** How far off the ground she walked it may cut a bend, metres, and when something is in its way there; and the most bends it is told of at once. */
const OFF_HER_LINE = 0.12;
const HUGGING = 0.02;
const BENDS_MOST = 24;
/** The longest a route may stop short of its spot in her line and be walked straight, and how much further along it tries otherwise, metres. */
const LAST_LEG = 1.5;
const SKIP_ON = 2.5;

/** How wide a member's solid body is: as wide as it is drawn, and never under {@link MEMBER_RADIUS}. The one owner. */
const solidRadius = (member: ParadeMember): number => Math.max(member.bodyRadius, MEMBER_RADIUS);

export class Parade implements GameSystem, PetParadeLink, PetSlideLink, SlidingLine {
  readonly name = 'parade';

  /** Add this to the scene once. Members live in world space inside it. */
  readonly group = new Group();

  /**
   * **Where each of the line stands**, for anything that must keep clear of
   * them: the train stops for a pet on the line as it does for her
   * (`ParkTrain.keepClearOf`). Only those out in the world, not in the
   * backpack or poofing away.
   */
  *standing(): Iterable<Readonly<Vector3>> {
    // A companion riding with her — in its seat, or down the chute — is
    // aboard, not standing anywhere; the rest of her line is in her backpack.
    for (const member of this.members) {
      if (member.root.visible && !member.waiting && !member.onSeat && !member.onSlide) yield member.root.position;
    }
  }

  /**
   * **Ground her line must never form up on** when it comes back out of her
   * backpack — the railway, by the train's own answer (`ParkTrain.onTheLine`),
   * given by `World.attachParade`: a companion put down on the line would be a
   * body the train waits for. Asked of every point {@link formUpBehind} tries.
   */
  keepOff(test: (x: number, y: number, z: number, radius: number) => boolean): void {
    this.offLimits = test;
  }

  /**
   * **Where she is about to walk, when it is a route** — `Game` hands over her
   * tap-walk's own (`TapNavigator.wayAhead`): `x, z` pairs from her feet, out
   * to `reach` metres, into `out`, returning how many. Her line keeps out of
   * it ({@link ParadeMember.giveWay}); with none, or no route, it keeps out of
   * the walk she is asked for ({@link Player.walkAsked}), straight on.
   */
  watchWayAhead(way: (out: number[], reach: number) => number): void {
    this.routeAhead = way;
  }

  /**
   * **Spots she must always be able to stand on** — `(x, z)` for a body of
   * `radius` too near one: a doorway, a ride's stand spot, a seat she is
   * invited to sit in. `Game` hands over the interact zones' own stand spots.
   * A companion never gets out of her way onto one, nor potters to one.
   */
  keepStandSpotsClear(test: (x: number, z: number, radius: number) => boolean): void {
    this.standSpots = test;
  }

  /**
   * **A scene's own floor**: while one is set, none of her pets is on it, nor
   * strolls across it, and none stands in line. Those on it walk off the
   * nearest way, in a second or two; {@link stageClear} says when. `points`
   * are `x, z` pairs along a strip `radius` metres wide either side — the
   * camera, her, and whoever she is with. `null` when the scene is over.
   */
  keepOffStage(stage: { readonly points: readonly number[]; readonly radius: number } | null): void {
    this.stage = stage;
  }

  /** Nobody of hers is on the scene's floor ({@link keepOffStage}). */
  get stageClear(): boolean {
    return this.members.every((m) => m.waiting || !m.placed || !this.onStage(m.root.position.x, m.root.position.z, m.bodyRadius));
  }

  /** The bushes some of her pets play in ({@link BushPlay}), told once by `World`. */
  playInBushes(bushes: BushesNear): void {
    this.bushPlay = new BushPlay(bushes);
  }
  bushPlay: BushPlay | null = null;

  private stage: { readonly points: readonly number[]; readonly radius: number } | null = null;
  private readonly onStage = (x: number, z: number, radius: number): boolean => {
    if (!this.stage) return false;
    const { points, radius: wide } = this.stage;
    for (let i = 0; i + 1 < points.length; i += 2) {
      const next = i + 3 < points.length ? i + 2 : i;
      if (segmentDistance(x, z, points[i]!, points[i + 1]!, points[next]!, points[next + 1]!) < wide + radius) return true;
    }
    return false;
  };
  /** Nor does one making way for somebody step onto it. */
  private readonly offStageToo = (x: number, y: number, z: number, radius: number): boolean => this.onStage(x, z, radius) || (this.offLimits?.(x, y, z, radius) ?? false);
  /** Where none of them may stop: her own stand spots, and a scene's floor. */
  private readonly notHere = (x: number, z: number, radius: number): boolean => this.onStage(x, z, radius + OFF_STAGE_BY) || (this.standSpots?.(x, z, radius) ?? false);

  /**
   * **What there is to look at near her** — `Game` hands over the park's own
   * answer (`interests.ts`'s `parkInterests`): everything within `reach`
   * metres of `(x, z)`, into `out`. Asked every second or two.
   */
  lookOutFor(notice: (x: number, z: number, reach: number, out: Interest[]) => void): void {
    this.notice = notice;
  }

  /**
   * **The front of her line** — the catalogue id of the companion who rides
   * with her when she boards something, and the uid it walks under: the one
   * walking right behind her (newest first — see {@link sync}). `null` with
   * nobody out. A ride that draws her companion itself (the ferris gondola,
   * `CompanionRide`'s `'drawn by the ride'`) asks this as it builds its car,
   * so the animal in its chair is the one that was at her heels.
   */
  frontOfLine(): { readonly uid: string; readonly itemId: string } | null {
    const front = this.members[0];
    return front ? { uid: front.uid, itemId: front.itemId } : null;
  }

  /**
   * **How far back along her trail this companion walks**, metres — its place
   * in her line ({@link spaceOut}), `null` when it is not in the line. A check
   * asking whether a companion is following her asks this rather than a
   * fixed reach, because the line is as long as she has companions out:
   * seven of them stretch ten metres behind her.
   */
  followDistance(uid: string): number | null {
    return this.members.find((member) => member.uid === uid)?.offset ?? null;
  }

  /**
   * Who of her line is out right now, and riding with her if anyone is — the
   * question `check:exits` asks of every ride she boards, answered by the one
   * system that owns those bodies. `unseen`: riding with her, but not drawn
   * or shrinking away into her backpack.
   */
  lineNow(): { readonly out: number; readonly seated: number; readonly sliding: number; readonly unseen: number; readonly aboard: string | null } {
    let seated = 0;
    let sliding = 0;
    let unseen = 0;
    for (const member of this.members) {
      if (member.onSeat) seated += 1;
      if (member.onSlide) sliding += 1;
      // Not drawn, or on its way out of sight: shrinking into her backpack.
      if ((member.onSeat || member.onSlide) && (!member.drawn || member.waiting)) unseen += 1;
    }
    return { out: this.members.length, seated, sliding, unseen, aboard: this.aboard?.holder.holding ?? null };
  }

  private readonly player: Player;
  /** Whatever holds the physics world she walks in (`World`, or a harness's collision world). */
  private readonly world: { readonly physics: Physics };
  private readonly camera: IsoCamera;
  /** Whose line this is: her store. Player one's unless another child's is handed in. */
  private readonly store: CharacterStore;
  private readonly peek: BackpackPeek;

  private readonly trail = new PlayerTrail();
  private readonly members: ParadeMember[] = [];
  /** Members poofing out of existence. They hold still and shrink. */
  private readonly leaving: ParadeMember[] = [];

  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();

  private readonly unsubscribe: () => void;
  private disposed = false;

  /** Lazy bodies {@link sync} is waiting on, each re-syncing once when it lands. */
  private readonly awaitedBodies = new Set<LazyPart<unknown>>();
  /** The last failure reported per body, so a retry window's repeats say it once. */
  private readonly reportedFailures = new Map<LazyPart<unknown>, unknown>();

  /**
   * The map a bedtime walk is routed on — issue #602, and see `bedRoute.ts`.
   *
   * Handed over by `Game` after the collision world is finished, the same way
   * the hotel and the great hall are introduced to this class, because the
   * parade is constructed before there is a lattice to give it. `null` until
   * then, and on any harness that never builds one: a pet with no router walks
   * to its bed exactly as it did before, in a straight line.
   */
  private navGrid: NavGrid | null = null;
  /**
   * One route per companion, by uid — for a walk to a bed, and for the walk
   * back onto the line afterwards. Entries are made the first time a companion
   * needs one and dropped when it leaves the line, so an ordinary walk round
   * the park never plans anything.
   */
  private readonly routes = new Map<string, PetRoute>();
  /**
   * **How often a companion moved without routing** — the count issue #605
   * asks for out loud, because a fallback that fires routinely would hide this
   * bug again exactly as the straight line did.
   *
   * Four counts, and only the last one is a fallback:
   *
   * - **`onLine`** — the body is on the ground the player covered, so the
   *   trail *is* its route. The ordinary case, and not a fallback at all.
   * - **`routed`** — walking a waypoint of a plan of its own.
   * - **`lastLeg`** — a plan ran out of waypoints short of its goal and the
   *   ordinary seek is finishing the job. By design (see `petRoute.ts`): a
   *   lattice is fattened by the walker's width, so a run-up spot wedged
   *   between two pet beds is honestly unstandable to it. It has routed.
   * - **`noRoute`** — off the line, wanted a route, and got nothing: no
   *   router, or a lattice that does not cover where it
   *   is standing. **This is the one that hides the bug**, and it should be
   *   zero.
   */
  private readonly routing = { onLine: 0, routed: 0, lastLeg: 0, noRoute: 0, worstLastLeg: 0, steppedBack: 0 };

  private wasAirborne = false;
  private rotateTimer = 0;
  private rotation = 0;
  private overflow = 0;
  /**
   * Signature of the last sync, so a store notification is usually free;
   * `null` forces the next one. (Not `''`: a line with nobody in it signs as
   * `''`, so resetting to it could never send the last of them into her
   * backpack when she boards something.)
   */
  private signature: string | null = '';
  /**
   * Scratch handed to the ride and straight on to one member, so a descent with
   * eight companions in it allocates nothing per frame. Never held by anybody:
   * {@link ParadeMember.rideSlide} copies the numbers out of it.
   */
  private readonly slideSeat: SlideSeat = {
    x: 0,
    y: 0,
    z: 0,
    facing: 0,
    turn: new Quaternion(),
    recline: 0,
  };
  /**
   * **What she is riding**, how her companion rides with it, and which of her
   * line that is — `null` on her own feet. `stays` for a holder that is not a
   * ride (`CompanionRide`'s `'not a ride'`): her line stays out. See
   * {@link rideChanged}.
   */
  private aboard: {
    readonly holder: RideHolder;
    readonly ride: CompanionRide | null;
    readonly companion: string | null;
    readonly stays: boolean;
  } | null = null;
  /** The seat beside her, written by the ride every frame — scratch, like {@link slideSeat}. */
  private readonly companionSeat: CompanionSeat = { x: 0, y: 0, z: 0, facing: 0, turn: new Quaternion() };
  /** Ground her line must not form up on — see {@link keepOff}. */
  private offLimits: ((x: number, y: number, z: number, radius: number) => boolean) | null = null;
  /** Her tap route ahead, from `Game` ({@link watchWayAhead}). */
  private routeAhead: ((out: number[], reach: number) => number) | null = null;
  /** Spots she must be able to stand on ({@link keepStandSpotsClear}). */
  private standSpots: ((x: number, z: number, radius: number) => boolean) | null = null;
  /** Where she is about to walk, this frame ({@link readHerWay}). */
  private readonly herWay = new HerWay();
  private readonly routeScratch: number[] = [];
  /** How long she has stood still on her own feet, seconds: her pets go about their own business once she has. */
  private stillFor = 0;
  /** Where she last stood, how much ground she has covered since, and how far that is as a walk, metres ({@link readHerWay}). */
  private readonly setOffFrom = new Vector3();
  private readonly herLast = new Vector3();
  private covered = 0;
  /** The way she faced when she last turned, radians, and how long ago that was, seconds. */
  private facedLast = 0;
  private turnedFor = 0;
  private walked = 0;
  /** What there is to look at near her ({@link lookOutFor}), the others and her last: refilled every {@link NOTICE_SECONDS}. */
  private notice: ((x: number, z: number, reach: number, out: Interest[]) => void) | null = null;
  private readonly nearby: Interest[] = [];
  private noticeIn = 0;
  private readonly her: Interest;
  /** Each pet as something for the others to look at, by uid. */
  private readonly asInterest = new Map<string, Interest>();
  /** Everybody out, in the order the line stands ({@link closeUp}). */
  private readonly lining: ParadeMember[] = [];
  /** Whose turn it is to look for somewhere to go: one a frame. */
  private turn = 0;
  private readonly around: Surroundings;
  /**
   * **Another of her line is going to `(x, z)`** — its target, wherever it is
   * aiming this frame (its place, a spot out of her way, a spot it potters
   * to) — so two companions never pick the same spot.
   */
  private readonly taken: Taken = (self, x, z, radius) => {
    for (const other of this.members) {
      if (other === self || !other.placed || other.waiting || other.onSlide || other.onSeat) continue;
      if (Math.hypot(other.target.x - x, other.target.z - z) < radius + solidRadius(other) + 0.1) return true;
    }
    return false;
  };

  constructor(player: Player, world: { readonly physics: Physics }, camera: IsoCamera, store: CharacterStore = gameStore) {
    this.player = player;
    this.world = world;
    this.camera = camera;
    this.store = store;
    this.group.name = 'parade';
    this.her = { id: 'her', kind: 'her', at: player.position, radius: PLAYER_RADIUS };
    this.around = { herself: this.her, her: player.position, way: this.herWay, stillFor: 0, walked: 0, nearby: this.nearby, keepOff: null, keepClear: null, onStage: null, journeying: false, fallenIn: 0, turn: false };

    // The anchor is a closure, not a captured `Group` — see `WornHat.ts`'s
    // doc comment on the same pattern. It reads `player.model.backpackAnchor`
    // fresh every time a peek actually begins, so her wardrobe
    // rebuilding `player.model` in place (`rebindPlayerModel`, below) never
    // leaves it reaching into a disposed bag.
    this.peek = new BackpackPeek(() => player.model.backpackAnchor);

    this.trail.reset(player.position.x, player.position.y, player.position.z);
    this.unsubscribe = store.subscribe((state) => this.sync(state));
    // **Every ride she boards, the moment she boards it** — `Player.beginRide`
    // and `endRide` tell this, the one choke point every ride goes through.
    // And one she is on already: the cat bus has her before `Game` builds
    // this parade.
    player.watchRides((holder) => this.rideChanged(holder));
    if (player.rideHolder) this.rideChanged(player.rideHolder);
  }

  /**
   * **She has boarded something, or been given back** — Jim, 19 Oct 2026:
   * *"all the pets except one jump into her backpack on getting on any ride,
   * then one rides on the seat alongside the player"*. See `CompanionRide`,
   * whose four answers this acts on. The one who rides with her is the front
   * of her line ({@link frontOfLine}); the rest go into her backpack exactly
   * as a toy on her shelf does — {@link sync} leaves them out of the line, so they
   * poof away and peek out of her bag ({@link BackpackPeek}) — and nothing is
   * written to her save: a ride is not a choice to put a pet away.
   */
  private rideChanged(holder: RideHolder | null): void {
    const was = this.aboard;
    if (was && was.holder === holder) return;
    // Handed straight on to a ride that carries every one of them (out of the
    // hot air balloon under parachutes): nobody is put down in between — her
    // companion goes from its seat in the basket to its own chute, and the
    // rest come out of her backpack to theirs.
    if (was && holder?.companion === 'every one carried by the ride') this.aboard = null;
    else if (was) this.disembark();
    if (holder) this.embark(holder);
  }

  private embark(holder: RideHolder): void {
    const ride = holder.companion;
    if (ride === 'every one carried by the ride') {
      // Her whole line out, each in the seat the ride gives it every frame
      // ({@link carryUnderChutes}).
      this.aboard = { holder, ride, companion: null, stays: true };
      this.signature = null;
      this.sync(this.store.get());
      return;
    }
    if (ride === 'not a ride' || ride === 'each after her, by the ride') {
      // Nothing carries her anywhere, and the place looks after her line; or it is the ride that does.
      this.aboard = { holder, ride, companion: null, stays: true };
      return;
    }
    // Riding beside her, or down the chute behind her: the front of her line.
    // In her backpack with the rest: with no room beside her, or when the ride
    // draws its own.
    const rides = ride !== null && ride !== 'drawn by the ride' && ride !== 'in her backpack';
    this.aboard = { holder, ride, companion: rides ? (this.members[0]?.uid ?? null) : null, stays: false };
    this.signature = null;
    this.sync(this.store.get());
  }

  /**
   * She has been put down — through the put-down rule, so she stands
   * somewhere clear and open. Her companion comes out of its seat and her line
   * comes back out of her backpack, formed up behind her where there is room
   * ({@link formUpBehind}): never across a solid, a drop or the railway.
   */
  private disembark(): void {
    const was = this.aboard;
    this.aboard = null;
    if (was?.ride === 'every one carried by the ride') {
      this.landEveryone();
      return;
    }
    if (was?.ride === 'each after her, by the ride') this.formUpBehind();
    if (!was || was.stays) return;
    const rode = this.members.find((member) => member.onSeat) ?? null;
    // Her companion hops down from where it sat to its place in the line, before
    // the rest come out of her backpack: it is first in the line, and one of
    // them stood on its place sent it to the nearest other — up on the edge of
    // the balloon's basket (#1046).
    if (rode) this.stepOffSeat(rode);
    else this.formUpBehind();
    this.signature = null;
    this.sync(this.store.get());
  }

  /**
   * **Every one of her line under its own parachute, this frame** — jumping out
   * of the hot air balloon (`world/balloon/ParachuteJump.ts`, Jim 21 Dec 2026:
   * *"Pets get them too (smaller ones)"*). Called every frame of the descent
   * with the seat each one floats in by its place in her line. The slide's way
   * exactly ({@link ridePetsDownSlide}): the ride offers seats, the parade puts
   * the animals in them. The ride draws the chutes, each hung from the pack its
   * wearer has on ({@link chuteWearer}).
   */
  carryUnderChutes(seatFor: (slot: number, seat: CompanionSeat) => void): number {
    for (let slot = 0; slot < this.members.length; slot += 1) {
      const member = this.members[slot]!;
      seatFor(slot, this.chuteSeat);
      member.rideSeat(this.chuteSeat);
    }
    return this.members.length;
  }

  /**
   * **Down, round her** — the parachutes' landing: each of her line where it
   * came down, its body put on the ground it fits on
   * there (`ParadeMember.placeAt`), and her line formed up behind her where
   * there is room ({@link formUpBehind}), so they walk on with her.
   */
  private landEveryone(): void {
    for (const member of this.members) {
      if (!member.onSeat) continue;
      member.leaveSeat();
      const at = member.root.position;
      member.placeAt(at.x, at.y, at.z, this.player.group.rotation.y);
    }
    this.formUpBehind();
    this.signature = null;
    this.sync(this.store.get());
    this.rippleHop();
  }

  /** The `slot`-th of her line, to hang under a parachute of its own. */
  chuteWearer(slot: number): ParadeMember | null {
    return this.members[slot] ?? null;
  }

  /** The seat {@link carryUnderChutes} fills for each of her line in turn. */
  private readonly chuteSeat: CompanionSeat = { x: 0, y: 0, z: 0, facing: 0, turn: new Quaternion() };

  /**
   * **Her companion steps down off its seat while she is still aboard** — the
   * ride has no seat for it this frame (the cat bus once she is down on the
   * pavement, walking in through the gate): it hops down to its place in her
   * line, formed up behind her where there is room ({@link formUpBehind}), as
   * it does when she gets off. Left to walk back to her line from its seat,
   * its place was aimed at from inside the ride's body and pushed out of it —
   * 15 m off and 4.5 m up over the cat bus's roof (QA on PR #742).
   */
  private stepOffSeat(companion: ParadeMember): void {
    companion.leaveSeat();
    this.formUpBehind();
    this.aimAtLine(companion);
    companion.placeAt(companion.target.x, companion.target.y, companion.target.z, this.player.group.rotation.y);
    companion.hop(0);
  }

  /**
   * **Where her line forms up again when she gets off**, laid as a trail of
   * her own steps: the longest clear run out from where she stands — behind
   * her first, then round to her sides and ahead — that stays on the floor
   * (never more than a step at once), off every solid her companions are as tall as and wide
   * as, out of every closure (the railway's corridor) and inside the space's
   * bounds. Her line samples it exactly as it samples her walking, so each
   * companion comes back out of her backpack on clear ground behind her
   * rather than inside her, and none on the line.
   */
  private formUpBehind(): void {
    const at = this.player.position;
    const facing = this.player.facing;
    // Her floor, not her height: a ride may hand her back moving, a little
    // over the surface she is about to land on (the slide's drop into the
    // balls), and the line forms on that surface.
    const floor = this.groundAt(at.x, at.z, at.y);
    // A place in the line fits the widest of them, as their bodies are.
    const radius = this.members.reduce((widest, member) => Math.max(widest, solidRadius(member)), MEMBER_RADIUS);
    const body: BodyShape = { radius, height: Math.max(FORM_UP_HEIGHT, 2 * radius) };
    let best: { readonly x: number; readonly y: number; readonly z: number }[] = [];
    for (const turn of FORM_UP_BEARINGS) {
      const ux = -Math.sin(facing + turn);
      const uz = -Math.cos(facing + turn);
      const run: typeof best = [];
      for (let d = FORM_UP_STEP; d <= FORM_UP_REACH + 1e-9; d += FORM_UP_STEP) {
        const x = at.x + ux * d;
        const z = at.z + uz * d;
        // A companion's body stands here — on a floor within a step of the last
        // (not of hers: 7 m down a hill is a metre lower), clear of every solid
        // (people aside: they move) — or the run ends.
        const spot = this.world.physics.restsAt(body, x, run.at(-1)?.y ?? floor, z, BUILDING_STEP_UP, DEFAULT_RULES.maxClimbDeg, { people: false });
        if (!spot) break;
        if (this.offLimits?.(x, spot.y, z, radius)) break;
        run.push({ x, y: this.groundAt(x, z, spot.y), z });
      }
      if (run.length > best.length) best = run;
      if (best.length >= Math.floor(FORM_UP_REACH / FORM_UP_STEP + 1e-9)) break;
    }
    const end = best.at(-1) ?? { x: at.x, y: this.groundAt(at.x, at.z, floor), z: at.z };
    this.trail.reset(end.x, end.y, end.z);
    for (let i = best.length - 2; i >= 0; i -= 1) this.trail.push(best[i]!.x, best[i]!.y, best[i]!.z);
    this.trail.push(at.x, floor, at.z);
  }

  /** How many owned things are waiting their turn behind the visible eight. */
  get waitingCount(): number {
    return this.overflow;
  }

  /**
   * **Send one pet to its own bed** — the hotel suite's nap, by way of
   * `Hotel.sendPetsToBed`, is the only caller.
   *
   * The member itself does the rest ({@link ParadeMember.goToBed}): it walks
   * to the bed's run-up spot on the ordinary follow spring — {@link update}
   * points its `target` there instead of at a trail sample, which is the only
   * thing this class changes — and then climbs in and lies down under its own
   * steam.
   *
   * **There is one body.** The pet a child has been watching walk behind her
   * is the pet that walks to the bed, climbs in and sleeps in it; the hotel
   * builds no stand-in, nothing is hidden, nothing is handed over, and no
   * second system has an opinion about where that animal is or whether it is
   * drawn. That is the whole fix for Jim's 23 Aug 2026 report — the pet
   * *"phases in and out of existence on alternating frames, no smooth
   * animation and then morphs into a totally different pet, who then clips out
   * of the bed"*: every one of those is what two bodies for one animal looks
   * like from the sofa.
   *
   * Returns `false`, and starts nothing, when this uid is not a live member of
   * the line right now — on her shelf, carried in her hands, or a bed built before
   * she owned a matching companion at all. That bed simply stays empty
   * furniture, which is what it already is between naps.
   *
   * **Any member of the line, not only a `kind: 'pet'` one.** Jim, 24 Aug
   * 2026: *"if they follow the character they get a bed."* Membership of this
   * array already *is* that question — nothing reaches it that `isOut` did not
   * pass — so a second `kind === 'pet'` test here could only ever be a
   * narrower, disagreeing copy of it, and was: it silently refused every
   * fresh save's own starter companion, RiPika, who is catalogued `'toy'`.
   */
  sendPetToBed(uid: string, bed: PetBedSpot): boolean {
    const member = this.members.find((candidate) => candidate.uid === uid);
    if (!member) return false;
    member.goToBed(bed);
    return true;
  }

  /**
   * **The map a companion's walk is routed on** — issues #602 and #605. `Game`
   * is the one caller, in the same breath as it introduces this class to the
   * hotel and to the great hall, and for the same reason: the parade is built
   * before there is a lattice to give it.
   *
   * **The player's own grid, the very same instance**, not one of a companion's
   * own. A pet-sized grid was written for #602 and deleted with measurements
   * in `petRoute.ts` — the walker makes no difference to what a lattice costs,
   * and a second one charges the first nap another second of blocked main
   * thread. Sharing it is also the literal reading of "one owner": a companion
   * walks on exactly the map she walks on.
   *
   * Interleaving is safe because it is sequential. `findRoute` leaves
   * `lastRouteReachedGoal` and `lastRouteEndY` behind it, and both readers —
   * `TapNavigator.planRoute` and this class — read them in the statement after
   * their own call, never across somebody else's. In the game neither calls it
   * at all: both ask `routes` (step 1b of the 120 fps plan), which answers each
   * request on a search scratch of its own.
   *
   * `routes` is `Game`'s route scheduler: a companion's routes are then asked
   * of it and answered a slice a frame, behind her own taps
   * (`routeScheduler.ts`). Without one they are planned there and then, as
   * before.
   */
  setNavGrid(navGrid: NavGrid, routes: RouteScheduler | null = null): void {
    this.navGrid = navGrid;
    this.routeScheduler = routes;
  }

  /** See {@link setNavGrid}. */
  private routeScheduler: RouteScheduler | null = null;

  /**
   * **How the companions have been getting about**, for `check:hotel` to print.
   *
   * Issue #605 asks for the fallback to be counted and said out loud, because
   * a straight line that fires routinely is how this bug hides. `noRoute`
   * being anything but zero means companions are moving with no router behind
   * them somewhere, which is the defect itself; the other three are all
   * routed walks of one kind or another. `steppedBack` is neither: a short
   * walk straight back to her line, proven clear by a sweep of its own body
   * before each frame of it (`ParadeMember.stepsBackTo`).
   */
  get routingStats(): {
    readonly onLine: number;
    readonly routed: number;
    readonly lastLeg: number;
    readonly noRoute: number;
    readonly worstLastLeg: number;
    readonly steppedBack: number;
    readonly plans: number;
  } {
    let plans = 0;
    for (const route of this.routes.values()) plans += route.plans;
    return { ...this.routing, plans };
  }

  /**
   * **Send the companions off to the pets' table** — issue #449, and the great
   * hall's banquet is the one caller.
   *
   * Jim: *"There should also be a small pets table for the pets to eat at, and
   * they go there when the player sits."* She sits down; her cat leaves her
   * side, trots over to a little table of its own and puts its nose in a bowl.
   *
   * **The hall offers places; this hands them out.** It does not ask the hall
   * who her companions are, and the hall does not ask it — the line *is* the
   * answer to "what walks behind her", and it is already here. That is the
   * difference between this and the hotel's breakfast pet, which builds a
   * `createPet` of its own beside her chair: a second body for an animal she
   * already owns, of a species picked separately from the one in the line.
   * Here the pet a child has been watching walk behind her is the pet that
   * walks to the table and eats at it.
   *
   * Places are handed out in line order, nearest her first, and a companion
   * past the last place simply stays in the line — it will be standing beside
   * her at the bench, which is a perfectly good thing for it to be doing and
   * is better than two animals in one chair.
   *
   * Returns how many actually went, which is what a check measures.
   */
  sendPetsToTable(places: readonly PetTablePlace[]): number {
    let sent = 0;
    for (const member of this.members) {
      const place = places[sent];
      if (!place) break;
      member.goToTable(place);
      sent += 1;
    }
    return sent;
  }

  /**
   * **The pets walking behind her right now**, in line order — who the pets'
   * wardrobe may send for. Only a pet (`kind: 'pet'`), and only one actually
   * in the line: not in her backpack for want of room, on a ride, on its way
   * to bed or already off on an errand.
   */
  petsInLine(): readonly { readonly uid: string; readonly itemId: string; readonly x: number; readonly z: number }[] {
    const pets: { uid: string; itemId: string; x: number; z: number }[] = [];
    for (const member of this.members) {
      if (member.kind !== 'pet' || !member.placed || member.waiting) continue;
      if (member.onSlide || member.onSeat || member.bedSpot || member.tablePlace) continue;
      pets.push({ uid: member.uid, itemId: member.itemId, x: member.root.position.x, z: member.root.position.z });
    }
    return pets;
  }

  /**
   * **Sends one pet off to a place of its own** — the pets' wardrobe, by way
   * of the hotel. The banquet's own errand ({@link sendPetsToTable}) for one
   * animal: the same spring, the same arrival, a `routed` place walked on the
   * lattice. `false`, and nothing started, for a uid not in the line.
   */
  sendPetToPlace(uid: string, place: PetTablePlace): boolean {
    const member = this.members.find((candidate) => candidate.uid === uid);
    if (!member) return false;
    member.replan = false;
    member.goToTable(place);
    return member.tablePlace === place;
  }

  /** Has the pet with this uid got to the place it was sent to, and stopped there? */
  petAtPlace(uid: string): boolean {
    return this.members.find((candidate) => candidate.uid === uid)?.eatingAtTable ?? false;
  }

  /** Back into the line, from wherever it had got to; a no-op for one never sent. */
  callPetBack(uid: string): void {
    this.members.find((candidate) => candidate.uid === uid)?.leaveTable();
  }

  /** What the pet with this uid has on right now (`ParadeMember.wearing`), `''` for nothing. */
  petWearing(uid: string): string {
    return this.members.find((candidate) => candidate.uid === uid)?.wearing ?? '';
  }

  /**
   * How far each of her line reaches out from its middle, in line order — the
   * radius of its solid body. Places laid out from these (the telly's row)
   * leave every pet room to sit without standing on its neighbour.
   */
  petBodyRadii(): number[] {
    return this.members.map(solidRadius);
  }

  /**
   * She has got up from the table: everybody back into the line, from wherever
   * they had got to. A no-op for a member that never went, so the hall may
   * call it whenever she stands up without tracking who it sent.
   */
  callPetsBackFromTable(): void {
    for (const member of this.members) member.leaveTable();
  }

  /**
   * **Her pets at their places react to the telly** (Jim, 20 Dec 2026: *"jump
   * excitedly on punchlines etc"*) — `'big'` a hop, `'small'` a happy face.
   * Only the ones sent to a place (`sendPetsToTable`) react; the hops are
   * staggered down the row, with a little jitter, so it is never one
   * synchronised bounce, and no higher than `hopHeight`. Returns how many
   * reacted.
   */
  cheerPetsAtPlaces(kind: 'big' | 'small', hopHeight: number): number {
    let cheered = 0;
    for (const member of this.members) {
      if (!member.tablePlace) continue;
      if (kind === 'big') member.hop(cheered * CHEER_STAGGER + Math.random() * CHEER_JITTER, hopHeight);
      else member.rejoice();
      cheered += 1;
    }
    return cheered;
  }

  /**
   * **Everybody down the slide behind her** — issue #468, and the ginormous
   * slide is the one caller, every frame of the descent.
   *
   * Jim: *"When going down the slide, the pet should slide down behind the
   * player."*
   *
   * The same one-way seam as the banquet's `sendPetsToTable` and, like it,
   * built on the line itself: the order companions walk in *is* the order they
   * come down the chute in, so nothing here decides who goes where, and there
   * is no second list of who her companions are to disagree with the one behind
   * her. The ride answers where each seat is (`slide/petRiders.ts`); this puts
   * the animals in them and never gives the ride a body to hold.
   *
   * Returns how many are aboard, which is what a check measures.
   */
  ridePetsDownSlide(seatFor: SlideSeatFor): number {
    for (let slot = 0; slot < this.members.length; slot += 1) {
      seatFor(slot, this.slideSeat);
      this.members[slot]?.rideSlide(this.slideSeat);
    }
    return this.members.length;
  }

  /**
   * The bottom of the slide: everybody back into the line, from wherever on the
   * chute they had got to. A no-op for a member that never boarded, so the ride
   * may call it whenever a descent ends without tracking who went.
   */
  callPetsOffSlide(): void {
    for (const member of this.members) member.leaveSlide();
  }

  /** Those of her line the log flume's fall may take after her: not those asleep, at the table or in the air. */
  freeToSlide(): readonly ParadeMember[] {
    return this.members.filter((member) => member.about || (member.waiting && !member.onSlide));
  }

  /**
   * **Up out of the pool, one that has come down the log flume's fall**: a hop
   * into its place in her line, or, if that is too far for one or she is
   * riding, onto the nearest of the `dry` spots, to run to her from. With her
   * somewhere else altogether it is put in her line there, as after a
   * teleport.
   */
  hopHome(pet: SlidingPet, dry: readonly Vector3[]): void {
    const member = this.members.find((candidate) => candidate === pet);
    if (!member) return;
    member.leaveSlide();
    const from = member.root.position;
    this.routes.get(member.uid)?.clear();
    this.aimAtLine(member);
    if (this.player.position.distanceTo(from) > HOP_HOME_FURTHEST) {
      this.putInLine(member);
      return;
    }
    const hopTo = (goal: Vector3): boolean => {
      const spot = member.walker?.putDownIfRoom(goal.x, goal.y, goal.z);
      if (!spot || this.offLimits?.(spot.x, spot.y, spot.z, solidRadius(member))) return false;
      const far = from.distanceTo(spot);
      member.jumpTo(spot, HOP_HOME_HIGH, 0.45 + far * 0.05);
      return true;
    };
    if (!this.player.riding && member.target.distanceTo(from) < HOP_HOME && hopTo(member.target)) return;
    const away = (spot: Vector3): number => spot.distanceTo(from) + 0.3 * spot.distanceTo(this.player.position);
    if (![...dry].sort((a, b) => away(a) - away(b)).some(hopTo)) this.putInLine(member);
  }

  /**
   * How many companions are actually on the chute — the question a check asks,
   * answered by the system that owns those bodies rather than by a second
   * count kept by the ride.
   */
  petsOnSlide(): number {
    return this.members.filter((member) => member.onSlide).length;
  }

  /**
   * **Where the nearest companion's body actually is, and how big** — measured
   * off the drawn animal, not derived from the seat it was put in (#518, #803).
   *
   * Same principle as {@link petsOnSlide} and {@link companionAt} directly
   * above: a question about these bodies, answered by the system that owns
   * them, from the scene graph after the frame that moved it. *Observing rather
   * than recomputing* is the distinction those two already draw, and it is the
   * whole of #518 — the camera was recomputing, off a seat, and was most of a
   * metre wrong about where the animal it was filming had got to.
   *
   * `updateWorldMatrix` first, and not for tidiness: the parade is moved this
   * same frame, and `Box3.setFromObject` reads world matrices. Without it this
   * measures where the animal was **last** frame — the identical fault, one
   * frame instead of one metre, and the one that made three of
   * `check:pet-slide`'s own numbers false until it was fixed.
   *
   * **The size comes from the member too** (#803): its own box, measured when
   * it was built, turned by the world matrix it is drawn with this frame — see
   * {@link ParadeMember.bodyHalfAxes}. A puff is not a mouse, and the camera
   * filming it has to know.
   */
  nearestRiderBody(out: RiderBody): boolean {
    const member = this.members[0];
    if (!member || !member.onSlide) return false;
    member.root.updateWorldMatrix(true, true);
    SLIDE_BODY_BOX.setFromObject(member.root);
    if (SLIDE_BODY_BOX.isEmpty()) return false;
    SLIDE_BODY_BOX.getCenter(out.centre);
    member.bodyHalfAxes(out.halfAxes);
    return true;
  }

  /**
   * The `slot`-th companion's own live body, nearest her first — what
   * `check:pet-slide` measures a descent with.
   *
   * By place in the line rather than by uid, unlike {@link petState}, because
   * the question that check asks is about **order**: is each one behind the one
   * in front of it, and is any pair on the same spot. `root` is the real node,
   * so the check takes its own world position off the scene graph after the
   * frame that moved it rather than being told where the pet ought to be — the
   * distinction that separates observing from recomputing, and the reason this
   * returns the body and not a copy of its coordinates.
   */
  companionAt(slot: number): {
    readonly uid: string;
    readonly displayName: string;
    readonly height: number;
    readonly onSlide: boolean;
    /** In her backpack till its place in her line has room: it stands nowhere. */
    readonly waiting: boolean;
    /** Off the ground, leaping over somebody in its way. */
    readonly leaping: boolean;
    readonly root: Object3D;
  } | null {
    const member = this.members[slot];
    if (!member) return null;
    return {
      uid: member.uid,
      displayName: member.displayName,
      height: member.height,
      onSlide: member.onSlide,
      waiting: member.waiting,
      leaping: member.leaping,
      root: member.root,
    };
  }

  /**
   * How many companions are actually standing at the pets' table with their
   * noses in a bowl — the question `check:castle` asks, answered by the one
   * system that owns those bodies rather than by a second clock in the hall.
   */
  petsEatingAtTable(): number {
    return this.members.filter((member) => member.eatingAtTable).length;
  }

  /**
   * The nap is over, or ended early: this pet stands back up wherever its
   * routine had got to and rejoins the line. A no-op for a uid that was never
   * sent to bed, so `Hotel.standPetsDown` can call it for every bed it owns
   * without tracking which ones it actually used.
   */
  wakePetFromBed(uid: string): void {
    for (const member of this.members) {
      if (member.uid === uid) member.getOutOfBed();
    }
    // The route it walked in on goes with the nap: the walk *back* to the line
    // plans afresh from wherever this animal has got to, rather than replaying
    // waypoints laid out for a body that was somewhere else entirely.
    this.routes.get(uid)?.clear();
  }

  /**
   * How far through its bedtime routine this pet is **in `bed`**, or `null`
   * when it is not going to bed at all or is in one of its own other beds —
   * the question `Hotel`'s "Z" glyphs and `check:hotel` both ask, without
   * either of them reaching into a member.
   *
   * Matched on the spot object the hotel handed over, not on coordinates:
   * one pet has a bed in each of the three bedrooms, and only the one it
   * actually walked to may claim it.
   */
  petBedPhase(uid: string, bed: PetBedSpot): BedPhase | null {
    const member = this.members.find((candidate) => candidate.uid === uid);
    return member?.bedSpot === bed ? (member?.bedPhase ?? null) : null;
  }

  /**
   * Her wardrobe, by way of `Game.applyClothes`: `player.model` has
   * just been rebuilt, so whoever `peek` had reached into the old
   * `backpackAnchor` for is gone with it. `peek` already reads the anchor
   * live (see the constructor's own doc comment) and already tolerates a
   * vanished handle (`BackpackPeek.clear`); it just needs telling, since it
   * cannot otherwise know the mesh it was tracking has already been disposed.
   */
  rebindPlayerModel(): void {
    this.peek.rebind();
  }

  /**
   * Drops a crumb where she stands now. Called once a frame from
   * {@link update}, and by `Game.tick` after each stride of a tapped dash
   * (`entities/tapDash.ts`) as well: a dash on a hitching phone covers more
   * than `trail.ts`'s `TELEPORT_GAP` in one frame, and a trail fed only once a frame
   * would call that a teleport — so the trail is fed at the stride, and stays
   * the ground she actually ran over, corners and all.
   *
   * The trail is the one owner of "was she moved, or did she walk?" — see
   * `PlayerTrail.push`. When she was moved, her companions were moved with
   * her, and leaving them behind in the space she left is what sent five
   * animals flying across the park and in through the hotel wall on every
   * `/hotel-suite` deep link. See {@link catchUpAfterTeleport}.
   */
  followStride(): void {
    const player = this.player;
    // The first crumb of a run is a start, not a teleport, as far as the trail
    // is concerned. For her line it is the same thing: she was put here, not
    // walked here, so there is nothing behind her yet for it to stand on.
    const starting = this.trail.empty;
    const moved = this.trail.push(player.position.x, player.position.y, player.position.z);
    if (moved || starting) this.catchUpAfterTeleport();
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    const player = this.player;

    this.followStride();

    // Copy the hop. Reading the player's own airborne edge rather than the jump
    // button means the trampoline and the slide's landing get a hop out of the
    // parade too, for free.
    const airborne = player.isAirborne;
    if (airborne && !this.wasAirborne && player.verticalSpeed > 0) this.rippleHop();
    this.wasAirborne = airborne;

    // Not while she rides: the window turning would swap her companion out of its seat.
    if (dt > 0 && this.overflow > 0 && !this.aboard) {
      this.rotateTimer += dt;
      if (this.rotateTimer >= ROTATE_SECONDS) {
        this.rotateTimer = 0;
        this.rotation += 1;
        this.signature = null;
        this.sync(this.store.get());
      }
    }

    // "When you use it your pet gets one too" — Eleri. Told every frame rather
    // than on the edge, because a toy that joins the line mid-flight has to get
    // one as well, and `setFlying` is a comparison when the answer is the same.
    const flying = player.isFlying;

    // Her companion, in the seat beside her that the ride answers this frame —
    // or walking with her for a frame the ride has no seat for.
    const ride = this.aboard?.ride;
    if (ride !== null && typeof ride === 'object') {
      const companion = this.members.find((member) => member.uid === this.aboard?.companion);
      if (companion) {
        delete this.companionSeat.mood;
        if (ride.beside(this.companionSeat)) companion.rideSeat(this.companionSeat);
        else if (companion.onSeat) this.stepOffSeat(companion);
      }
    }

    // **A dash keeps its followers with her** (#745's QA: at the old spring
    // they were 40-120 m behind when she stopped). Past a sprint the spring's
    // time shrinks with the square of her speed, so by full dash each follower
    // all but stands on its own place in the line — a point on the trail,
    // which is ground she has just run over, collided stride by stride
    // (`followStride`). It never leaves the line, so it never routes, cuts a
    // corner or meets anything she did not; and it is there when she stops.
    const pace = Math.hypot(player.velocity.x, player.velocity.z);
    const sprint = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
    const followPace = pace > sprint ? (sprint / pace) ** 2 : 1;
    if ((context.timeScale ?? 1) > 1) this.around.journeying = true;
    this.readHerWay(dt);
    this.lookAbout(dt);

    if (this.aboard) this.bushPlay?.stop();
    else if (dt > 0) this.bushPlay?.update(dt, this.members, this.around, this.taken);

    const her = this.player.position;
    for (const member of this.members) {
      member.setFlying(flying, player.packBurns);
      member.followPace = followPace;
      // A pet on its way to bed aims at its bed's own run-up spot instead of
      // at a trail sample. That is the *only* difference: the same spring,
      // the same easing, the same turn-to-face and the same walk cycle carry
      // it there, so there is no second way of moving a pet in this game.
      // A pet on its way to bed aims at the next waypoint of a `NavGrid` route
      // to its bed's own run-up spot (#602 — see `bedRoute.ts`; it used to aim
      // straight at the spot and walk through the bedroom wall on the way),
      // and one on its way to the pets' table (#449) at its own place there,
      // instead of at a trail sample. That is the *only* difference in either
      // case: the same spring, the same easing, the same turn-to-face and the
      // same walk cycle carry it there, so there is no second way of moving a
      // pet in this game.
      const bed = member.bedSpot;
      const place = member.tablePlace;
      member.followsLine = false;
      member.anyPace();
      // **A companion on the ginormous slide (#468) is aimed at nothing at
      // all.** The ride has already written its seat on the chute and the
      // member ignores {@link ParadeMember.target} while it is riding, so
      // aiming would only resolve a trail sample against the collision world
      // for a body that is thirty metres up in the air.
      if (member.onSlide || member.onSeat) {
        // nothing to aim
      } else if (bed) this.aimAtBed(member, bed, dt);
      else if (place) {
        // In her backpack it walks nowhere: it pops out at the place itself, never at a waypoint on the way.
        if (place.routed && !member.waiting) this.routeTo(member, member.target.set(place.x, place.y, place.z), dt);
        else member.target.set(place.x, place.y, place.z);
        // Held up on its way to the wardrobe by another of her pets, stood
        // still in a gap between the beds: over them, to it (29 Dec 2026,
        // RiPika stood there bare while everybody else had been).
        if (place.browse && member.replan) {
          member.replan = false;
          this.routes.get(member.uid)?.clear();
          const from = member.root.position;
          const spot = member.waiting || member.eatingAtTable ? null : member.walker?.putDownIfRoom(place.x, place.y, place.z, BROWSE_ARRIVE_RADIUS - 0.1);
          if (spot) member.jumpTo(spot, HOP_HOME_HIGH, 0.45 + from.distanceTo(spot) * 0.05);
        }
        // **In her backpack, sent to a place: out at its place.** A teleport
        // forms her line up behind her, and a pet with no room there waits in
        // her backpack to pop out where its place in the line is walked out —
        // which never happens while she sits. Seen on the hotel telly's deep
        // link (20 Dec 2026): her pet never came out to its row. So its place
        // is where it pops out, the moment there is room there.
        if (member.waiting) {
          this.routes.get(member.uid)?.clear();
          member.placeWalkedOut = true;
          member.popBehind.x = her.x;
          member.popBehind.z = her.z;
          member.popBehind.distance = 0;
        }
      }
      // In her backpack for want of room: where its place is, to pop out
      // onto — no walk to plan for a body that is not in the world.
      else if (member.waiting) {
        // Out again only where its place is: on the line she has walked, not
        // past its end (`catchUpAfterTeleport`).
        member.placeWalkedOut = !this.aimAtLine(member) || member.offset <= this.trail.length;
        member.popBehind.x = her.x;
        member.popBehind.z = her.z;
        member.popBehind.distance = this.lineOutAheadOf(member);
        // **And the walk it was on is forgotten.** It pops out at its place,
        // somewhere else entirely, and must plan from there: kept, the route
        // was replayed from its first unwalked waypoint — back where it was
        // stuck. check:tap-dash, 13 Dec 2026, seed 5's 191.5 m dash with her
        // pets: a kitten wedged at the foot of a railway bridge hopped into
        // her backpack, popped out 1.1 m from her, then ran 29 m back to the
        // bridge's foot after its old waypoint, and was 37.4 m behind her
        // when she arrived.
        this.routes.get(member.uid)?.clear();
      }
      else {
        // Falling in behind her, or off about its own business near her
        // (`petWander.ts`) — and out of where she is about to go either way.
        this.around.turn = member.slot === this.turn;
        if (member.wander.follows(dt, member.root.position, this.around) || member.wander.coming) {
          if (member.replan) this.routes.get(member.uid)?.clear();
          member.replan = false;
          this.bushPlay?.drop(member);
          member.catchUp(pace);
          member.followsLine = this.aimAt(member, dt) && member.offset <= this.trail.length;
        } else {
          this.routes.get(member.uid)?.clear();
          if (this.bushPlay?.has(member)) this.bushPlay.step(dt, member, this.around, this.members, this.taken);
          if (!this.bushPlay?.has(member)) member.stroll(dt, this.around, this.taken);
        }
        // A scene's floor has her on it: they are off that already.
        if (this.stage) member.stopYielding();
        else if (!this.bushPlay?.hiding(member)) member.giveWay(dt, this.herWay, this.offLimits, this.notHere, this.taken);
      }
      // Out of anybody's way first: where it stands aside is where it aims.
      // Going to its bed or its bowl, that is where it is going; otherwise its
      // place in her line, wherever a route back to it has its target.
      member.stepAside(dt, this.stage ? this.offStageToo : this.offLimits, bed || place ? member.target : member.linePlace);
      member.onStage = this.around.onStage;
      member.update(dt, elapsed);
    }

    for (let index = this.leaving.length - 1; index >= 0; index -= 1) {
      const member = this.leaving[index]!;
      member.update(dt, elapsed);
      if (!member.gone) continue;
      member.dispose();
      this.leaving.splice(index, 1);
    }

    this.peek.update(dt, elapsed);
  }

  /**
   * How far from her, in plan, the furthest of those **ahead of `member` in
   * her line** stands: waiting in her backpack, it pops out no nearer her than
   * that ({@link ParadeMember.popBehind}). Only those ahead, by slot. The one
   * behind it is always further from her than its own place, so counting that
   * one too kept it in the backpack for as long as she stood still.
   */
  private lineOutAheadOf(member: ParadeMember): number {
    const her = this.player.position;
    let out = 0;
    for (const other of this.members) {
      if (other.slot >= member.slot || other.waiting || !other.placed || other.onSlide || other.onSeat) continue;
      if (other.bedSpot || other.tablePlace) continue;
      const at = other.root.position;
      out = Math.max(out, Math.hypot(at.x - her.x, at.z - her.z));
    }
    return out;
  }

  /**
   * **Where she is about to walk this frame** ({@link HerWay}): her tap route
   * when she is walking one, or else the walk she is asked for, straight on —
   * or, coasting with nothing asked (a scripted step, the last of a stop),
   * her own velocity. Nothing while she rides or flies. And how long she has
   * stood still, for her line's pottering.
   */
  private readHerWay(dt: number): void {
    const player = this.player;
    const way = this.herWay;
    if (player.riding || player.isFlying) {
      way.clear();
      this.stillFor = 0;
      this.setOff();
      return;
    }
    const her = player.position;
    const asked = player.walkAsked;
    const askedSpeed = Math.hypot(asked.x, asked.z);
    const pace = Math.hypot(player.velocity.x, player.velocity.z);
    const speed = Math.max(askedSpeed, pace);
    const routed = this.routeAhead?.(this.routeScratch, HerWay.reachFor(speed)) ?? 0;
    if (routed >= 2) way.setRoute(this.routeScratch, routed, Math.max(speed, PLAYER_MAX_SPEED));
    else if (askedSpeed > 0.05) way.setStraight(her.x, her.z, asked.x, asked.z, askedSpeed);
    else if (pace > COAST_SPEED) way.setStraight(her.x, her.z, player.velocity.x, player.velocity.z, pace);
    else way.setFacing(her.x, her.z, player.facing, PLAYER_MAX_SPEED);
    const turn = player.facing - this.facedLast;
    this.turnedFor += dt;
    if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > TURNED_BY) {
      this.facedLast = player.facing;
      this.turnedFor = 0;
    }
    way.justTurned = way.facingOnly && this.turnedFor < JUST_TURNED;
    this.stillFor = player.isStandingStill && routed < 2 ? this.stillFor + dt : 0;
    // How far she has walked since she last stood: as the crow flies, so
    // stepping this way and that on the spot is not a walk — or a share of the
    // ground covered, so round and round the fountain is one in the end.
    this.covered += Math.hypot(her.x - this.herLast.x, her.z - this.herLast.z);
    this.herLast.copy(her);
    if (this.stillFor > STOPPED_SECONDS) this.setOff();
    this.walked = Math.max(Math.hypot(her.x - this.setOffFrom.x, her.z - this.setOffFrom.z), this.covered * ROUND_AND_ROUND);
  }

  /** Any walk of hers is counted from here. */
  private setOff(): void {
    this.setOffFrom.copy(this.player.position);
    this.herLast.copy(this.player.position);
    this.covered = 0;
    this.walked = 0;
  }

  /** What each pet has round it this frame: whose turn it is to think, and what there is to look at. */
  private lookAbout(dt: number): void {
    const around = this.around;
    around.stillFor = this.stillFor;
    if (this.stillFor > 0) around.journeying = false;
    around.walked = this.walked;
    around.keepOff = this.offLimits;
    around.keepClear = this.notHere;
    around.onStage = this.stage ? this.onStage : null;
    this.turn = (this.turn + 1) % Math.max(1, this.members.length);
    this.closeUp();
    this.noticeIn -= dt;
    if (this.noticeIn > 0 || this.members.length === 0) return;
    this.noticeIn = NOTICE_SECONDS;
    this.nearby.length = 0;
    const her = this.player.position;
    this.notice?.(her.x, her.z, NOTICE_REACH, this.nearby);
    for (const member of this.members) {
      if (!member.placed || member.waiting || member.onSeat || member.onSlide) continue;
      let interest = this.asInterest.get(member.uid);
      if (!interest || interest.at !== member.root.position) this.asInterest.set(member.uid, (interest = { id: `pet:${member.uid}`, kind: 'pet', at: member.root.position, radius: solidRadius(member) }));
      this.nearby.push(interest);
    }
    this.nearby.push(this.her);
  }

  /**
   * **The line closes up** whenever anybody falls in or drops out of it: in
   * the order they fell in, so whoever is with her walks right behind her and
   * whoever comes running joins the end. Places kept by who was bought first
   * had late ones stuck behind the pets walking in front of their gap.
   */
  private closeUp(): void {
    let changed = this.lining.length !== this.members.length;
    for (const member of this.members) if (member.lineKey !== this.lineKey(member)) changed = true;
    // Somebody running up behind another who is ahead of it on the ground she
    // walked, and after it in the line: they change places, never push past.
    for (let i = 1; i < this.lining.length && !changed; i += 1) {
      const a = this.lining[i - 1]!;
      const b = this.lining[i]!;
      if (!b.wander.inLine || a.alongTrail <= b.alongTrail + 0.5) continue;
      const was = a.wander.fellIn;
      a.wander.fellIn = b.wander.fellIn;
      b.wander.fellIn = was;
      changed = true;
    }
    if (changed) this.layOutLine();
  }

  /** In line in the order they fell in; everybody else after them. */
  private lineKey(member: ParadeMember): number {
    return member.wander.inLine ? member.wander.fellIn : Number.MAX_SAFE_INTEGER;
  }

  /** Is this spot off her screen — where a pet may be brought along without her seeing it go? */
  private offScreen(at: Readonly<Vector3>): boolean {
    const p = _screen.copy(at).project(this.camera.camera);
    return Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1 || p.z > 1;
  }

  /**
   * A tap landed on the park. If it hit a member of the parade, that one goes
   * back to her shelf — and reports true so the tap does not *also* become a
   * walk order to the same spot.
   */
  handleTap(point: TapPoint): boolean {
    const uid = this.memberAt(point);
    if (uid === null) return false;
    this.putInBackpack(uid);
    return true;
  }

  /** Which of her line a tap at `point` would land on, by its `uid`, or null. Changes nothing. */
  memberAt(point: ScreenPoint): string | null {
    if (this.members.length === 0) return null;

    this.ndc.set(point.ndcX, point.ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera.camera);
    const hits = this.raycaster.intersectObject(this.group, true);
    if (hits.length === 0) return null;

    return this.memberOf(hits[0]!.object)?.uid ?? null;
  }

  /**
   * **Puts one companion away**: it hops into her backpack, and waits on her
   * shelf in the Cute-o-dex — the one place her things wait — until she brings
   * it out again. A tap on it and the action button both come here.
   */
  putInBackpack(uid: string): void {
    // Remembered, because the store tells {@link sync} a moment later.
    this.hopsIntoBag.add(uid);
    this.store.setFollowing(uid, false);
  }

  /** **Brings one companion out** of her backpack, hopping up out of it to its place in her line. */
  bringOut(uid: string): void {
    this.hopsOutOfBag.add(uid);
    this.store.setFollowing(uid, true);
  }

  private readonly hopsOutOfBag = new Set<string>();

  /** Who {@link putInBackpack} is putting away: {@link sync} sends that one hopping, not poofing. */
  private readonly hopsIntoBag = new Set<string>();
  private readonly bagMouth = (): Object3D => this.player.model.backpackAnchor;

  /**
   * Each companion she could put away without spoiling anything: standing in
   * the park with her, not in bed, at a table or on an errand, on a ride, or
   * already in her backpack. For the action button (`world/PetPrompt.ts`).
   */
  eachHandy(visit: (pet: ParadeMember) => void): void {
    for (const member of this.members) {
      if (!member.placed || !member.drawn || member.waiting) continue;
      if (member.onSlide || member.onSeat || member.bedSpot || member.tablePlace) continue;
      visit(member);
    }
  }

  /** Everybody out with her, those waiting in her backpack for room to stand among them: a selfie's pets (`selfie/Selfie.ts`). */
  get companions(): readonly ParadeMember[] {
    return this.members;
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.peek.dispose();
    for (const member of this.members) member.dispose();
    for (const member of this.leaving) member.dispose();
    this.members.length = 0;
    this.leaving.length = 0;
  }

  /**
   * Everything `check:hotel` needs to know about one pet's own live body, by
   * uid — where it is, whether it is drawn, **which model it actually is**
   * and how far through its bedtime routine it has got. `null` when no such
   * pet is currently in the line at all.
   *
   * `itemId` is here because "the pet in the bed is the pet she owns" used to
   * be un-askable from outside: the hotel built a second animal of its own
   * and a probe reading that one could not tell a bunny standing in for a
   * kitten from the kitten itself. `root` is the real node, so a probe can
   * take its own `Box3` and ask whether the animal fits in the bed rather
   * than trusting an offset.
   */
  petState(uid: string): {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly visible: boolean;
    readonly itemId: string;
    readonly bedPhase: BedPhase | null;
    readonly root: Object3D;
  } | null {
    const member = this.members.find((candidate) => candidate.uid === uid);
    if (!member) return null;
    const { x, y, z } = member.root.position;
    return {
      x,
      y,
      z,
      visible: member.root.visible,
      itemId: member.itemId,
      bedPhase: member.bedPhase,
      root: member.root,
    };
  }

  // -------------------------------------------------------------- internals

  /**
   * Works out where this member should be standing, and writes it into the
   * member's target.
   *
   * The raw trail point is where her own feet were, at the height they were
   * — somewhere a body stood. The companion's body walks to it through the
   * world, so a corner the spring cuts on a fast turn is walked round, not
   * through.
   *
   * ## And then: is this animal still on the line at all? (#605)
   *
   * Jim: *"the pets should ALWAYS use normal path finding by default to get to
   * where they need to go, including while following the player in a parade
   * formation."* Following already is routed — the trail is the ground the
   * player herself covered, and `trail.ts` exists to say so — and measured on
   * the built suite it holds: **0 partition crossings in 26,180 pet-steps** of
   * walking her back and forth through every doorway. What was not routed was
   * getting **back** to the line: a companion that has just stood up out of a
   * bed in another room is nowhere near the trail, and the spring took it
   * straight at its trail point through the partition. Same for one leaving
   * the pets' table, one coming off the slide, one just popped out of the
   * backpack, and one left behind when a teleport drops the trail.
   *
   * So there is one rule, and it is derived rather than a list of those cases:
   * **a companion follows the trail while it is on the trail, and routes back
   * to it when it is not.** {@link PlayerTrail.distanceTo} is the measurement,
   * and its own comment carries the two populations that place
   * {@link ON_LINE_RADIUS} between them. Nothing has to be flagged when a pet
   * is put somewhere, so nothing can be forgotten when a new way of putting it
   * somewhere is added.
   */
  /** Aims `member` at its place in her line, or a route to it; true when that place is a walked-to spot on the ground ({@link aimAtLine}). */
  private aimAt(member: ParadeMember, dt: number): boolean {
    // Everything up to here is *where the line is*, and it is wanted on its own
    // by `spaceOut` and by `catchUpAfterTeleport` — see {@link aimAtLine}.
    if (!this.aimAtLine(member)) return false;

    // A member that has never been placed has no body to route *from* — see
    // `spaceOut`, which places it onto exactly this point.
    if (!member.placed) return true;

    // **Its place is past the end of the line she has walked** — just up
    // and the trail a metre long, after a nap, a ride, a teleport. The trail
    // answers every such place with its oldest crumb, so every companion that
    // far back aimed at the one point and they jammed there, shoving each
    // other off it (#891: up from her bed in the suite, Keeb-Kerb 7.7 m behind
    // her). The line goes on past its end instead, toward where each one
    // stands: it waits its own spacing back from the end (no more than
    // `LINE_END_WAIT`), and comes on as she walks the line out.
    const past = Math.min(member.offset - this.trail.length, LINE_END_WAIT);
    if (past > 0) {
      const body = member.root.position;
      const end = member.target;
      const away = Math.hypot(body.x - end.x, body.z - end.z);
      if (away <= past) {
        // Its place is not walked out yet: it waits where it stands — no
        // walk to plan, and none to a spot under its own feet, which the
        // lattice answers with a lap round the nearest bed.
        end.copy(body);
        this.routes.get(member.uid)?.clear();
        return true;
      }
      const k = past / away;
      end.x += (body.x - end.x) * k;
      end.z += (body.z - end.z) * k;
    }

    // On the line: the trail is this animal's route, and it is already on it.
    const onLine = this.trail.distanceTo(member.root.position.x, member.root.position.z) <= ON_LINE_RADIUS;
    const behind = this.comeAlong(member);
    member.alongTrail = onLine ? behind : Number.POSITIVE_INFINITY;
    if (onLine || !member.wander.inLine) {
      member.skips = 0;
      member.forgetCut();
    }
    if (onLine) {
      // Well back along it, having fallen in late: along the ground she
      // covered, bend by bend, never straight across to its place.
      const { journeying } = this.around;
      let aim = member.offset;
      if (behind - member.offset > RUN_ALONG) this.trail.sample((aim = Math.max(member.offset, behind - RUN_ALONG_AIM - (journeying ? member.reach(dt) : 0))), member.target);
      // Round the bends in between, as she went: straight across one goes
      // into whatever she walked round there, and it stood against it while
      // she went on (check:tap-dash, 25 Dec 2026, seed 5: 5.1 m).
      // Held up by something even so, it goes back onto the very ground she
      // walked and keeps to that: a kitten is as wide as she is, and fits
      // between a bush and a bend only where she did.
      const { closestBehind } = this.trail;
      let count = 0;
      if (member.hugging && closestBehind > aim && this.trail.sample(closestBehind, _join)) {
        member.bends[0] = _join.x;
        member.bends[1] = _join.z;
        count = 1;
      }
      // Not on an ordinary walk with nothing in its way: straight on past
      // the loops of her pottering is how it catches up there.
      if (journeying || count > 0) member.round(count + this.trail.bends(closestBehind, aim, count > 0 ? HUGGING : OFF_HER_LINE, member.bends, BENDS_MOST, count));
      this.routes.get(member.uid)?.clear();
      this.routing.onLine += 1;
      return true;
    }
    // Off it, having just stepped off it itself (out of her way, or to potter),
    // and its place a short, clear walk away: straight back in behind her, the
    // step off in reverse (`ParadeMember.stepsBackTo`, which proves it).
    if (member.stepsBackTo(member.target)) {
      member.forgetCut();
      this.routes.get(member.uid)?.clear();
      this.routing.steppedBack += 1;
      return true;
    }
    // Off it, with clear ground to the line she walked: straight across to
    // that, a little further on, and along it from there. Her line passes
    // near wherever it was wandering, so this is how it nearly always falls in.
    const nearest = Math.max(member.offset, behind - member.skips);
    if (this.trail.sample(Math.max(member.offset, nearest - member.cutAhead(RUN_ALONG_AIM)), _join) && member.cutsAcross(_join, dt)) {
      this.routes.get(member.uid)?.clear();
      this.routing.steppedBack += 1;
      return true;
    }
    // Off it: walk back on, round whatever is in the way — to the nearest of
    // the ground she walked when it has fallen in, not to a place in her line
    // that slides away as fast as the route to it is found.
    if (member.wander.inLine) this.trail.sample(nearest, member.target);
    this.routeTo(member, member.target, dt, member.wander.inLine);
    return true;
  }

  /**
   * How far back along the line she walked this one is — asked right after
   * {@link PlayerTrail.distanceTo} for it — and **never further back than it
   * has already come**: where her pottering wound the line past one spot
   * several times, a step either way read as another pass, and a bunny went to
   * and fro there while she walked 20 m off (25 Dec 2026). Forgotten once it
   * falls out of line, or is {@link KEEP_REACHED} from there.
   */
  private comeAlong(member: ParadeMember): number {
    const { walked, nearestBehind } = this.trail;
    if (!member.wander.inLine) {
      member.reached = -1;
      return nearestBehind;
    }
    const at = walked - nearestBehind;
    const body = member.root.position;
    if (
      member.reached <= at ||
      member.reached > walked ||
      !this.trail.sample(walked - member.reached, _join) ||
      Math.hypot(_join.x - body.x, _join.z - body.z) > KEEP_REACHED
    ) {
      member.reached = at;
    }
    return walked - member.reached;
  }

  /**
   * Writes **where this member's place in the line is** into its target, and
   * returns whether that point is an ordinary walked-to spot on the ground —
   * that is, whether **routing to it means anything**. `false` says the target
   * was written by one of the two shortcuts below (no trail to sample yet, or
   * she is flying and the line is pinned to her altitude); the point is still
   * somewhere to stand, so a caller that only wants to *place* a body there
   * ignores the answer.
   *
   * Split out of {@link aimAt} because two other callers want exactly this and
   * emphatically do not want the routing that follows it: `spaceOut`, placing a
   * brand-new member, and {@link catchUpAfterTeleport}. Both are about to move
   * the body *onto* this point, so asking for a route to it would be planning a
   * walk that is not going to happen — and, before this was split, `spaceOut`
   * relied on `aimAt`'s `!member.placed` guard to stop it doing just that,
   * which is a guard doing duty as control flow.
   */
  private aimAtLine(member: ParadeMember): boolean {
    const point = member.target;
    const aimed = this.lineAt(member, point);
    member.linePlace.copy(point);
    return aimed;
  }

  /** {@link aimAtLine}'s answer, into `point`. */
  private lineAt(member: ParadeMember, point: Vector3): boolean {
    if (!this.trail.sample(member.offset, point)) {
      point.copy(this.player.position);
      return false;
    }

    // In the air, the line flies at *her* altitude rather than at the height the
    // trail remembers. The trail's arc length is horizontal, so hovering
    // straight up drops no crumbs at all and a follower reading the recorded
    // height would sit on the grass watching her go. Its x and z are still the
    // trail's, so the line still rounds corners and still cannot cut through a
    // wall on the way.
    //
    // A follower in the air has its body out of the world (`ParadeMember.update`)
    // and its `y` followed hard, so it rises and settles with her rather than
    // lagging.
    if (this.player.isFlying) {
      point.y = this.player.position.y;
      return false;
    }

    // Walking, the point is where her own feet were: somewhere a body stood,
    // and the companion's body walks to it through the world, round whatever
    // a cut corner puts in its way. Its height is only the hint that tells
    // "deck three" from "the ground under deck three" — its body finds the floor.
    return true;
  }

  /**
   * **The character was moved rather than walked, so her companions were
   * moved too** — put them back in the line where she now is, instead of
   * leaving them standing in the space she left.
   *
   * Measured on `/hotel-suite?pets=5` before this existed: the deep link puts
   * her in the suite at `(-613.2, 1380)` while all five companion bodies are
   * still at the park spawn, `(-1.6, 51.6)`. That is 640 m and a different
   * space, so the suite's own nav lattice — which spans `x -630..-570,
   * z 1350..1410` and nothing else — does not contain the animal at all.
   * `NavGrid.findRoute` correctly answers 0 ("route unknown"), `routeTo`
   * correctly counts `noRoute`, and the follow spring drags five animals in a
   * straight line across the park and in through the hotel wall. **120
   * `noRoute` member-frames, all of them in frames 2–25 and none after**, and
   * ~0.4 s of exactly the wall-walking #602 and #605 exist to delete.
   *
   * Note what this is *not*: no lattice was cold and no ground sampler was
   * missing — both were present and built on every one of those frames, which
   * is what rules out #608 (the first-tap lattice stall) as the cause. The
   * router was asked a question it cannot answer, and the honest answer is the
   * one it gave. The bug is the asking.
   *
   * A member that is **not following** is left exactly where it is: one asleep
   * in a bed or walking to one belongs to that room and not to the line, one
   * at the pets' table has its own place, and one on the slide is being
   * carried by the ride. Those are the same three exclusions `update` makes
   * when it decides what a member is aiming at, read from the same fields, so
   * there is no second opinion about who is in the parade.
   *
   * **And the line is formed up behind her, not on her** ({@link formUpBehind},
   * the same run her line gets when she climbs off a ride). A teleport leaves
   * the trail one crumb long, and a line sampling a one-crumb trail puts every
   * companion on that crumb: inside her, where nobody can see them, until she
   * has walked their whole spacing. Measured on `/spawn?pos=0,30&pet=keebKerb`
   * (#801): Keeb-Kerb and RiPika both at her exact feet, 0.0 m from her, for
   * the whole 25 s she stood there.
   */
  /**
   * **She was put where she stands, and her line comes with her** — formed up
   * behind her as after any teleport ({@link catchUpAfterTeleport}), however
   * short the move. The trail only calls a move of more than `TELEPORT_GAP` a
   * teleport; a placement nearer than that (a check's walk-out put back on its
   * spot for its next heading) would otherwise put her down inside whichever
   * companion was following her over it.
   */
  formUpAroundHer(): void {
    this.catchUpAfterTeleport();
  }

  private catchUpAfterTeleport(): void {
    this.setOff();
    this.noticeIn = 0;
    this.formUpBehind();
    for (const member of this.members) {
      if (member.onSlide || member.onSeat || member.bedSpot || member.tablePlace) continue;
      this.putInLine(member);
    }
  }

  /** Puts it at its place in her line, now. */
  private putInLine(member: ParadeMember): void {
    this.routes.get(member.uid)?.clear();
    this.aimAtLine(member);
    member.placeAt(
      member.target.x,
      member.target.y,
      member.target.z,
      this.player.group.rotation.y,
    );
    // **Its place is past the end of the line formed up behind her** — a
    // cramped spot, a run a metre long: into her backpack, to pop out at its
    // place once she has walked it out, rather than put down round her with
    // every other such companion (#891: by her bed as she got up, seven of
    // them walled her in and then jammed each other).
    if (member.offset > this.trail.length) member.waitForItsPlace();
  }

  /**
   * Points `member` at the next waypoint of a route to wherever `goal` already
   * says, or leaves `goal` alone when there is no route to be had — the one
   * place a companion's walk is planned, shared by the walk to a bed and the
   * walk back to the line.
   *
   * The two fall-throughs are counted rather than silent, because #605's whole
   * complaint is a straight line nobody could see:
   *
   * - **No router** — a harness, or before `Game` has introduced it. The old
   *   straight line, and honest about it.
   * - **The route is spent**, which is the last leg. A lattice is fattened by
   *   the walker's width, so a route can stop honestly short of a goal wedged
   *   between two pet beds; that stretch is short and inside one room. See
   *   `petRoute.ts`.
   *
   * The body's own drawn position drives the waypoint advance, taken off
   * `ParadeMember.root` — never {@link ParadeMember.target}, which is a
   * waypoint from the frame it is written and would count every leg walked
   * before the animal had moved at all.
   *
   * `alongIt`: the goal is somewhere on the ground she walked, any of which
   * will do. One no route gets near — where she hopped over a bed — is not
   * gone straight at: it tries further along.
   */
  private routeTo(member: ParadeMember, goal: Vector3, dt: number, alongIt = false): void {
    const navGrid = this.navGrid;
    if (!navGrid) {
      this.routing.noRoute += 1;
      return;
    }
    let route = this.routes.get(member.uid);
    if (!route) {
      route = new PetRoute();
      this.routes.set(member.uid, route);
    }
    const body = member.root.position;
    const goalY = goal.y;
    if (
      route.advance(navGrid, goal.x, goal.z, goalY, body.x, body.z, goalY, dt, goal, this.routeScheduler)
    ) {
      // The waypoints are `x, z` only; the floor under one is the same
      // question the trail sample above asks, with the goal's own level as the
      // hint that tells this room from whatever is under it.
      goal.y = this.groundAt(goal.x, goal.z, goalY);
      this.routing.routed += 1;
      return;
    }
    // Nothing left to say. Which of the two that is decides whether anything
    // is wrong — see {@link PetRoute.hasRoute}.
    if (!route.hasRoute) {
      this.routing.noRoute += 1;
      return;
    }
    this.routing.lastLeg += 1;
    // **How long that last leg actually is.** "The route stopped a little
    // short" and "the route stopped nowhere near" are the same code path and
    // very different facts, and only the first one is safe — a long straight
    // line to a goal is precisely the thing #602 and #605 delete. Recorded so
    // a check can assert on it rather than take the distinction on trust.
    const leg = Math.hypot(goal.x - body.x, goal.z - body.z);
    if (alongIt && leg > LAST_LEG && member.skips < this.trail.length) {
      member.skips += SKIP_ON;
      goal.copy(body);
      route.clear();
      return;
    }
    if (leg > this.routing.worstLastLeg) this.routing.worstLastLeg = leg;
  }

  /**
   * Works out where a pet **on its way to bed** should be walking, and writes
   * it into the member's target — issue #602.
   *
   * The route is planned once, by `bedRoute.ts`, on the same {@link NavGrid}
   * class the player's tap-to-walk and every NPC child plan on. All this does
   * is ask it which waypoint the animal is on and point the ordinary follow
   * spring at it: no avoidance, no second search, and nothing here that knows
   * a wall from a doorway.
   *
   * Two deliberate fall-throughs to the old straight line, and neither is a
   * quiet failure — a pet that walks the shortest way to a bed *in the room it
   * is standing in* is exactly right:
   *
   * - **No router at all** (a harness, or before `Game` has handed one over).
   * - **The route is spent**, which is every leg after the last waypoint. The
   *   lattice is fattened by the walker's own width and the middle bedroom's
   *   ten beds are close-packed, so a route can honestly stop a little short of
   *   the run-up spot; that last stretch is inside one room, and the arrival
   *   check `ParadeMember` makes against `bed.runUpX/Z` still wants the exact
   *   spot rather than a waypoint near it.
   *
   * The body's own drawn position drives the waypoint advance, taken off
   * `ParadeMember.root` — never {@link ParadeMember.target}, which is a
   * waypoint from the frame it is written and would count every leg walked
   * before the animal had moved at all.
   */
  private aimAtBed(member: ParadeMember, bed: PetBedSpot, dt: number): void {
    // The run-up spot — or, for a bed behind another that it hops into, the
    // spot it hops from (`ParadeMember.bedApproach`).
    this.routeTo(member, member.bedApproach(bed, member.target), dt);
  }

  /**
   * **The floor under `(x, z)` within a step of `y`** — the first solid
   * straight down from a step over `y` (people aside) — or `y` itself with
   * none. The line retraces her steps, so when she walked up onto a bed or a
   * bench, the floor under a point she stood on is its top.
   */
  private groundAt(x: number, z: number, y: number): number {
    return this.world.physics.groundBelow(x, y + BUILDING_STEP_UP, z, BUILDING_STEP_UP * 2)?.y ?? y;
  }

  private rippleHop(): void {
    for (const member of this.members) member.hop(member.slot * HOP_RIPPLE);
  }

  private memberOf(object: Object3D): ParadeMember | null {
    for (let node: Object3D | null = object; node; node = node.parent) {
      const found = this.members.find((member) => member.root === node);
      if (found) return found;
    }
    return null;
  }

  /** The pet that has just said yes joins her line from where it stands (`world/petInvite/`). */
  welcome(uid: string, at: Readonly<Vector3>, facing: number): void {
    // The newest is the front of a line too long to be all out at once.
    this.rotation = 0;
    this.store.petArrived();
    this.sync(this.store.get());
    this.members.find((member) => member.uid === uid)?.welcomeAt(at.x, at.y, at.z, facing);
  }

  /**
   * Brings the parade into line with what the player owns.
   *
   * Runs on every store notification, so it bails out the moment the answer has
   * not changed — buying an ice cream must not rebuild eight models.
   */
  private sync(state: GameState): void {
    const arriving = this.store.arriving;
    const out = state.inventory.filter((item) => isOut(item, state.carriedUid) && item.uid !== arriving);
    // Newest first: the thing you just bought walks right behind you, which is
    // how a six-year-old finds out that buying it worked.
    out.reverse();

    this.overflow = Math.max(0, out.length - MAX_VISIBLE);
    if (this.overflow === 0) this.rotateTimer = 0;

    let visible = window_(out, this.rotation);
    // Riding: only her companion is out — the rest are in her backpack.
    const aboard = this.aboard;
    if (aboard && !aboard.stays) visible = visible.filter((item) => item.uid === aboard.companion);
    const signature = visible.map((item) => item.uid).join(',');
    if (signature === this.signature) {
      this.hopsOutOfBag.clear();
      this.dress(visible);
      this.peek.setCandidates(restingIds(state, visible, this.store.arriving), restingOutfits(state, visible));
      return;
    }
    this.signature = signature;

    // --- leavers ------------------------------------------------------------
    const keep = new Set(visible.map((item) => item.uid));
    for (let index = this.members.length - 1; index >= 0; index -= 1) {
      const member = this.members[index]!;
      if (keep.has(member.uid)) continue;
      member.beginExit(this.hopsIntoBag.has(member.uid) ? this.bagMouth : null);
      this.leaving.push(member);
      this.members.splice(index, 1);
      // Nothing walks anywhere while it is poofing out of existence, so the
      // route it was walking goes with it rather than waiting in the map for a
      // body that is not coming back.
      this.routes.delete(member.uid);
      this.asInterest.delete(member.uid);
    }
    this.hopsIntoBag.clear();

    // --- joiners ------------------------------------------------------------
    const byUid = new Map(this.members.map((member) => [member.uid, member]));
    const ordered: ParadeMember[] = [];
    for (const item of visible) {
      const existing = byUid.get(item.uid);
      if (existing) {
        ordered.push(existing);
        continue;
      }
      // Somebody who is halfway through poofing out has changed their mind.
      // Reviving them beats building a second copy inside the first — which is
      // exactly what happens when a toy is put away and taken straight back out
      // from the Cute-o-dex, since the book pauses the park and the poof never
      // gets a frame to finish in.
      const returning = this.leaving.findIndex((member) => member.uid === item.uid);
      if (returning >= 0) {
        const member = this.leaving[returning]!;
        this.leaving.splice(returning, 1);
        member.cancelExit();
        ordered.push(member);
        continue;
      }
      const catalogue = shopItem(item.id);
      if (!catalogue) continue;
      // A companion whose body is a lazy file (Keeb-Kerb's) joins once it has
      // loaded, never as a stand-in: a member is measured once, as built.
      const model = catalogue.model();
      if (!model) {
        this.joinOnceLoaded(catalogue);
        continue;
      }
      const member = new ParadeMember(item.uid, catalogue, model);
      // Never put down on the railway: asked as it stands when it is put down,
      // so a `keepOff` given after it joined holds too.
      member.unseen = () => this.offScreen(member.root.position);
      member.keepOff = (x, y, z, radius) => this.offLimits?.(x, y, z, radius) ?? false;
      // Solid, as everybody is: as wide as it is drawn, as tall as it stands.
      const radius = solidRadius(member);
      member.embody(this.world.physics, { radius, height: Math.max(member.height, 2 * radius) });
      this.group.add(member.root);
      ordered.push(member);
    }

    this.members.length = 0;
    this.members.push(...ordered);
    this.spaceOut();
    for (const member of ordered) {
      if (this.hopsOutOfBag.has(member.uid) && !byUid.has(member.uid)) member.hopOutOfBag(this.bagMouth);
    }
    this.hopsOutOfBag.clear();
    this.dress(visible);
    this.peek.setCandidates(restingIds(state, visible, this.store.arriving), restingOutfits(state, visible));
  }

  /**
   * Every member in what it chose to wear — on every store change, because an
   * outfit changes without the line changing (a pet at its wardrobe), and that
   * is not a reason to rebuild anybody. `ParadeMember.wear` is a no-op when
   * nothing changed.
   */
  private dress(visible: readonly InventoryItem[]): void {
    for (const item of visible) {
      this.members.find((member) => member.uid === item.uid)?.wear(item.outfit);
    }
  }

  /**
   * **Waits for a companion's body, then lets it join** (#799). The boot
   * fetches the body of everything she owns alongside the game (`main.ts`), so
   * this is the rarer road: a park built behind the bus, or a fetch that had
   * failed. The signature already counts the companion in, so it is forgotten
   * once the body lands (or fails), and the next sync builds — or asks again.
   */
  private joinOnceLoaded(item: ShopItem): void {
    const body = item.body;
    if (!body || this.awaitedBodies.has(body)) return;
    this.awaitedBodies.add(body);
    body.load().then(
      () => {
        this.awaitedBodies.delete(body);
        this.reportedFailures.delete(body);
        if (this.disposed) return;
        this.signature = '';
        this.sync(this.store.get());
      },
      (error: unknown) => {
        this.awaitedBodies.delete(body);
        this.signature = '';
        if (this.reportedFailures.get(body) === error) return;
        this.reportedFailures.set(body, error);
        console.error(
          `Land of Good Places: ${item.displayName} is waiting to join her line — ${body.name} did not load; it is asked for again on the next change`,
          error,
        );
      },
    );
  }

  /**
   * Hands out the follow distances.
   *
   * Spacing is per-member rather than fixed, because a teddy the size of a
   * kitchen bin and a mouse the size of a plum cannot share a gap: one leaves a
   * hole in the line and the other gets walked through.
   */
  private spaceOut(): void {
    this.layOutLine();
    for (const member of this.members) {
      // A brand new member has never been positioned. Drop it straight onto its
      // spot so it pops into the line rather than flying in from the origin.
      if (member.placed) continue;
      // Placing a brand-new member: the trail point itself, never a route.
      // There is no body to route *from* yet — `placeAt` is what first gives
      // it one — and a member dropped onto the line is by construction on it.
      // {@link aimAtLine} rather than `aimAt` says that in the call rather
      // than leaning on `aimAt`'s `!placed` guard to mean it. Its return says
      // whether *routing* would apply, which is no business of placing: the
      // target it writes is somewhere to stand either way.
      this.aimAtLine(member);
      member.placeAt(
        member.target.x,
        member.target.y,
        member.target.z,
        this.player.group.rotation.y,
      );
    }
  }

  /** Every member's place along her trail, from the order the line stands in. */
  private layOutLine(): void {
    this.lining.length = 0;
    this.lining.push(...this.members);
    // Newest first among those that fell in together (`sort` keeps their order).
    this.lining.sort((a, b) => this.lineKey(a) - this.lineKey(b));
    // Along her trail: never nearer her, or the one ahead, than their two
    // bodies and {@link LINE_CLEARANCE}, so nobody starts touching.
    let offset = 0;
    let ahead = PLAYER_RADIUS;
    let gap = LEAD_GAP;
    this.lining.forEach((member, index) => {
      const radius = solidRadius(member);
      offset += Math.max(gap, ahead + radius + LINE_CLEARANCE);
      ahead = radius;
      gap = BASE_GAP + member.height * 0.5;
      member.slot = index;
      member.offset = offset;
      if (member.wander.inLine) this.around.fallenIn = member.wander.fellIn = index + 1;
      member.lineKey = this.lineKey(member);
    });
  }
}

// ------------------------------------------------------------------ helpers

/**
 * Out of the bag, able to walk, and not the thing in the player's hands.
 *
 * "Able to walk" is {@link walksInParade}, in `state/store.ts`, and asking it
 * rather than restating it here is the point: the hotel's pet beds ask the
 * same function which of the things she owns is a companion, so the line
 * behind her and the row of beds waiting for it can no longer disagree about
 * what a companion is. They did — see that function's own doc comment for the
 * bug it cost — and a balloon (`PARADE_KINDS` includes it for the Cute-o-dex,
 * but it is *held* on a string, never walked) is the reason the two questions
 * are not the same question.
 */
function isOut(item: InventoryItem, carriedUid: string | null): boolean {
  return walksInParade(item.kind) && item.following && item.uid !== carriedUid;
}

/**
 * The visible slice of the line.
 *
 * Fewer than the cap and everybody is out. More, and a window of `MAX_VISIBLE`
 * slides one place every {@link ROTATE_SECONDS} so that owning lots of things
 * means seeing lots of things, in turns, rather than seeing the same eight.
 */
function window_(ordered: readonly InventoryItem[], rotation: number): InventoryItem[] {
  if (ordered.length <= MAX_VISIBLE) return [...ordered];
  const start = ((rotation % ordered.length) + ordered.length) % ordered.length;
  const picked: InventoryItem[] = [];
  for (let step = 0; step < MAX_VISIBLE; step += 1) {
    picked.push(ordered[(start + step) % ordered.length]!);
  }
  return picked;
}

/**
 * Catalogue ids of everything at rest — not out in the park, not in her hands,
 * not worn — which is what may peek out of her bag now and then.
 */
/**
 * What the pets in her backpack have on, by catalogue id — the peek shows a
 * kind, so the first copy of it that chose anything speaks for it.
 */
function restingOutfits(state: GameState, visible: readonly InventoryItem[]): Map<string, PetOutfit> {
  const outside = new Set(visible.map((item) => item.uid));
  const outfits = new Map<string, PetOutfit>();
  for (const item of state.inventory) {
    if (outside.has(item.uid) || !item.outfit || outfits.has(item.id)) continue;
    outfits.set(item.id, item.outfit);
  }
  return outfits;
}

function restingIds(state: GameState, visible: readonly InventoryItem[], arriving: string | null): string[] {
  const outside = new Set(visible.map((item) => item.uid));
  const ids = new Set<string>();
  for (const item of state.inventory) {
    if (outside.has(item.uid)) continue;
    // Still being asked to join her (`world/petInvite/`): it is not in her bag.
    if (item.uid === state.carriedUid || item.uid === arriving) continue;
    // A hat on your head, a flower in your hair and a keychain on your bag are
    // at rest. Without this the same thing is drawn twice — once where it is
    // worn, once peeking out of the backpack behind it — which is easy to hit
    // now that the Cute-o-dex can put any hat on (`ui/dexUse.ts`).
    //
    // The keychain is the worst of the three to get wrong, because it hangs off
    // the bag itself: the keyring and its own copy climbing out of the mouth
    // above it would be a hand's width apart.
    if (
      item.uid === state.wornHatUid ||
      item.uid === state.wornFlowerUid ||
      item.uid === state.wornKeychainUid
    ) {
      continue;
    }
    ids.add(item.id);
  }
  return [...ids];
}
