/**
 * The one-time things — "has this already happened on this device?"
 *
 * There used to be four of these, each a tiny module with its own
 * `localStorage` key, its own try/catch and its own private idea of what a
 * remembered thing looks like: `ui/characterCreationFlag.ts`,
 * `world/entrance/arrivalFlag.ts`, `ui/DexPrize.ts` and `ui/WhatsNew.ts`. Three
 * storage schemes plus a save file would have been four, so they are all held
 * here instead, in memory, and written to disk as part of the one save
 * (`state/save.ts`'s {@link SavedFlags}).
 *
 * The four call sites keep their own small friendly APIs — `hasSeenDexPrize()`
 * still means what it always meant — they just ask this rather than the
 * browser. Nothing here touches `localStorage`: the autosave does that, on its
 * own schedule, for everything at once.
 *
 * ## One set per character
 *
 * They are written into her save, so they are hers: her hotel key, her bus
 * ride, her prizes. {@link saveFlags} is player one's, which is every set there
 * was before two children could play; a second child has a {@link SaveFlags} of
 * her own, beside her store in her `PlayerProfile` (`./profile`).
 */

import type { SavedFlags, SavedLongBook } from './save';

export class SaveFlags {
  private createdCharacterFlag = false;
  private arrivedByBusFlag = false;
  private dexPrizeSeenFlag = false;
  private whatsNewSeenIdValue: number | null = null;
  private hotelKeyFlag = false;
  private bookPrizeSeenFlag = false;
  private ferrisTalkHeardFlag = false;
  private keebKerbReachedValue = 0;
  private readonly reptileBabiesFoundValue = new Set<number>();
  private longBookValue: SavedLongBook = { v: 1, done: [] };
  private keebStoriesValue: readonly string[] = [];
  private keebStoriesBegunValue: readonly string[] = [];
  private changes = 0;

  /**
   * Bumped by every change, so the autosave can tell whether anything
   * happened. The same job `gameStore.revision` does for the park itself; a
   * save's dirty check is the sum of the two.
   */
  get revision(): number {
    return this.changes;
  }

  /** Applies a loaded save. Absent fields keep their "never happened" default. */
  hydrate(flags: SavedFlags): void {
    if (flags.createdCharacter !== undefined) this.createdCharacterFlag = flags.createdCharacter;
    if (flags.arrivedByBus !== undefined) this.arrivedByBusFlag = flags.arrivedByBus;
    if (flags.dexPrizeSeen !== undefined) this.dexPrizeSeenFlag = flags.dexPrizeSeen;
    if (flags.hotelKey !== undefined) this.hotelKeyFlag = flags.hotelKey;
    if (flags.bookPrizeSeen !== undefined) this.bookPrizeSeenFlag = flags.bookPrizeSeen;
    if (flags.ferrisTalkHeard !== undefined) this.ferrisTalkHeardFlag = flags.ferrisTalkHeard;
    if (flags.whatsNewSeenId !== undefined) this.whatsNewSeenIdValue = flags.whatsNewSeenId;
    if (flags.keebKerbReached !== undefined) this.keebKerbReachedValue = Math.max(0, Math.floor(flags.keebKerbReached));
    this.reptileBabiesFoundValue.clear();
    for (const index of flags.reptileBabiesFound ?? []) this.reptileBabiesFoundValue.add(index);
    this.longBookValue = flags.longBook ?? { v: 1, done: [] };
    this.keebStoriesValue = flags.keebStories ?? [];
    this.keebStoriesBegunValue = flags.keebStoriesBegun ?? [];
    this.changes += 1;
  }

  /**
   * The flags, as the save file wants them.
   *
   * Built fresh rather than aliased — unlike `gameStore.savedGame`, which
   * points at live sub-objects to stay cheap. This one is four fields, so a
   * literal costs nothing and nobody has to remember not to keep it.
   */
  snapshot(): SavedFlags {
    const flags: {
      createdCharacter: boolean;
      arrivedByBus: boolean;
      dexPrizeSeen: boolean;
      hotelKey: boolean;
      bookPrizeSeen: boolean;
      ferrisTalkHeard?: boolean;
      whatsNewSeenId?: number;
      keebKerbReached?: number;
      reptileBabiesFound?: number[];
      longBook?: SavedLongBook;
      keebStories?: readonly string[];
      keebStoriesBegun?: readonly string[];
    } = {
      createdCharacter: this.createdCharacterFlag,
      arrivedByBus: this.arrivedByBusFlag,
      dexPrizeSeen: this.dexPrizeSeenFlag,
      hotelKey: this.hotelKeyFlag,
      bookPrizeSeen: this.bookPrizeSeenFlag,
    };
    // Omitted rather than null: `exactOptionalPropertyTypes`, and "never seen
    // one" is exactly what an absent field means everywhere else in the save.
    if (this.whatsNewSeenIdValue !== null) flags.whatsNewSeenId = this.whatsNewSeenIdValue;
    if (this.ferrisTalkHeardFlag) flags.ferrisTalkHeard = true;
    // Omitted at 0 for the same reason: "never got past the first level" is
    // what an absent field means.
    if (this.keebKerbReachedValue > 0) flags.keebKerbReached = this.keebKerbReachedValue;
    // Omitted when none are found, for the same reason.
    if (this.reptileBabiesFoundValue.size > 0) flags.reptileBabiesFound = [...this.reptileBabiesFoundValue].sort((a, b) => a - b);
    if (this.longBookValue.at || this.longBookValue.done.length > 0) flags.longBook = this.longBookValue;
    if (this.keebStoriesValue.length > 0) flags.keebStories = this.keebStoriesValue;
    if (this.keebStoriesBegunValue.length > 0) flags.keebStoriesBegun = this.keebStoriesBegunValue;
    return flags;
  }

