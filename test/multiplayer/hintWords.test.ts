import { describe, expect, it } from 'vitest';
import { rideWords } from '../../src/minigames/ferrisWheel/rideWords';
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

describe('the Space Ferris Wheel\'s words, for whoever is in the car', () => {
  it('one player: what they always were', () => {
    expect(rideWords(false, [])).toMatchObject({ look: 'use the arrows or a stick to look around!', back: 'Press Space to go back to the park' });
    expect(rideWords(false, []).wave('RiPika')).toBe('Press Space or A, or click RiPika');
    expect(rideWords(true, [])).toMatchObject({ look: 'drag to look around!', back: 'Tap to go back to the park' });
    expect(rideWords(true, []).wave('RiPika')).toBe('Tap RiPika');
  });

  it('two players: each car\'s own riders\', each way said once', () => {
    // Seen red by answering the one player's words: "expected 'Press Space or A, or click RiPika' to be 'Click RiPika'".
    expect(rideWords(false, ['none']).wave('RiPika')).toBe('Click RiPika');
    expect(rideWords(false, ['none']).back).toBe('Click to go back to the park');
    expect(rideWords(false, ['none', 'keyboard']).wave('RiPika')).toBe('Click RiPika or press Space');
    expect(rideWords(false, ['gamepad', 'gamepad']).back).toBe('Press A to go back to the park');
    expect(rideWords(true, ['none', 'none']).wave('RiPika')).toBe('Tap RiPika');
  });
});
