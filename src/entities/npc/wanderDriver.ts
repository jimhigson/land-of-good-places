import type { Rng } from '../../core/mathUtils';
import { createBlinkClock, type BlinkClock } from '../../art/style/faceLife';
import { clamp01 } from '../../core/mathUtils';
import { RUN_INTENT, type CharacterDriver, type CharacterIntent, type DriverContext } from './driver';
import type { PoiGraph } from './poiGraph';
import { SPACE_GARDEN, spaceAt } from '../../world/spaces';
import { Journey, type RoutePlanner } from './journey';
import type { Portal } from './portals';
// The things a child does instead of wandering. See `activities/activity.ts`
// for what an `Activity` is and why it has the shape it has; this file keeps
// only the wander core and the small amount of glue that runs them.
import type { Activity, ActivityBudget, ActivityHold, ActivityHost, Rejoin } from './activities/activity';
import { TreeClimb, type ClimbPhase, type ClimberBudget } from './activities/treeClimb';
import { BusArrival } from './activities/busArrival';
import { TrainTrip } from './activities/trainTrip';
import { CruiserTrip } from './activities/cruiserTrip';
import { THRILL_RIDES, thrillRideService, type ThrillRideName } from '../../world/thrillRide/service';
import { ChatToPlayer } from './activities/chatToPlayer';
import { FacePaintVisit } from './activities/facePaintVisit';
import { BallPitPlay } from './activities/ballPitPlay';
import { SnowballFight } from './activities/snowballFight';
import { OutTogether } from './activities/outTogether';
import type { Outing } from './together/outing';
import { FURTHEST } from './together/numbers';
import type { NpcCharacter } from './NpcCharacter';
import type { Attraction } from './attractions';
import { RoofSlideTrip } from './activities/roofSlideTrip';
// Chatting: the budget is handed to every driver by `NpcSystem`; the state
// machine itself lives in `activities/chatToPlayer.ts`.
import type { ChatBudget } from './chatActivity';
import type { ClimbableTreeSeed } from '../../world/Scenery';

/**
 * A child with somewhere to be — and, since issue #350, somewhere in
 * particular.
 *
 * This is the only driver the game ships with, and it is a behaviour script
 * rather than anything clever: **pick an attraction, walk there on the
 * player's own pathfinding, and when you arrive pick another one.**
 * Everything that makes it read as a child rather than as a patrolling guard
 * is in the decisions around that:
 *
 * - **Stop at the good bits.** You have walked all the way to the Space Ferris
 *   Wheel; you look at it. An arrival earns a pause, and during a pause the
 *   child looks around instead of standing to attention.
 * - **Sometimes run.** A whole park of children moving at one speed looks like
 *   a screensaver. A fifth of trips are run, chosen per trip so the change of
 *   pace happens where a child has just decided something.
 * - **Say where you are going.** One time in five, out loud, in the same
 *   speech bubble a chat uses — "I'm going to the Dodgems!".
 * - **Notice the player.** Come near and a child may wave; hop near one and
 *   they will hop back. That is the entire social system and it is worth more
 *   than it costs.
 *
 * ## What used to be here, and why it is gone
 *
 * Until #350 this walked a **non-backtracking random walk** on {@link PoiGraph}:
 * `chooseNext()` took a uniformly random neighbour of the current node that was
 * not the previous one, and `target` meant *the next waypoint, one edge away*.
 * There was no destination anywhere in the system.
 *
 * That is why the whole crowd ended up in one place. A random walk is
 * diffusive: its occupancy converges on a distribution proportional to node
 * degree and dwell time, and the plaza has the highest of both — six ring
 * nodes packed inside the kerb, mutually visible, every one of them
 * `interesting` and so worth a 0.62-chance pause. Jim, 27 August 2026: *"on
 * entering the park, all the NPCs gather in one place quite soon — I guess this
 * is their pathfinding getting stuck."* True in the most literal way: there was
 * no pathfinding to get stuck, because nobody was going anywhere.
 *
 * The random walk is **deleted**, not disabled — `chooseNext`, `target`,
 * `current` and `previous` are gone, and {@link Journey} is the one owner of
 * where a child is headed. `PoiGraph` survives for the one job it is still the
 * right answer to: choosing somewhere a child can legitimately *stand* at
 * spawn.
 *
 * Everything random comes from a seeded {@link Rng}, so the park behaves the
 * same on every reload — which matters far more than it sounds when you are
 * trying to reproduce "that kid got stuck by the west wall".
 */

