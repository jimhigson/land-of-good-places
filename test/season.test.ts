import { describe, expect, it } from 'vitest';
import { isChristmas, seasonAsked, seasonOn } from '../src/core/season';

describe('the season', () => {
  it('is Christmas from 1 to 25 December, inclusive, on the local clock', () => {
    expect(seasonOn(new Date(2026, 10, 30, 23, 59, 59))).toBe('none');
    expect(seasonOn(new Date(2026, 11, 1, 0, 0, 0))).toBe('christmas');
    expect(seasonOn(new Date(2026, 11, 25, 23, 59, 59))).toBe('christmas');
    expect(seasonOn(new Date(2026, 11, 26, 0, 0, 0))).toBe('none');
    expect(seasonOn(new Date(2027, 0, 10))).toBe('none');
  });

  it('is what the URL says, where it says anything that means something', () => {
    expect(seasonAsked('?season=christmas&seed=5')).toBe('christmas');
    expect(seasonAsked('?season=none')).toBe('none');
    expect(seasonAsked('?season=easter')).toBeNull();
    expect(seasonAsked('')).toBeNull();
  });

  // Whatever day this runs: a check measures the same park in December as in June.
  it('is never Christmas by the date in a check', () => {
    expect(isChristmas()).toBe(false);
  });
});
