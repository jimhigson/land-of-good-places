import { Raycaster, Vector2, Vector3, type Object3D, type Ray } from 'three';
import type { FrameContext, GameSystem } from '../core/types';
import { upFor } from '../world/up';
import { spaceAt } from '../world/spaces';
import type { NavigationAssist, PlayerControls } from '../core/input';
import type { ScreenPoint, TapPoint } from '../core/input/PointerControls';
import type { IsoCamera } from '../core/IsoCamera';
import { pickWalkablePoint } from '../world/pickWalkable';
import { terrainHeight } from '../world/terrain';
import { MAX_LEVEL_GAP, MAX_ROUTE_WAYPOINTS, type NavGrid } from '../world/NavGrid';
import { ROUTE_PRIORITY, RouteRequest, type RouteScheduler } from '../world/routeScheduler';
import { Passing } from '../world/passing';
import { TapMarker } from '../art/models/tapMarker';
import type { Player } from './Player';
import { PLAYER_MAX_SPEED, PLAYER_SPRINT_MULTIPLIER } from '../core/constants';
import { dashBoost, dashBoostNow, dashSubsteps } from './tapDash';

/**
 * Tap a place, and Eleri walks there — round whatever is in the way.
 *
 * This is the whole of the touch control scheme: no thumbstick, no d-pad, no
 * chrome over the park. It steers by pushing the ordinary movement stick on the
 * player's behalf ({@link NavigationAssist.setNavigationMove}), so everything
 * downstream — acceleration, collision, the walk cycle, escalators, falling off
 * a deck — behaves exactly as it does under a real thumb. There is no second
 * movement code path to keep in step with the first.
 *
 * It **used** to seek in a straight line, on the reasoning that a cosy park
 * with wide paths does not need a pathfinder and a child does not want to watch
 * her character walk a clever route round the back of a wall. Half of that was
 * right and half of it was wrong, and the family reported the wrong half: a
 * six-year-old taps where she wants to be, and a straight line at that point
 * grinds into the first tree, bench, stall or garden wall it meets. She then
 * has to work out *why*, and steer out of it by hand — which is exactly the
 * manual driving that tap-to-move exists to save her from. Getting stuck on the
 * scenery is not a rough edge on the control scheme; it is the control scheme
 * failing.
 *
 * So the destination is now **routed** — see `world/NavGrid.ts` for the map,
 * and for why it is a lattice baked out of the collision world rather than the
 * NPCs' waypoint graph. What comes back is a handful of waypoints, and this
 * class walks them one at a time with the same seek it always used. Three
 * things follow, and all three are deliberate:
 *
 * - **On open ground nothing changes at all.** A route across an empty lawn
 *   smooths down to a single waypoint — the tapped spot — so the walk is the
 *   same straight line, at the same speed, with the same easing into the
 *   marker, that it has always been.
 * - **A route goes wherever she can get, hopping where it must** (Jim, 19
 *   December 2026: *"it should be possible to run to new places if the player
 *   wants to without judging them"*, and *"tapping on the fountain water
 *   should jump up onto it, routing by jumping"*). Her route may cross what
 *   her feet cannot by her own jump (`NavGrid`'s hops): into the fountain,
 *   over the railway's fence onto the line, out of the top of the slide onto
 *   the castle roof, onto or over a bed. Walking is preferred — a hop is
 *   dear — so she hops only where the walk round is long or there is none.
 *   She walks to where the hop takes off and presses jump, the button a child
 *   presses ({@link hopLeg}); there is no teleport.
 * - **A route is planned once, per tap.** Following it costs one more distance
 *   check per frame than seeking did, and allocates nothing.
 * - **She sets off the moment she is asked, before the route is found.** A far
 *   tap's A\* used to run inside the tap's own frame — 33–35 ms on an M4 Pro,
 *   four or five missed frames at 120 Hz — so in the game the route is asked
 *   of a {@link RouteScheduler} that answers it a couple of milliseconds a
 *   frame (step 1b of the 120 fps plan). Most taps are answered at the start
 *   of the very next frame, before it steers her — the frame a tap always set
 *   her off on. A long one takes a few frames, and for those frames she walks
 *   straight at the place she tapped, exactly the seek this class used before
 *   it could route, then turns onto the route the moment it lands — the same
 *   route a synchronous plan would have given. The world is not fast-forwarded
 *   until it has: the speed-up is judged on the route, and a straight line
 *   walked at ten times real time is the one guess that could carry her
 *   somewhere wrong before anyone sees it.
 *
 * When the tapped place cannot be reached at all, the walk still happens: she
 * goes to the closest reachable point and stops there, with the marker moved to
 * where she will actually end up rather than left somewhere she can never get
 * to. See {@link planRoute}.
 */

/** Close enough to have arrived, in metres. Roughly one shoulder width. */
/**
 * Exported since #350: the park's children now walk a `NavGrid` route with the
 * same two radii the player does, rather than a copy of the numbers. Both mean
 * exactly what their comments say for a child as much as for the player — one
 * owner, so tuning how a walk flows round a corner tunes it for everybody.
 */
export const ARRIVE_RADIUS = 0.55;

/**
 * Close enough to have passed a corner and be getting on with the next leg.
 *
 * Wider than {@link ARRIVE_RADIUS} on purpose: a waypoint in the middle of a
 * route is a hint about which side of a tree to pass, not a place to visit. Cut
 * it fine and she pecks at every corner; leave it this loose and she flows
 * round them, which is what the string-pulling in `NavGrid` is for.
 */
export const WAYPOINT_RADIUS = 0.7;

/** Inside this distance the walk eases off, so nobody skids past the marker. */
const SLOW_RADIUS = 2.2;

/** Never crawl: below this fraction of top speed the walk cycle looks broken. */
const MIN_APPROACH = 0.34;

/**
 * Give up after this long without getting meaningfully closer.
 *
 * Long enough to squeeze round a tree, short enough that a child who tapped
 * something unreachable gets their character back before they lose interest.
 * Now measured against the *current waypoint* rather than the destination,
 * which is the only honest thing to measure while walking a route: a leg that
 * heads briefly away from the destination is a route doing its job.
 */
const STUCK_SECONDS = 1.8;

/** Progress smaller than this does not count as getting closer. */
const PROGRESS_EPSILON = 0.12;

/**
 * **Held up this long, she re-plans from where she is** — once per stall,
 * well before {@link STUCK_SECONDS}: the usual navigation rule, a route
 * re-found when the walker is not getting along it. A route is a line from
 * where she was; knocked off it — a child she ran into, a shove —
 * the straight line from where she is now to the same waypoint can run into
 * something the route went round. check:tap-dash, 11 Dec 2026, seed 0's
 * longest dash: knocked 0.2 m off by a child at 71 m/s, her next waypoint was
 * behind a railway bridge's edge from there, and she pressed into it at a walk
 * for 1.8 s until the stuck rescue re-planned. Unlike that rescue, it leaves
 * the stall clock running and the journey's speed-up as it was judged: the same
 * walk, round something, so a walk no route gets her out of still gives up
 * exactly when it did.
 *
 * Like every timer here it counts game time, so while a long journey
 * fast-forwards the world (`timeWarp.ts`) it runs out as much sooner on the
 * wall clock as everything else does.
 */
const REPLAN_SECONDS = 0.4;

