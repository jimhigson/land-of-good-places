import { beforeEach, describe, expect, it } from 'vitest';

/**
 * **Where she stood survives an update's save format.**
 *
 * Jim, 20 Dec 2026: *"it needs to migrate cleanly so they are still in the
 * spot where they were before."* Every save written before that day carries a
 * place with a `park` stamp and no `seed`; the new reader must keep that place
 * (it was measured in this profile's own park), keep a `seed` when one is
 * written, and never drop a place because of either field. Where she is put
 * once it is read is `main.ts`'s `placeIsInThisPark` and `Game.restorePlace`,
 * which `check:update-keeps-place` drives in a browser across a real update.
 */

/** The node test env has no `window`; `save.ts` reaches for `localStorage` on it (as `save-flags-round-trip.test.ts`). */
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

async function loadWith(place: unknown): Promise<unknown> {
  const { SAVE_KEY, loadSave } = await import('../../src/state/save.ts');
  window.localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, at: 1, purchases: 0, game: {}, flags: { createdCharacter: true }, place }));
  return loadSave()?.place;
}

describe('a saved place carries forward', () => {
  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: new MemoryStorage() };
  });

  it('keeps a place written before `seed` existed — stamp and all, nothing dropped', async () => {
    const old = { space: 'hotel.suite', x: 12, y: 0, z: -6, facing: 1.5, park: '31a166488fda58d0' };
    expect(await loadWith(old)).toEqual(old);
  });

  it('keeps the seed a new save writes', async () => {
    const place = { space: 'garden', x: 1.5, y: 0.13, z: 0.02, facing: 0, seed: 7, park: 'abc' };
    expect(await loadWith(place)).toEqual(place);
  });

  it('drops only a seed that is not a seed, and keeps the place', async () => {
    expect(await loadWith({ space: 'castle.hall', x: 1, y: 0, z: 2, facing: 0, seed: 1.5 })).toEqual({
      space: 'castle.hall',
      x: 1,
      y: 0,
      z: 2,
      facing: 0,
    });
  });
});
