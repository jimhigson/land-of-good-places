import { beforeEach, describe, expect, it } from 'vitest';
import { gameStore } from '../../src/state/index.ts';
import { dexUses, dexWhere } from '../../src/ui/dexUse.ts';

/**
 * **The backpack went, and nothing she owned went with it** (Jim, 16 Dec 2026:
 * the Cute-o-dex replaces the backpack, *"there is no separate concept of
 * having an item in backpack vs being in the c-o-d"*).
 *
 * Every save written before then says where her things were in the old words —
 * `stowed` on an inventory entry ("tucked away in the backpack") and
 * `placement: 'backpack'` in the book — and some of what she owned (the library
 * card) had no book entry at all, because the book never showed it. These cases
 * load such a save through the **real** `loadSave` and `gameStore.hydrate`, off
 * a raw JSON blob exactly as the old build wrote it, and ask the questions a
 * child would: is my bunny still walking with me, is my teddy still mine, is my
 * card somewhere I can see it, and can I still put my crown on.
 */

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

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { localStorage: new MemoryStorage() };
  gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
});

/** An inventory entry as the old build's `JSON.stringify` wrote it — `stowed`, no `following`. */
function oldItem(uid: string, id: string, kind: string, paradeable: boolean, stowed: boolean): Record<string, unknown> {
  return {
    uid,
    id,
    kind,
    displayName: id,
    icon: 'sparkle',
    category: kind === 'card' ? 'card' : kind,
    shopId: 'test',
    acquiredAt: { day: 0, timeOfDay: 0.4 },
    carryable: kind !== 'card',
    paradeable,
    stowed,
  };
}

/** A save the build before this one wrote: a bunny out, a teddy and a crown in the backpack, and the library card. */
function oldSave(): string {
  return JSON.stringify({
    v: 2,
    at: 1_765_000_000_000,
    purchases: 4,
    game: {
      collection: {
        'pet.bunny': { id: 'pet.bunny', name: 'Bunny', category: 'pet', count: 1, placement: 'parade', discovered: true },
        'toy.biscuit': { id: 'toy.biscuit', name: 'Biscuit', category: 'toy', count: 1, placement: 'backpack', discovered: true },
        'hat.crown': { id: 'hat.crown', name: 'Crown', category: 'hat', count: 1, placement: 'backpack', discovered: true },
        // No entry for the card: the old book had no page for it.
      },
      inventory: [
        oldItem('pet.bunny#1', 'pet.bunny', 'pet', true, false),
        oldItem('toy.biscuit#2', 'toy.biscuit', 'toy', true, true),
        oldItem('hat.crown#3', 'hat.crown', 'hat', false, true),
        oldItem('card.library#4', 'card.library', 'card', false, true),
      ],
    },
    flags: { createdCharacter: true },
  });
}

async function loadOld(): Promise<void> {
  const { SAVE_KEY, loadSave } = await import('../../src/state/save.ts');
  (globalThis as unknown as { window: { localStorage: MemoryStorage } }).window.localStorage.setItem(SAVE_KEY, oldSave());
  const save = loadSave();
  expect(save, 'the old save must still load').not.toBeNull();
  gameStore.hydrate(save!);
}

describe('a save from the backpack days', () => {
  it('keeps everything she owned', async () => {
    await loadOld();
    const ids = gameStore.get().inventory.map((item) => item.id).sort();
    expect(ids).toEqual(['card.library', 'hat.crown', 'pet.bunny', 'toy.biscuit']);
  });

  it('keeps the bunny walking with her and the teddy at rest — read through the old `stowed`', async () => {
    await loadOld();
    const state = gameStore.get();
    const bunny = state.inventory.find((item) => item.id === 'pet.bunny')!;
    const biscuit = state.inventory.find((item) => item.id === 'toy.biscuit')!;
    expect(bunny.following, 'stowed: false was out with her').toBe(true);
    expect(biscuit.following, 'stowed: true was in the backpack, now on her shelf').toBe(false);
    expect(dexWhere('pet.bunny', state)).toBe('With me!');
    expect(dexWhere('toy.biscuit', state)).toBe('On my shelf');
  });

  it('files the old `backpack` placement as `shelf`, never as a word the book no longer has', async () => {
    await loadOld();
    const collection = gameStore.get().collection;
    expect(collection['toy.biscuit']?.placement).toBe('shelf');
    expect(collection['hat.crown']?.placement).toBe('shelf');
    expect(Object.values(collection).some((entry) => (entry.placement as string) === 'backpack')).toBe(false);
  });

  it('puts the library card in the book, which never had a page for it', async () => {
    await loadOld();
    const card = gameStore.get().collection['card.library'];
    expect(card, 'an owned thing with no book entry would be hers and nowhere to be seen').toBeDefined();
    expect(card?.discovered).toBe(true);
    expect(card?.category).toBe('card');
  });

  it('lets her use what was in the backpack straight from the book', async () => {
    await loadOld();
    const wear = dexUses('hat.crown', gameStore.get());
    expect(wear.map((use) => use.label)).toEqual(['Wear it!']);
    wear[0]!.run();
    await Promise.resolve();
    expect(gameStore.get().wornHatUid).toBe('hat.crown#3');
    expect(dexWhere('hat.crown', gameStore.get())).toBe('Wearing it!');

    const along = dexUses('toy.biscuit', gameStore.get());
    expect(along[0]?.label).toBe('Come along!');
    along[0]!.run();
    expect(gameStore.get().inventory.find((item) => item.id === 'toy.biscuit')?.following).toBe(true);
  });

  it('writes the new word back, so the next load needs no translating', async () => {
    await loadOld();
    const written = gameStore.savedGame().inventory ?? [];
    const bunny = JSON.parse(JSON.stringify(written.find((item) => item.id === 'pet.bunny'))) as Record<string, unknown>;
    expect(bunny['following']).toBe(true);
    expect('stowed' in bunny).toBe(false);
  });
});