/** Chance of stopping to look at the attraction you have just walked to. */
const PAUSE_CHANCE = 0.62;

/** Chance a given trip is run rather than walked. */
const RUN_CHANCE = 0.2;

/** Chance of a little hop on arriving somewhere good. */
const ARRIVAL_HOP_CHANCE = 0.22;

/** How often a child with a jet pack who fancies something indoors goes in for it. */
const FLYER_GOES_IN = 0.25;

/** The player has to be this close before a child notices them at all. */
const NOTICE_RANGE = 6.5;

/** …and this close for a hop to be worth copying. */
const COPY_HOP_RANGE = 7.5;

const WAVE_DURATION = 1.8;
const WAVE_COOLDOWN = 9;
const HOP_COOLDOWN = 1.1;

// The old `ARRIVE_RADIUS` and `LEG_TIMEOUT` lived here. Both moved into
// `journey.ts` with the thing they governed: arriving is now measured against
// the destination (`DESTINATION_RADIUS`, plus the player's own
// `ARRIVE_RADIUS`/`WAYPOINT_RADIUS` for the waypoints in between), and the
// give-up timer is per trip (`JOURNEY_TIMEOUT`) rather than per edge.

// Re-exported so the climb's consumers (`world/TreeClimbing.ts`,
// `NpcSystem.ts`) do not have to care that it moved into `activities/`.
export type { ClimbPhase, ClimberBudget };

// Re-exported so `world/FacePaintStall.ts` does not have to care that the
// visit moved into `activities/`.
export {
  registerFacePaintStall,
  paintedNpcFaces,
  type FacePaintStallTarget,
  type PaintedNpcFace,
} from './activities/facePaintVisit';

export interface WanderOptions {
  readonly graph: PoiGraph;
  /** Shared by every child: one `NavGrid` per space, and a per-frame plan budget. */
  readonly planner: RoutePlanner;
  readonly rng: Rng;
  /** Index of the waypoint the child starts on. */
  readonly startNode: number;
  /** Multiplies every walking speed for this child. Not everyone is brisk. */
  readonly pace?: number;
  /** Trees big enough to climb. Omit (or leave empty) and nobody ever does. */
  readonly climbableTrees?: readonly ClimbableTreeSeed[];
  /** Shared across every child, to keep the whole-park total gentle. */
  readonly climberBudget?: ClimberBudget;
  /**
   * Shared across every child, so the railway carries a few of them rather
   * than most of the park at once — issue #350. See `TrainTrip`'s own note.
   */
  readonly riderBudget?: ActivityBudget;
  /** Shared across every child, so the Sky Cruiser has a few riders at a time, not the park (`CruiserTrip`). */
  readonly cruiserBudget?: ActivityBudget;
  /** The same for each of the two big rides. */
  readonly thrillBudgets?: Readonly<Record<ThrillRideName, ActivityBudget>>;
  /** This child gets about by jet pack: she stays out of doors, mostly. */
  readonly jetpack?: boolean;
  /** This child uses a wheelchair: up and down by a ride's lift, never its stairs. */
  readonly wheelchair?: boolean;
  /** Shared across every child, so standing still draws one or two chatters, not a mob. */
  readonly chatBudget?: ChatBudget;
  /** Shared across every child, so the ball pit has a few children playing in it, not the park. */
  readonly ballPitBudget?: ActivityBudget;
  /** Shared across every child, so a snowball fight has a few children in it, not the park. */
  readonly snowballBudget?: ActivityBudget;
  /**
   * This child rides in on the cat bus and is not to be steered until they are
   * off it. Eleven of the park's own children start life aboard — see
   * `activities/busArrival.ts`.
   */
  readonly arrivesByBus?: boolean;
}

export class WanderDriver implements CharacterDriver, ActivityHost {
  readonly name = 'wander';

  private readonly graph: PoiGraph;
  readonly rng: Rng;
  readonly pace: number;
  private readonly jetpack: boolean;

