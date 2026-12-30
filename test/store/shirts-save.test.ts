import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveFile } from '../../src/state/save.ts';

/** Her shirt and skirt ride the save, and a save from before them wears neither. Driven as `glasses-colours` is. */

beforeEach(() => {
  // A store of its own for each: she starts as a new player does.
  vi.resetModules();
  const entries = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
    },
  };
});

async function load(player: Record<string, unknown>) {
  const { writeSave, loadSave } = await import('../../src/state/save.ts');
  const { gameStore } = await import('../../src/state/store.ts');
  const file = { v: 1, at: 1_754_000_000_000, purchases: 0, game: { player }, flags: { createdCharacter: true } } as unknown as SaveFile;
  expect(writeSave(file)).toBe(true);
  gameStore.hydrate(loadSave() as SaveFile);
  return gameStore.get().player;
}

describe('shirts and skirts in the save', () => {
  it('come back as they were chosen', async () => {
    const player = await load({ name: 'Wren', shirtKind: 'castle', bottomKind: 'skirt', skirtColour: 0x123456 });
    expect(player).toMatchObject({ shirtKind: 'castle', bottomKind: 'skirt', skirtColour: 0x123456 });
  });
  it('come with a colour for each hat she chose one for', async () => {
    const player = await load({ name: 'Wren', hatColours: { 'hat.party': 0x123456, 'hat.sun': 'nonsense', other: 1 } });
    expect(player.hatColours).toEqual({ 'hat.party': 0x123456 });
    expect((await load({ name: 'Wren' })).hatColours).toEqual({});
  });
  it('are neither for an older save, whose colours are kept', async () => {
    const player = await load({ name: 'Wren', outfitColour: 0xff8844, outfitArmsColour: 0x112233 });
    expect(player).toMatchObject({ shirtKind: 'plain', bottomKind: 'plain', outfitColour: 0xff8844, outfitArmsColour: 0x112233 });
  });
  it('keep the kit', async () => {
    expect(await load({ name: 'Wren', shirtKind: 'football', footballKit: 'greenWhiteHoops' })).toMatchObject({ shirtKind: 'football', footballKit: 'greenWhiteHoops' });
  });
  it('open the first previews’ football shirt in red and white', async () => {
    expect(await load({ name: 'Wren', shirtKind: 'arsenal' })).toMatchObject({ shirtKind: 'football', footballKit: 'redWhite' });
  });
  it('open the Lionesses’ shirt, once one of its own, as that kit', async () => {
    expect(await load({ name: 'Wren', shirtKind: 'lionesses' })).toMatchObject({ shirtKind: 'football', footballKit: 'lionesses' });
    expect(await load({ name: 'Wren', shirtKind: 'lionesses', footballKit: 'orange' })).toMatchObject({ shirtKind: 'football', footballKit: 'lionesses' });
    expect(await load({ name: 'Wren', shirtKind: 'football', footballKit: 'lionesses' })).toMatchObject({ shirtKind: 'football', footballKit: 'lionesses' });
  });
  it.each([1, 7, 23, 99])('keep number %d', async (footballNumber) => {
    expect(await load({ name: 'Wren', shirtKind: 'football', footballNumber })).toMatchObject({ footballNumber });
  });
  it.each([undefined, 0, -3, 100, 7.5, '7', null, 1e9])('are number 10 where the save says %s', async (footballNumber) => {
    expect(await load({ name: 'Wren', shirtKind: 'football', footballNumber })).toMatchObject({ footballNumber: 10 });
  });
  it('are neither where the save says something unknown', async () => {
    const player = await load({ name: 'Wren', shirtKind: 'nonsense', bottomKind: 7 });
    expect(player).toMatchObject({ shirtKind: 'plain', bottomKind: 'plain' });
  });
});
