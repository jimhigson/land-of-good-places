import { afterEach, describe, expect, it } from 'vitest';
import { gameStore } from '../../src/state/index.ts';
import { dexWhere } from '../../src/ui/dexUse.ts';

/**
 * **Collecting something she already has shows nothing** (Jim, 25 Dec 2026:
 * *"if you collect something you already have it just doesn't show
 * anything"*). The Cute-o-dex queues a card for every id `onCollect` is told,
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
});