  /**
   * Everything this child does instead of wandering, in the order they are
   * offered the frame. Built once, at construction — nothing here allocates
   * per frame, because there are eighteen children and they are drawn with an
   * `InstancedMesh`.
   */
  private readonly activities: readonly Activity[];
  private readonly climb: TreeClimb;
  private readonly train: TrainTrip;
  private readonly cruiser: CruiserTrip;
  /** A go on the rollercoaster, and one on the log flume: the same trip to another ride. */
  private readonly thrills: Readonly<Record<ThrillRideName, CruiserTrip>>;
  private readonly bus: BusArrival;
  private readonly chat: ChatToPlayer;
  private readonly paint: FacePaintVisit;
  private readonly ballPit: BallPitPlay;
  private readonly roof: RoofSlideTrip;
  private readonly snowballs: SnowballFight;
  /** Going somewhere with somebody, or by jet pack: `NpcSystem`'s `Outings` says when. */
  private readonly together = new OutTogether((outing, hers) => {
    // She was on her way somewhere, and has been brought nearer; for whoever came along, that was the whole of it.
    this.pausing = false;
    if (hers && this.journey.underway) {
      // Down near enough to it: she has a look round before she is off again. A shop indoors she still walks in to.
      const aim = this.journey.aim;
      const at = outing.at;
      if (outing.flew && aim && this.journey.portalRequest === null && !this.journey.goesIndoors && Math.hypot(aim.x - at.x, aim.z - at.z) < FURTHEST) this.lookAround();
      else this.journey.fromHere();
    } else this.journey.abandon();
    this.onOutingOver?.(outing);
  });
  /** Told when an outing of hers is over. */
  onOutingOver: ((outing: Outing) => void) | null = null;

  /** Where this child is going, and the route there. The one owner. */
  private readonly journey: Journey;
  private readonly planner: RoutePlanner;
  /** Scratch for {@link Journey.steer}'s answer. One per child, never per frame. */
  private readonly move = { x: 0, z: 0 };

  private pausing = false;
  private pauseRemaining = 0;
  private running = false;

  private lookYaw: number | null = null;
  private lookRemaining = 0;

  private waveRemaining = 0;
  private waveCooldown = 0;
  private waveAmount = 0;
  private hopCooldown = 0;
  private hopRequest = false;

  /** The one blink beat, on this child's own seeded random. See `faceLife.ts`. */
  private readonly blinkClock: BlinkClock;
  private blinkingNow = false;
  /** Seconds left of {@link waitHere}. */
  private waiting = 0;

  constructor(options: WanderOptions) {
    this.graph = options.graph;
    this.planner = options.planner;
    this.rng = options.rng;
    this.pace = options.pace ?? 1;
    this.jetpack = options.jetpack ?? false;
    this.journey = new Journey(this.rng);
    this.blinkClock = createBlinkClock(() => this.rng.range(0, 1));
    // Activities are constructed exactly where their state used to be
    // initialised, because several of them draw from this child's seeded
    // stream and the order of those draws is behaviour, not detail.
    this.climb = new TreeClimb(this.rng, options.climbableTrees ?? [], options.climberBudget);
    // Draws nothing from the seeded stream, so its position in this sequence is
    // free — but it must exist before `activities` is assembled below.
    this.bus = new BusArrival(options.arrivesByBus ?? false);
    // The trip draws nothing from the stream until the first time it wonders
    // about the train, so it can be built anywhere in here.
    this.train = new TrainTrip(options.riderBudget);
    // Draws nothing until she is near the Sky Cruiser's stairs, so it too can be built anywhere in here.
    this.cruiser = new CruiserTrip(options.cruiserBudget, options.wheelchair);
    const thrill = (ride: ThrillRideName): CruiserTrip =>
      new CruiserTrip(options.thrillBudgets?.[ride], options.wheelchair, () => thrillRideService(ride), ride);
    this.thrills = { fastCoaster: thrill('fastCoaster'), logFlume: thrill('logFlume') };
    // Stagger the first decision so the whole park does not set off in step.
    // The first destination is chosen on the first frame the child is actually
    // steered, rather than here: choosing needs a position, to know which space
    // the child is standing in, and there is no `DriverContext` at construction.
    this.pausing = true;
    this.pauseRemaining = this.rng.range(0, 2.5);

    // Stagger the first face-paint roll too, and start tracking the head at
    // whatever waypoint this child spawned on.
    const startNode = this.graph.node(options.startNode);
    this.paint = new FacePaintVisit(this.rng, startNode?.x ?? 0, startNode?.z ?? 0);
    // Stagger the first chat roll too, so nobody is eligible in the opening seconds.
    this.chat = new ChatToPlayer(this.rng, options.chatBudget, this.together);
    // Draws nothing from the stream until she is standing near the pit.
    this.ballPit = new BallPitPlay(options.ballPitBudget);
    // Draws nothing until she is in front of the castle. Off the slide she
    // lands in the balls, and plays there: the pit's own play, begun from
    // where she lies.
    this.roof = new RoofSlideTrip({ landed: (host, context) => this.ballPit.startInPit(host, context) });

    // Draws nothing until there is a fight.
    this.snowballs = new SnowballFight(options.snowballBudget, this.chat, this.together);

    // The order the frame is offered in. Unchanged from the chain of `if`s
    // this replaced — the climb pre-empts everything (see `ActivityHold`), then
    // chat, then the train, then the paint stall — except that the bus now
    // comes first of all. It has to: a child on the bus has not arrived in the
    // park yet, and every other activity here assumes a child who is standing
    // in it. Being ahead of the climb is not a priority judgement so much as
    // the observation that you cannot climb a tree from a moving vehicle.
    //
    // The ball pit goes ahead of the paint stall because the visit is the one
    // activity that starts without asking `othersBusy`: behind it, a child
    // mid-kick could be walked off to the stall with her place in the pit
    // still held.
    //
    // A snowball fight goes ahead of the chat, which it breaks off: a child
    // who is hit while talking to her laughs and throws one back.
    //
    // The roof goes after the ball pit, which it hands her to in the balls:
    // offered the frame first, the pit picks up her play the frame after.
    //
    // An outing goes before all the rest: nothing else may take a child
    // who is in the air. A walk with somebody she leaves for a snowball fight,
    // and stops for a chat.
    this.activities = [this.bus, this.climb, this.snowballs, this.chat, this.together, this.train, this.ballPit, this.cruiser, ...THRILL_RIDES.map((ride) => this.thrills[ride]), this.roof, this.paint];
  }