/**
 * **Held up this long on the way onto her map, she hops** — presses jump, the
 * button a child would press, once per stall. Her map ({@link NavGrid}) plans
 * no hops: a route starts from the nearest place it lets her stand. When she
 * stands somewhere it does not — the track side of the railway's knee-high
 * fence, which seals the line between platforms (`world/train/fence.ts`) —
 * that nearest place can be over the fence, and her first leg walks into it.
 * check:tap-dash, 11 Dec 2026: seed 9 from 0.74 m inside the fence and seed
 * 13 from about 1.5 m, both pressed into it until they gave up. Only on the
 * first leg and only off the map — or on ground no route passes through
 * (`NavGrid.isOpenAt`): the line has been on her map since #979, and seed 13's
 * journey pressed into the fence until it gave up again.
 *
 * **Or the moment she runs into it** (`Player.blocked`), whichever is first:
 * pressed into the fence, there is nothing a quarter of a second of pressing
 * finds out that the first stride did not. On seed 13's longest dash (213.4 m,
 * from 1.5 m inside the fence) the wait was 0.27 s of a 4.68 s journey.
 */
const HOP_SECONDS = 0.25;

/**
 * **On a hop of her route, she presses jump within this of the take-off**,
 * metres — or the moment she runs into what she is hopping, whichever is
 * first. Measured on her body (`NavGrid`'s `JUMP_RISE`): from touching a
 * block to 1.9 m short of it carries her over one up to 1.3 m tall, at a walk
 * or at half of one. The take-off is retired at {@link WAYPOINT_RADIUS}, so
 * in practice she presses as she reaches it.
 */
const HOP_TAKEOFF_REACH = 1.2;

/**
 * Seconds between her presses on one hop: a jump that did not carry her over
 * (a round rim she slid back off) is tried again as she lands, as a child
 * would, until the stuck clock gives up.
 */
const HOP_AGAIN_SECONDS = 0.3;

/**
 * Presses on one hop before she stops trying: past this she stands where she
 * is and the stuck clock gives her back the controls, rather than bouncing at
 * a wall the route was wrong about.
 */
const HOP_TRIES = 4;

/**
 * Attempts at a fresh route before a stuck walk is abandoned.
 *
 * One, not none, because the commonest reason a good route stops working is a
 * crowd of children standing in it — they are not in the collision world, so
 * they are not in the lattice, and a re-plan from where she has actually got to
 * usually just goes round them. One, not more, because a child should have her
 * character back inside about four seconds whatever happens.
 */
const REPLAN_ATTEMPTS = 1;

/**
 * How far short of the tapped spot a route may stop and still count as going
 * there.
 *
 * The lattice is fattened by the walker's own width, so the stand point beside
 * a stall or against a shop counter often falls in a cell whose centre she
 * cannot stand in: the route stops half a metre short and the last step is the
 * ordinary seek pressing gently into the counter — which is precisely what
 * happened before, and works. Beyond this, though, the destination is genuinely
 * somewhere else, and saying so (moving the marker, dropping the interaction)
 * beats walking her at a wall.
 */
export const SHORTFALL_TOLERANCE = 1.6;

/**
 * Where a tap would send her ({@link TapNavigator.tapDestination}): on her feet
 * to a place on a floor, or through the air to a place to fly to.
 */
export interface TapDestination {
  kind: 'walk' | 'fly';
  x: number;
  y: number;
  z: number;
  /** Metres along the tap's ray to the floor it landed on; `Infinity` when it landed on none. */
  reach: number;
  /** It landed in an interior's way out, and she is walked on through it (`entities/doorwayTap.ts`). */
  through: boolean;
}

/**
 * A destination further than this is almost certainly a mis-tap on the sky.
 * Exported for `check:tap-open-ground`, which skips a tap no walk would follow.
 */
export const MAX_TARGET_DISTANCE = 90;

/** How long a walk asked for on the map waits for her route map to be laid over the frames before it is laid at once, seconds. */
const NEAR_WAIT_SECONDS = 6;

/** How often a finger held on the park is asked where it points, seconds: the camera moves under it. */
const STEER_SECONDS = 0.1;
/** With the jet pack on, a tap on something this much higher than her, and this near, is somewhere to fly and not to walk, metres. */
const FLY_UP_FROM = 5;
const FLY_NEAR = 25;
/** Her feet this far over what she aims at clear a battlement round it, metres. */
const CLEAR_OVER = 1.6;
/** Rising slower than this she is not climbing: she has let go, or something is over her head, m/s. */
const CLIMBING_SPEED = 0.5;
const _up = new Vector3();
const _over = new Vector3();
/** A finger down no longer than this was a tap, seconds. */
const STEER_TAP_SECONDS = 0.35;

/**
 * A walk the game asked for rather than the player.
 *
 * The stair ride is the only user so far: it feeds the navigator one waypoint at
 * a time up (or down) a flight, so the character *walks* the stairs with the
 * real walk cycle, the real collision and the real surface sampler under their
 * feet — the ride only decides where to go next and how fast the world runs
 * while it happens. `onAbandon` fires the moment the player takes the controls
 * back, or the seek gives up, which is what makes "cancel on any input" free.
 *
 * A scripted walk is deliberately **never routed**. Its waypoints are somebody
 * else's route already — up a flight of stairs, through a doorway — chosen by a
 * system that knows things the lattice does not, and second-guessing them with
 * a pathfinder is how a stair ride ends up walking round the outside of the
 * stairs. The presence of a handler is the whole of the test; see
 * {@link navigateTo}.
 */
export interface ScriptedWalk {
  onArrive(): void;
  onAbandon(): void;
}

export class TapNavigator implements GameSystem {
  readonly name = 'tapNavigator';

  private readonly marker = new TapMarker();

  /**
   * The marker's root — for the warm-up behind a cover (`core/viewWarmup.ts`),
   * which compiles the things that go wherever she goes before they are shown.
   */
  get markerRoot(): Object3D {
    return this.marker.root;
  }

  /**
   * Where a tap at (x, y, z) should really walk her, when that is not where the
   * finger landed — today only "on through an interior's way out"
   * (`entities/doorwayTap.ts`), installed by `Game`. Null for an ordinary tap.
   */
  throughDoorway: ((x: number, y: number, z: number) => { readonly x: number; readonly z: number } | null) | null = null;
  /**
   * **Her way up or down by a ride's lift**, where that is her way rather than
   * the stairs (`world/lift/RideLifts.ts`'s `byLift`): given where a walk is
   * for, the lift's door to walk to instead — the lift carries her on from
   * there — or null to walk there as ever. Asked of a tap and of every routed
   * walk; a scripted one is the game's and goes where it says.
   */
  byLift: ((x: number, y: number, z: number) => { readonly x: number; readonly y: number; readonly z: number } | null) | null = null;
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly hit = new Vector3();
  private readonly target = new Vector3();
  /**
   * **Where a tap means with the jet pack on** (Jim plays on his phone: every
   * feature works by touch alone): the first thing under the finger, whether
   * or not she could walk there — a roof, or the air past a battlement.
   * On her feet she walks where a tap has always sent her; once she flies she
   * heads straight here ({@link flyOn}). Null for none.
   */
  private aim: Vector3 | null = null;
  private aimSpace = '';
  /** The aim is the very spot she was walking to, so she walks on to it when she lands. */
  private aimWalks = false;
  private wasFlying = false;
  /** The aim is up on something right by her: she waits for the jet pack rather than walk round, or in at its door. */
  private aimWaits = false;
  /** The height of what the finger is on: she climbs past it before she sets off across. */
  private readonly aimTop = new Vector3();
  /** Seconds until a finger that is held is asked again where it points. */
  private steerWait = 0;
  /** Where the held finger last was, and how long it has been down; null with none. */
  private steeredAt: ScreenPoint | null = null;
  private steeredFor = 0;

