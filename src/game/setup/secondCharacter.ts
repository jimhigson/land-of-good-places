import { guestProfile, type PlayerProfile } from '../../state/profile';
import { loadSave, playableSave } from '../../state/save';
import { activeSlot, isSaveSlot, type SaveSlot } from '../../state/slots';
import type { CharacterCreationChoice } from '../../state/store';

/**
 * **Who player two is**: the saved game she put her marker on, or the
 * character she has just made for an empty one.
 *
 * Jim, 1 January 2027: each child *"picks her own saved character and keeps
 * her own things, saved to her own slot. They play in player one's park and
 * clock."* Player one's choice is the page's own slot, as it always was
 * (`state/slots.ts`); this is the other child's, beside it.
 *
 * Chosen on "Who's playing?" (`chooseTwoCharacters.ts`) and read by the game
 * as it makes her ({@link secondProfile}). Kept in the tab, like the setup it
 * belongs with (`chosenPlaySetup.ts`), because player one's choice can mean
 * the page opens itself again to build another park (`reloadIntoSlot`), and
 * the two children must still be the two they chose when it comes back.
 *
 * Never `lgp:slot`: that key is the game played last, which with two children
 * is player one's.
 */
export interface SecondCharacter {
  readonly slot: SaveSlot;
  /**
   * Whom she made, when her card was an empty one, and by which build: only
   * that build can be sure to know every choice in it. Her slot has no save
   * until her first autosave, so this is who she is until then.
   */
  readonly made?: { readonly version: string; readonly choice: CharacterCreationChoice };
}

let chosen: SecondCharacter | null = null;

const KEY = 'lgp:player-two';

function store(): Storage | null {
  try {
    return (globalThis as { window?: { sessionStorage?: Storage } }).window?.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Who player two is on this page, or null: one player, or a second child nobody chose for (a developer's link). */
export function secondCharacter(): SecondCharacter | null {
  return chosen;
}

export function chooseSecondCharacter(character: SecondCharacter): void {
  chosen = character;
  try {
    store()?.setItem(KEY, JSON.stringify(character));
  } catch {
    // Then a page that opens itself again has a guest for a second child.
  }
}

/** Takes up who the page before this one left; nobody if it left nobody that can be read. */
export function resumeSecondCharacter(): SecondCharacter | null {
  chosen = null;
  try {
    const raw = store()?.getItem(KEY);
    const read = raw ? (JSON.parse(raw) as { slot?: unknown; made?: SecondCharacter['made'] }) : null;
    if (read && isSaveSlot(read.slot)) chosen = { slot: read.slot, ...(read.made ? { made: read.made } : {}) };
  } catch {
    chosen = null;
  }
  return chosen;
}

/** Nobody has chosen on this page yet. */
export function forgetSecondCharacter(): void {
  chosen = null;
  try {
    store()?.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

/**
 * **Player two's own profile**, filled from her slot: her store and her flags
 * hydrated from her save, so her look, pets, money, clothes and Cute-o-dex
 * are hers, and an autosave made for this profile writes them back to her
 * slot and nowhere else. A guest in player one's park: she lives by its clock
 * and her own park's is kept as it was (`state/store.ts`'s guest rules).
 *
 * A child just made has no save yet: she is made again from what she chose
 * (`version` is this build's), and her first autosave is her save.
 *
 * Null when there is nobody chosen, when her slot is the page's own (player
 * one's game is never hers to write), or when there is neither a save nor a
 * character this build made: the game then has its plain guest.
 */
export function secondProfile(version: string, character: SecondCharacter | null = chosen): PlayerProfile | null {
  if (!character || character.slot === activeSlot()) return null;
  const save = playableSave(loadSave(character.slot));
  if (save) {
    const profile = guestProfile(character.slot);
    profile.store.hydrate(save);
    profile.flags.hydrate(save.flags);
    return profile;
  }
  if (character.made?.version !== version) return null;
  const profile = guestProfile(character.slot);
  profile.store.completeCharacterCreation(character.made.choice);
  profile.flags.markCharacterCreated();
  return profile;
}
