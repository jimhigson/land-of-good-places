import { SaveFlags, saveFlags } from './flags';
import { parkSession, type ParkSession } from './parkSession';
import { activeSlot, type SaveSlot } from './slots';
import { CharacterStore, gameStore } from './store';

/**
 * What a profile needs of its autosave: `SaveSystem`, as seen from here, so
 * that `state/` need not know the game's top level to hold one.
 */
export interface Autosave {
  start(): void;
  stop(): void;
  /** Writes now if there is anything to write: what leaving the page calls. */
  flush(): void;
  dispose(): void;
}

/**
 * **Everything that is one child's and is kept**: which saved game she is, her
 * store, her one-time flags and the autosave that writes them.
 *
 * Jim, 1 Jan 2027, on two children playing together: each *"picks her own
 * saved character and keeps her own things, saved to her own slot"*. So there
 * is one of these per player, each child stays in her own slot's file in the
 * format it has always had, and nothing of one child's is ever written into the
 * other's. What they share is not here: the park's clock and its pause are the
 * {@link ParkSession}'s.
 *
 * Anything that is drawn on, worn by or bought for one particular child is
 * handed that child's profile (or just her store) rather than importing
 * `gameStore`, which only ever means player one.
 *
 * A child on another machine would be one of these too: her store filled from
 * what her own device sends, and no autosave here at all, because her save is
 * hers to write.
 */
export interface PlayerProfile {
  /** The slot her game is read from and written to. */
  readonly slot: SaveSlot;
  readonly store: CharacterStore;
  readonly flags: SaveFlags;
  /**
   * Her autosave, once there is a park to save her place in: `SaveSystem` puts
   * itself here when it is made for her. `null` until then.
   */
  autosave: Autosave | null;
}

/**
 * **Player one**, made of what was there before there could be two: the
 * page's slot, `gameStore` and `saveFlags`. With one player this is the whole
 * game, and nothing about it is new.
 *
 * `slot` is asked afresh each time rather than kept, because the slot picker
 * can still change the page's slot before the park is made (`setActiveSlot`).
 */
export const playerOne: PlayerProfile = {
  get slot(): SaveSlot {
    return activeSlot();
  },
  store: gameStore,
  flags: saveFlags,
  autosave: null,
};

/** Each character's own flags, by her store. */
const flagsByStore = new WeakMap<CharacterStore, SaveFlags>();

/**
 * A second child's profile, as a guest in `session`'s park: a store and flags
 * of her own, empty until her slot's save is hydrated into them, living by the
 * host's clock and keeping her own for her own park (`ParkRole`).
 *
 * `slot` must not be the page's own: that is player one's game, and two
 * autosaves into one file would each undo the other's.
 */
export function guestProfile(slot: SaveSlot, session: ParkSession = parkSession): PlayerProfile {
  const profile: PlayerProfile = { slot, store: new CharacterStore(session, 'guest'), flags: new SaveFlags(), autosave: null };
  flagsByStore.set(profile.store, profile.flags);
  return profile;
}

/**
 * **The save flags that go with a character's store**: her hotel key, her
 * secrets, what she has been told. The park hands a subsystem each child's
 * store (`Actor.store`); what it remembers about her for good is here, in her
 * own save. Player one's for her store, and for a store no profile was made
 * for.
 */
export function flagsOf(store: CharacterStore): SaveFlags {
  return flagsByStore.get(store) ?? saveFlags;
}