  /**
   * The current route, as `x, z` pairs. Allocated once and overwritten in
   * place — planning a walk must not make garbage, and neither must walking it.
   */
  private readonly route = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
  /** Per waypoint of {@link route}: 1 where she reaches it by a hop from the one before (`NavGrid.lastRouteJumps`). */
  private readonly routeJumps = new Uint8Array(MAX_ROUTE_WAYPOINTS);
  /** Per waypoint of {@link route}: the height of the floor it stands on. */
  private readonly routeHeights = new Float32Array(MAX_ROUTE_WAYPOINTS);
  /** Seconds before she may press jump again on this hop ({@link HOP_AGAIN_SECONDS}). */
  private hopWait = 0;
  /** Presses on the hop she is on ({@link HOP_TRIES}); a new leg or a new walk starts again. */
  private hopTries = 0;
  /** Where she stood when the route was planned: the take-off of a hop to its first waypoint. */
  private routeFromX = 0;
  private routeFromZ = 0;
  private routeLength = 0;
  private routeIndex = 0;
  private replansLeft = 0;
  /** Whether this stall ({@link sinceProgress}) has had its early re-plan ({@link REPLAN_SECONDS}). */
  private replannedThisStall = false;
  /** The route on its way ({@link request}) is that early re-plan's, so its landing keeps the stall clock and the speed-up. */
  private replanAsked = false;
  /** Whether this stall has had its hop ({@link HOP_SECONDS}). */
  private hoppedThisStall = false;
  /**
   * Her route, asked of {@link routes} and written into {@link route} when it
   * is answered. While it is {@link RouteRequest.pending} the route is empty
   * and she walks straight at the target — see the file comment.
   */
  private readonly request = new RouteRequest(ROUTE_PRIORITY.player, this.route);
  /** Room for whoever is coming the other way ({@link Passing}). */
  private readonly passing = new Passing(ROUTE_PRIORITY.player);
  private readonly followed = { points: this.route, jumps: this.routeJumps, heights: this.routeHeights };

  private active = false;
  private scripted: ScriptedWalk | null = null;
  /** A walk her hands may not fight ({@link walkFor}): who is told how it ended. */
  private handsOff: ((arrived: boolean) => void) | null = null;
  /** That walk shows no marker ({@link walkFor}'s `quiet`). */
  private quietWalk = false;
  /** The rest of that walk's waypoints, after the one she is walking to now. */
  private readonly handsOffWay: { x: number; y: number; z: number }[] = [];
  /** Each of its waypoints reached, on to the next; taken over or stuck, {@link cancel} hands her back. */
  private readonly handsOffStep: ScriptedWalk = {
    onArrive: () => {
      const next = this.handsOffWay.shift();
      if (next) this.walkOn(next.x, next.y, next.z, this.handsOffStep);
    },
    onAbandon: () => undefined,
  };
  private bestDistance = Infinity;
  private sinceProgress = 0;
  /** Set by a double-tap. Holds the `sprint` action for as long as we seek. */
  private running = false;
  /**
   * **A long journey fast-forwards the world** (`tapDash.ts` owns the curve,
   * `timeWarp.ts` the easing). How many times real time this journey cruises
   * at, judged once on the whole route when it is planned — 1 for a journey of
   * 1.5 s or less at a walk, and for every scripted walk, which keeps its own
   * pace. She herself always walks.
   */
  private cruiseBoost = 1;
  /**
   * The time scale asked for now: {@link cruiseBoost}, eased down to real time
   * over the last couple of metres (`dashBoostNow`). Read through
   * {@link timeScale} by `Game.tick` at the start of every frame.
   */
  private boost = 1;

  private readonly player: Player;
  private readonly camera: IsoCamera;
  private readonly input: PlayerControls & NavigationAssist;
  private readonly navGrid: NavGrid;
  /**
   * What a tap is picked against: the floors of the physics world her route
   * map is laid from (`NavGrid.floorBelow`), so the spot a tap lands on is a
   * floor the router knows.
   */
  private readonly floors = (x: number, z: number, y: number): number => this.navGrid.floorBelow(x, z, y);
  private readonly reachable = (x: number, y: number, z: number): boolean => {
    const at = this.player.position;
    return this.navGrid.canReach(at.x, at.z, at.y, x, z, y);
  };

  /**
   * **Where a tap along `ray` lands**, written into `out`; false for none.
   * The one owner of the question, for a tap and for an instrument asking
   * what a tap would do: the floors of her route map, the visible ceiling,
   * and a surface she cannot walk to looked through (`pickWalkable.ts`).
   */
  pick(ray: Ray, out: Vector3): boolean {
    return pickWalkablePoint(ray, this.floors, this.visibleCeiling(), out, this.reachable);
  }
  /**
   * The height above which surfaces are hidden from the player — the castle
   * cutaway's fact, `Infinity` everywhere everything is on show. The pick
   * tests the ray against the topmost surface *below* this, so a tap lands
   * on what the child can see and never on a floor the fade has removed.
   */
  private readonly visibleCeiling: () => number;
  /**
   * Who answers her routes a slice a frame — `Game`'s, so no frame spends more
   * than its budget finding her way. `null` plans synchronously, exactly as
   * this class always did: what a check driving the navigator on its own gets.
   */
  private readonly routes: RouteScheduler | null;

  constructor(
    player: Player,
    camera: IsoCamera,
    input: PlayerControls & NavigationAssist,
    navGrid: NavGrid,
    /**
     * The height above which surfaces are hidden from the player — the castle
     * cutaway's fact, `Infinity` everywhere everything is on show. The pick
     * tests the ray against the topmost surface *below* this, so a tap lands
     * on what the child can see and never on a floor the fade has removed.
     */
    visibleCeiling: () => number = () => Infinity,
    /** See {@link routes}. */
    routes: RouteScheduler | null = null,
  ) {
    this.player = player;
    this.camera = camera;
    this.input = input;
    this.navGrid = navGrid;
    // Her routes may hop (`NavGrid.findRoute`'s `free`); her companions' and
    // the crowd's never do.
    this.request.free = true;
    this.request.passing = true;
    navGrid.reachAnchor = player.position;
    this.visibleCeiling = visibleCeiling;
    this.routes = routes;
  }

  /** True while her route has been asked for and not yet answered. */
  get routePending(): boolean {
    return this.request.pending;
  }

  /** The tap marker's geometry. Add it to the scene once, at construction. */
  get group(): TapMarker['root'] {
    return this.marker.root;
  }

  /**
   * Handles a tap at a screen position.
   *
   * A double-tap (`point.doubleTap`) runs there instead of walking — same
   * destination logic, same route, same arrive, just with `sprint` held for the
   * duration (see {@link update}). A plain second tap that misses the
   * double-tap window still retargets the walk exactly as it always has, which
   * now also means re-planning from wherever she has got to.
   *
   * Returns true if it found somewhere to go — the caller does not currently
   * care, but a "nope" sound will want to know one day.
   */
  handleTap(point: TapPoint): boolean {
    if (this.player.riding || this.handsOff) return false;

    // A finger on the park always beats a scripted walk: tapping somewhere while
    // the stairs are carrying you is exactly the "cancel" gesture.
    this.abandonScripted();

    this.aimAt(point);
    const to = this.tapTo;
    if (!this.destinationWith(this.aim, this.aimTop, this.hit, to)) return false;
    if (to.kind === 'fly' && this.aim) {
      const aim = this.aim;
      this.cancel();
      this.aim = aim;
      this.aimWaits = true;
      this.target.copy(aim);
      this.marker.show(aim.x, aim.y, aim.z, false, false);
      return true;
    }
    this.aimWalks = this.aim !== null && this.aim.distanceTo(this.hit) <= ARRIVE_RADIUS;

    // A tap that landed on a *thing* never reaches here: GAME_DESIGN.md's
    // SELECTION RULE gives `world/Selection.ts` first refusal, and a tap on
    // something selects it without walking anywhere (`Game`'s tap handler). So
    // by the time this runs, the tap is a place, and a place is walked to.
    this.near = null;
    // Through an interior's way out, if it landed in one: {@link destinationWith}.
    this.target.set(to.x, to.y, to.z);
    const lift = this.byLift?.(this.target.x, this.target.y, this.target.z) ?? null;
    if (lift) this.target.set(lift.x, lift.y, lift.z);

    this.active = true;
    this.journeys += 1;
    this.running = point.doubleTap;
    this.replansLeft = REPLAN_ATTEMPTS;
    this.hopTries = 0;
    // Planned before the marker is shown, because an unreachable destination
    // moves the target — and therefore the marker — to where she can get to.
    this.planRoute();
    this.beginLeg();
    this.planDash(false);
    this.marker.show(this.target.x, this.target.y, this.target.z, false, this.running);
    return true;
  }
  private readonly tapTo: TapDestination = { kind: 'walk', x: 0, y: 0, z: 0, reach: Infinity, through: false };

