import { gameStore } from '../../state';
import { PadLostCard } from '../../ui/PadLostCard';
import { PadWatch } from './padWatch';
import { playerColourCss } from './playerColours';
import type { PlayerSessions } from './PlayerSessions';

/** How long the card is up before a press of hop or pause carries on without the controller, ms: the press she was making as it went is not one. */
const CARRY_ON_AFTER_MS = 600;

/** The park's one pause, as this reads and sets it (`gameStore`). */
export interface PauseSwitch {
  get(): { readonly paused: boolean };
  setPaused(paused: boolean): void;
}

/**
 * **The children's controllers while they play** (two players only): the
 * rule of whose is whose when one goes and comes back (`padWatch.ts`), the
 * park stopped while a child has lost the one she was playing with, and the
 * card that says whose (`ui/PadLostCard.ts`).
 *
 * Jim, 1 Jan 2027: only the real pause stops both. So this is the real
 * pause, put on here and taken off when the controller is back. Anything
 * that carries the park on meanwhile (either child's pause, the button on the
 * card) puts the card away: nobody waits on a controller that has gone for
 * good, and it is still hers the moment it wakes.
 */
export class PadsInPlay {
  private readonly sessions: PlayerSessions;
  private readonly store: PauseSwitch;
  private readonly watch: PadWatch;
  private readonly card: PadLostCard;
  /** The card is up, for this player; -1 while it is not. */
  private upFor = -1;
  /** The park was running when the card went up: it is put back so when the controller is. */
  private stopped = false;
  /** Carried on without this player's controller: nothing more is said until it is back. */
  private without = -1;
  private upAt = 0;

  constructor(sessions: PlayerSessions, root: HTMLElement, store: PauseSwitch = gameStore) {
    this.sessions = sessions;
    this.store = store;
    this.watch = new PadWatch(sessions.all.map((session) => session.input));
    this.card = new PadLostCard(root, () => this.carryOn());
  }

  /** Whether the card is up. */
  get waiting(): boolean {
    return this.upFor >= 0;
  }

  /** Once a frame, after every child's own pause press has been heard. `now` is the page's clock, ms. */
  update(now: number = performance.now()): void {
    const { sessions, store } = this;
    const who = this.watch.update(sessions.first.input.devices.gamepads);
    const paused = store.get().paused;
    if (who < 0) {
      this.without = -1;
      if (this.upFor < 0) return;
      // It is back: the park goes on, if it was this that stopped it.
      if (this.stopped && paused) store.setPaused(false);
      this.putAway();
      return;
    }
    if (this.upFor < 0) {
      if (who === this.without) return;
      this.stopped = !paused;
      if (!paused) store.setPaused(true);
      this.upAt = now;
      this.say(who);
      return;
    }
    // Somebody's pause carried the park on: without it, then. Whoever stopped
    // it (this, or a pause that was on before the card): the card is never
    // up over a park that is running.
    if (!paused) {
      this.without = who;
      this.putAway();
      return;
    }
    if (who !== this.upFor) {
      // One child's is back and the other's is not: the press that woke hers is not one to carry on without the other's.
      this.say(who);
      this.upAt = now;
    }
    if (now - this.upAt < CARRY_ON_AFTER_MS) return;
    // Where no pause can be pressed (a ride has player one), hop or pause on anything still carries on.
    for (const { input } of sessions.all) {
      if (input.justPressed('jump') || input.justPressed('menu')) {
        this.carryOn();
        return;
      }
    }
  }

  dispose(): void {
    if (this.upFor >= 0 && this.stopped && this.store.get().paused) this.store.setPaused(false);
    this.card.dispose();
  }

  private say(who: number): void {
    this.upFor = who;
    const name = this.sessions.at(who)?.profile.store.get().player.name.trim();
    this.card.show(name ? name : `Player ${who + 1}`, playerColourCss(who));
  }

  private putAway(): void {
    this.upFor = -1;
    this.stopped = false;
    this.card.hide();
  }

  private carryOn(): void {
    if (this.upFor < 0) return;
    this.without = this.upFor;
    if (this.stopped && this.store.get().paused) this.store.setPaused(false);
    this.putAway();
  }
}
