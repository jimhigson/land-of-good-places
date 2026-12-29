import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createKid } from '../src/art/models/kid.ts';
import keebKerbUrl from '../src/art/assets/keebKerb.glb?url';
import { modelBytes } from '../src/core/modelFile.ts';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../src/minigames/keebKerb/glbFigure.ts';
import { nextStory, STORY_NAMES } from '../src/minigames/keebStories/names.ts';
import { STORIES } from '../src/minigames/keebStories/stories.ts';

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
