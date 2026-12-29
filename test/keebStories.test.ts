import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKid } from '../src/art/models/kid.ts';
import { FIGURE_KIT } from '../src/art/models/pets.ts';
import keebKerbUrl from '../src/art/assets/keebKerb.glb?url';
import { modelBytes } from '../src/core/modelFile.ts';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../src/minigames/keebKerb/glbFigure.ts';
import { createKeebStory } from '../src/minigames/keebStories/KeebStories.ts';
import { nextStory, STORY_NAMES, takeStory } from '../src/minigames/keebStories/names.ts';
import { STORIES } from '../src/minigames/keebStories/stories.ts';
import { saveFlags } from '../src/state/flags.ts';

/** Every story Keeb-Kerb has holds together, and she sees them all before one comes round again. */
const asset = await readKeebKerbAsset('hero', modelBytes(keebKerbUrl), { images: false });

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
    const name = takeStory();
    const game = await createKeebStory(name);
    const input = { hold: false, holdPressed: false, holdReleased: false, quit: false, pad: null, mouse: false };
    for (let elapsed = 0; elapsed <= STORIES[name].end * share; elapsed += 0.1) game.update({ dt: 0.1, elapsed, input });
    game.dispose();
    return name;
  }

  it('is the same again if she left before half of it, and the one after if she saw more', async () => {
    vi.stubGlobal('window', globalThis);
    // Himself, without the pictures on him: there is no browser here to read them.
    vi.spyOn(FIGURE_KIT, 'load').mockResolvedValue({ ...(await FIGURE_KIT.load()), loadKeebKerbAsset: async () => asset });
    // A save from before there were stories.
    saveFlags.hydrate({ createdCharacter: true });
    expect(await watch(0.45)).toBe('dinner');
    expect(saveFlags.keebStories).toEqual([]);
    expect(await watch(0.55)).toBe('dinner');
    expect(await watch(0.45)).toBe('tidy');
    expect(await watch(0.55)).toBe('tidy');
    expect(saveFlags.keebStories).toEqual(['dinner', 'tidy']);
    expect(takeStory()).toBe('cake');
  });
});
