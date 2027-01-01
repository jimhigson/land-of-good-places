/**
 * **Five saved games, and which one this page is playing.**
 *
 * Jim, 20 Dec 2026: *"multiple saved games. Like, 5 slots. When coming back to
 * the game, should give the option of which one to resume."*
 *
 * This file owns every storage key that says *which* game something belongs
 * to: each slot's save (`state/save.ts` reads and writes it), each slot's park
 * seed (`world/parkSeedPool.ts`), the last-played slot, and the one-shot note
 * the slot picker leaves itself across a reload. Nothing else spells a key.
 *
 * ## Slot 1 is the save that was already there
 *
 * Slot 1's keys are exactly the keys the single save always had —
 * {@link SAVE_KEY} and {@link PARK_SEED_KEY} — and slots 2 to 5 add a suffix.
 * So the migration of an existing player into slot 1 is the identity: **no
 * byte is copied, so no byte can be lost**, and nothing has to run "on first
 * load" for it to have happened. `test/store/save-slots.test.ts` proves it on
 * a save captured from the live pre-slots game. It also means an older cached
 * bundle, or a revert of this change, still finds her game where it always
 * was.
 *
 * ## The page's slot is decided once
 *
 * {@link activeSlot} is read from storage the first time anything asks and is
 * then the page's own: the park seed is resolved for it at module load
 * (`parkSeedPool.ts`), and the autosave writes to it for the rest of the
 * page's life. A second tab choosing a different slot writes
 * {@link ACTIVE_SLOT_KEY} but cannot move this page — re-reading the key on
 * every autosave would have written this tab's game over the other tab's.
 *
 * Choosing a slot whose park is not this page's therefore means a reload
 * ({@link reloadIntoSlot}), because every generator read the seed at module
 * load — the same reason "start again" has always reloaded.
 */

import type { CharacterCreationChoice } from './store';

/** The slots, numbered the way a person counts them. */
export const SAVE_SLOTS = [1, 2, 3, 4, 5] as const;
export type SaveSlot = (typeof SAVE_SLOTS)[number];

/** Slot 1's save — the one key the single save always had. */
export const SAVE_KEY = 'lgp:save';
/** Slot 1's remembered park seed — likewise the key it always had. */
export const PARK_SEED_KEY = 'lgp:parkSeed';
/**
 * The last-played slot: the one a deep link plays, and the one the picker
 * marks. Written when a slot is chosen, and by every autosave of the page's
 * own slot (`state/save.ts`'s `writeSave`), so it always names the slot with
 * the newest save in it. With two children in one park that is player one's:
 * the second child's slot is written too, but never named here.
 */
export const ACTIVE_SLOT_KEY = 'lgp:slot';
/** `sessionStorage`: what the picker asked for, carried across its own reload. */
const SLOT_INTENT_KEY = 'lgp:slotIntent';

/** Where `slot`'s save lives. */
export function saveKeyFor(slot: SaveSlot): string {
  return slot === 1 ? SAVE_KEY : `${SAVE_KEY}:${slot}`;
}

/** Where `slot`'s park seed lives. */
export function parkSeedKeyFor(slot: SaveSlot): string {
  return slot === 1 ? PARK_SEED_KEY : `${PARK_SEED_KEY}:${slot}`;
}

export function isSaveSlot(value: unknown): value is SaveSlot {
  return typeof value === 'number' && (SAVE_SLOTS as readonly number[]).includes(value);
}

/** The read half of `Storage`, which is all a slot lookup needs. */
type Readable = Pick<Storage, 'getItem'>;

/**
 * The last-played slot as `store` records it — slot 1 when it records none,
 * which is every profile from before slots existed.
 */
export function readActiveSlot(store: Readable | null): SaveSlot {
  try {
    const slot = Number(store?.getItem(ACTIVE_SLOT_KEY));
    return isSaveSlot(slot) ? slot : 1;
  } catch {
    return 1;
  }
}

/**
 * `window.localStorage`, or `null` where touching it throws (Safari private
 * mode) or there is none (Node). The same guard `state/save.ts` uses, and
 * `window` rather than `globalThis` for the same reason: the save tests stand
 * one up on `window`.
 */
export function localStore(): Storage | null {
  try {
    const store = (globalThis as { window?: { localStorage?: Storage } }).window?.localStorage;
    if (!store) return null;
    store.getItem(ACTIVE_SLOT_KEY);
    return store;
  } catch {
    return null;
  }
}

let pageSlot: SaveSlot | null = null;

/** **The slot this page plays** — see the file comment for why it is read once. */
export function activeSlot(): SaveSlot {
  return (pageSlot ??= readActiveSlot(localStore()));
}

/** Makes `slot` this page's, and the last-played one for the next load. */
export function setActiveSlot(slot: SaveSlot): void {
  pageSlot = slot;
  try {
    localStore()?.setItem(ACTIVE_SLOT_KEY, String(slot));
  } catch {
    // A full or refused store: this page still plays the slot it was given.
  }
}

/**
 * What the slot picker asked for before it reloaded: carry on in a slot, or
 * start a new game in one. Without it the reloaded page would simply show the
 * picker again.
 */
export interface SlotIntent {
  readonly slot: SaveSlot;
  readonly action: 'resume' | 'new';
  /** Whom she made for the new game, and by which build: only that build can be sure to know every choice in it. */
  readonly made?: { readonly version: string; readonly choice: CharacterCreationChoice };
}

/**
 * Leaves `intent` for the next page, without opening it. Left as she sets off
 * for the park, so a page that opens itself again because a file did not come
 * (`index.html`) carries on, and neither asks her again which game it was nor
 * has her make somebody a second time. {@link dropSlotIntent} once it has come.
 */
export function leaveSlotIntent(intent: SlotIntent): void {
  try {
    sessionStore()?.setItem(SLOT_INTENT_KEY, JSON.stringify(intent));
  } catch {
    // Without the note the next page shows the picker again: one more
    // tap, never a lost game.
  }
}

export function dropSlotIntent(): void {
  try {
    sessionStore()?.removeItem(SLOT_INTENT_KEY);
  } catch {
    // Then there was never a note to take away.
  }
}

function sessionStore(): Storage | null {
  try {
    return (globalThis as { window?: { sessionStorage?: Storage } }).window?.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reloads the page into `intent` — {@link activeSlot} becomes its slot, and
 * the next boot carries it out instead of asking again.
 */
export function reloadIntoSlot(intent: SlotIntent): void {
  setActiveSlot(intent.slot);
  leaveSlotIntent(intent);
  location.reload();
}

/**
 * The intent {@link reloadIntoSlot} left, **once** — it is removed as it is
 * read, so an ordinary reload later on asks again. Ignored unless it names
 * this page's own slot, which is what stops a stale note from a reload that
 * never stored its slot acting on the wrong game.
 */
export function takeSlotIntent(): SlotIntent | null {
  let raw: string | null = null;
  try {
    const store = sessionStore();
    raw = store?.getItem(SLOT_INTENT_KEY) ?? null;
    store?.removeItem(SLOT_INTENT_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as { slot?: unknown; action?: unknown; made?: SlotIntent['made'] };
    if (!isSaveSlot(parsed.slot) || parsed.slot !== activeSlot()) return null;
    if (parsed.action !== 'resume' && parsed.action !== 'new') return null;
    return { slot: parsed.slot, action: parsed.action, ...(parsed.made ? { made: parsed.made } : {}) };
  } catch {
    return null;
  }
}