  /**
   * **Where a tap at `point` would send her**, into `out`, and nothing else:
   * she is sent nowhere and nothing she is doing is disturbed. False for a
   * tap that would do nothing. {@link handleTap} decides with the same steps
   * ({@link destinationWith}), so what this answers is what a tap does — but
   * for two things a tap settles only as she sets off: a wheelchair's way
   * round by a ride's lift, and the nearest place she can reach when her
   * route is planned (`planRoute`).
   */
  tapDestination(point: ScreenPoint, out: TapDestination): boolean {
    out.reach = Infinity;
    out.through = false;
    if (this.player.riding || this.handsOff) return false;
    const aim = this.aimFor(point, false, this.askedAim, this.askedTop) ? this.askedAim : null;
    return this.destinationWith(aim, this.askedTop, this.askedHit, out);
  }
  private readonly askedAim = new Vector3();
  private readonly askedTop = new Vector3();
  private readonly askedHit = new Vector3();

  /**
   * The one owner of where a tap goes, for {@link handleTap} and
   * {@link tapDestination}: along the ray {@link aimFor} has just set, with
   * `aim` the place to fly to it found, if any. The floor it lands on is left
   * in `hit`.
   */
  private destinationWith(aim: Vector3 | null, aimTop: Vector3, hit: Vector3, out: TapDestination): boolean {
    const { ray } = this.raycaster;
    const found = this.pick(ray, hit);
    out.reach = found ? ray.origin.distanceTo(hit) : Infinity;
    out.through = false;
    if (!found) {
      if (!aim) return false;
      hit.copy(aim);
    }
    if (hit.distanceTo(this.player.position) > MAX_TARGET_DISTANCE) return false;
    if (aim && this.climbLeft(aimTop) > FLY_UP_FROM && aim.distanceTo(this.player.position) < FLY_NEAR) {
      out.kind = 'fly';
      out.x = aim.x;
      out.y = aim.y;
      out.z = aim.z;
      return true;
    }
    out.kind = 'walk';
    out.x = hit.x;
    out.y = hit.y;
    out.z = hit.z;
    // A tap in an interior's way out walks her on through it
    // (`entities/doorwayTap.ts`): the trigger band, not the tapped floor, is
    // where the walk has to end.
    const through = this.throughDoorway?.(hit.x, hit.y, hit.z) ?? null;
    if (through) {
      out.through = true;
      out.x = through.x;
      out.z = through.z;
    }
    return true;
  }

  /**
   * Takes a place on the screen as where to fly to, should she take off
   * ({@link aim}), and sends her nowhere. Also for a tap that selected a thing.
   */
  aimAt(point: ScreenPoint): void {
    this.aimWith(point, false);
  }

  /** `level`: where the finger is at her own height — from her to it is the way it is from her on the screen — not the thing under it. */
  private aimWith(point: ScreenPoint, level: boolean): void {
    this.aim = null;
    this.aimWalks = false;
    this.aimWaits = false;
    if (!this.aimFor(point, level, this.aimPoint, this.aimTop)) return;
    this.aim = this.aimPoint;
    this.aimSpace = spaceAt(this.player.position.x, this.player.position.z);
  }

  /**
   * {@link aimWith}'s answer into `at`, and what is under it into `top`,
   * keeping nothing: false for nowhere to fly to. Sets {@link raycaster} to
   * the ray through `point` either way.
   */
  private aimFor(point: ScreenPoint, level: boolean, at: Vector3, top: Vector3): boolean {
    this.ndc.set(point.ndcX, point.ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera.camera);
    if (!this.player.canFlyHere || this.player.riding || this.handsOff) return false;
    const ray = this.raycaster.ray;
    const { x, y, z } = this.player.position;
    const found = pickWalkablePoint(ray, this.floors, this.visibleCeiling(), at);
    if (found) top.copy(at);
    else top.set(x, -Infinity, z);
    if (level || !found) {
      // Past the edge of everything: that way, level with the floor under her.
      const down = ((level ? y : this.player.feetSurfaceAt(at).y) - ray.origin.y) / ray.direction.y;
      if (!(down > 0)) return false;
      ray.at(down, at);
    }
    if (Math.hypot(at.x - x, at.z - z) > MAX_TARGET_DISTANCE) return false;
    if (!level) this.ontoRoof?.(at);
    return true;
  }
  private readonly aimPoint = new Vector3();
  /** Moves a tap on the edge of a roof in over it, to fly to (`roofCrossing.ts`). */
  ontoRoof: ((at: Vector3) => void) | null = null;

  /**
   * **A finger held on the park while she holds the hop button**: she goes
   * where it points, for as long as it is there — on her feet as a tap would
   * send her, in the air the way it is from her on the screen. Every frame,
   * `null` once it has lifted; it asks a few times a second. She stops with it,
   * unless it was only a tap: then she goes to what it tapped.
   */
  steer(point: ScreenPoint | null, dt: number): void {
    if (!point) {
      const last = this.steeredAt;
      if (!last) return;
      this.steeredAt = null;
      this.steerWait = 0;
      if (this.steeredFor > STEER_TAP_SECONDS) this.cancel();
      else if (this.player.isFlying) this.aimAt(last);
      return;
    }
    if (!this.steeredAt) this.steeredFor = 0;
    this.steeredFor += dt;
    this.steeredAt = point;
    this.steerWait -= dt;
    if (this.steerWait > 0) return;
    this.steerWait = STEER_SECONDS;
    if (this.player.riding || this.handsOff) return;
    if (this.player.isFlying) {
      this.aimWith(point, true);
      return;
    }
    if (this.player.isAirborne) return;
    this.steerFrom.copy(this.hit);
    this.ndc.set(point.ndcX, point.ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera.camera);
    const walking = this.active || this.aimWaits || this.planarDistance() <= ARRIVE_RADIUS;
    const same = walking && this.pick(this.raycaster.ray, this.hit) && this.hit.distanceTo(this.steerFrom) < ARRIVE_RADIUS;
    if (same) this.hit.copy(this.steerFrom);
    else this.handleTap({ ...point, doubleTap: false });
  }
  private readonly steerFrom = new Vector3();

