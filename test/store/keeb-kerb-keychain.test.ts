import { beforeEach, describe, expect, it } from 'vitest';
import type { SaveFile } from '../../src/state/save.ts';
import { gameStore } from '../../src/state/index.ts';
import { saveFlags } from '../../src/state/flags.ts';
import { CUTE_CATEGORIES, INVENTORY_KINDS, type InventoryItem } from '../../src/state/types.ts';
import { keychainItems, SHOP_ITEMS } from '../../src/world/building/shops/catalogue.ts';
import {
  awardKeebKerbKeychain,
  hasKeebKerbKeychain,
  KEEB_KERB_KEYCHAIN,
  KEEB_KERB_KEYCHAIN_ID,
  keebKerbProgress,
  reachKeebKerbLevel,
} from '../../src/world/arcade/keebKerbKeychain.ts';
import { KEEB_KERB_LEVEL_COUNT } from '../../src/minigames/keebKerb/api.ts';

/**
 * **The Keeb-Kerb keychain is hers once, only for finishing, and it survives
 * a trip to disk** (#791).
 *
 * The arcade's exclusive prize. The inventory is the one owner of "has she
 * finished" (`world/arcade/keebKerbKeychain.ts`); how far she has got is
 * `saveFlags.keebKerbReached`. Driven through the **real**
 * `gameStore.grantKeepsakeOnce` and the real `writeSave`/`loadSave` against a
 * `localStorage` stand-in — `library-card.test.ts`'s shape.
 *
 * The four ways the prize can fail a child, one case each: a second finish
 * filing a second keychain or putting back on one she took off (case 1);
 * reaching the last level without finishing it handing her the prize (case
 * 2); a reload losing it, the worn charm or her progress (case 3); and the
 * keychain cart selling it (case 4).
 */

/** The node test env has no `window`; `save.ts` reaches for `localStorage` on it. */
class MemoryStorage {
  private readonly entries = new Map<string, string>();

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, value);
  }

  removeItem(key: string): void {
    this.entries.delete(key);
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  // A brand-new park, an empty backpack, whatever the test before it granted.
  gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
});

async function saveModule() {
  return import('../../src/state/save.ts');
}

/** The save the autosave would write right now — `SaveSystem.write`'s own shape. */
async function currentSave(): Promise<SaveFile> {
  const { SAVE_VERSION } = await saveModule();
  return { v: SAVE_VERSION, at: 1_760_000_000_000, purchases: gameStore.purchases, game: gameStore.savedGame(), flags: saveFlags.snapshot() };
}

/** Every Keeb-Kerb keychain she owns — there must only ever be one. */
function keychains(): InventoryItem[] {
  return gameStore.get().inventory.filter((item) => item.id === KEEB_KERB_KEYCHAIN_ID);
}

describe('the Keeb-Kerb keychain', () => {
  /** Case 1. */
  it('is awarded once, worn the first time, and a second finish changes nothing', () => {
    expect(hasKeebKerbKeychain(), 'a fresh park already holds the prize').toBe(false);
    expect(keebKerbProgress().finished).toBe(false);

    const first = awardKeebKerbKeychain();
    expect(first.first, 'the first finish was not reported as the first').toBe(true);
    expect(keychains(), 'the first finish filed no keychain').toHaveLength(1);
    expect(gameStore.get().wornKeychainUid, 'the prize did not go onto her backpack').toBe(first.item.uid);
    expect(keebKerbProgress().finished).toBe(true);

    // She takes it off; then plays the whole game again and finishes — the
    // game fires onComplete on every finish.
    gameStore.setWornKeychain(null);
    const again = awardKeebKerbKeychain();
    const third = awardKeebKerbKeychain();
    expect(again.first).toBe(false);
    expect(third.first).toBe(false);
    expect(keychains(), 'a second finish filed a second keychain').toHaveLength(1);
    expect(again.item.uid).toBe(first.item.uid);
    expect(gameStore.get().wornKeychainUid, 'a second finish put back on a keychain she had taken off').toBeNull();

    const item = keychains()[0]!;
    expect(item.kind).toBe('keychain');
    expect(INVENTORY_KINDS as readonly string[]).toContain(item.kind);
    expect(CUTE_CATEGORIES as readonly string[]).toContain(item.category);
  });

  /** Case 2. */
  it('is not awarded for reaching the last level, only for finishing it', () => {
    const before = saveFlags.keebKerbReached;
    for (let level = 0; level < KEEB_KERB_LEVEL_COUNT; level += 1) reachKeebKerbLevel(level);
    expect(saveFlags.keebKerbReached, 'progress did not reach the last level').toBe(Math.max(before, KEEB_KERB_LEVEL_COUNT - 1));
    expect(hasKeebKerbKeychain(), 'standing on the last level handed her the prize').toBe(false);
    // Progress only ever grows: an earlier level reported later is no step back.
    reachKeebKerbLevel(0);
    reachKeebKerbLevel(Number.NaN);
    expect(saveFlags.keebKerbReached).toBe(Math.max(before, KEEB_KERB_LEVEL_COUNT - 1));
  });

  /** Case 3. */
  it('survives writeSave and loadSave — the keychain, the worn charm and her progress', async () => {
    const { writeSave, loadSave } = await saveModule();
    reachKeebKerbLevel(2);
    const { item } = awardKeebKerbKeychain();
    expect(writeSave(await currentSave()), 'writeSave reported failure').toBe(true);

    const read = loadSave();
    expect(read, 'loadSave could not read back what writeSave just wrote').not.toBeNull();
    const saved = (read?.game.inventory ?? []).filter((entry) => entry.id === KEEB_KERB_KEYCHAIN_ID);
    expect(saved, 'the keychain was dropped on load').toHaveLength(1);
    expect(read?.game.wornKeychainUid, 'the worn charm was dropped on load').toBe(item.uid);
    expect(read?.flags.keebKerbReached, 'her progress was dropped on load').toBeGreaterThanOrEqual(2);

    // A different park in between, then the reload: the prize, the charm and the progress come back.
    gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
    expect(hasKeebKerbKeychain()).toBe(false);
    gameStore.hydrate(read!);
    saveFlags.hydrate(read!.flags);
    expect(hasKeebKerbKeychain(), 'the restored park lost the keychain').toBe(true);
    expect(gameStore.get().wornKeychainUid).toBe(item.uid);
    expect(keebKerbProgress().reachedLevel).toBeGreaterThanOrEqual(2);
    // And finishing again after the reload is still no second keychain.
    expect(awardKeebKerbKeychain().first).toBe(false);
    expect(keychains()).toHaveLength(1);
  });

  /** Case 4. */
  it('is never sold: in the catalogue, but on no stall', () => {
    const entry = SHOP_ITEMS.find((candidate) => candidate.id === KEEB_KERB_KEYCHAIN_ID);
    expect(entry, 'the keychain is not in the catalogue').toBeDefined();
    expect(entry?.shopId).toBe('arcade');
    expect(KEEB_KERB_KEYCHAIN.shopId).toBe('arcade');
    expect(
      keychainItems().map((item) => item.id),
      'the keychain cart sells the Keeb-Kerb keychain',
    ).not.toContain(KEEB_KERB_KEYCHAIN_ID);
  });
});
