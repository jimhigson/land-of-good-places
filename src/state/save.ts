/**
 * The save file: what is written to `localStorage`, and how it is read back.
 *
 * One key, one object. Before this existed the game had four separate flags in
 * four separate places (`ui/characterCreationFlag.ts`,
 * `world/entrance/arrivalFlag.ts`, `ui/DexPrize.ts`, `ui/WhatsNew.ts`), each
 * with its own key and its own private opinion about what "remembered" means.
 * They are all folded in here, as {@link SavedFlags}.
 *
 * ## The two rules this file exists to enforce
 *
 * **1. Adding a field must be trivial, and must never be fatal.** Reading is
 * tolerant *per field*, never all-or-nothing: every field on {@link SavedGame}
 * is optional, and a field that is missing, the wrong type, or no longer a
 * legal value is simply left out of the result. `gameStore.hydrate` then
 * overlays what did survive onto a fresh initial state, so an absent field
 * keeps its default. That means a new field needs **no version bump at all** —
 * yesterday's save just doesn't have it — and a *removed* value (the day a
 * hair style is renamed, say) degrades to the default instead of handing the
 * art layer a word it has never heard of.
 *
 * The string unions are validated against the `as const` lists in `./types`,
 * which the unions themselves are derived from, so the validator can never
 * drift from the types it is validating.
 *
 * **2. When it cannot be read, offer a fresh start — never crash, never
 * half-load.** {@link loadSave} returns `null` for anything it cannot make
 * sense of: unparseable JSON, a missing or non-numeric `v`, a `v` newer than
 * this build understands, a `v` older than this build can migrate, or a
 * migration step that throws. `null` is not an error path — it is the ordinary
 * "brand new player" answer, and the boot screen simply offers the character
 * creator. The first autosave then overwrites the unreadable blob.
 *
 * `localStorage` itself is wrapped throughout: Safari private mode throws on
 * *access*, not just on write, which the flags this file replaces already
 * handled and which is treated here the same way — as "no save".
 */

import {
  BACKPACK_KINDS,
  CHARACTER_KINDS,
  CUTE_CATEGORIES,
  CUTE_PLACEMENTS,
  FLOWER_COLOURS,
  GAME_MODES,
  GLASSES_FRAME_COLOURS,
  GLASSES_KINDS,
  GLASSES_LENS_COLOURS,
  HAIR_STYLES,
  INVENTORY_KINDS,
  PET_GARMENT_SLOTS,
  SHOE_KINDS,
  type BackpackKind,
  type CharacterKind,
  type CuteThing,
  type FacePaintId,
  type GameMode,
  type GameTime,
  type GlassesFrameColour,
  type GlassesKind,
  type GlassesLensColour,
  type HairStyle,
  type InventoryItem,
  type PetOutfit,
  type ShoeKind,
  type FootballKit,
  type ShirtKind,
  type BottomKind,
  FOOTBALL_KITS,
  isShirtNumber,
  SHIRT_KINDS,
  BOTTOM_KINDS,
  type HatColours,
} from './types';
import { DESIGN_COUNT, readDesigns } from './shirtDrawing';
import { ACTIVE_SLOT_KEY, SAVE_SLOTS, activeSlot, saveKeyFor, type SaveSlot } from './slots';

/**
 * Slot 1's key — the one key the single save always had. Every slot's key
 * comes from `saveKeyFor` in `./slots`, which owns them all; this is kept for
 * the checks and tests that write a save straight into a fresh profile, whose
 * slot is slot 1.
 */
export { SAVE_KEY } from './slots';

/**
 * The schema version.
 *
 * Bumped **only** for a change tolerance cannot absorb — a field whose meaning
 * changes, or a restructure. Adding a field is not one of those; see the note
 * at the top of this file.
 *
 * ## v2 — RiPika became a pet, and v1 saves are rewritten on load
 *
 * `toy.ripika` became `pet.ripika` with `kind: 'pet'` (30 August 2026). An id
 * is the one thing tolerance cannot absorb: `readInventoryItem` rebuilds an
 * item from the save file rather than from the catalogue, so a v1 save's
 * RiPika *survives* being read — and then `Parade`'s
 * `if (!catalogue) continue` silently skips her forever, because nothing in
 * the catalogue answers to `toy.ripika` any more. The result was a pet a child
 * could see in her Cute-o-dex, could not use, and could not re-collect, while
 * `pet.ripika` sat undiscovered beside it.
 *
 * Jim, 30 August 2026: *"just migrate it on load. Not that big of a deal
 * really."* So {@link renameRipikaToPet} rewrites it, and **nothing is lost**:
 * a returning child's RiPika still walks behind her, can still be carried, and
 * her Cute-o-dex still shows her as found.
 *
 * This is the first entry the table was built for, which is the point of
 * having had it since v1.
 */
export const SAVE_VERSION = 2;

