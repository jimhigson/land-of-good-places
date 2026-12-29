import { describe, expect, it } from 'vitest';
import { crowdClothes } from '../../src/art/models/kidLooks.ts';
import { packShirt, shirtCode, shirtName } from '../../src/art/models/shirts.ts';
import { SHIRT_KINDS } from '../../src/state/types.ts';

/** What the children of a crowd wear (Jim, 29 December 2026). */
describe('the crowd in new shirts', () => {
  const children = Array.from({ length: 48 }, (_, i) => crowdClothes(i));
  const dressed = children.filter((child) => child.shirt !== 'plain');

  it('is one child in four, in every new shirt there is but the one a player draws', () => {
    expect(dressed.length).toBe(12);
    expect(dressed.some((child) => child.shirt === 'mine')).toBe(false);
    expect(new Set(dressed.map((child) => child.shirt)).size).toBe(SHIRT_KINDS.length - 2);
  });
  it('never has the same new shirt twice running', () => {
    for (let i = 1; i < dressed.length; i += 1) expect(dressed[i]!.shirt).not.toBe(dressed[i - 1]!.shirt);
  });
  it('has some skirts', () => {
    expect(children.filter((child) => child.skirt !== null).length).toBe(7);
  });
  it('leaves number 10 to her', () => {
    expect(children.map((child) => child.number)).not.toContain(10);
  });
  it('prints a child her own name', () => {
    expect(crowdClothes(5, 'Zozo').name).toBe('Zozo');
  });
});

describe('a shirt in an instance colour', () => {
  it('comes apart again into the red and the code', () => {
    // Every picture, name and skirt there can be: 8 x 16 x 2.
    for (let code = 0; code < 256; code += 1) {
      for (const red of [0, 0.3, 1]) {
        const packed = Math.fround(packShirt(red, code));
        expect(Math.floor(packed * 0.5)).toBe(code);
        expect(packed - 2 * code).toBeCloseTo(red, 4);
      }
    }
  });
  it('is 0 for a plain shirt', () => {
    expect(shirtCode({ shirt: 'plain', name: 'Zozo', number: 1, skirt: null })).toBe(0);
  });
});

describe('the name on her back', () => {
  it('is in capitals, accents and all, and empty for no name', () => {
    expect(shirtName('  zoë  mae ')).toBe('ZOË MAE');
    expect(shirtName('   ')).toBe('');
  });
});