  // ------------------------------------------------------------ the flags

  /**
   * The Reptile House's hidden babies she has found, by index — the one owner
   * of that count. The hall reads it for its chips and its peeking, the
   * "Snake spotter" secret for its total, and the Cute-o-dex for its "2/5".
   */
  get reptileBabiesFound(): ReadonlySet<number> {
    return this.reptileBabiesFoundValue;
  }

  markReptileBabyFound(index: number): void {
    if (this.reptileBabiesFoundValue.has(index)) return;
    this.reptileBabiesFoundValue.add(index);
    this.changes += 1;
  }

  /** The stories she has watched to their end in Keeb-Kerb's house, by name, the latest last. Replaced whole, never changed in place. */
  get keebStories(): readonly string[] {
    return this.keebStoriesValue;
  }

  markKeebStorySeen(name: string): void {
    if (this.keebStoriesValue.at(-1) === name) return;
    this.keebStoriesValue = [...this.keebStoriesValue.filter((seen) => seen !== name), name];
    this.changes += 1;
  }

  /** The stories that have begun for her there, seen out or not, the latest last. Those an older save says she saw began before any it does not know of. */
  get keebStoriesBegun(): readonly string[] {
    return [...this.keebStoriesValue.filter((seen) => !this.keebStoriesBegunValue.includes(seen)), ...this.keebStoriesBegunValue];
  }

  markKeebStoryBegun(name: string): void {
    if (this.keebStoriesBegunValue.at(-1) === name) return;
    this.keebStoriesBegunValue = [...this.keebStoriesBegun.filter((begun) => begun !== name), name];
    this.changes += 1;
  }

  /** Her ribbon in the dragon's long book, and the chapters she has read. Replaced whole, never changed in place. */
  get longBook(): SavedLongBook {
    return this.longBookValue;
  }

  setLongBook(book: SavedLongBook): void {
    this.longBookValue = book;
    this.changes += 1;
  }

  /** True once this browser has been through the character creator. */
  get createdCharacter(): boolean {
    return this.createdCharacterFlag;
  }

  markCharacterCreated(): void {
    if (this.createdCharacterFlag) return;
    this.createdCharacterFlag = true;
    this.changes += 1;
  }

  /** True once the cat bus has already brought her to the park. */
  get arrivedByBus(): boolean {
    return this.arrivedByBusFlag;
  }

  markArrived(): void {
    if (this.arrivedByBusFlag) return;
    this.arrivedByBusFlag = true;
    this.changes += 1;
  }

  /** True once the Cute-o-dex 100% celebration has fired. */
  get dexPrizeSeen(): boolean {
    return this.dexPrizeSeenFlag;
  }

  markDexPrizeSeen(): void {
    if (this.dexPrizeSeenFlag) return;
    this.dexPrizeSeenFlag = true;
    this.changes += 1;
  }

  /**
   * She has heard the Space Ferris Wheel's keeper out, as far as "Which car
   * style would you like?": from then on that is all they ask (Jim, 29 Dec
   * 2026: *"shorter version after the first time"*).
   */
  get ferrisTalkHeard(): boolean {
    return this.ferrisTalkHeardFlag;
  }

  markFerrisTalkHeard(): void {
    if (this.ferrisTalkHeardFlag) return;
    this.ferrisTalkHeardFlag = true;
    this.changes += 1;
  }

  /** True once the every-library-book-read celebration has fired (#717). */
  get bookPrizeSeen(): boolean {
    return this.bookPrizeSeenFlag;
  }

  markBookPrizeSeen(): void {
    if (this.bookPrizeSeenFlag) return;
    this.bookPrizeSeenFlag = true;
    this.changes += 1;
  }

  /**
   * **How far she has got in The Adventures of Keeb-Kerb** (#791): the
   * furthest level she may play, a 0-based index into the game's own
   * `KEEB_KERB_LEVELS` (`minigames/keebKerb/api.ts`, the one owner of how many
   * there are). 0 on a fresh save. The game is told this on every visit and
   * reports a further level through `onProgress`; the arcade's cabinet stores
   * it here, so leaving mid-game and coming back resumes where she got to.
   *
   * Whether she has *finished* the game is not here: that is owning the
   * Keeb-Kerb keychain (`world/arcade/keebKerbKeychain.ts`), and the inventory
   * is the one owner of that.
   */
  get keebKerbReached(): number {
    return this.keebKerbReachedValue;
  }

  /** Only ever grows: a level she has opened stays open, whatever order reports arrive in. */
  reachKeebKerbLevel(level: number): void {
    if (!Number.isFinite(level) || level <= this.keebKerbReachedValue) return;
    this.keebKerbReachedValue = Math.floor(level);
    this.changes += 1;
  }

  /** True once the Land Hotel's reception has given her the room key. */
  hasHotelKey(): boolean {
    return this.hotelKeyFlag;
  }

  giveHotelKey(): void {
    if (this.hotelKeyFlag) return;
    this.hotelKeyFlag = true;
    this.changes += 1;
  }

  /** Newest what's-new entry already read, or `null` on a first-ever visit. */
  get whatsNewSeenId(): number | null {
    return this.whatsNewSeenIdValue;
  }

  setWhatsNewSeenId(id: number): void {
    if (this.whatsNewSeenIdValue === id) return;
    this.whatsNewSeenIdValue = id;
    this.changes += 1;
  }
}

/**
 * **Player one's flags**, and what every call site written before there could
 * be two players means by "the flags". Import this unless the thing you are
 * writing is one child's of two: then it is handed hers.
 */
export const saveFlags = new SaveFlags();