/**
 * Where the player was standing — a **space id plus a position local to that
 * space**, never a raw world coordinate.
 *
 * ARCHITECTURE-DECISIONS Decision 3 splits the castle into five spaces at
 * origins 300 m apart. A world `x` of 612 means "beside the lift" today and
 * "empty air a long way from anywhere" the week the split lands. A space id
 * plus a local offset survives that: when `castle` stops being a space that
 * exists, the id resolves to nothing, the player spawns at the default place,
 * and **every other field in the save still loads**. That graceful shrug is
 * the whole reason the id is a string rather than an index.
 *
 * The id ↔ origin table lives in `world/spaces.ts`, which is where the world
 * coordinates it needs already live; this file only carries the value.
 */
export interface SavedPlace {
  readonly space: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Yaw, in radians — which way she was looking. */
  readonly facing: number;
  /**
   * **The park this position was measured in** — its seed, `PARK_SEED_ASKED`.
   * A garden position is restored only into the same seed's park; an indoor
   * one (a hotel room, a castle deck) is the same room in every park, and is
   * restored whatever the seed.
   *
   * Absent on every save written before 20 Dec 2026, which is read as "this
   * profile's own park" — the seed is remembered beside the save
   * (`parkSeedPool.ts`), and a profile whose park was retired is caught there
   * (`parkChangedUnderSave`). That reading *is* the migration: the place is
   * kept, not thrown away.
   */
  readonly seed?: number;
  /**
   * The park file's digest (`parkStamp`) when the position was written —
   * **informational only since 20 Dec 2026.** It used to gate the restore
   * ("only into the same park"), and because the stamp hashes the whole park
   * source closure — 700-odd files, render code and the lockfile included —
   * it changed on 27 of 30 deploys, so an update put her back at the gate
   * almost every time (Jim: *"it abruptly takes the player to a random
   * starting spot again"*). What the gate guarded against — an old spot now
   * inside a new collider — is the put-down rule's job, and every restore goes
   * through it (`Game.restorePlace`, `world/dismount.ts`).
   */
  readonly park?: string;
}

/** A chapter, a paragraph of it and a word of that, each from 0. */
export type SavedBookPlace = readonly [chapter: number, paragraph: number, word: number];

/**
 * Her ribbon in the dragon's long book. Places are in the text, never page
 * numbers, which are different on every screen. Any other `v` is not read.
 */
export interface SavedLongBook {
  readonly v: 1;
  /** Where the ribbon is. */
  readonly at?: SavedBookPlace;
  /** Where it was before she went off to another chapter and read on from there. */
  readonly was?: SavedBookPlace;
  /** The chapters she has read to their last page, from 0. */
  readonly done: readonly number[];
}

/** The one-time things that have already happened on this device. */
export interface SavedFlags {
  /** Was `lgp:hasCreatedCharacter`. */
  readonly createdCharacter?: boolean;
  /** Was `lgp:hasArrivedByBus` — the cat-bus arrival sequence. */
  readonly arrivedByBus?: boolean;
  /** Was `lgp:dexPrizeSeen` — the Cute-o-dex 100% celebration. */
  readonly dexPrizeSeen?: boolean;
  /** Was `lgp:lastSeenWhatsNewId` — newest what's-new entry already read. */
  readonly whatsNewSeenId?: number;
  /** The Land Hotel's reception gave her the key to floor 50 (issue #236). */
  readonly hotelKey?: boolean;
  /** The every-library-book-read celebration has fired (#717) — `dexPrizeSeen`'s twin. */
  readonly bookPrizeSeen?: boolean;
  /** The Space Ferris Wheel's keeper has told her all about it; absent, not yet. */
  readonly ferrisTalkHeard?: boolean;
  /**
   * The furthest level of The Adventures of Keeb-Kerb she may play (#791), a
   * 0-based index — `saveFlags.keebKerbReached`. Absent means the first level.
   */
  readonly keebKerbReached?: number;
  /**
   * The Reptile House's hidden babies she has found, by index (0–4) —
   * `saveFlags.reptileBabiesFound`. Absent means none. Saved because a find
   * that a reload forgets is a find that "didn't count" (Jim, 24 Dec 2026).
   */
  readonly reptileBabiesFound?: readonly number[];
  /** Absent until she opens the dragon's long book. */
  readonly longBook?: SavedLongBook;
  /**
   * The stories she has watched to their end in Keeb-Kerb's house, by name, the latest last
   * (`minigames/keebStories/names.ts`). Absent means none.
   */
  readonly keebStories?: readonly string[];
  /** The stories that have begun for her there, seen out or not, by name, the latest last: what comes next is reckoned from it. Absent, from an older save: only those she has seen. */
  readonly keebStoriesBegun?: readonly string[];
}

/**
 * The slice of `GameState` that is worth remembering.
 *
 * Every field is optional because reading is tolerant (see the file comment) —
 * not because the game ever writes a partial one. Deliberately absent:
 * `paused` and `debugOverlay`, which are about this moment rather than this
 * park (nobody should ever load back into a paused game), and `moneyIsFinite`,
 * which is derived from `mode` and is recomputed on hydration.
 */