  /** What this child is walking to, by name — for debugging and for checks. */
  get destinationName(): string | null {
    return this.journey.destination?.name ?? null;
  }

  /**
   * "Put me down on the other side of this door", or `null`.
   *
   * Read every frame by `NpcSystem`, which owns the characters and so is the
   * only thing that may move one — the same shape as `TreeClimbing` reading
   * `climbPhase` and doing the posing. A driver decides; it does not teleport.
   */
  get portalRequest(): Portal | null {
    return this.journey.portalRequest;
  }

  /** `NpcSystem` has carried out the step; plan again from the far side. */
  portalTaken(): void {
    this.journey.portalTaken();
  }

  /**
   * "You are about to stop being simulated." Hands back anything shared that
   * this child is holding — issue #362.
   *
   * Only the chat today: it is the one activity whose budget slot is released
   * from inside `update`, which a frozen child never reaches.
   */
  releaseForFreeze(): void {
    this.chat.releaseForFreeze();
  }

  /**
   * "You have finished in there." Drops the current trip so the next frame
   * chooses somewhere new — issue #362.
   *
   * Called by `NpcSystem` when a child who has been marked present inside the
   * castle has been there long enough. Without it they would step out of the
   * door still wanting the Hat Shop, re-plan, and walk straight back in.
   */
  finishedIndoors(): void {
    this.journey.abandon();
  }

  /** Put down somewhere to be met (`NpcSystem.bringToMeet`): stand here and do nothing else, then go on as ever. */
  waitHere(seconds: number): void {
    this.together.leave();
    this.journey.abandon();
    this.waiting = seconds;
  }

  /**
   * Which space this child is *heading for* — not where they are.
   *
   * `NpcSystem` needs it to cap the castle by **presence rather than by
   * choice**: a child who has decided on the Hat Shop and is halfway to the
   * door is as good as inside, and counting only those already indoors let six
   * arrive where the cap said four.
   */
  get destinationSpace(): string | null {
    return this.journey.destination?.space ?? null;
  }

  /** …and its id, which is what `check:npc-dispersal` counts distinct ones of. */
  get destinationId(): string | null {
    return this.together.now?.goal.id ?? this.journey.destination?.id ?? null;
  }

  /** Nothing on her mind but wandering: she could go somewhere with somebody. */
  get free(): boolean {
    return this.waiting <= 0 && !this.occupied;
  }

  /** What she is walking to, once she has chosen; `null` while she stands about. */
  get heading(): Attraction | null {
    return this.pausing ? null : this.journey.destination;
  }

  /** …and where that takes her first, in the space she is in. */
  get aim(): { readonly x: number; readonly z: number; readonly y: number } | null {
    return this.pausing ? null : this.journey.aim;
  }

