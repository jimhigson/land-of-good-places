import { describe, expect, it } from 'vitest';
import { crowdClothes } from '../../src/art/models/kidLooks.ts';
import { CROWD_NAMES, footballColours, packShirt, shirtCode, shirtName } from '../../src/art/models/shirts.ts';
import { FOOTBALL_KITS, SHIRT_KINDS } from '../../src/state/types.ts';

/** What the children of a crowd wear (Jim, 29 December 2026). */
describe('the crowd in new shirts', () => {
  const children = Array.from({ length: 48 }, (_, i) => crowdClothes(i));
  const dressed = children.filter((child) => child.shirt !== 'plain');

  it('is one child in four, in every new shirt there is but the one a player draws', () => {
    expect(dressed.length).toBe(12);
    expect(dressed.some((child) => child.shirt === 'mine')).toBe(false);
    expect(new Set(dressed.map((child) => child.shirt)).size).toBe(SHIRT_KINDS.length - 2);
    expect(dressed.some((child) => child.kit === 'lionesses')).toBe(true);
  });
  it('never has the same new shirt twice running', () => {
    for (let i = 1; i < dressed.length; i += 1) expect(`${dressed[i]!.shirt} ${dressed[i]!.kit}`).not.toBe(`${dressed[i - 1]!.shirt} ${dressed[i - 1]!.kit}`);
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
    // Every picture and kit, name and skirt there can be: 32 x 32 x 2.
    for (let code = 0; code < 2048; code += 1) {
      for (const red of [0, 0.3, 1]) {
        const packed = Math.fround(packShirt(red, code));
        expect(Math.floor(packed * 0.5)).toBe(code);
        expect(packed - 2 * code).toBeCloseTo(red, 3);
      }
    }
  });
  it('is 0 for a plain shirt', () => {
    expect(shirtCode({ shirt: 'plain', name: 'Zozo', number: 1, skirt: null })).toBe(0);
  });
});

describe('the football shirt', () => {
  /** How bright a colour looks, 0 to 1. */
  const light = (colour: number): number => [16, 8, 0].reduce((sum, bits, i) => sum + (((colour >> bits) & 255) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][i]!, 0);
  const contrast = (a: number, b: number): number => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

  it('has a name and number that show on every kit', () => {
    for (const kit of FOOTBALL_KITS) {
      const { body, letters } = footballColours({ shirt: 'football', kit })!;
      expect(contrast(body, letters), kit).toBeGreaterThan(3);
    }
  });
  it('is red with white sleeves unless told', () => {
    expect(footballColours({ shirt: 'football' })).toEqual(footballColours({ shirt: 'football', kit: 'redWhite' }));
    expect(footballColours({ shirt: 'castle' })).toBeNull();
  });
  it('has a number of its own for each kit, and room for the crowd’s names', () => {
    const codes = FOOTBALL_KITS.map((kit) => shirtCode({ shirt: 'football', kit, name: 'Zozo', number: 1, skirt: null }) % 32);
    expect(new Set(codes).size).toBe(FOOTBALL_KITS.length);
    expect(CROWD_NAMES).toBeLessThan(32);
  });
});

describe('the name on her back', () => {
  it('is in capitals, accents and all, and empty for no name', () => {
    expect(shirtName('  zoë  mae ')).toBe('ZOË MAE');
    expect(shirtName('   ')).toBe('');
  });
});