export interface SavedGame {
  readonly parkName?: string;
  readonly mode?: GameMode;
  readonly money?: number;
  readonly splashPoints?: number;
  readonly bestSplashPoints?: number;
  readonly player?: SavedPlayer;
  readonly world?: SavedWorld;
  /** The Cute-o-dex, keyed by catalogue id. */
  readonly collection?: Record<string, CuteThing>;
  /**
   * Everything owned, oldest first.
   *
   * This is also the parade and her shelf: membership is derived from
   * `following` rather than being a second list, so saving the inventory
   * saves all three (see `entities/parade/Parade.ts`).
   */
  readonly inventory?: InventoryItem[];
  readonly carriedUid?: string | null;
  readonly wornFlowerUid?: string | null;
  readonly wornHatUid?: string | null;
  readonly wornJetpackUid?: string | null;
  readonly wornKeychainUid?: string | null;
}

/** The character: her name, and everything the creator let her choose. */
export interface SavedPlayer {
  readonly name?: string;
  readonly kind?: CharacterKind;
  readonly skinColour?: number;
  readonly hairColour?: number;
  readonly hairStyle?: HairStyle;
  readonly outfitColour?: number;
  /** Absent on every save written before the two-tone shirt landed — see `PlayerState.outfitArmsColour`. */
  readonly outfitArmsColour?: number;
  /** These three are absent on every save from before the printed shirts and skirts: she wears neither. */
  readonly shirtKind?: ShirtKind;
  readonly footballKit?: FootballKit;
  readonly footballNumber?: number;
  readonly bottomKind?: BottomKind;
  readonly skirtColour?: number;
  /** Absent on every save from before the hats could be coloured: each is its own colour. */
  readonly hatColours?: HatColours;
  /** What she has drawn on her own T-shirts, and which she wears (`shirtDrawing.ts`). At most {@link DESIGN_COUNT} of {@link MOST_PACKED} characters. */
  readonly shirtDesigns?: readonly string[];
  readonly shirtDesign?: number;
  readonly eyeColour?: number;
  readonly backpackKind?: BackpackKind;
  readonly backpackColour?: number;
  readonly shoeKind?: ShoeKind;
  readonly shoeColour?: number;
  /** `null` ("no glasses") is a real answer here too — read like `facePaint`. */
  readonly glassesKind?: GlassesKind | null;
  /**
   * Absent on every save written before the glasses could be recoloured (21 Dec
   * 2026), and on any naming a colour since retired — read as her kind's own
   * (`defaultGlassesColours`), so an old pair comes back looking as it did.
   */
  readonly glassesFrameColour?: GlassesFrameColour;
  readonly glassesLensColour?: GlassesLensColour;
  /** Absent on every save written before wheelchairs — read as `false`. */
  readonly wheelchair?: boolean;
  readonly health?: number;
  readonly maxHealth?: number;
  readonly facePaint?: FacePaintId;
}

/** The park clock. */
export interface SavedWorld {
  readonly timeOfDay?: number;
  readonly dayCount?: number;
  readonly lightsOn?: boolean;
}

export interface SaveFile {
  /** Schema version. See {@link SAVE_VERSION}. */
  readonly v: number;
  /** `Date.now()` at write. Informational — "last played". */
  readonly at: number;
  /**
   * The store's private purchase counter, which is what makes an inventory
   * `uid` unique.
   *
   * Saved because it has to be: without it a restored game restarts the
   * counter at zero and the very next purchase mints `pet.ripika#1` a second
   * time, colliding with a uid a restored item is already holding — and
   * `carriedUid` / `wornHatUid` point at uids.
   */
  readonly purchases: number;
  readonly game: SavedGame;
  /** Absent when the save predates position, or when it did not survive checks. */
  readonly place?: SavedPlace;
  readonly flags: SavedFlags;
}

/**
 * Steps from one schema version to the next, keyed by the version they read.
 *
 * Empty at v1, and that is the point: the table exists from day one so that
 * the *first* breaking change is an entry here rather than an argument about
 * whether saves are worth migrating. A step takes the raw parsed object at
 * version `n` and returns it at version `n + 1`; it may throw, and throwing
 * means the same thing as a missing step — unreadable, offer a fresh start.
 *
 * `1 → 2` is the first entry, and it is exactly the case the table was built
 * for: a catalogue id changed under saves that already existed.
 */
const MIGRATIONS: Readonly<Record<number, (old: Record<string, unknown>) => Record<string, unknown>>> =
  {
    1: renameRipikaToPet,
  };

/** The id RiPika was sold under until 30 August 2026. */
const V1_RIPIKA_ID = 'toy.ripika';
const RIPIKA_ID = 'pet.ripika';

