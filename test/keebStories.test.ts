import { type Object3D, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKid } from '../src/art/models/kid.ts';
import { FIGURE_KIT } from '../src/art/models/pets.ts';
import keebKerbUrl from '../src/art/assets/keebKerb.glb?url';
import { modelBytes } from '../src/core/modelFile.ts';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../src/minigames/keebKerb/glbFigure.ts';
import { createKeebStory } from '../src/minigames/keebStories/KeebStories.ts';
import { askForStory, nextStory, STORY_NAMES, takeStory } from '../src/minigames/keebStories/names.ts';
import { STORIES } from '../src/minigames/keebStories/stories.ts';
import { saveFlags } from '../src/state/flags.ts';
import type { SaveFile } from '../src/state/save.ts';
import { KEEB_STORIES_SECRET } from '../src/state/secrets.ts';
import { gameStore } from '../src/state/store.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { clashOf, shapeOf, type Shape } from './support/clashes.ts';

/** Every story Keeb-Kerb has holds together, and she sees them all before one comes round again. */
const asset = await readKeebKerbAsset('hero', modelBytes(keebKerbUrl), { images: false });

/** What she holds, wears for a joke or lies the blanket over: touching her is what it is for. */
const IN_HER_HANDS = /^(teddy|duck|hatsock|blanket|slice)$/;
/** Metres. A hand on a table or a seat's cushion is under this, and nobody sees it; a child in a chair back is 20 cm. */
const MOST_IN = 0.15;

describe.each(STORY_NAMES.map((name) => [name, STORIES[name]] as const))('%s', (name, story) => {
  it('is itself: 20 to 35 seconds, in four to six beats', () => {
    expect(story.name).toBe(name);
    expect(story.end).toBeGreaterThanOrEqual(20);
    expect(story.end).toBeLessThanOrEqual(35);
    expect(story.beats[0]).toBe(0);
    expect(story.beats.length).toBeGreaterThanOrEqual(4);
    expect(story.beats.length).toBeLessThanOrEqual(6);
    // Each long enough to be taken in, the last included.
    [...story.beats, story.end].slice(1).forEach((to, i) => expect(to - story.beats[i]!, `beat ${i + 1}`).toBeGreaterThanOrEqual(1.1));
  });

  it('gives her time to read each thing that is said, one at a time', () => {
    story.lines.forEach(({ from, to, says }, i) => {
      // Half a second to see it, and four words a second.
      expect(to - from, says).toBeGreaterThanOrEqual(0.5 + says.split(' ').length / 4);
      expect(from, says).toBeGreaterThanOrEqual(story.lines[i - 1]?.to ?? 0);
      expect(says.length, says).toBeLessThanOrEqual(36);
    });
    expect(story.lines.at(-1)!.to).toBeLessThanOrEqual(story.end);
  });

  it.each([false, true])('can be played from end to end, whoever is in it (calm: %s)', async (calm) => {
    await story.fetch?.();
    const stage = story.stage({ him: createKeebKerbGlbFigure(asset), her: createKid({ wheelchair: story.afoot && calm }), guests: [], calm });
    const at3 = new Vector3();
    for (let at = 0; at < story.end + 3; at += 0.1) {
      stage.pose(at, 0.1);
      stage.scene.traverse((object) => {
        const { x, y, z } = object.getWorldPosition(at3);
        if (!Number.isFinite(x + y + z)) throw new Error(`${object.name} is nowhere at ${at.toFixed(1)} s`);
      });
      expect(Number.isFinite(stage.crown.x + stage.camera.position.x), `${at.toFixed(1)} s`).toBe(true);
    }
    stage.dispose();
  });

  it.each(story.afoot ? [false, true] : [false])('never has her standing in the furniture, in a pet, in him or in the door frame (wheelchair: %s)', async (wheelchair) => {
    await story.fetch?.();
    const [her, him] = [createKid({ wheelchair }), createKeebKerbGlbFigure(asset)];
    const pets = await Promise.all(['pet.ripika', 'pet.mouse', 'pet.snakeMint'].map(async (id) => {
      const item = shopItem(id)!;
      await item.body?.load();
      return item.model();
    }));
    const stage = story.stage({ him, her, guests: pets, calm: false });
    const things: Object3D[] = [him.root, ...pets.map((pet) => pet.root)];
    const frame: Object3D[] = [];
    stage.scene.traverse((object) => {
      const what = /^keebHouse:(.+)/.exec(object.name)?.[1];
      if (!what || IN_HER_HANDS.test(what)) return;
      let house = false;
      object.traverseAncestors((above) => (house ||= above.name === 'stall:keebHouse'));
      if (!house) things.push(object);
      else if (what !== 'door') frame.push(object);
    });
    const clashes: string[] = [];
    let measured = 0;
    for (let at = 0; at < story.end; at += 0.2) {
      stage.pose(at, 0.2);
      stage.scene.updateMatrixWorld(true);
      const drawn = (roots: readonly Object3D[]): Shape | null => {
        const seen = roots.filter((root) => {
          let shown = root.visible;
          root.traverseAncestors((above) => (shown &&= above.visible));
          return shown;
        });
        return shapeOf(seen[0]?.name ?? '', seen);
      };
      const [she, he] = [drawn([her.root]), drawn([him.root])];
      const solid = things.map((thing) => drawn([thing]));
      for (const [who, one, others] of [['she', she, solid], ['she', she, frame.map((part) => drawn([part]))], ['he', he, frame.map((part) => drawn([part]))]] as const) {
        if (!one) continue;
        for (const other of others) {
          if (!other) continue;
          measured += 1;
          const clash = clashOf(one, other, MOST_IN);
          if (clash) clashes.push(`${at.toFixed(1)} s: ${who} is ${(clash.deep * 100).toFixed(0)} cm into ${other.name}`);
        }
      }
    }
    stage.dispose();
    expect(measured).toBeGreaterThan(500);
    expect(clashes).toEqual([]);
  }, 60_000);
});