  /** In the air with somewhere to fly to: straight there, over whatever is between. True while it has her. */
  private flyOn(dt: number, elapsed: number): boolean {
    const { x, z } = this.player.position;
    if (this.aim && (this.input.manualMoveActive || !this.player.canFlyHere || spaceAt(x, z) !== this.aimSpace)) this.cancel();
    const flying = this.player.isFlying && !this.player.riding && this.aim !== null;
    if (!flying || !this.aim) {
      if (!this.wasFlying) return false;
      this.wasFlying = false;
      // Down again: on to where she was walking, or she is where she flew to.
      if (this.aim && this.aimWalks && this.planarDistance() > ARRIVE_RADIUS) {
        this.planRoute();
        this.beginLeg();
      } else this.cancel();
      return false;
    }
    if (!this.wasFlying) {
      this.wasFlying = true;
      this.near = null;
      this.abandonScripted();
      this.forgetRoute();
      this.endDash();
      this.routeLength = 0;
      this.routeIndex = 0;
      this.active = true;
      this.marker.show(this.aim.x, this.aim.y, this.aim.z, false, false);
    }
    this.target.copy(this.aim);
    const distance = this.planarDistance();
    // Up first, then across: straight at a wall is under whatever hangs over it.
    const climbing = this.player.verticalSpeed > CLIMBING_SPEED && this.climbLeft() > -CLEAR_OVER;
    if (climbing || distance <= ARRIVE_RADIUS) this.input.setNavigationMove(0, 0);
    else this.seek(this.target.x - x, this.target.z - z, distance >= SLOW_RADIUS ? 1 : MIN_APPROACH + (1 - MIN_APPROACH) * (distance / SLOW_RADIUS));
    this.marker.moveTo(this.target.x, this.target.y, this.target.z);
    this.drawMarker(dt, elapsed, true);
    return true;
  }

  /** How far over her feet what she aims at is, metres, along her own up; -Infinity for nothing there. */
  private climbLeft(aimTop: Vector3 = this.aimTop): number {
    if (aimTop.y === -Infinity) return -Infinity;
    const { position } = this.player;
    upFor(position.x, position.y, position.z, _up);
    return _up.dot(_over.subVectors(aimTop, position));
  }

  /** Holds the stick that way, world metres, `throttle` of the way over. */
  private seek(dx: number, dz: number, throttle: number): void {
    const inverse = throttle / Math.max(Math.hypot(dx, dz), 1e-4);
    const worldX = dx * inverse;
    const worldZ = dz * inverse;
    this.input.setNavigationMove(
      worldX * this.camera.right.x + worldZ * this.camera.right.z,
      worldX * this.camera.forward.x + worldZ * this.camera.forward.z,
    );
  }

  /**
   * Walks to a world point on somebody else's orders, with no tap involved.
   *
   * The marker still appears, because a child watching their character set off
   * on its own should be able to see where it thinks it is going.
   *
   * Routed when nobody is scripting it — which is what makes pressing a place
   * on the park map (`ui/ParkMap.ts`) walk round the scenery for free, on the
   * same code path a tap uses. A `scripted` walk is left alone; see
   * {@link ScriptedWalk}.
   */
  navigateTo(x: number, y: number, z: number, scripted?: ScriptedWalk): void {
    if (this.player.riding || this.handsOff) return;
    this.walkOn(x, y, z, scripted);
  }

  /**
   * **As near to a spot on the park map as she can get** (`ui/ParkMap.ts`):
   * the spot itself if she can stand there, else the nearest place beside it
   * she can walk to (`NavGrid.nearestReachable`). Never refused.
   *
   * Her route map is nearly always laid from where she stands already. Just out
   * of a door it is not: she sets off for the spot itself at once, and is
   * turned to the place beside it, if that is not the same, when it is
   * ({@link update}). Any other walk, or her hands, forget it.
   */
  navigateNear(x: number, z: number): void {
    if (this.player.riding || this.handsOff) return;
    const near = { x, z, waited: 0 };
    this.near = near;
    this.setOffNear(0);
    if (this.near !== near) return;
    this.walkOn(x, terrainHeight(x, z), z);
    this.near = near;
  }

  private setOffNear(dt: number): void {
    const near = this.near;
    if (!near) return;
    near.waited += dt;
    const { x, y, z } = this.player.position;
    // With no scheduler to lay the flood over the frames, or one kept from it, it is laid here.
    const now = this.routes === null || near.waited > NEAR_WAIT_SECONDS;
    const spot = this.navGrid.nearestReachable(x, z, y, near.x, near.z, terrainHeight, now ? Infinity : performance.now());
    if (spot === 'wait') return;
    this.near = null;
    // Off to that very place already.
    if (near.waited > 0 && this.active && (!spot || (spot.x === near.x && spot.z === near.z))) return;
    if (spot) this.walkOn(spot.x, spot.y, spot.z);
    else this.walkOn(near.x, terrainHeight(near.x, near.z), near.z);
  }

  /** {@link navigateTo}, at a run, as a double-tap goes. */
  runTo(x: number, y: number, z: number): void {
    if (this.player.riding || this.handsOff) return;
    this.running = true;
    this.walkOn(x, y, z);
  }

  /** Counts the places she has been sent, by a tap or by the game: whoever sent her can tell that somebody else has since. */
  journeys = 0;

  /** The spot {@link navigateNear} was asked for, until she sets off for it. */
  private near: { readonly x: number; readonly z: number; waited: number } | null = null;

  /** {@link navigateTo}'s walk, for it and for each leg of a {@link walkFor}. */
  private walkOn(x: number, y: number, z: number, scripted?: ScriptedWalk): void {
    this.near = null;
    this.aim = null;
    this.abandonScripted();
    this.scripted = scripted ?? null;
    const lift = scripted ? null : (this.byLift?.(x, y, z) ?? null);
    if (lift) this.target.set(lift.x, lift.y, lift.z);
    else this.target.set(x, y, z);
    this.active = true;
    this.journeys += 1;
    this.replansLeft = REPLAN_ATTEMPTS;
    this.hopTries = 0;

    this.routeLength = 0;
    this.routeIndex = 0;
    // Whatever was being asked for the last destination is not wanted now.
    this.forgetRoute();
    if (!scripted) this.planRoute();

    this.beginLeg();
    this.planDash(scripted !== undefined);
    if (this.quietWalk) this.marker.hide();
    else this.marker.show(this.target.x, this.target.y, this.target.z, true);
  }

  /**
   * **A walk the game makes for her that her hands do not fight**: along
   * `way`, a scripted walk ({@link ScriptedWalk}) one waypoint at a time, as
   * the stair ride's, without slowing at the corners. While it lasts the keys
   * and the stick move nothing (`NavigationAssist.holdMovement`), and a tap, a chip
   * or the map does not retarget it. The Skyride's walk off the ride, through
   * its exit gate and down its stairs to the ground (Jim, 19 Dec 2026: *"they
   * auto-walk off the stairs to the bottom"*) — scripted, not routed, as her
   * route map is baked with the gate shut. `done` is told once: `true` on
   * arriving, `false` however else it ends — stuck, or cancelled — and she
   * has the controls back either way, where she stands. False, and `done`
   * never told, if no walk started.
   *
   * `quiet`: no marker — a step she takes on through a doorway
   * (`Game.throughDoor`) goes nowhere a ring on the floor would explain.
   */
  walkFor(way: readonly Readonly<{ x: number; y: number; z: number }>[], done: (arrived: boolean) => void, quiet = false): boolean {
    const first = way[0];
    if (!first || this.player.riding || this.handsOff) return false;
    this.handsOffWay.length = 0;
    for (const point of way.slice(1)) this.handsOffWay.push({ x: point.x, y: point.y, z: point.z });
    this.quietWalk = quiet;
    this.walkOn(first.x, first.y, first.z, this.handsOffStep);
    this.handsOff = done;
    this.input.holdMovement(true);
    return true;
  }