  /** Off with `outing`, as `me`. */
  goOut(outing: Outing | null, me: NpcCharacter): void {
    this.together.set(outing, me);
  }

  /** The outing she is on, if any. */
  get outing(): Outing | null {
    return this.together.now;
  }

  // The climb's public surface, read by `world/TreeClimbing.ts`. Delegated
  // rather than moved so that file is untouched by this refactor.

  /** True for the whole climb — up, peeking and down. */
  get climbing(): boolean {
    return this.climb.busy;
  }

  /** Which tree, while {@link climbing}. */
  get climbTree(): ClimbableTreeSeed | null {
    return this.climb.climbTree;
  }

  /** Which part of the climb. `null` when not climbing. */
  get climbPhase(): ClimbPhase | null {
    return this.climb.climbPhase;
  }

  /** 0..1 through the current phase. Meaningless (and unused) during `peek`. */
  get climbProgress(): number {
    return this.climb.climbProgress;
  }

  /** Where the child was standing when it started up — the base of the scramble. */
  get climbGroundSpot(): { readonly x: number; readonly z: number } {
    return this.climb.climbGroundSpot;
  }

  // The bus arrival's public surface, read and driven by
  // `world/entrance/ArrivalSequence.ts`. Delegated for the same reason the
  // climb's is: the owning system talks to the driver, never to the activity.

  /** True while this child is still aboard the cat bus. */
  get ridingBus(): boolean {
    return this.bus.riding;
  }

  /**
   * "You are off the bus." The child rejoins the waypoint graph on their next
   * frame and walks into the park as an ordinary member of the crowd.
   */
  leaveBus(): void {
    this.bus.disembark();
  }

  /**
   * What this child is saying right now, for `NpcSystem` to show in a
   * {@link SpeechBubble} — `null` whenever they are not mid-chat. `null`
   * during `approaching` on purpose: the line is chosen on arrival, not
   * before, so the bubble appears exactly when they stop and turn to face
   * the player.
   */
  get chatBubbleText(): string | null {
    // A chat wins: it is a conversation with the player, and it is the thing
    // they are standing there waiting for. The announcement is the fallback,
    // so "I'm going to the Hat Shop" goes out through the one bubble path
    // `NpcSystem.updateBubbles` already reads rather than a second one.
    return this.chat.bubbleText ?? (this.together.busy ? null : this.journey.bubbleText);
  }

  /** The seat this child is in, if any. `ParkTrain` reads this every frame —
   *  see the structural `TrainPassenger` type in `world/train/service.ts`. */
  get trainSeat(): number | null {
    return this.train.trainSeat;
  }

  /** Her Sky Cruiser ticket while the ride has her. `Coaster` reads this every frame — see `CruiserPassenger` in `world/coaster/cruiserService.ts`. */
  get cruiserTicket(): number | null {
    return this.cruiser.cruiserTicket;
  }

  /** Her ticket for a big ride while it has her — `ThrillPassenger` (`world/thrillRide/service.ts`). */
  thrillTicket(ride: ThrillRideName): number | null {
    return this.thrills[ride].cruiserTicket;
  }

  /** Put on a big ride at once, to ride with the player — `ThrillBoarder`. */
  boardThrill(ride: ThrillRideName, ticket: number): boolean {
    return !this.occupied && this.thrills[ride].boardNow(ticket);
  }

  /** Her ticket while the castle's roof has her — see `RoofPassenger` (`world/slide/roofService.ts`). */
  get roofTicket(): number | null {
    return this.roof.roofTicket;
  }

  /**
   * Put on the Skyride's train at once, to ride with the player — see
   * `CruiserBoarder` in `world/coaster/cruiserService.ts`. Only a child doing
   * nothing else is free to go.
   */
  boardCruiser(ticket: number): boolean {
    return !this.occupied && this.cruiser.boardNow(ticket);
  }

  /** Standing at a place to wait for the train — see the structural `GroundHolder` in `driver.ts`. */
  get holdsGround(): boolean {
    return this.train.holdsGround;
  }