/**
 * v1 → v2: RiPika stops being a toy.
 *
 * **Both registers, not just the inventory.** What she *is* lives in
 * `game.inventory`; whether she has been *found* lives in `game.collection`,
 * a separate map keyed by catalogue id whose entries carry the id a second
 * time inside themselves. Migrating the inventory alone would leave her
 * walking behind a child whose Cute-o-dex still filed her under Toys and
 * showed `pet.ripika` as never discovered — the same ghost in a smaller form,
 * which is the whole failure this step exists to avoid.
 *
 * So three things move, in both places: the **id**, the **kind** (`'toy'` →
 * `'pet'`, which is what makes `Hotel.paradePetKind` see her and give her a
 * bed) and the **category** (which is the Cute-o-dex's grouping).
 *
 * **The `uid` is deliberately left alone.** It reads `toy.ripika#1` afterwards,
 * which is untidy and completely safe: a uid is opaque — nothing parses a
 * species out of it, `paradePetKind` reads `item.id` — and `carriedUid`,
 * `wornHatUid` and their siblings are *pointers* to it. Rewriting it would
 * mean finding and rewriting every pointer in the same breath, which is a real
 * chance of dropping the thing in her hands to tidy a string nobody sees.
 *
 * `egg.prize.ripika` — "Tiny RiPika", the surprise-egg prize — is a different
 * catalogue entry that did not move, and the exact-id match leaves it alone.
 *
 * Written defensively because it runs on whatever is in a browser: every field
 * is checked before it is touched, and a save with no inventory, no collection
 * or no RiPika passes through unchanged rather than throwing.
 */
function renameRipikaToPet(old: Record<string, unknown>): Record<string, unknown> {
  const game = old['game'];
  if (!isRecord(game)) return { ...old, v: 2 };

  const nextGame: Record<string, unknown> = { ...game };

  const inventory = game['inventory'];
  if (Array.isArray(inventory)) {
    nextGame['inventory'] = inventory.map((entry) => {
      if (!isRecord(entry) || entry['id'] !== V1_RIPIKA_ID) return entry;
      return { ...entry, id: RIPIKA_ID, kind: 'pet', category: 'pet' };
    });
  }

  const collection = game['collection'];
  if (isRecord(collection) && collection[V1_RIPIKA_ID] !== undefined) {
    const { [V1_RIPIKA_ID]: found, ...rest } = collection;
    nextGame['collection'] = {
      ...rest,
      [RIPIKA_ID]: isRecord(found) ? { ...found, id: RIPIKA_ID, category: 'pet' } : found,
    };
  }

  return { ...old, v: 2, game: nextGame };
}

// --------------------------------------------------------------- writing

/**
 * Set once a debug URL has altered this session's state — see
 * {@link makeSessionUnsavable}.
 */
let sessionUnsavable = false;

/**
 * **Nothing from this session may ever be written to the save.** One-way, for
 * the rest of the page's life.
 *
 * A developer deep link that *grants* something — `?pets=N` is the only one
 * today — hands the store state a real player never earned. The boot order
 * makes that dangerous rather than merely untidy: `continueGame` hydrates the
 * **real profile** and only then reaches `launchGame`, so the grant lands on
 * the loaded save; `givePetOnce` bumps `gameStore.revision`; and the
 * autosave is revision-gated. So `…/hotel-suite?pets=12` typed against
 * production on the machine holding Eleri's save would give her twelve
 * companions **for ever, with no inverse**, and stamp the Cute-o-dex's
 * `acquiredAt` besides. These URLs are meant to be typed against production,
 * so that is not a theoretical path.
 *
 * The rule this restores is `/spawn`'s: a debug link leaves **no durable
 * mark**. `/spawn` gets there by ignoring `save.place`, having nothing to
 * write; a link that grants has to say so out loud instead.
 *
 * It is enforced here, at {@link writeSave}, because this is the **single**
 * place the game persists anything — gating the grant, or the autosave's
 * timer, would each leave the other path open. {@link SaveSystem} also asks
 * before it starts, so a suppressed session does not re-serialise the park
 * every five seconds to throw it away.
 *
 * This deliberately costs the whole session's progress, not just the granted
 * pets: there is no way to write "everything except the twelve animals" once
 * they are in the inventory, and losing a debug session is the cheaper half of
 * that trade by a wide margin.
 */
export function makeSessionUnsavable(): void {
  sessionUnsavable = true;
}

/** Whether {@link makeSessionUnsavable} has been called on this page. */
export function isSessionUnsavable(): boolean {
  return sessionUnsavable;
}

/**
 * Writes the save — **into this page's slot** (`activeSlot`, see `./slots`)
 * unless another is named — and marks the page's slot as the last played.
 * Returns false if storage refused it (full, disabled, or private
 * mode), which nothing needs to act on — the next tick tries again.
 *
 * `slot` is for a second child playing in this page's park: her game goes to
 * her own slot, in the same format as any other save, and nowhere else.
 *
 * Also returns false, permanently, once {@link makeSessionUnsavable} has been
 * called — a debug URL has put something in this session that must never
 * reach a real child's profile.
 */
export function writeSave(file: SaveFile, slot?: SaveSlot): boolean {
  if (sessionUnsavable) return false;
  try {
    const page = activeSlot();
    const into = slot ?? page;
    store(into, file);
    // The page's slot written last is the slot played last: the one the picker
    // marks and a deep link plays. Recorded here, at the one place the game
    // writes, so "last played" can never name a different game from the newest
    // save — not even when two tabs are each playing one.
    //
    // Only the page's own, which is player one's. A second child saves every
    // five seconds too, and if her write counted, the game a deep link resumes
    // would be whichever of the two moved last.
    if (into === page) window.localStorage.setItem(ACTIVE_SLOT_KEY, String(page));
    return true;
  } catch {
    // A full quota or a disabled store is not something the park can fix, and
    // it is certainly not worth interrupting a six-year-old about.
    return false;
  }
}