  /** Her hands back, and whoever asked for the walk told how it ended — once. */
  private releaseHands(arrived: boolean): void {
    const done = this.handsOff;
    if (!done) return;
    this.handsOff = null;
    this.quietWalk = false;
    this.input.holdMovement(false);
    done(arrived);
  }

  /**
   * False on a stride whose marker animation nobody will see — set by
   * `FrameStrides` while a fast-forwarded frame is cut into strides, so the marker is
   * animated once a frame. The skipped strides' time is carried over.
   */
  drawThisUpdate = true;
  private markerSeconds = 0;

  private drawMarker(dt: number, elapsed: number, walking: boolean): void {
    this.markerSeconds += dt;
    if (!this.drawThisUpdate) return;
    this.marker.update(this.markerSeconds, elapsed, walking);
    this.markerSeconds = 0;
  }

  /** The floor a tap would land on at (x, z): the highest no more than a step over `y`, as {@link pick} finds floors. */
  floorAt(x: number, z: number, y: number): number {
    return this.floors(x, z, y);
  }

  /** Can she walk to (x, y, z) from where she stands, by her route map: what {@link pick} asks of a floor before a tap lands on it. */
  canWalkTo(x: number, y: number, z: number): boolean {
    return this.reachable(x, y, z);
  }

  /** Can a tap on the park move her at all: she is not on a ride, and the game is not walking her somewhere. */
  get takesTaps(): boolean {
    return !this.player.riding && !this.handsOff;
  }

  /** True while the character is walking somewhere it was told to, or about to ({@link navigateNear}). */
  get isNavigating(): boolean {
    return this.active || this.near !== null;
  }

  /** Where she is walking to — the marker's spot — or `null` when she is not. */
  get destination(): Readonly<Vector3> | null {
    return this.active ? this.target : null;
  }

  /**
   * **The way she is about to walk**, as `x, z` pairs into `out` from her
   * feet: on along the leg she is walking, each waypoint after it, and the
   * destination, cut off `reach` metres along. Returns how many points it
   * wrote (pairs, her feet included); 0 when she is not walking anywhere.
   * Her line reads it to get out of her way before she gets there
   * (`Parade.watchWayAhead`). Allocates nothing once `out` has grown.
   */
  wayAhead(out: number[], reach: number): number {
    out.length = 0;
    if (!this.active) return 0;
    let x = this.player.position.x;
    let z = this.player.position.z;
    out.push(x, z);
    let left = reach;
    const last = this.routeLength;
    for (let i = this.routeLength === 0 ? last : this.routeIndex; i <= last && left > 1e-6; i += 1) {
      const nx = i < last ? (this.route[i * 2] ?? this.target.x) : this.target.x;
      const nz = i < last ? (this.route[i * 2 + 1] ?? this.target.z) : this.target.z;
      const d = Math.hypot(nx - x, nz - z);
      if (d < 1e-6) continue;
      const t = Math.min(1, left / d);
      x += (nx - x) * t;
      z += (nz - z) * t;
      out.push(x, z);
      left -= d * t;
    }
    return out.length / 2;
  }

  /** True while the current journey is one the world is fast-forwarded through. */
  get dashing(): boolean {
    return this.active && this.cruiseBoost > 1;
  }

  /**
   * **How many times real time the world should run this frame** — 1 unless a
   * long journey is under way. `Game.tick` reads it at the start of a frame,
   * before anything steers, and hands it to `TimeWarp`, which eases into it. A
   * thumb on the controls or a ride ends the journey later this same frame
   * ({@link update}), so it is 1 for them already: what she pressed is never
   * fast-forwarded.
   */
  get timeScale(): number {
    if (!this.active || this.input.manualMoveActive || this.player.riding) return 1;
    return this.boost;
  }

  /**
   * How many strides `Game.tick` should split a frame of `dt` game seconds
   * into: 1 unless a journey is being fast-forwarded, and then enough that no
   * stride at her top speed is longer than `DASH_STRIDE`. See `tapDash.ts`'s
   * `dashSubsteps`.
   */
  stridesFor(dt: number): number {
    if (!this.dashing) return 1;
    const top = PLAYER_MAX_SPEED * (this.running ? PLAYER_SPRINT_MULTIPLIER : 1) * Math.max(1, this.player.speedMultiplier);
    return dashSubsteps(top, dt);
  }

  /** Drops the current destination. Called when the player takes over. */
  cancel(): void {
    this.near = null;
    this.aim = null;
    this.active = false;
    this.running = false;
    this.routeLength = 0;
    this.routeIndex = 0;
    this.forgetRoute();
    this.endDash();
    this.abandonScripted();
    this.input.setNavigationSprint(false);
    this.handsOffWay.length = 0;
    this.releaseHands(false);
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;

    if (this.near) {
      if (this.input.manualMoveActive || this.player.riding) this.near = null;
      else this.setOffNear(dt);
    }

    if (this.flyOn(dt, elapsed)) return;

    if (this.active) {
      // Hands on the controls always win, and a ride owns the character
      // outright — either way the destination is forgotten immediately.
      if (this.input.manualMoveActive || this.player.riding) this.cancel();
    }

    if (!this.active) {
      this.input.setNavigationMove(0, 0);
      this.endDash();
      this.drawMarker(dt, elapsed, this.aimWaits && this.aim !== null);
      return;
    }

    // Her route has been answered since the last frame: turn onto it here,
    // from wherever the straight walk has got her to.
    if (this.request.status === 'done') this.routeLanded();

    const distance = this.planarDistance();

    // Arrived means arrived **on the destination's level**: standing on the
    // deck directly above a tapped floor spot is planar-zero and three metres
    // wrong, and calling that "arrived" is exactly the shipped bug where the
    // marker jumped to the child's own feet. An unrouted walk (no lattice —
    // the pre-routing fallback) keeps the old planar-only rule, because its
    // target's level is wherever she already is. A walk whose route has not
    // been answered yet is a routed walk, so it is held to the level too.
    const levelGap = Math.abs(this.player.position.y - this.target.y);
    if (distance <= ARRIVE_RADIUS && ((this.routeLength === 0 && !this.request.pending) || levelGap <= MAX_LEVEL_GAP)) {
      this.arrive();
      this.drawMarker(dt, elapsed, false);
      return;
    }

    // --- corners ----------------------------------------------------------
    // Retire every waypoint already reached before deciding anything else, so a
    // route whose next two corners sit close together does not spend a frame
    // steering at one she is already standing on.
    while (this.routeIndex < this.routeLength - 1 && this.legDistance() <= WAYPOINT_RADIUS && this.landed()) {
      this.routeIndex += 1;
      this.hopTries = 0;
      this.beginLeg();
    }

    // --- hops -------------------------------------------------------------
    // On a hop, she jumps as she reaches its take-off or runs into what it
    // crosses, and again as she lands if she did not get over.
    this.hopWait = Math.max(0, this.hopWait - dt);
    if (
      this.hopLeg() &&
      this.hopWait === 0 &&
      this.hopTries < HOP_TRIES &&
      !this.player.isAirborne &&
      (this.player.blocked || this.nearTakeoff())
    ) {
      this.input.hopForNavigation();
      this.hopWait = HOP_AGAIN_SECONDS;
      this.hopTries += 1;
    }

    // --- passing ----------------------------------------------------------
    // The stall clock runs on: a way past somebody is the same walk.
    if (!this.request.pending && !this.player.isAirborne && !this.hopLeg()) {
      const { x, y, z } = this.player.position;
      const length = this.passing.step(dt, this.navGrid, this.routes, x, y, z, PLAYER_MAX_SPEED * this.player.speedMultiplier * this.player.leafDrag, this.followed, this.routeLength, this.routeIndex);
      if (length >= 0) {
        this.routeLength = length;
        this.routeIndex = 0;
        this.routeFromX = x;
        this.routeFromZ = z;
        this.bestDistance = this.legDistance();
      }
    }

    const onFinalLeg = this.routeIndex >= this.routeLength - 1;

    // --- stuck check ------------------------------------------------------
    const legDistance = this.legDistance();
    if (legDistance < this.bestDistance - PROGRESS_EPSILON) {
      this.bestDistance = legDistance;
      this.sinceProgress = 0;
      this.replannedThisStall = false;
      this.hoppedThisStall = false;
    } else if (!this.player.isAirborne && !this.request.pending) {
      // Held up is with a route: until one comes she walks straight at the
      // place, into whatever is there, and across the park on a slow device
      // that is a second or more. Nor does asking again bring it sooner.
      // And it is on her feet. In the air — her hop, a step down — nothing is
      // holding her, and a route asked from mid-air starts from no floor at
      // all (seed 9: re-planned at the top of her hop, it ended at her feet).
      this.sinceProgress += dt;
      if ((this.sinceProgress > HOP_SECONDS || this.player.blocked) && !this.hoppedThisStall) this.hopOntoTheMap();
      if (this.sinceProgress > REPLAN_SECONDS && !this.replannedThisStall && this.routeLength > 0) this.replanFromHere();
      if (this.sinceProgress > STUCK_SECONDS && !this.rescue()) {
        // Wedged against something no route gets round. Let go gracefully
        // rather than shivering against the wall, which is what a jittering
        // seek looks like.
        // Where she could not walk, she may yet fly.
        const aim = this.aim;
        this.cancel();
        this.aim = aim;
        this.input.setNavigationMove(0, 0);
        this.drawMarker(dt, elapsed, false);
        return;
      }
    }

    // --- seek + arrive ----------------------------------------------------
    const dx = this.legX() - this.player.position.x;
    const dz = this.legZ() - this.player.position.z;
    // Ease off for the destination only. Slowing for a corner she is merely
    // passing through reads as hesitation, and the corners have already been
    // smoothed down to the ones a person would actually turn at.
    // On ice from further off: she takes longer to stop.
    const slow = SLOW_RADIUS / this.player.grip;
    const throttle =
      !onFinalLeg || distance >= slow || this.handsOffWay.length > 0
        ? 1
        : MIN_APPROACH + (1 - MIN_APPROACH) * (distance / slow);

    // The stick is camera-relative, so project the world-space direction back
    // onto the camera's ground basis. Player.update turns it straight round
    // again — which is the point: it goes through the identical code path a
    // thumb on the stick does.
    this.seek(dx, dz, throttle);
    this.input.setNavigationSprint(this.running);
    // Eased back to real time over the last stretch, so the world is at its
    // own pace again where the walk's own easing into the marker starts
    // (`DASH_BRAKE_SECONDS`) — and before each hop, so the jump is taken in
    // real time, the one she was measured making.
    this.boost = dashBoostNow(this.cruiseBoost, Math.min(this.remainingRoute(), this.toNextHop()));

    this.marker.moveTo(this.target.x, this.target.y, this.target.z);
    this.drawMarker(dt, elapsed, !this.quietWalk);
  }