  update(context: DriverContext, intent: CharacterIntent): void {
    const { dt } = context;

    this.waveCooldown -= dt;
    this.hopCooldown -= dt;
    // Kept above the activities so a child blinks whether they are wandering,
    // riding or up a tree: an activity holding the whole intent never reaches
    // the expression line at the bottom of this method.
    this.blinkingNow = this.blinkClock.expressionFor(dt, 'neutral') === 'blink';
    // Above the activities for the same reason the blink is: an announcement
    // must expire whether the child is walking, up a tree or on the train. A
    // bubble that froze for a whole train circuit is exactly the leak the
    // `hopRequest`/`waveAmount` note below describes, pointed at the speech
    // bubble instead of at the arm.
    this.journey.tick(dt);

    // Where a painted child's face is, for the stall to hang their decal near.
    // Above the activities rather than inside the visit, because a climb or a
    // train trip takes the frame before the visit is ever offered it, and a
    // child does not stop having a face while they are up a tree
    // (ARCHITECTURE-REVIEW C2).
    this.paint.trackHead(context);

    if (this.waiting > 0) {
      this.waiting -= dt;
      intent.expression = this.blinkingNow ? 'blink' : 'neutral';
      return;
    }

    // An activity that holds the whole child gets the frame before the child
    // even notices the player: nobody waves from up a tree.
    let hold = this.offerFrame(true, context, intent);

    if (hold === null) {
      this.reactToPlayer(context);

      hold = this.offerFrame(false, context, intent);

      if (hold === null) this.updateJourney(context, intent, dt);
    }

    // `'intent'` and `'child'` hold the whole intent, so the social tail below
    // does not run for them — they write their own expression. See
    // `ActivityHold`.
    if (hold === 'intent' || hold === 'child') {
      // Nothing is going to consume what the social half of this method was
      // saving up, so drop it rather than let it queue (ARCHITECTURE-REVIEW C3).
      //
      // `reactToPlayer` still runs before a `'intent'` activity claims the
      // frame — it has to, because it draws from the seeded stream and skipping
      // it would shift every later decision this child makes. What it asks for
      // is what leaked. A hop copied from the player on the platform sat in
      // `hopRequest` for the whole ride and fired when the child stepped off the
      // train, a minute after the hop it was copying. And `waveAmount` froze
      // part-way through its blend while the arm itself snapped down (the body
      // clears the intent every frame), so the arm jumped back up to where the
      // blend had stopped when the trip let go.
      //
      // Two blocks' assumptions colliding: the social tail assumed it always
      // ran, the trip assumed it owned everything. The trip does own everything
      // — so the answer is that a child who gets on a train has finished
      // waving.
      this.hopRequest = false;
      this.waveRemaining = 0;
      this.waveAmount = 0;
      return;
    }

    // --- the bits that make them look like children -------------------------
    this.waveAmount = approach(this.waveAmount, this.waveRemaining > 0 ? 1 : 0, dt * 4.5);
    if (this.waveRemaining > 0) this.waveRemaining -= dt;

    intent.wave = this.waveAmount;

    // Where a child looks while paused belongs to the wander core, so it is
    // only applied on the frames the core is actually steering them.
    //
    // A `'steering'` activity leaves this tail running — that is the point of
    // the hold, so a chatting child still blends their wave — but where they
    // walk and where they look are one decision, not two, and the activity
    // making it is the one that knows. Without the `hold` test, a chat that
    // began while the child happened to be mid-pause had them talking to the
    // player while gazing off at whatever the pause had last picked out, and a
    // child walking to the paint stall looked somewhere other than the stall.
    //
    // The pause itself is left alone: neither chat nor paint clears `pausing`
    // when it takes over (they rejoin `'legacy'`), so the child resumes the
    // pause afterwards exactly as before. Unifying that with the train's
    // `'full'` rejoin is a separate behaviour change — see `Rejoin`.
    if (hold === null && this.pausing && this.lookYaw !== null) intent.lookAt = this.lookYaw;

    if (this.hopRequest && context.grounded) {
      intent.hop = true;
      this.hopRequest = false;
      this.hopCooldown = HOP_COOLDOWN;
    }

    // Blinking is an expression hint, not an animation: the body only pushes it
    // to the model when it changes, because a blink is a texture swap.
    intent.expression =
      this.waveAmount > 0.15 ? 'happy' : this.blinkingNow ? 'blink' : 'neutral';
  }

  // ------------------------------------------------------------- running them

  /**
   * Offers the frame to each activity in turn; the first to take it wins and
   * nothing after it runs.
   *
   * Two passes, because activities do not all take the same amount of the
   * child: `preemptive` selects the ones that hold the whole child
   * (`hold: 'child'`), which are offered the frame before `reactToPlayer` —
   * so a child up a tree does not roll for a wave, and does not consume a
   * draw from their seeded stream doing it.
   *
   * Indexed loop, no closures, no iterators: this runs for every child every
   * frame.
   */
  private offerFrame(
    preemptive: boolean,
    context: DriverContext,
    intent: CharacterIntent,
  ): ActivityHold | null {
    for (let i = 0; i < this.activities.length; i += 1) {
      const activity = this.activities[i];
      if (!activity) continue;
      if ((activity.hold === 'child') !== preemptive) continue;
      if (activity.update(this, context, intent)) return activity.hold;
    }
    return null;
  }