/**
 * **The egg is not a thing to find; what hatched out of it is** (Jim, 20 Dec
 * 2026: *"the egg doesn't need to be counted in the cute o dex or have a space
 * on the shelf. Just the thing inside the egg."*). Every save written before
 * then has each egg she bought on her shelf and in her book beside its
 * hatchling, sometimes still in her hands — these load one through the real
 * `loadSave` and `hydrate` and check the shell is let go of and nothing else.
 */
function eggSave(): string {
  return JSON.stringify({
    v: 2,
    at: 1_765_000_000_000,
    purchases: 4,
    game: {
      collection: {
        'egg.surprise': { id: 'egg.surprise', name: 'Surprise Egg', category: 'egg', count: 2, placement: 'carried', discovered: true },
        'egg.prize.ripika': { id: 'egg.prize.ripika', name: 'Tiny RiPika', category: 'egg', count: 1, placement: 'shelf', discovered: true },
        'egg.snake': { id: 'egg.snake', name: 'Snake Egg', category: 'egg', count: 1, placement: 'shelf', discovered: true },
        'egg.prize.snakeCorn': { id: 'egg.prize.snakeCorn', name: 'Corn Snake Baby', category: 'egg', count: 1, placement: 'parade', discovered: true },
      },
      inventory: [
        { ...oldItem('egg.surprise#1', 'egg.surprise', 'egg', false, true), category: 'egg' },
        { ...oldItem('egg.prize.ripika#2', 'egg.prize.ripika', 'toy', true, true), category: 'egg' },
        { ...oldItem('egg.snake#3', 'egg.snake', 'egg', false, true), category: 'egg' },
        { ...oldItem('egg.prize.snakeCorn#4', 'egg.prize.snakeCorn', 'pet', true, false), category: 'egg' },
        { ...oldItem('egg.surprise#5', 'egg.surprise', 'egg', false, true), category: 'egg' },
      ],
      // The last egg she bought, still in her hands.
      carriedUid: 'egg.surprise#5',
    },
    flags: { createdCharacter: true },
  });
}

async function loadEggs(): Promise<void> {
  const { SAVE_KEY, loadSave } = await import('../../src/state/save.ts');
  (globalThis as unknown as { window: { localStorage: MemoryStorage } }).window.localStorage.setItem(SAVE_KEY, eggSave());
  const save = loadSave();
  expect(save, 'a save with eggs on the shelf must still load').not.toBeNull();
  gameStore.hydrate(save!);
}

describe('a save with eggs on the shelf', () => {
  it('lets go of the eggs and keeps what hatched out of them', async () => {
    await loadEggs();
    const ids = gameStore.get().inventory.map((item) => item.id).sort();
    expect(ids).toEqual(['egg.prize.ripika', 'egg.prize.snakeCorn']);
  });

  it('takes the eggs out of the book too, and leaves the hatchlings found', async () => {
    await loadEggs();
    const collection = gameStore.get().collection;
    expect(Object.keys(collection).sort()).toEqual(['egg.prize.ripika', 'egg.prize.snakeCorn']);
    expect(collection['egg.prize.ripika']?.discovered).toBe(true);
    expect(collection['egg.prize.snakeCorn']?.placement).toBe('parade');
  });

  it('empties her hands rather than leaving them holding an egg that is gone', async () => {
    await loadEggs();
    expect(gameStore.get().carriedUid).toBeNull();
  });
});

describe('buying an egg', () => {
  it('opens it on the spot: paid for, never kept, never in the book', () => {
    const before = gameStore.get().inventory.length;
    const bought = gameStore.buy({
      id: 'egg.surprise',
      kind: 'egg',
      displayName: 'Surprise Egg',
      icon: 'egg',
      category: 'egg',
      shopId: 'surpriseEgg',
      price: 20,
      carryable: true,
    });
    expect(bought).toEqual({ outcome: 'opened', id: 'egg.surprise' });
    expect(gameStore.get().inventory.length).toBe(before);
    expect(gameStore.get().collection['egg.surprise']).toBeUndefined();
  });
});