it('shows her the dinner first, and then each of the others before one again', () => {
  let seen: string[] = [];
  const shown: string[] = [];
  for (let visit = 0; visit < STORY_NAMES.length * 3; visit += 1) {
    const name = nextStory(seen);
    shown.push(name);
    // As the save keeps them: the latest last.
    seen = [...seen.filter((one) => one !== name), name];
  }
  expect(shown).toEqual([...STORY_NAMES, ...STORY_NAMES, ...STORY_NAMES]);
  expect(shown[0]).toBe('dinner');
  // Seen by a link, out of turn; and one this build no longer has.
  expect(nextStory(['tidy'])).toBe('dinner');
  expect(nextStory(['a story from last year', ...STORY_NAMES])).toBe('dinner');
});

describe('which is next, as she watches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Goes in, watches this much of the one he has for her, and leaves. */
  async function watch(share: number): Promise<string> {
    const showing = takeStory();
    const game = await createKeebStory(showing);
    const { end } = STORIES[showing.name];
    const input = { hold: false, holdPressed: false, holdReleased: false, quit: false, pad: null, mouse: false };
    // Its last frame lands on the end, or just past it.
    for (let elapsed = 0; elapsed < end * share + 0.1; elapsed += 0.1) game.update({ dt: 0.1, elapsed: Math.min(elapsed, end * share), input });
    game.dispose();
    return showing.name;
  }

  /** A child's save, as it is read; none is a new child. */
  function load(save: SaveFile = { v: 2, at: 0, purchases: 0, game: {}, flags: { createdCharacter: true } }): void {
    gameStore.hydrate(save);
    saveFlags.hydrate(save.flags);
  }

  beforeEach(async () => {
    vi.stubGlobal('window', globalThis);
    // Himself, without the pictures on him: there is no browser here to read them.
    const kit = await FIGURE_KIT.load();
    vi.spyOn(FIGURE_KIT, 'load').mockResolvedValue({ ...kit, loadKeebKerbAsset: async () => asset });
    // A save from before there were stories.
    load();
  });

  it('is the same again if she left before its end, and the one after if she did not', async () => {
    expect(await watch(0.98)).toBe('dinner');
    expect(saveFlags.keebStories).toEqual([]);
    expect(await watch(1)).toBe('dinner');
    expect(await watch(0.98)).toBe('tidy');
    expect(await watch(1)).toBe('tidy');
    expect(saveFlags.keebStories).toEqual(['dinner', 'tidy']);
    expect(takeStory().name).toBe('cake');
  });

  it('gives her the secret once she has watched every one of them to its end, and once only', async () => {
    const found: string[] = [];
    const stop = gameStore.onCollect((id) => found.push(id));
    for (const name of STORY_NAMES.slice(0, -1)) expect(await watch(1)).toBe(name);
    expect(found, 'with one still to come').toEqual([]);
    expect(await watch(0.98)).toBe(STORY_NAMES.at(-1));
    expect(found, 'the last of them left early').toEqual([]);
    expect(await watch(1)).toBe(STORY_NAMES.at(-1));
    expect(found).toEqual([KEEB_STORIES_SECRET]);
    // Reloaded, and round again: hers still, and not found anew.
    load(JSON.parse(JSON.stringify({ v: 2, at: 0, purchases: 0, game: gameStore.savedGame(), flags: saveFlags.snapshot() })));
    expect(gameStore.get().collection[KEEB_STORIES_SECRET]?.discovered).toBe(true);
    expect(await watch(1)).toBe('dinner');
    expect(found).toEqual([KEEB_STORIES_SECRET]);
    stop();
  });

  it('is no nearer for one shown by a link', async () => {
    for (const name of [...STORY_NAMES, null]) {
      askForStory(name);
      expect(await watch(1)).toBe(name ?? 'dinner');
    }
    expect(saveFlags.keebStories).toEqual([]);
    expect(gameStore.get().collection[KEEB_STORIES_SECRET]).toBeUndefined();
    expect(takeStory()).toEqual({ name: 'dinner', counts: true });
  });
});