  // -------------------------------------------------------- ActivityHost

  /** True on the frames this child's eyes are shut. */
  get blinking(): boolean {
    return this.blinkingNow;
  }

  /**
   * True when an activity — the bus, a climb, a chat, the train, the paint
   * stall — currently owns this child, so the journey is not steering them.
   *
   * Read by `check-npc-dispersal.mts`, which measures whether the *destination*
   * mechanism spreads the crowd out and so must not count children the game has
   * deliberately put somewhere: ten children waiting on a station platform are
   * standing together on purpose, and a clump of passengers is a queue for a
   * train rather than the pooling issue #350 was raised about.
   */
  get occupied(): boolean {
    for (let i = 0; i < this.activities.length; i += 1) {
      if (this.activities[i]?.busy) return true;
    }
    return false;
  }

  /** Doing nothing she would not leave for a snowball fight. */
  get mayFight(): boolean {
    return !this.snowballs.busy && !this.othersBusy(this.snowballs);
  }

  /** True if any activity other than `asking` is mid-something. */
  othersBusy(asking: Activity): boolean {
    for (let i = 0; i < this.activities.length; i += 1) {
      const activity = this.activities[i];
      if (!activity || activity === asking) continue;
      if (activity === this.together && (asking === this.snowballs || asking === this.chat) && this.together.onFoot) continue;
      if (activity.busy) return true;
    }
    return false;
  }

  /** Asks for a wave of at least `seconds`, eased in by the social tail. */
  requestWave(seconds: number): void {
    this.waveRemaining = Math.max(this.waveRemaining, seconds);
  }

  /**
   * Puts the child back into ordinary wandering when an activity lets go.
   * The three variants are pre-existing and differ in ways nobody recorded —
   * see {@link Rejoin} and HANDOFF-activity.md.
   */
  rejoinGraph(context: DriverContext, how: Rejoin): void {
    // The three {@link Rejoin} variants used to differ in which waypoint the
    // child was anchored back onto — nearest, nearest-and-retarget, or none at
    // all. With a destination instead of a waypoint chain there is nothing to
    // anchor: a child who has just got off the train simply wants somewhere to
    // go, and `NavGrid` will plan a route from wherever they are actually
    // standing. So the distinction collapses to the one thing it still means —
    // whether the child resumes an interrupted pause or gets straight on with
    // it — which is what `'full'` always signified.
    //
    // The old anchoring existed because a random walk had to be *on* a node to
    // take an edge from it, and a child let go on a station platform was not on
    // one. That constraint is gone with the walk.
    this.journey.abandon();
    this.chooseDestination(context);
    if (how === 'full') this.pausing = false;
  }

  // ---------------------------------------------------------------- internals

  /**
   * Walk towards the chosen attraction, or stand at one and look around.
   *
   * The whole of the old random walk lived here. What replaced it is shorter,
   * because the hard part — which way round a tree, which side of the railway
   * — is now `NavGrid`'s, and it is the *player's* `NavGrid`, so a child takes
   * the route the player would have taken.
   */
  private updateJourney(context: DriverContext, intent: CharacterIntent, dt: number): void {
    if (this.pausing) {
      this.pauseRemaining -= dt;
      this.updateLook(context, dt);
      if (this.pauseRemaining <= 0) {
        this.pausing = false;
        this.chooseDestination(context);
      }
      return;
    }

    // No destination yet — the first frame of this child's life, or the frame
    // after one was abandoned. Choose and start next frame; a child who has
    // just decided something is allowed to take a beat over it.
    if (!this.journey.underway) {
      this.chooseDestination(context);
      return;
    }

    const arrived = this.journey.steer(
      // Derived from where the child is, never remembered: a child who has
      // just walked through the castle door is in the castle, and the space
      // is the only thing that decides which lattice their route is planned
      // on. Same rule `PoiNode.space` follows, for the same reason.
      spaceAt(context.position.x, context.position.z),
      context.position.x,
      context.position.z,
      context.position.y,
      dt,
      this.planner,
      this.move,
    );

    if (arrived) {
      this.arrive(context);
      return;
    }

    const speed = this.running ? RUN_INTENT : 1;
    const scale = speed * this.pace;
    intent.moveX = this.move.x * scale;
    intent.moveZ = this.move.z * scale;
  }

