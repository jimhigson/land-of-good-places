import { describe, expect, it } from 'vitest';
import { FLOWER_COLOURS, FLOWER_HINT, SECRETS, SELFIES } from '../../src/state/index.ts';
import { DEX_ITEMS } from '../../src/world/building/shops/catalogue.ts';
import { BOOKS } from '../../src/world/library/books.ts';

/**
 * **Every space on the Cute-o-dex shelf has a hint of its own, and none gives
 * the thing's name away** (Jim, 25 Dec 2026). That a new thing has one at all
 * is the compiler's (`hint` is required where each is defined); their length is
 * `check:brevity`'s; that the book shows them is `check:book-reader`'s.
 */
const SPACES: readonly { readonly name: string; readonly hint: string }[] = [
  ...DEX_ITEMS.map((item) => ({ name: item.displayName, hint: item.hint })),
  ...FLOWER_COLOURS.map((colour) => ({ name: `${colour} flower`, hint: FLOWER_HINT[colour] })),
  ...BOOKS.map((book) => ({ name: book.title, hint: book.hint })),
  ...SECRETS.map((secret) => ({ name: secret.name, hint: secret.hint })),
  // Not hidden, but a hint that says the name over again is no hint.
  ...SELFIES.map((selfie) => ({ name: selfie.name, hint: selfie.hint })),
];

describe('the Cute-o-dex hints', () => {
  it('are there, for every space', () => {
    expect(SPACES.length).toBeGreaterThan(80);
    expect(SPACES.filter((space) => space.hint.trim().length < 10)).toEqual([]);
  });

  it('are never the same twice', () => {
    const seen = new Set<string>();
    const twice = SPACES.filter(({ hint }) => seen.size === seen.add(hint).size);
    expect(twice).toEqual([]);
  });

  it('never say the name the card is hiding', () => {
    expect(SPACES.filter(({ name, hint }) => hint.toLowerCase().includes(name.toLowerCase()))).toEqual([]);
  });
});
