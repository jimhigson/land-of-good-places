import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveFile } from '../../src/state/save.ts';
import { blankDrawing, MOST_PACKED, packDrawing } from '../../src/state/shirtDrawing.ts';

/** Her own T-shirt in the save. A pretend browser that holds `room` characters and refuses more. */
let room = Infinity;
let entries: Map<string, string>;

beforeEach(() => {
  vi.resetModules();
  room = Infinity;
  entries = new Map();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (value.length > room) throw new Error('QuotaExceededError');
        entries.set(key, value);
      },
      removeItem: (key: string) => void entries.delete(key),
    },
  };
});

const HEART = packDrawing(blankDrawing().map((_, i) => (i % 900 < 60 ? 6 : 0)));
const STAR = packDrawing(blankDrawing().map((_, i) => (i % 777 < 90 ? 9 : 0)));

const fileOf = (player: Record<string, unknown>, money = 5): SaveFile =>
  ({ v: 1, at: 1_754_000_000_000, purchases: 0, game: { player, money }, flags: { createdCharacter: true } }) as unknown as SaveFile;

async function load(player: Record<string, unknown>) {
  const { writeSave, loadSave } = await import('../../src/state/save.ts');
  const { gameStore } = await import('../../src/state/store.ts');
  expect(writeSave(fileOf(player))).toBe(true);
  gameStore.hydrate(loadSave()!);
  return gameStore.get().player;
}

describe('her drawings in the save', () => {
  it('come back, with the one she wears', async () => {
    const player = await load({ name: 'Wren', shirtKind: 'mine', shirtDesigns: [HEART, '', STAR], shirtDesign: 2 });
    expect(player).toMatchObject({ shirtKind: 'mine', shirtDesigns: [HEART, '', STAR], shirtDesign: 2 });
  });
  it('are none in a save from before them', async () => {
    expect(await load({ name: 'Wren', shirtKind: 'castle' })).toMatchObject({ name: 'Wren', shirtKind: 'castle', shirtDesigns: ['', '', ''], shirtDesign: 0 });
  });
  it.each([
    ['cut short', [HEART.slice(0, 50), STAR]],
    ['far too large', ['1'.repeat(MOST_PACKED * 50), STAR]],
    ['not writing', [{ a: 1 }, STAR]],
  ])('one that is %s is a plain shirt, and the rest of her is kept', async (_, shirtDesigns) => {
    const player = await load({ name: 'Wren', shirtKind: 'mine', shirtDesigns, shirtDesign: 99, hairColour: 0x112233 });
    expect(player).toMatchObject({ name: 'Wren', hairColour: 0x112233, shirtDesigns: ['', STAR, ''], shirtDesign: 0 });
  });
  it('when there is no room, are left as they were, and all else is saved', async () => {
    const { writeSave, loadSave } = await import('../../src/state/save.ts');
    expect(writeSave(fileOf({ name: 'Wren', shirtDesigns: [HEART, '', ''] }))).toBe(true);
    room = JSON.stringify(fileOf({ name: 'Wren', shirtDesigns: [HEART, '', ''] }, 99)).length + 20;
    expect(writeSave(fileOf({ name: 'Wren', shirtDesigns: [HEART, STAR, STAR] }, 99))).toBe(true);
    expect(loadSave()!.game).toMatchObject({ money: 99, player: { shirtDesigns: [HEART, '', ''] } });
    room = JSON.stringify(fileOf({ name: 'Wren', shirtDesigns: [] }, 100)).length + 10;
    expect(writeSave(fileOf({ name: 'Wren', shirtDesigns: [HEART, STAR, STAR] }, 100))).toBe(true);
    expect(loadSave()!.game.money).toBe(100);
    // Nothing at all fits: the save that is there is left whole.
    room = 10;
    expect(writeSave(fileOf({ name: 'Wren', shirtDesigns: [HEART] }, 101))).toBe(false);
    expect(loadSave()!.game.money).toBe(100);
  });
});