  /** Waves at the player, and copies their hops. */
  private reactToPlayer(context: DriverContext): void {
    const dx = context.playerPosition.x - context.position.x;
    const dz = context.playerPosition.z - context.position.z;
    const distanceSquared = dx * dx + dz * dz;

    if (context.playerHopped && distanceSquared < COPY_HOP_RANGE * COPY_HOP_RANGE) {
      if (this.hopCooldown <= 0) {
        this.hopRequest = true;
        // A copied hop comes with a grin, whether or not a wave was due.
        this.waveRemaining = Math.max(this.waveRemaining, 0.7);
      }
      return;
    }

    if (distanceSquared > NOTICE_RANGE * NOTICE_RANGE) return;
    if (this.waveCooldown > 0 || this.waveRemaining > 0) return;
    // Rolled once a second or so rather than every frame, so passing close by
    // is a good chance of a wave rather than a certainty.
    if (!this.rng.chance(0.012)) return;

    this.waveRemaining = WAVE_DURATION;
    this.waveCooldown = WAVE_COOLDOWN;
    this.lookYaw = Math.atan2(dx, dz);
    this.lookRemaining = WAVE_DURATION;
  }

  /** Turns the head somewhere new every second or two while stopped. */
  private updateLook(context: DriverContext, dt: number): void {
    this.lookRemaining -= dt;
    if (this.lookRemaining > 0) return;
    this.lookRemaining = this.rng.range(0.9, 2.1);

    // Half the time look at whatever is nearest and most interesting: the
    // player if they are about, otherwise back the way you came.
    const dx = context.playerPosition.x - context.position.x;
    const dz = context.playerPosition.z - context.position.z;
    if (dx * dx + dz * dz < NOTICE_RANGE * NOTICE_RANGE && this.rng.chance(0.55)) {
      this.lookYaw = Math.atan2(dx, dz);
      return;
    }
    this.lookYaw = this.rng.range(-Math.PI, Math.PI);
  }

  private arrive(context: DriverContext): void {
    // An activity may claim the arrival itself — climbing a tree takes
    // priority over the ordinary pause at this waypoint, being its own "stop
    // and look around" moment, just a more memorable one.
    for (let i = 0; i < this.activities.length; i += 1) {
      const activity = this.activities[i];
      if (activity?.onArrive?.(this, context)) return;
    }

    // No `interesting` test any more: every destination is an attraction, so
    // arriving anywhere at all is arriving somewhere worth a look. That test
    // used to be what made the plaza a trap — a dense patch of `interesting`
    // nodes paid the pause over and over — and with one pause per *trip*
    // rather than per waypoint it cannot pool anybody.
    if (this.rng.chance(PAUSE_CHANCE)) {
      this.lookAround();
      if (this.hopCooldown <= 0 && this.rng.chance(ARRIVAL_HOP_CHANCE)) this.hopRequest = true;
      return;
    }

    this.chooseDestination(context);
  }

  private lookAround(): void {
    this.pausing = true;
    this.pauseRemaining = this.rng.range(1.4, 4.2);
    this.lookRemaining = 0;
  }

  /**
   * Picks somewhere new to go, and rolls whether this trip is run.
   *
   * The run roll is per *trip* rather than per leg now. A leg was one edge of
   * the waypoint graph — a few seconds — so changing pace at every corner read
   * as a child skipping about; a trip can be most of the way across the park,
   * so the same roll now means "this child is in a hurry to get there", which
   * is the more legible version of the same charm.
   */
  private chooseDestination(context: DriverContext): void {
    this.journey.chooseDestination(
      spaceAt(context.position.x, context.position.z),
      this.planner,
    );
    if (this.jetpack && this.journey.goesIndoors && !this.rng.chance(FLYER_GOES_IN)) {
      // Where there is sky.
      this.journey.chooseDestination(SPACE_GARDEN, this.planner, true);
    }
    this.running = this.rng.chance(RUN_CHANCE);
  }

}

/** Moves `value` towards `target` by at most `step`. */
function approach(value: number, target: number, step: number): number {
  if (value < target) return Math.min(target, value + step);
  if (value > target) return Math.max(target, value - step);
  return clamp01(value);
}
