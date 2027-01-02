import { DAY_START_TIME } from '../core/constants';
import type { SavedWorld } from './save';
import type { CharacterState, GameState, SessionState, WorldState } from './types';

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
   * anyone looks, and tells the others itself when it is done ({@link tell}).
   */
  restore(saved: SavedWorld | undefined): void {
    this.pausedFlag = false;
    this.debugOverlayFlag = false;
    readClockInto(this.world, saved);
  }

  /**
   * Something here changed: every store in the park hears of it. All but
   * `except`, for the store that made the change while loading and has already
   * counted it.
   */
  tell(except?: () => void): void {
    for (const changed of this.watchers) if (changed !== except) changed();
  }
}

/** Where a state keeps the session it is a view of. Not enumerable, so no copy, key list or save ever meets it. */
const SESSION = Symbol('parkSession');

interface ViewingSession {
  readonly [SESSION]: ParkSession;
}

// One pair of getters for every state there will ever be, finding their
// session through the object they are read from: see `viewOfSession` for why
// they must not be made afresh per state.
const PAUSED_VIEW: PropertyDescriptor = {
  enumerable: true,
  get(this: ViewingSession): boolean {
    return this[SESSION].paused;
  },
};
const DEBUG_OVERLAY_VIEW: PropertyDescriptor = {
  enumerable: true,
  get(this: ViewingSession): boolean {
    return this[SESSION].debugOverlay;
  },
};

/**
 * Makes one character's state into the whole of what a store's `get()` hands
 * back, by giving it **a view of `session`**: the session's own clock object,
 * and two read-only fields that read through to its flags. Nothing is copied,
 * so there is nothing to keep in step, and the object is changed in place and
 * returned, so a read allocates nothing.
 *
 * The two flags are *own, enumerable* accessors: a spread, `Object.keys` or a
 * `JSON.stringify` of the state finds them like any other field.
 *
 * ## Shaped so that V8 keeps the state a fast object
 *
 * `get()` is read by about 250 call sites, some every frame, so the state must
 * stay an object with a fixed layout and not become a hash table. Two ways of
 * writing this view lose that, both measured on Node 26 with
 * `%HasFastProperties`, and at 35 ns against 0.5 ns for a `get()` and four
 * reads, her purse and inventory included:
 *
 * - **getters written in the state's object literal**: such a literal is a
 *   hash table from the start;
 * - **a new pair of getter closures for each state**: the first state made is
 *   fast and *every later one* is not, because two objects of one layout cannot
 *   differ in an accessor. Loading a save makes a new state, so that is every
 *   returning player.
 *
 * So the accessors are added after the object is made, and they are the same
 * two functions for every state. `test/store/character-stores.test.ts` asks
 * V8, of a fresh state and a loaded one.
 */
export function viewOfSession(character: CharacterState, session: ParkSession): GameState {
  const state = character as GameState;
  state.world = session.world;
  Object.defineProperty(state, SESSION, { value: session });
  Object.defineProperty(state, 'paused', PAUSED_VIEW);
  Object.defineProperty(state, 'debugOverlay', DEBUG_OVERLAY_VIEW);
  return state;
}

/**
 * **This page's park.** Player one's store (`gameStore`) is a view of it, and
 * so is any second child's. Read the clock and the pause through a store, as
 * everything always has, or from here where there is no "whose" to the
 * question.
 */
export const parkSession = new ParkSession();