/**
 * Writes the file, and where there is no room for it, the file without her
 * newest drawings: they are the only large thing in it, and must never be why
 * the rest of her game stops being saved. The drawings already saved are kept
 * if they fit, and she still has the new ones on until the page closes.
 *
 * "Already saved" is in the slot being written: another child's drawings are
 * never what goes back into this one's file.
 */
function store(slot: SaveSlot, file: SaveFile): void {
  const { localStorage } = window;
  const key = saveKeyFor(slot);
  try {
    localStorage.setItem(key, JSON.stringify(file));
  } catch (full) {
    const player = file.game.player;
    if (!player?.shirtDesigns?.some((design) => design !== '')) throw full;
    const drawn = (shirtDesigns: readonly string[]): string =>
      JSON.stringify({ ...file, game: { ...file.game, player: { ...player, shirtDesigns } } });
    try {
      localStorage.setItem(key, drawn(loadSave(slot)?.game.player?.shirtDesigns ?? []));
    } catch {
      localStorage.setItem(key, drawn([]));
    }
  }
}

/**
 * Throws a slot's save away — this page's, unless another is named: what a new
 * game does before character creation, and what deleting a slot does.
 */
export function clearSave(slot: SaveSlot = activeSlot()): void {
  try {
    window.localStorage.removeItem(saveKeyFor(slot));
  } catch {
    // Same as above. A save we cannot delete is a save the fresh game will
    // overwrite within five seconds anyway.
  }
}

// --------------------------------------------------------------- reading

/**
 * Reads a slot's save — this page's, unless another is named — or `null` for
 * "there isn't a usable one".
 *
 * Never throws. See the file comment for what `null` covers and why it is the
 * ordinary answer rather than an error.
 */
export function loadSave(slot: SaveSlot = activeSlot()): SaveFile | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(saveKeyFor(slot));
  } catch {
    return null;
  }
  if (raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  const migrated = migrate(parsed);
  if (migrated === null) return null;
  return readSaveFile(migrated);
}

/**
 * A save there is a game in: one whose character was made. A save from before
 * the character creator existed, or one where a new game was begun and the tab
 * closed mid-creation, has everything except a character — there is nothing to
 * offer to carry on, so it counts as an empty slot.
 */
export function playableSave(save: SaveFile | null): SaveFile | null {
  return save?.flags.createdCharacter ? save : null;
}

/** Every slot, in order, with its game or `null` for an empty one. */
export function loadSlots(): readonly { readonly slot: SaveSlot; readonly save: SaveFile | null }[] {
  return SAVE_SLOTS.map((slot) => ({ slot, save: playableSave(loadSave(slot)) }));
}

/**
 * Brings a parsed blob up to {@link SAVE_VERSION}, or returns `null` if it
 * cannot be brought.
 *
 * A version from the *future* is refused rather than guessed at: it happens
 * when a browser has a newer deploy's save but is serving an older cached
 * bundle, and reading it optimistically is exactly how a half-loaded game
 * happens.
 */
function migrate(parsed: unknown): Record<string, unknown> | null {
  if (!isRecord(parsed)) return null;
  const version = readNumber(parsed['v']);
  if (version === undefined || !Number.isInteger(version)) return null;
  if (version > SAVE_VERSION) return null;

  let current = parsed;
  for (let from = version; from < SAVE_VERSION; from += 1) {
    const step = MIGRATIONS[from];
    if (!step) return null;
    try {
      const next = step(current);
      if (!isRecord(next)) return null;
      current = next;
    } catch {
      // A migration that throws is a migration that does not exist, as far as
      // the family is concerned: they get offered a fresh start either way.
      return null;
    }
  }
  return current;
}

function readSaveFile(raw: Record<string, unknown>): SaveFile {
  const file: Mutable<SaveFile> = {
    v: SAVE_VERSION,
    at: readNumber(raw['at']) ?? 0,
    purchases: 0,
    game: readGame(raw['game']),
    flags: readFlags(raw['flags']),
  };
  const place = readPlace(raw['place']);
  if (place !== undefined) file.place = place;

  // Belt and braces on the uid counter: take the larger of what was saved and
  // what the restored inventory actually implies, so even a hand-edited or
  // truncated save cannot make the store mint a uid something already holds.
  const saved = readNumber(raw['purchases']) ?? 0;
  file.purchases = Math.max(saved, highestPurchaseNumber(file.game.inventory));
  return file;
}