  dispose(): void {
    this.input.holdMovement(false);
    this.marker.dispose();
  }

  // -------------------------------------------------------------- internals

  /**
   * Asks `NavGrid` for a way to {@link target}, and deals with not getting one.
   *
   * Three outcomes, in the order they are handled:
   *
   * - **A route to the target.** Walk it.
   * - **No route, and no map either** — she is somewhere the lattice does not
   *   cover, which today means outside the current space's play bounds
   *   altogether. The route is left empty and every method below falls back to
   *   steering straight at the target: exactly the behaviour this class had
   *   before it could route at all, so never worse than before.
   * - **A route that stops short**, because the target cannot be reached from
   *   here. It ends at the closest place she can stand. If that is within
   *   {@link SHORTFALL_TOLERANCE} the target is kept as it was — the stand
   *   point beside a stall is meant to be walked into. Otherwise the
   *   destination *becomes* that closest point: the marker moves there, so a
   *   child can see where her character is really going, and the interaction is
   *   dropped, because arriving somewhere else must never press the button on a
   *   thing she never reached.
   *
   * With a scheduler ({@link routes}) the question is asked, and taken at once
   * if it is answered there and then (asked inside a frame, with budget left).
   * Otherwise the route stays empty, so every method below steers straight at
   * the target, until {@link update} finds it answered ({@link routeLanded}) —
   * for a tap, which arrives between frames, usually the very next frame.
   */
  private planRoute(): void {
    this.passing.drop();
    this.replanAsked = false;
    this.routeIndex = 0;
    this.routeLength = 0;
    const { x, y, z } = this.player.position;
    this.routeFromX = x;
    this.routeFromZ = z;
    if (this.routes) {
      this.routes.ask(this.request, this.navGrid, x, z, y, this.target.x, this.target.z, this.target.y);
      if (this.request.status === 'done') {
        this.request.status = 'idle';
        this.takeRoute(this.request.count, this.request.reachedGoal, this.request.endY, this.request.jumps, this.request.heights);
      }
      return;
    }
    const count = this.navGrid.findRoute(x, z, y, this.target.x, this.target.z, this.target.y, this.route, true, true);
    this.takeRoute(count, this.navGrid.lastRouteReachedGoal, this.navGrid.lastRouteEndY, this.navGrid.lastRouteJumps, this.navGrid.lastRouteHeights);
  }

  /**
   * A route has come back — `count` waypoints in {@link route}, whether they
   * reach the target, and the height they end at: walk it, and move the
   * destination when it ends somewhere else. The three outcomes are
   * {@link planRoute}'s.
   */
  private takeRoute(count: number, reachedGoal: boolean, endY: number, jumps: Uint8Array, heights: Float32Array): void {
    this.routeIndex = 0;
    this.routeLength = count;
    this.hopWait = 0;
    this.routeJumps.set(jumps);
    this.routeHeights.set(heights);
    if (count === 0) return;
    if (reachedGoal) {
      // Stand the destination on the level the route actually ends on — the
      // pick already put it there for a tap, and for a caller that passed a
      // guessed `y` (the park map passes the terrain's), this is what makes
      // the arrival check compare against the real floor.
      this.target.y = endY;
      return;
    }

    const endX = this.route[(count - 1) * 2] ?? this.target.x;
    const endZ = this.route[(count - 1) * 2 + 1] ?? this.target.z;
    // A shortfall is only "the stand point beside the stall" when it is short
    // on the **same level**. Ending nearby on another level — the deck edge
    // above a tapped floor spot — is a genuinely different place, and the
    // destination honestly becomes where she can actually get to.
    if (
      Math.hypot(endX - this.target.x, endZ - this.target.z) <= SHORTFALL_TOLERANCE &&
      Math.abs(endY - this.target.y) <= MAX_LEVEL_GAP
    ) {
      return;
    }

    this.target.set(endX, endY, endZ);
  }

  /**
   * Her route, asked for on an earlier frame, has been answered: take it, and
   * start the leg and the journey's pace over from where she now stands. The
   * speed-up is judged here, on the route, never on the straight walk before it.
   */
  private routeLanded(): void {
    this.request.status = 'idle';
    this.takeRoute(this.request.count, this.request.reachedGoal, this.request.endY, this.request.jumps, this.request.heights);
    if (this.replanAsked) {
      // The early re-plan's ({@link REPLAN_SECONDS}): the same walk, so the
      // stall clock runs on and the speed-up stays as judged.
      this.replanAsked = false;
      this.bestDistance = this.legDistance();
      return;
    }
    this.beginLeg();
    this.planDash(this.scripted !== null);
  }

