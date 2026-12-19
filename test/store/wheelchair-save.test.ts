import { beforeEach, describe, expect, it } from 'vitest';
import type { SaveFile } from '../../src/state/save.ts';

/**
 * **Her wheelchair is saved with her, and every older save still loads.**
 *
 * Jim, 19 Dec 2026: *"in the character select screen, can choose a
 * wheelchair"*. The choice lives on `PlayerState.wheelchair`, and her model is
 * built from it on every load — so a round trip that dropped it would get her
 * out of her chair the next time the park opened, and a save from before the
 * field that read back as anything but `false` would put somebody into one.
 *
 * Driven through the real `writeSave`/`loadSave` and the store's own
 * `hydrate`, against a `localStorage` stand-in, as `save-flags-round-trip`
 * does.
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
});

function fileWithPlayer(player: Record<string, unknown>): SaveFile {
  return {
    v: 1,
    at: 1_754_000_000_000,
    purchases: 0,
    game: { player },
    flags: { createdCharacter: true },
  } as SaveFile;
}

describe('the wheelchair rides the save', () => {
  it('round-trips wheelchair: true into the store', async () => {
    const { writeSave, loadSave } = await import('../../src/state/save.ts');
    const { gameStore } = await import('../../src/state');
    expect(writeSave(fileWithPlayer({ name: 'Wren', wheelchair: true })), 'writeSave reported failure').toBe(true);
    const read = loadSave();
    expect(read?.game.player?.wheelchair).toBe(true);
    gameStore.hydrate(read as SaveFile);
    expect(gameStore.get().player.wheelchair).toBe(true);
  });

  it('round-trips wheelchair: false', async () => {
    const { writeSave, loadSave } = await import('../../src/state/save.ts');
    const { gameStore } = await import('../../src/state');
    writeSave(fileWithPlayer({ name: 'Wren', wheelchair: false }));
    gameStore.hydrate(loadSave() as SaveFile);
    expect(gameStore.get().player.wheelchair).toBe(false);
  });

  it('loads a save from before wheelchairs on her feet', async () => {
    const { writeSave, loadSave } = await import('../../src/state/save.ts');
    const { gameStore } = await import('../../src/state');
    // Somebody in a chair first, so "false" below is the hydrate's doing and
    // not a store that was never anything else.
    gameStore.setWheelchair(true);
    writeSave(fileWithPlayer({ name: 'Wren' }));
    const read = loadSave();
    expect(read, 'a pre-wheelchair save must still load').not.toBeNull();
    expect(read?.game.player?.wheelchair).toBeUndefined();
    gameStore.hydrate(read as SaveFile);
    expect(gameStore.get().player.wheelchair, 'an old save must not seat her in a chair').toBe(false);
  });

  it('ignores a wheelchair value that is not a boolean', async () => {
    const { writeSave, loadSave } = await import('../../src/state/save.ts');
    writeSave(fileWithPlayer({ name: 'Wren', wheelchair: 'yes' }));
    expect(loadSave()?.game.player?.wheelchair).toBeUndefined();
  });
});
