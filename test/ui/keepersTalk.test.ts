import { describe, expect, it } from 'vitest';
import { createRandom } from '../../src/core/mathUtils.ts';
import { createBlinkClock, createTalk } from '../../src/art/style/faceLife.ts';
import { SPEECH_SHAPES } from '../../src/art/style/faces.ts';
import { NO_RAINBOW, RAINBOW_CAME, RAINBOW_GONE, RAINBOW_TODAY, RainbowNews } from '../../src/world/building/shops/rainbowNews.ts';

/** Shopkeepers who talk, and the rainbow candy floss they tell of (Jim, 28 Dec 2026). */
describe('the candy floss keeper', () => {
  it('says once a visit whether there is any rainbow candy floss', () => {
    for (const [onSale, words] of [[false, NO_RAINBOW], [true, RAINBOW_TODAY]] as const) {
      const news = new RainbowNews();
      news.newVisit();
      expect([1, 2, 3].map(() => news.next(onSale))).toEqual([words, null, null]);
      news.newVisit();
      expect(news.next(onSale)).toBe(words);
    }
  });

  it('says so once when that changes while she is there', () => {
    const news = new RainbowNews();
    news.next(false);
    expect([true, true, false, false].map((onSale) => news.next(onSale))).toEqual([RAINBOW_CAME, null, RAINBOW_GONE, null]);
  });
});

const STEP = 1 / 60;
const WORDS = 'one two three four five six seven eight nine ten';

describe('a mouth that talks', () => {
  /** Runs of one shape, in frames. */
  const runs = (words: string | null, seconds: number, talk = createTalk(createRandom(3))): { shape: string; frames: number }[] => {
    const out: { shape: string; frames: number }[] = [];
    for (let t = 0; t < seconds; t += STEP) {
      const shape = talk.expressionFor(STEP, words, 'happy');
      const last = out.at(-1);
      if (last?.shape === shape) last.frames += 1;
      else out.push({ shape, frames: 1 });
    }
    return out;
  };

  it('goes through every shape, shut between, at no steady beat, then rests', () => {
    const all = runs(WORDS, 10);
    expect(all.at(-1)!.shape).toBe('happy');
    const talked = all.slice(0, -1);
    expect(new Set(talked.map(({ shape }) => shape))).toEqual(new Set(['neutral', ...SPEECH_SHAPES]));
    expect(new Set(talked.map(({ frames }) => frames)).size).toBeGreaterThan(3);
    const seconds = talked.reduce((sum, { frames }) => sum + frames, 0) * STEP;
    expect(seconds).toBeGreaterThan(3);
    expect(seconds).toBeLessThan(6);
  });

  it('is still with nothing to say, stops when the words go, and starts again at others', () => {
    expect(runs(null, 5)).toHaveLength(1);
    const talk = createTalk(createRandom(3));
    expect(runs(WORDS, 1, talk).length).toBeGreaterThan(3);
    expect(runs(null, 1, talk).map(({ shape }) => shape)).toEqual(['happy']);
    expect(runs('and on it goes', 1, talk).length).toBeGreaterThan(3);
  });

  it('leaves the blink', () => {
    const blink = createBlinkClock();
    const talk = createTalk(createRandom(3));
    let blinks = 0;
    for (let i = 0; i < 60 * 12; i += 1) if (blink.expressionFor(STEP, talk.expressionFor(STEP, WORDS.repeat(9), 'neutral')) === 'blink') blinks += 1;
    expect(blinks).toBeGreaterThan(3);
  });
});
