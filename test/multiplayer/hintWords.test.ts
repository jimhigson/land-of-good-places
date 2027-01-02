import { describe, expect, it } from 'vitest';
import { BACK_TO_THE_PARK, hintWords, type HintWords } from '../../src/minigames/hintWords';

/**
 * **A curtain game's own words name only the buttons of the child playing
 * it** (`minigames/hintWords.ts`; Jim, 1 Jan 2027: hints "appropriate to
 * them (for the mouse none since clicking is obvious enough)").
 *
 * **Seen red** (1 Jan 2027) by answering the keyboard's words whatever she
 * holds, as the water fight and the dodgems did: "a mouse player is shown no
 * key: expected 'Press Space to go back to the park' to be 'Click to go back
 * to the park'".
 */
const WORDS: HintWords = { touch: 'tap', keyboard: 'press W', gamepad: 'push the stick', mouse: 'click' };

describe('a game\'s words, for what she holds', () => {
  it('two players: her own device\'s, and no key for a mouse', () => {
    expect(hintWords({ touch: false, hint: () => 'none' }, BACK_TO_THE_PARK), 'a mouse player is shown no key').toBe('Click to go back to the park');
    expect(hintWords({ touch: false, hint: () => 'none' }, WORDS)).toBe('click');
    expect(hintWords({ touch: false, hint: () => 'gamepad' }, WORDS)).toBe('push the stick');
    expect(hintWords({ touch: false, hint: () => 'keyboard' }, WORDS)).toBe('press W');
    // A shared touch screen: neither keys nor a controller, so the finger's words.
    expect(hintWords({ touch: true, hint: () => 'none' }, WORDS)).toBe('tap');
    // A keyboard or a controller on a touch screen is still hers.
    expect(hintWords({ touch: true, hint: () => 'gamepad' }, WORDS)).toBe('push the stick');
  });

  it('no mouse words name a key', () => {
    expect(BACK_TO_THE_PARK.mouse).not.toMatch(/Space|Press|arrow|WASD/);
  });

  it('one player: what they always were', () => {
    expect(hintWords({ touch: false }, WORDS)).toBe('press W');
    expect(hintWords({ touch: true }, WORDS)).toBe('tap');
    expect(hintWords(null, WORDS)).toBe('press W');
  });
});