  /** Forgets a route asked for and not yet answered — the walk it was for is over. */
  private forgetRoute(): void {
    this.passing.drop();
    this.replanAsked = false;
    if (this.routes) this.routes.cancel(this.request);
    else this.request.status = 'idle';
  }

  /**
   * One more try at a route, from wherever the stuck walk has ended up.
   *
   * Returns false when there is nothing left to try, which is the caller's cue
   * to give the character back to the child.
   */
  /**
   * The early re-plan ({@link REPLAN_SECONDS}): a fresh route from where she
   * stands, walked from its first waypoint. Not a {@link rescue} — no attempt
   * spent, the stall clock left running, the speed-up left as judged.
   */
  private replanFromHere(): void {
    this.replannedThisStall = true;
    this.planRoute();
    this.replanAsked = this.request.pending;
    this.bestDistance = this.legDistance();
  }

  private rescue(): boolean {
    if (this.replansLeft <= 0) return false;

    this.replansLeft -= 1;
    this.planRoute();
    this.beginLeg();
    // Asked and not answered yet is a route on its way, not no route.
    return this.routeLength > 0 || this.request.pending;
  }

  /** Starts the stuck timer over for whichever waypoint is now being walked to. */
  private beginLeg(): void {
    this.bestDistance = this.legDistance();
    this.sinceProgress = 0;
    this.replannedThisStall = false;
    this.hoppedThisStall = false;
  }

  /**
   * The hop ({@link HOP_SECONDS}): held up on the first leg of a route, from
   * somewhere her map does not let her stand or no route passes through, she hops —
   * her own jump — and the seek
   * carries her over whatever she was pressed into.
   */
  private hopOntoTheMap(): void {
    this.hoppedThisStall = true;
    if (this.routeLength === 0 || this.routeIndex !== 0) return;
    const { x, y, z } = this.player.position;
    if (this.navGrid.isOpenAt(x, z, y)) return;
    this.input.hopForNavigation();
  }

  /** True while the waypoint she is walking to is reached by a hop from the one before. */
  private hopLeg(): boolean {
    return this.routeLength > 0 && this.routeJumps[this.routeIndex] === 1;
  }

  /** Where the hop she is on takes off: the waypoint before, or where she stood when the route was planned. */
  private takeoffX(): number {
    return this.routeIndex === 0 ? this.routeFromX : (this.route[(this.routeIndex - 1) * 2] ?? this.routeFromX);
  }

  private takeoffZ(): number {
    return this.routeIndex === 0 ? this.routeFromZ : (this.route[(this.routeIndex - 1) * 2 + 1] ?? this.routeFromZ);
  }

  /** Within {@link HOP_TAKEOFF_REACH} of the take-off of the hop she is on. */
  private nearTakeoff(): boolean {
    const p = this.player.position;
    return Math.hypot(this.takeoffX() - p.x, this.takeoffZ() - p.z) <= HOP_TAKEOFF_REACH;
  }

  /**
   * On her feet, on the level of the waypoint she is walking to — which is
   * what reaching a hop's landing means: under it, or pressed against what
   * she is hopping beside it, is not there yet.
   */
  private landed(): boolean {
    if (!this.hopLeg()) return true;
    return !this.player.isAirborne && Math.abs(this.player.position.y - (this.routeHeights[this.routeIndex] ?? 0)) <= MAX_LEVEL_GAP;
  }

  /**
   * Metres along the route to the take-off of the next hop ahead; 0 on a hop,
   * `Infinity` with none ahead. What the dash eases down to, as it does to the
   * marker ({@link update}).
   */
  private toNextHop(): number {
    if (this.routeLength === 0) return Infinity;
    if (this.hopLeg()) return 0;
    let total = this.legDistance();
    const route = this.route;
    for (let index = this.routeIndex; index < this.routeLength - 1; index += 1) {
      if (this.routeJumps[index + 1] === 1) return total;
      total += Math.hypot(
        (route[index * 2 + 2] ?? 0) - (route[index * 2] ?? 0),
        (route[index * 2 + 3] ?? 0) - (route[index * 2 + 1] ?? 0),
      );
    }
    return Infinity;
  }

  /**
   * The point currently being walked *at* — the next unretired waypoint, or the
   * destination itself when there is no route (see {@link planRoute}).
   */
  private legX(): number {
    if (this.routeLength === 0) return this.target.x;
    return this.route[this.routeIndex * 2] ?? this.target.x;
  }

  private legZ(): number {
    if (this.routeLength === 0) return this.target.z;
    return this.route[this.routeIndex * 2 + 1] ?? this.target.z;
  }

  private legDistance(): number {
    return Math.hypot(
      this.legX() - this.player.position.x,
      this.legZ() - this.player.position.z,
    );
  }

  private planarDistance(): number {
    return Math.hypot(
      this.target.x - this.player.position.x,
      this.target.z - this.player.position.z,
    );
  }

  /**
   * Arrived.
   *
   * Nothing is fired on arrival any more. Walking somewhere used to press the
   * button on whatever you had tapped, which is half of what the SELECTION RULE
   * came to stop; a walk that ends in an action is now one a chip explicitly
   * asked for, and `world/Selection.ts` runs it (see its `commit`).
   */
  private arrive(): void {
    this.input.setNavigationMove(0, 0);
    this.endDash();

    // Take the handler off first: `onArrive` is how the stair ride queues its
    // *next* waypoint, and it must not be abandoned by the cancel below.
    const scripted = this.scripted;
    this.scripted = null;
    this.active = false;
    this.routeLength = 0;
    this.routeIndex = 0;
    this.forgetRoute();
    scripted?.onArrive();
    // Unless that was a corner of a walk the game is making, and she is on to the next.
    if (!this.active) this.releaseHands(true);
  }

  /**
   * Judges the journey just planned: how much faster than real time it cruises
   * (`dashBoost`), on the length of the whole route from where she stands. A
   * scripted walk is never fast-forwarded — a stair ride's pace is the ride's —
   * and nor is a walk whose route has not been answered yet: real time until
   * it has.
   */
  private planDash(scripted: boolean): void {
    this.cruiseBoost = scripted || this.request.pending ? 1 : dashBoost(this.remainingRoute());
    this.boost = dashBoostNow(this.cruiseBoost, this.remainingRoute());
  }

  /** No speed-up any more: the next frame is real time ({@link timeScale}). */
  private endDash(): void {
    this.cruiseBoost = 1;
    this.boost = 1;
  }

  /**
   * Metres still to go along the route: to the next waypoint, along every leg
   * after it, and from the last waypoint to the destination (a route that
   * stops just short of a stand point). Straight to the target with no route.
   * At most `MAX_ROUTE_WAYPOINTS` additions; allocates nothing.
   */
  private remainingRoute(): number {
    if (this.routeLength === 0) return this.planarDistance();
    let total = this.legDistance();
    const route = this.route;
    for (let index = this.routeIndex; index < this.routeLength - 1; index += 1) {
      total += Math.hypot(
        (route[index * 2 + 2] ?? 0) - (route[index * 2] ?? 0),
        (route[index * 2 + 3] ?? 0) - (route[index * 2 + 1] ?? 0),
      );
    }
    const last = (this.routeLength - 1) * 2;
    total += Math.hypot(this.target.x - (route[last] ?? this.target.x), this.target.z - (route[last + 1] ?? this.target.z));
    return total;
  }

  /** Tells a scripted walk it has been taken over, once and once only. */
  private abandonScripted(): void {
    const scripted = this.scripted;
    if (!scripted) return;
    this.scripted = null;
    scripted.onAbandon();
  }
}
