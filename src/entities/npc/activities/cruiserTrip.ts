import { cruiserService, type CruiserService } from '../../../world/coaster/cruiserService';
import type { CharacterIntent, DriverContext } from '../driver';
import type { Activity, ActivityBudget, ActivityHold, ActivityHost } from './activity';
import { BudgetSlot } from './budget';
import { Backstop, Errand, NO_LIMIT } from './errand';

/**
 * **A go on the Sky Cruiser** — Jim, 17 Dec 2026: *"NPCs should climb the
 * stairs to get on the ride."*
 *
 * The child's own part is small: decide to go (only from near the station, so
 * nobody crosses the park for it), take a ticket, and walk to the foot of the
 * stairs. There the ride takes over (`world/coaster/cruiserRiders.ts`): up the
 * stairs, a wait on the deck, a hop into the next car with a seat, a lap, a hop
 * out and the walk back down. Handed back at the foot, she rejoins the park.
 *
 * Shared across the crowd by a budget, as the train is (#350), so the ride has
 * a few children on it rather than the whole park.
 */
export class CruiserTrip implements Activity {
  readonly name: string;
  readonly hold: ActivityHold = 'intent';

  private mode: 'none' | 'walking' | 'aboard' = 'none';
  private readonly slot: BudgetSlot;
  private ticket: number | null = null;
  private cooldown = 0;

  private readonly walk = new Errand({
    arriveRadius: FOOT_ARRIVE,
    timeout: WALK_TIMEOUT,
    abandonRadius: NO_LIMIT,
    unstick: true,
    throughBallPit: false,
  });

  /** The whole go, from the foot back to the foot: a ride that never hands her back is given up on. */
  private readonly aboard = new Backstop(ABOARD_TIMEOUT);

  /** In a wheelchair: she goes to the ride's lift, never its stairs. */
  private readonly byLift: boolean;

  /** Whose ride: the Skyride's, or one of the two big rides' (`world/thrillRide/service.ts`). */
  private readonly service: () => CruiserService | null;

  constructor(budget?: ActivityBudget, byLift = false, service: () => CruiserService | null = cruiserService, name = 'cruiserTrip') {
    this.name = name;
    this.service = service;
    this.byLift = byLift;
    this.slot = new BudgetSlot(budget, 'refuse');
  }

  get busy(): boolean {
    return this.mode !== 'none';
  }

  /** Her ticket while the ride has her (from the foot of the stairs until she is back at it) — see `CruiserPassenger`. */
  get cruiserTicket(): number | null {
    return this.mode === 'aboard' ? this.ticket : null;
  }

  /**
   * **Onto the Skyride's train at once, from wherever she is** — Jim, 19 Dec
   * 2026: *"If nobody waiting, on the player riding, summon a few NPCs
   * instantly to move onto it."* The ride has her from here (seated by
   * `cruiserRiders.ts`) until she is back down its exit stairs, exactly as a
   * child who walked to the foot herself. Refused if she is already going.
   * Draws nothing from her stream. See `CruiserBoarder`.
   */
  boardNow(ticket: number): boolean {
    if (this.mode !== 'none') return false;
    this.ticket = ticket;
    this.slot.claim();
    this.mode = 'aboard';
    this.aboard.restart();
    return true;
  }

  update(host: ActivityHost, context: DriverContext, intent: CharacterIntent): boolean {
    const { dt } = context;
    const service = this.service();
    if (!service) {
      if (this.mode !== 'none') return this.abandon(host);
      return false;
    }

    switch (this.mode) {
      case 'none': {
        this.cooldown -= dt;
        if (this.cooldown > 0) return false;
        // Asked of the stream only near the station, so the rest of the park's
        // children draw exactly what they drew before the ride had riders.
        const far = Math.hypot(context.position.x - service.foot.x, context.position.z - service.foot.z) > START_RADIUS;
        if (far) {
          this.cooldown = RECHECK;
          return false;
        }
        this.cooldown = host.rng.range(INTERVAL_MIN, INTERVAL_MAX);
        if (host.othersBusy(this) || this.slot.full) return false;
        if (!host.rng.chance(CHANCE)) return false;
        const ticket = service.join();
        if (ticket === null) return false;
        this.ticket = ticket;
        this.slot.claim();
        this.mode = 'walking';
        this.walk.begin(context);
        return false;
      }

      case 'walking': {
        const foot = this.byLift ? service.liftFoot : service.foot;
        const step = this.walk.step(host, context, intent, foot.x, foot.z);
        if (step === 'givenUp') return this.abandon(host);
        if (step === 'arrived') {
          this.mode = 'aboard';
          this.aboard.restart();
          return true;
        }
        intent.expression = host.blinking ? 'blink' : 'happy';
        return true;
      }

      case 'aboard': {
        const ticket = this.ticket;
        if (ticket === null || this.aboard.expired(dt)) return this.abandon(host);
        intent.expression = host.blinking ? 'blink' : 'happy';
        if (!service.finished(ticket)) return true;
        this.ticket = null;
        host.rejoinGraph(context, 'full');
        this.slot.release();
        this.mode = 'none';
        this.cooldown = host.rng.range(INTERVAL_MIN, INTERVAL_MAX);
        return false;
      }
    }
  }

  private abandon(host: ActivityHost): boolean {
    const service = this.service();
    if (service && this.ticket !== null) service.leave(this.ticket);
    this.ticket = null;
    this.mode = 'none';
    this.slot.release();
    this.walk.clearSidestep();
    this.cooldown = host.rng.range(INTERVAL_MIN, INTERVAL_MAX);
    return false;
  }
}

/** Only a child this near the foot of the stairs thinks of a go, metres. */
const START_RADIUS = 45;
/** How often a child too far away looks again, seconds — no draw from the stream. */
const RECHECK = 4;
const INTERVAL_MIN = 12;
const INTERVAL_MAX = 40;
const CHANCE = 0.6;
const FOOT_ARRIVE = 0.7;
const WALK_TIMEOUT = 45;
/** Up, a wait for up to a few cars, a lap and back down: far longer than any real go. */
const ABOARD_TIMEOUT = 300;
