import { ROOF_SLIDE_OFTEN, roofSlideService } from '../../../world/slide/roofService';
import type { CharacterIntent, DriverContext } from '../driver';
import type { Activity, ActivityHold, ActivityHost } from './activity';
import { Backstop, Errand, NO_LIMIT } from './errand';

/**
 * **Up on the castle's roof and down the ginormous slide** — Jim, 19 Dec
 * 2026: *"NPCs should slide down the slide from the top of the castle from
 * time to time, and also be seen walking around the roof of the castle from
 * outside (and then sliding down)"*.
 *
 * The child's own part is small, as on the Sky Cruiser (`cruiserTrip.ts`):
 * decide to go (only from in front of the castle, near its door, with the
 * player near enough to watch), take a ticket, and walk to the front door.
 * There the ride has her (`world/slide/roofRiders.ts`): in, up, about the
 * roof by its battlements, and down the slide into the balls. Handed back in
 * the balls, she plays there a little ({@link RoofSlideTripOptions.landed},
 * the ball pit's own play) and is on her way.
 *
 * Capped by the ride, not by a budget here: the roof takes
 * `MAX_ON_THE_ROOF`, and only one of the crowd is on the chute at a time.
 */
export class RoofSlideTrip implements Activity {
  readonly name = 'roofSlideTrip';
  readonly hold: ActivityHold = 'intent';

  private mode: 'none' | 'walking' | 'aboard' = 'none';
  private ticket: number | null = null;
  /**
   * Seconds until she next wonders about the roof. Fixed rather than drawn at
   * construction: the order of a child's draws is behaviour (`wanderDriver.ts`),
   * and this draws nothing until she is standing in front of the castle.
   */
  private cooldown = RECHECK;
  private readonly landed: (host: ActivityHost, context: DriverContext) => boolean;

  private readonly walk = new Errand({
    arriveRadius: DOOR_ARRIVE,
    timeout: WALK_TIMEOUT,
    abandonRadius: NO_LIMIT,
    unstick: true,
    throughBallPit: false,
  });

  /** The whole go, from the door to the balls: a ride that never hands her back is given up on. */
  private readonly aboard = new Backstop(ABOARD_TIMEOUT);

  constructor(options: RoofSlideTripOptions) {
    this.landed = options.landed;
  }

  get busy(): boolean {
    return this.mode !== 'none';
  }

  /** Her ticket while the ride has her (from the front door until she is handed back) — see `RoofPassenger`. */
  get roofTicket(): number | null {
    return this.mode === 'aboard' ? this.ticket : null;
  }

  update(host: ActivityHost, context: DriverContext, intent: CharacterIntent): boolean {
    const { dt } = context;
    const service = roofSlideService();
    if (!service) {
      if (this.mode !== 'none') return this.abandon(host);
      return false;
    }

    switch (this.mode) {
      case 'none': {
        this.cooldown -= dt;
        if (this.cooldown > 0) return false;
        // Asked of the stream only in front of the castle, so the rest of the
        // park's children draw exactly what they drew before the roof had
        // anybody on it.
        const { x, z } = context.position;
        if (!service.welcomes(x, z, context.playerPosition.x, context.playerPosition.z)) {
          this.cooldown = RECHECK;
          return false;
        }
        this.cooldown = ROOF_SLIDE_OFTEN ? OFTEN_INTERVAL : host.rng.range(INTERVAL_MIN, INTERVAL_MAX);
        if (host.othersBusy(this) || !context.grounded) return false;
        if (!ROOF_SLIDE_OFTEN && !host.rng.chance(CHANCE)) return false;
        const ticket = service.join();
        if (ticket === null) return false;
        this.ticket = ticket;
        this.mode = 'walking';
        this.walk.begin(context);
        return false;
      }

      case 'walking': {
        const step = this.walk.step(host, context, intent, service.door.x, service.door.z);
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
        intent.wave = service.wave(ticket);
        if (!service.finished(ticket)) return true;
        this.ticket = null;
        this.mode = 'none';
        this.cooldown = host.rng.range(INTERVAL_MIN, INTERVAL_MAX);
        // In the balls: a play there, and out. Anywhere else (out of the door,
        // the roof having changed its mind): on her way.
        if (this.landed(host, context)) return true;
        host.rejoinGraph(context, 'full');
        return false;
      }
    }
  }

  private abandon(host: ActivityHost): boolean {
    const service = roofSlideService();
    if (service && this.ticket !== null) service.leave(this.ticket);
    this.ticket = null;
    this.mode = 'none';
    this.walk.clearSidestep();
    this.cooldown = host.rng.range(INTERVAL_MIN, INTERVAL_MAX);
    return false;
  }
}

export interface RoofSlideTripOptions {
  /**
   * Handed back by the ride: start a play in the ball pit from where she
   * stands (`BallPitPlay.startInPit`). False if she is not in the pit, and she
   * rejoins the park instead.
   */
  readonly landed: (host: ActivityHost, context: DriverContext) => boolean;
}

/** How often a child not in front of the castle looks again, seconds — no draw from the stream. */
const RECHECK = 4;
const INTERVAL_MIN = 25;
const INTERVAL_MAX = 70;
/** Seconds between goes, `?roofSlide=often` (`ROOF_SLIDE_OFTEN`). */
const OFTEN_INTERVAL = 2;
const CHANCE = 0.45;
const DOOR_ARRIVE = 0.6;
const WALK_TIMEOUT = 40;
/** In, up, about the roof, a wait at the top of the chute for somebody ahead, and down: far longer than any real go. */
const ABOARD_TIMEOUT = 300;
