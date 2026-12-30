import { beforeEach, describe, expect, it } from 'vitest';
import type { SaveFile } from '../../src/state/save.ts';
import type { CharacterCreationChoice } from '../../src/state/store.ts';

/**
 * **Her glasses' frame and lens colours ride the save, and every older save
 * still loads.**
 *
 * Jim, 21 Dec 2026: *"all should have frame and lens colour choosable"*. The
 * colours are names from two small palettes (`GLASSES_FRAME_COLOURS`,
 * `GLASSES_LENS_COLOURS`), never free RGB, kept on `PlayerState` next to
 * `glassesKind`. A save from before them takes the kind's own pair, which for
 * star and heart glasses is the colours they always had.
 *
 * Driven through the real `writeSave`/`loadSave` and the store's own
 * `hydrate`, against a `localStorage` stand-in, as `wheelchair-save` does.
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

async function loadInto(player: Record<string, unknown>) {
  const { writeSave, loadSave } = await import('../../src/state/save.ts');
  const { gameStore } = await import('../../src/state');
  expect(writeSave(fileWithPlayer(player)), 'writeSave reported failure').toBe(true);
  const read = loadSave();
  expect(read, 'the save must load').not.toBeNull();
  gameStore.hydrate(read as SaveFile);
  return { read, player: gameStore.get().player };
}

describe('glasses colours ride the save', () => {
  it('round-trips a chosen frame and lens', async () => {
    const { read, player } = await loadInto({ name: 'Wren', glassesKind: 'heart', glassesFrameColour: 'mint', glassesLensColour: 'amber' });
    expect(read?.game.player?.glassesFrameColour).toBe('mint');
    expect(read?.game.player?.glassesLensColour).toBe('amber');
    expect(player.glassesKind).toBe('heart');
    expect(player.glassesFrameColour).toBe('mint');
    expect(player.glassesLensColour).toBe('amber');
  });

  it("gives a save from before the colours its kind's own", async () => {
    const { defaultGlassesColours } = await import('../../src/state');
    for (const kind of ['sunglasses', 'star', 'heart'] as const) {
      const { read, player } = await loadInto({ name: 'Wren', glassesKind: kind });
      expect(read?.game.player?.glassesFrameColour, 'an old save has no frame colour').toBeUndefined();
      expect(player.glassesKind, 'the kind itself must survive').toBe(kind);
      expect(player.glassesFrameColour).toBe(defaultGlassesColours(kind).frame);
      expect(player.glassesLensColour).toBe(defaultGlassesColours(kind).lens);
    }
  });

  it('keeps the rest of an old save intact', async () => {
    const { player } = await loadInto({ name: 'Wren', glassesKind: 'star', hairStyle: 'bob', wheelchair: true });
    expect(player.name).toBe('Wren');
    expect(player.hairStyle).toBe('bob');
    expect(player.wheelchair).toBe(true);
  });

  it('drops a colour that is not on the palette, and falls back to the kind', async () => {
    const { defaultGlassesColours } = await import('../../src/state');
    const { read, player } = await loadInto({ name: 'Wren', glassesKind: 'star', glassesFrameColour: '#ff00ff', glassesLensColour: 42 });
    expect(read?.game.player?.glassesFrameColour).toBeUndefined();
    expect(read?.game.player?.glassesLensColour).toBeUndefined();
    expect(player.glassesFrameColour).toBe(defaultGlassesColours('star').frame);
    expect(player.glassesLensColour).toBe(defaultGlassesColours('star').lens);
  });

  it('keeps the colours of a save with no glasses on', async () => {
    const { player } = await loadInto({ name: 'Wren', glassesKind: null, glassesFrameColour: 'lilac', glassesLensColour: 'rose' });
    expect(player.glassesKind).toBeNull();
    expect(player.glassesFrameColour).toBe('lilac');
    expect(player.glassesLensColour).toBe('rose');
  });
});

describe('a screen without colour pickers', () => {
  function choice(glassesKind: CharacterCreationChoice['glassesKind']): Pick<
    CharacterCreationChoice,
    'outfitColour' | 'outfitArmsColour' | 'shirtKind' | 'footballKit' | 'footballNumber' | 'bottomKind' | 'skirtColour' | 'hatColours' | 'shoeKind' | 'shoeColour' | 'glassesKind' | 'backpackKind' | 'backpackColour' | 'hat'
  > {
    return {
      outfitColour: 0xff8844,
      outfitArmsColour: 0xff8844,
      shirtKind: 'plain',
    footballKit: 'redWhite',
    footballNumber: 10,
      bottomKind: 'plain',
      skirtColour: 0x9b7bea,
      hatColours: {},
      shoeKind: 'plain',
      shoeColour: 0xffffff,
      glassesKind,
      backpackKind: 'satchel',
      backpackColour: 0x44aa88,
      hat: null,
    };
  }

  it('never repaints the pair she already wears', async () => {
    const { gameStore } = await import('../../src/state');
    gameStore.changeClothes({ ...choice('heart'), glassesFrameColour: 'sky', glassesLensColour: 'clear' });
    gameStore.changeClothes(choice('heart'));
    expect(gameStore.get().player.glassesFrameColour).toBe('sky');
    expect(gameStore.get().player.glassesLensColour).toBe('clear');
  });

  it("puts a newly chosen kind in its own colours", async () => {
    const { gameStore, defaultGlassesColours } = await import('../../src/state');
    gameStore.changeClothes({ ...choice('heart'), glassesFrameColour: 'sky', glassesLensColour: 'clear' });
    gameStore.changeClothes(choice('star'));
    expect(gameStore.get().player.glassesFrameColour).toBe(defaultGlassesColours('star').frame);
    expect(gameStore.get().player.glassesLensColour).toBe(defaultGlassesColours('star').lens);
  });
});