/** The `n` in the highest `${id}#${n}` the inventory holds. */
function highestPurchaseNumber(inventory: InventoryItem[] | undefined): number {
  if (!inventory) return 0;
  let highest = 0;
  for (const item of inventory) {
    const hash = item.uid.lastIndexOf('#');
    if (hash < 0) continue;
    const n = Number.parseInt(item.uid.slice(hash + 1), 10);
    if (Number.isFinite(n) && n > highest) highest = n;
  }
  return highest;
}

function readGame(value: unknown): SavedGame {
  const game: Mutable<SavedGame> = {};
  if (!isRecord(value)) return game;

  put(game, 'parkName', readString(value['parkName']));
  put(game, 'mode', readMember(value['mode'], GAME_MODES));
  put(game, 'money', readNumber(value['money']));
  put(game, 'splashPoints', readNumber(value['splashPoints']));
  put(game, 'bestSplashPoints', readNumber(value['bestSplashPoints']));
  put(game, 'player', readPlayer(value['player']));
  put(game, 'world', readWorld(value['world']));
  put(game, 'collection', readCollection(value['collection']));
  put(game, 'inventory', readInventory(value['inventory']));
  put(game, 'carriedUid', readUid(value['carriedUid']));
  put(game, 'wornFlowerUid', readUid(value['wornFlowerUid']));
  put(game, 'wornHatUid', readUid(value['wornHatUid']));
  put(game, 'wornJetpackUid', readUid(value['wornJetpackUid']));
  put(game, 'wornKeychainUid', readUid(value['wornKeychainUid']));
  return game;
}

function readPlayer(value: unknown): SavedPlayer | undefined {
  if (!isRecord(value)) return undefined;
  const player: Mutable<SavedPlayer> = {};
  put(player, 'name', readString(value['name']));
  put(player, 'kind', readMember(value['kind'], CHARACTER_KINDS));
  put(player, 'skinColour', readColour(value['skinColour']));
  put(player, 'hairColour', readColour(value['hairColour']));
  put(player, 'hairStyle', readMember(value['hairStyle'], HAIR_STYLES));
  put(player, 'outfitColour', readColour(value['outfitColour']));
  put(player, 'outfitArmsColour', readColour(value['outfitArmsColour']));
  // `arsenal` is what the football shirt was called in its first previews, and
  // the Lionesses' was a shirt of its own, whatever kit the other one was in.
  const lionesses = value['shirtKind'] === 'lionesses';
  put(player, 'shirtKind', lionesses || value['shirtKind'] === 'arsenal' ? 'football' : readMember(value['shirtKind'], SHIRT_KINDS));
  put(player, 'footballKit', lionesses ? 'lionesses' : readMember(value['footballKit'], FOOTBALL_KITS));
  if (isShirtNumber(value['footballNumber'])) player.footballNumber = value['footballNumber'];
  put(player, 'bottomKind', readMember(value['bottomKind'], BOTTOM_KINDS));
  put(player, 'skirtColour', readColour(value['skirtColour']));
  put(player, 'hatColours', readHatColours(value['hatColours']));
  put(player, 'shirtDesigns', readDesigns(value['shirtDesigns']));
  const design = readNumber(value['shirtDesign']);
  if (design !== undefined && Number.isInteger(design) && design >= 0 && design < DESIGN_COUNT) player.shirtDesign = design;
  put(player, 'eyeColour', readColour(value['eyeColour']));
  put(player, 'backpackKind', readMember(value['backpackKind'], BACKPACK_KINDS));
  put(player, 'backpackColour', readColour(value['backpackColour']));
  put(player, 'shoeKind', readMember(value['shoeKind'], SHOE_KINDS));
  put(player, 'shoeColour', readColour(value['shoeColour']));
  put(player, 'glassesKind', readNullableMember(value['glassesKind'], GLASSES_KINDS));
  put(player, 'glassesFrameColour', readMember(value['glassesFrameColour'], GLASSES_FRAME_COLOURS));
  put(player, 'glassesLensColour', readMember(value['glassesLensColour'], GLASSES_LENS_COLOURS));
  put(player, 'wheelchair', readBoolean(value['wheelchair']));
  put(player, 'health', readNumber(value['health']));
  put(player, 'maxHealth', readNumber(value['maxHealth']));
  // `facePaint` is a design id or `null` for a clean face, and `null` is a
  // real answer rather than a missing one — so it is read like a uid.
  put(player, 'facePaint', readUid(value['facePaint']));
  return player;
}

function readWorld(value: unknown): SavedWorld | undefined {
  if (!isRecord(value)) return undefined;
  const world: Mutable<SavedWorld> = {};
  const timeOfDay = readNumber(value['timeOfDay']);
  // 0 and 1 are both midnight; anything outside is not a time of day at all.
  if (timeOfDay !== undefined && timeOfDay >= 0 && timeOfDay <= 1) world.timeOfDay = timeOfDay;
  const dayCount = readNumber(value['dayCount']);
  if (dayCount !== undefined && dayCount >= 0) world.dayCount = Math.floor(dayCount);
  put(world, 'lightsOn', readBoolean(value['lightsOn']));
  return world;
}

/**
 * The Cute-o-dex. A malformed entry is dropped rather than failing the book:
 * losing one line of a collection is a much smaller loss than losing the park.
 */
