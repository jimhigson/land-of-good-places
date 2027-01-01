import { DAY_START_TIME } from '../core/constants';
import type { SavedWorld } from './save';
import type { SessionState, WorldState } from './types';

/** The clock of a park nobody has played in yet: its first morning. */
export function newParkClock(): WorldState {
  return { timeOfDay: DAY_START_TIME, dayCount: 0, lightsOn: false };
}

/**
 * Sets `clock`, in place, to the one in a save: a new park's first morning
 * wherever the save does not say.
 */
export function readClockInto(clock: WorldState, saved: SavedWorld | undefined): void {
  clock.timeOfDay = saved?.timeOfDay ?? DAY_START_TIME;
  clock.dayCount = saved?.dayCount ?? 0;
  clock.lightsOn = saved?.lightsOn ?? false;
}

/**
 * **The park's own state, whoever is playing in it**: the clock, and whether
 * everything is standing still.
 *
 * It used to sit in the same object as one character's purse and pets, which
 * was fine while there was one character. Jim, 1 Jan 2027, on two children in
 * one park: each *"keeps her own things"*, and they play *"in player one's
 * park and clock"*. So her things are a `CharacterStore` each (`./store`), and
 * what cannot be two things at once is here, once.
 *
 * ## Every store in the park is a view of this, not a copy
 *
 * A store's `get()` still answers `.paused`, `.debugOverlay` and `.world`, as
 * it always has, and about 250 call sites read them that way, some of them
 * every frame. They read straight through to this object: {@link world} is one
 * object for the life of the session, handed to each store's state by
 * reference, and the two flags are read through getters on it. So there is no
 * second value to fall out of step, and nothing is allocated to keep them
 * agreeing.
 *
 * A change here is told to every store that is {@link watch}ing, so a HUD
 * subscribed to either child's store hears that the lights came on.
 *
 * ## Not the per-player thing
 *
 * "Session" here means the sitting: this page, this park, until it is closed.
 * Whatever is one child's for that sitting (her controls, her camera, her half
 * of the screen) is not this.
 */
export class ParkSession implements SessionState {
  /**
   * The clock. **The same object for good**: stores hold it by reference, so it
   * is written in place and never replaced.
   */
  readonly world: WorldState = newParkClock();
  private pausedFlag = false;
  private debugOverlayFlag = false;
  /** The stores in this park, each as the call that tells it something changed. */
  private readonly watchers = new Set<() => void>();

  /** Set while a menu, shop or cutscene owns the input. */
  get paused(): boolean {
    return this.pausedFlag;
  }

  /** Developer overlay visibility. */
  get debugOverlay(): boolean {
    return this.debugOverlayFlag;
  }

  /**
   * Calls `changed` at once, every time anything here changes. For the stores:
   * each counts it as a change of its own and wakes its own subscribers, which
   * is what a change to the clock or the pause has always done.
   */
  watch(changed: () => void): () => void {
    this.watchers.add(changed);
    return () => this.watchers.delete(changed);
  }

  setPaused(paused: boolean): void {
    if (this.pausedFlag === paused) return;
    this.pausedFlag = paused;
    this.tell();
  }

  toggleDebugOverlay(): void {
    this.debugOverlayFlag = !this.debugOverlayFlag;
    this.tell();
  }

  setTimeOfDay(timeOfDay: number, dayCount: number, lightsOn: boolean): void {
    const world = this.world;
    // The clock ticks every frame; only wake listeners on visible changes.
    const changed =
      world.dayCount !== dayCount ||
      world.lightsOn !== lightsOn ||
      Math.abs(world.timeOfDay - timeOfDay) > 1 / 1440;
    world.timeOfDay = timeOfDay;
    world.dayCount = dayCount;
    world.lightsOn = lightsOn;
    if (changed) this.tell();
  }

  /**
   * Starts the session again from a save's clock: running, overlay off, and
   * whatever the save does not say left at a new park's first morning. What
   * loading a game has always done to these three.
   *
   * **Tells nobody.** The store that is loading has more to put right before
   * anyone looks, and says so itself when it is done ({@link tell}).
   */
  restore(saved: SavedWorld | undefined): void {
    this.pausedFlag = false;
    this.debugOverlayFlag = false;
    readClockInto(this.world, saved);
  }

  /** Something here changed: every store in the park hears of it. */
  tell(): void {
    for (const changed of this.watchers) changed();
  }
}

/**
 * **This page's park.** Player one's store (`gameStore`) is a view of it, and
 * so is any second child's. Read the clock and the pause through a store, as
 * everything always has, or from here where there is no "whose" to the
 * question.
 */
export const parkSession = new ParkSession();
