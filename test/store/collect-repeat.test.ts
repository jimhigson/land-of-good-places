import { afterEach, describe, expect, it } from 'vitest';
import { loadSave, writeSave } from '../../src/state/save.ts';
import { gameStore } from '../../src/state/index.ts';
import { dexWhere } from '../../src/ui/dexUse.ts';

/**
 * **Collecting something she already has shows nothing** (Jim, 25 Dec 2026:
 * *"if you collect something you already have it just doesn't show
 * anything"*). The Cute-o-dex counts every id `onCollect` is told as a find,
 * so the promise is the store's: an id is told once, however it is collected.
 */

const told: string[] = [];
let stop: (() => void) | null = null;

function listen(): void {
  told.length = 0;
  stop = gameStore.onCollect((id) => told.push(id));
}

afterEach(() => stop?.());

const COOKIE = { id: 'test.cookie', kind: 'treat', displayName: 'Cookie', icon: 'candy', category: 'candyfloss', shopId: 'candyFloss', price: 0, carryable: true } as const;
const BUNNY = { id: 'test.bunny', kind: 'pet', displayName: 'Bunny', icon: 'paw', category: 'pet', shopId: 'stickerPet', price: 0, carryable: true } as const;

describe('collecting a thing', () => {
  it('is told the first time and never again, for something eaten', () => {
    listen();
    for (let i = 0; i < 3; i += 1) gameStore.buy(COOKIE);
    expect(told).toEqual([COOKIE.id]);
    expect(gameStore.get().collection[COOKIE.id]?.count, 'the count is still kept').toBe(3);
    expect(dexWhere(COOKIE.id, gameStore.get()), 'the tray shows no count').not.toMatch(/\d/);
  });

  it('is told once for two of one pet, and she still gets both', () => {
    listen();
    gameStore.buy(BUNNY);
    gameStore.invitePet(BUNNY);
    gameStore.petArrived();
    expect(told).toEqual([BUNNY.id]);
    expect(gameStore.get().inventory.filter((item) => item.id === BUNNY.id)).toHaveLength(2);
  });

  it('says so, quietly, when she had it: the picture that flies to the book', () => {
    const again: string[] = [];
    const deaf = gameStore.onAgain((id) => again.push(id));
    const FLOSS = { ...COOKIE, id: 'test.floss' };
    const HAT = { ...COOKIE, id: 'test.hat', kind: 'hat', category: 'hat' } as const;
    for (const one of [FLOSS, HAT]) gameStore.buy(one);
    expect(again, 'the first time is a find').toEqual([]);
    for (const one of [FLOSS, HAT, FLOSS]) gameStore.buy(one);
    deaf();
    expect(again).toEqual([FLOSS.id, HAT.id, FLOSS.id]);
  });

  it('is told for each flower colour once', () => {
    listen();
    gameStore.collectFlower('blue');
    gameStore.collectFlower('red');
    gameStore.collectFlower('blue');
    expect(told).toEqual(['flower.blue', 'flower.red']);
  });

  it('is not told at all for something filed quietly, then or when she gets another', () => {
    listen();
    gameStore.quietly(() => gameStore.collectFlower('white'));
    gameStore.collectFlower('white');
    expect(told).toEqual([]);
  });

  it('is new until she has seen it in the book, and through a save', () => {
    const fresh = (): string[] => Object.values(gameStore.get().collection).filter((one) => one.fresh).map((one) => one.id);
    const kept = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) },
    };
    const saved = (): void => {
      expect(writeSave({ v: 1, at: 0, purchases: 0, game: JSON.parse(JSON.stringify(gameStore.get())), flags: { createdCharacter: true } } as unknown as Parameters<typeof writeSave>[0])).toBe(true);
      gameStore.hydrate(loadSave()!);
    };
    gameStore.seenInBook(fresh());
    gameStore.quietly(() => gameStore.collectFlower('white'));
    gameStore.buy({ ...COOKIE, id: 'test.new' });
    gameStore.buy({ ...COOKIE, id: 'test.other' });
    expect(fresh()).toEqual(['test.new', 'test.other']);
    saved();
    expect(fresh(), 'kept in the save').toEqual(['test.new', 'test.other']);
    gameStore.seenInBook(['test.new', 'nothing of hers']);
    gameStore.buy({ ...COOKIE, id: 'test.new' });
    saved();
    expect(fresh(), 'one looked at, and got again').toEqual(['test.other']);
  });
});
