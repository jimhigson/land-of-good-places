import { describe, expect, it } from 'vitest';
import { FLOWER_COLOURS, SECRETS, SELFIES } from '../../src/state/index.ts';
import { DEX_ITEMS } from '../../src/world/building/shops/catalogue.ts';
import { DEX_DONE, DEX_HINTS } from '../../src/ui/dexWords.ts';
import { BOOKS } from '../../src/world/library/books.ts';

/**
 * **Every space on the Cute-o-dex shelf has a hint of its own, and none gives
 * the thing's name away** (Jim, 25 Dec 2026). Their length is
 * `check:brevity`'s; that the book shows them is `check:book-reader`'s.
 */
const WORDED: readonly { readonly id: string; readonly name: string }[] = [
  ...DEX_ITEMS.map(({ id, displayName }) => ({ id, name: displayName })),
  ...FLOWER_COLOURS.map((colour) => ({ id: `flower.${colour}`, name: `${colour} flower` })),
  ...SECRETS,
  ...SELFIES,
];
const SPACES: readonly { readonly name: string; readonly hint: string }[] = [
  // A selfie's name is not hidden, but a hint that says it over again is no hint.
  ...WORDED.map(({ id, name }) => ({ name, hint: DEX_HINTS[id] ?? '' })),
  ...BOOKS.map((book) => ({ name: book.title, hint: book.hint })),
];

describe('the Cute-o-dex hints', () => {
  it('are there, for every space', () => {
    expect(SPACES.length).toBeGreaterThan(80);
    expect(SPACES.filter((space) => space.hint.trim().length < 10)).toEqual([]);
  });

  it('are of nothing that has no space', () => {
    const ids = new Set(WORDED.map(({ id }) => id));
    expect([...Object.keys(DEX_HINTS), ...Object.keys(DEX_DONE)].filter((id) => !ids.has(id))).toEqual([]);
  });

  it('every secret and selfie says what she did', () => {
    expect([...SECRETS, ...SELFIES].filter(({ id }) => !DEX_DONE[id])).toEqual([]);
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