function readCollection(value: unknown): Record<string, CuteThing> | undefined {
  if (!isRecord(value)) return undefined;
  const collection: Record<string, CuteThing> = {};
  for (const [key, entry] of Object.entries(value)) {
    const thing = readCuteThing(entry, key);
    if (thing) collection[key] = thing;
  }
  return collection;
}

function readCuteThing(value: unknown, key: string): CuteThing | null {
  if (!isRecord(value)) return null;
  const category = readMember(value['category'], CUTE_CATEGORIES);
  const count = readNumber(value['count']);
  if (category === undefined || count === undefined) return null;
  return {
    id: readString(value['id']) ?? key,
    name: readString(value['name']) ?? key,
    category,
    count: Math.max(0, Math.floor(count)),
    // `backpack` is how every save before 16 Dec 2026 said "on her shelf";
    // the store re-derives a placement on load anyway (`refreshPlacement`),
    // so this only has to be a legal word.
    placement: readMember(value['placement'], CUTE_PLACEMENTS) ?? 'shelf',
    discovered: readBoolean(value['discovered']) ?? true,
    // Left out of every save before 31 Dec 2026: nothing in those is new.
    ...(value['fresh'] === true ? { fresh: true as const } : {}),
  };
}

/** Everything owned. A malformed entry is dropped, for the same reason. */
function readInventory(value: unknown): InventoryItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: InventoryItem[] = [];
  for (const entry of value) {
    const item = readInventoryItem(entry);
    if (item) items.push(item);
  }
  return items;
}

function readInventoryItem(value: unknown): InventoryItem | null {
  if (!isRecord(value)) return null;
  const uid = readString(value['uid']);
  const id = readString(value['id']);
  const kind = readMember(value['kind'], INVENTORY_KINDS);
  const category = readMember(value['category'], CUTE_CATEGORIES);
  // Without a uid nothing can point at it, and without a kind the game does
  // not know whether it is worn, eaten or walked. Those two are the floor.
  if (uid === undefined || id === undefined || kind === undefined || category === undefined) {
    return null;
  }

  const item: Mutable<InventoryItem> = {
    uid,
    id,
    kind,
    displayName: readString(value['displayName']) ?? id,
    // Kept exactly as saved, so a save loads and saves without a byte changing: an old one holds an emoji here,
    // and `iconNameOr` (`core/icons.ts`) is what turns it into a drawing when it is shown.
    icon: readString(value['icon']) ?? 'sparkle',
    category,
    shopId: readString(value['shopId']) ?? '',
    acquiredAt: readGameTime(value['acquiredAt']),
    carryable: readBoolean(value['carryable']) ?? false,
    paradeable: readBoolean(value['paradeable']) ?? false,
    following: readFollowing(value),
  };
  // Omitted rather than set to undefined — `exactOptionalPropertyTypes`, and
  // only a picked flower has one at all.
  const flowerColour = readMember(value['flowerColour'], FLOWER_COLOURS);
  if (flowerColour !== undefined) item.flowerColour = flowerColour;
  const outfit = readOutfit(value['outfit']);
  if (outfit) item.outfit = outfit;
  return item;
}

/**
 * A pet's chosen clothes, or `undefined` for none — which is what every save
 * written before the pets' wardrobe reads as, with no version bump: a field
 * that is not there is a pet that has not chosen yet. Only the four slots, and
 * only string ids; whether an id is still a garment the game draws is the art
 * layer's question, asked when it is drawn.
 */
function readOutfit(value: unknown): PetOutfit | undefined {
  if (!isRecord(value)) return undefined;
  const outfit: PetOutfit = {};
  let any = false;
  for (const slot of PET_GARMENT_SLOTS) {
    const id = readString(value[slot]);
    if (id === undefined) continue;
    outfit[slot] = id;
    any = true;
  }
  return any ? outfit : undefined;
}

/**
 * Whether a saved thing is out with her — `following`, or, in every save
 * written before the backpack went (Jim, 16 Dec 2026), the inverse of
 * `stowed`, "tucked away in the backpack". Read through rather than migrated
 * by a version bump, because tolerance absorbs it in both directions: this
 * build reads the old word, and an older build reading a new save finds no
 * `stowed`, defaults it to "put away", and loses nothing — her pets just wait
 * on the shelf until she brings them out. Only a paradeable thing can follow.
 */
function readFollowing(value: Record<string, unknown>): boolean {
  if (readBoolean(value['paradeable']) !== true) return false;
  const following = readBoolean(value['following']);
  if (following !== undefined) return following;
  const stowed = readBoolean(value['stowed']);
  return stowed === undefined ? false : !stowed;
}

function readGameTime(value: unknown): GameTime {
  if (!isRecord(value)) return { day: 0, timeOfDay: 0 };
  return {
    day: readNumber(value['day']) ?? 0,
    timeOfDay: readNumber(value['timeOfDay']) ?? 0,
  };
}

/**
 * Where she was standing — all or nothing.
 *
 * Unlike everything else here this one is *not* read field by field: half a
 * position is not a degraded position, it is a wrong one, and dropping the
 * whole thing just means spawning at the usual place on the plaza.
 */
function readPlace(value: unknown): SavedPlace | undefined {
  if (!isRecord(value)) return undefined;
  const space = readString(value['space']);
  const x = readNumber(value['x']);
  const y = readNumber(value['y']);
  const z = readNumber(value['z']);
  const facing = readNumber(value['facing']);
  if (space === undefined || x === undefined || y === undefined || z === undefined) {
    return undefined;
  }
  const park = readString(value['park']);
  const seed = readNumber(value['seed']);
  return {
    space,
    x,
    y,
    z,
    facing: facing ?? 0,
    ...(seed === undefined || !Number.isInteger(seed) ? {} : { seed }),
    ...(park === undefined ? {} : { park }),
  };
}

function readFlags(value: unknown): SavedFlags {
  const flags: Mutable<SavedFlags> = {};
  if (!isRecord(value)) return flags;
  put(flags, 'createdCharacter', readBoolean(value['createdCharacter']));
  put(flags, 'arrivedByBus', readBoolean(value['arrivedByBus']));
  put(flags, 'dexPrizeSeen', readBoolean(value['dexPrizeSeen']));
  put(flags, 'hotelKey', readBoolean(value['hotelKey']));
  put(flags, 'bookPrizeSeen', readBoolean(value['bookPrizeSeen']));
  put(flags, 'ferrisTalkHeard', readBoolean(value['ferrisTalkHeard']));
  put(flags, 'whatsNewSeenId', readNumber(value['whatsNewSeenId']));
  put(flags, 'keebKerbReached', readNumber(value['keebKerbReached']));
  put(flags, 'reptileBabiesFound', readIndexList(value['reptileBabiesFound']));
  put(flags, 'longBook', readLongBook(value['longBook']));
  put(flags, 'keebStories', readNames(value['keebStories']));
  put(flags, 'keebStoriesBegun', readNames(value['keebStoriesBegun']));
  return flags;
}

function readLongBook(value: unknown): SavedLongBook | undefined {
  if (!isRecord(value) || value['v'] !== 1) return undefined;
  const book: Mutable<SavedLongBook> = { v: 1, done: readIndexList(value['done']) ?? [] };
  put(book, 'at', readBookPlace(value['at']));
  put(book, 'was', readBookPlace(value['was']));
  return book;
}

function readBookPlace(value: unknown): SavedBookPlace | undefined {
  if (!Array.isArray(value) || value.length !== 3) return undefined;
  const [chapter, paragraph, word] = value.map((each: unknown) => (Number.isInteger(each) && (each as number) >= 0 ? (each as number) : undefined));
  return chapter === undefined || paragraph === undefined || word === undefined ? undefined : [chapter, paragraph, word];
}

// ------------------------------------------------------------- primitives

/** Drops `readonly` while a value is being assembled field by field. */
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Assigns only when there is something to assign.
 *
 * This is the whole of the tolerance rule in one function: a reader that
 * returned `undefined` leaves the key **absent**, which is what
 * `exactOptionalPropertyTypes` wants and what lets hydration fall back to the
 * initial-state default without a second list of defaults living here.
 */
function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined): void {
  if (value !== undefined) target[key] = value as T[K];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** A uid-shaped field, where `null` ("nothing worn") is a real answer. */
function readUid(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

function readNumber(value: unknown): number | undefined {
  // NaN and Infinity are not numbers the park can do anything with, and JSON
  // turns them into `null` on the way out anyway.
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** A three.js hex colour: an integer in `0x000000`–`0xffffff`. */
function readColour(value: unknown): number | undefined {
  const n = readNumber(value);
  if (n === undefined || !Number.isInteger(n) || n < 0 || n > 0xffffff) return undefined;
  return n;
}

/** Colours by hat: whatever in it is a colour, and nothing if it is no record. */
function readHatColours(value: unknown): HatColours | undefined {
  if (!isRecord(value)) return undefined;
  const colours: Record<string, number> = {};
  for (const [id, chosen] of Object.entries(value)) {
    const colour = readColour(chosen);
    if (id.startsWith('hat.') && colour !== undefined) colours[id] = colour;
  }
  return colours;
}

/** A list of small whole numbers (indices), or nothing: anything else in it is dropped. */
function readIndexList(value: unknown): readonly number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((entry): entry is number => typeof entry === 'number' && Number.isInteger(entry) && entry >= 0);
}

/** Names, whichever they are: the reader of a list knows its own. */
function readNames(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/**
 * A string that is still one of the legal values.
 *
 * `allowed` is one of the `as const` lists in `./types` that the union itself
 * is derived from — which is what stops a validator and a type union from ever
 * disagreeing about what a hair style is.
 */
function readMember<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/**
 * {@link readMember}, with `null` ("no glasses") accepted as a real answer
 * rather than a missing one — the same distinction {@link readUid} draws for
 * `facePaint`.
 */
function readNullableMember<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | null | undefined {
  if (value === null) return null;
  return readMember(value, allowed);
}
