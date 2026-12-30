import { describe, expect, it } from 'vitest';
import { clothesKey } from '../../src/entities/kidLook.ts';
import { FOOTBALL_KITS, SHIRT_KINDS } from '../../src/state/types.ts';
import { typeDigit, type Typed } from '../../src/ui/NumberPad.ts';

/** The number on the back of her football shirt (Jim, 30 December 2026). */
const type = (...digits: number[]): number => digits.reduce<Typed>((typed, digit) => typeDigit(typed, digit) ?? typed, { number: 10, open: false }).number;

describe('her shirt number', () => {
  it('is one press for a small one and two for the rest', () => {
    for (let n = 1; n <= 9; n += 1) expect(type(n)).toBe(n);
    for (let n = 10; n <= 99; n += 1) expect(type(Math.floor(n / 10), n % 10)).toBe(n);
  });
  it('is a new one after two digits, so there is nothing to rub out', () => {
    expect(type(7, 3, 3)).toBe(3);
    expect(type(7, 3, 3, 1)).toBe(31);
  });
  it('is never 0, nor over 99', () => {
    expect(type(0)).toBe(10);
    expect(type(9, 9, 9)).toBe(9);
    expect(type(9, 9, 0)).toBe(99);
  });
  it('changes how she looks in a football shirt and in no other', () => {
    const key = (shirt: 'football' | 'castle', number: number): string => clothesKey({ shirt, name: 'Wren', number, skirt: null });
    expect(key('football', 7)).not.toBe(key('football', 10));
    expect(key('castle', 7)).toBe(key('castle', 10));
  });
});

describe('the Lionesses', () => {
  it('are a kit of the football shirt and not a shirt of their own', () => {
    expect(FOOTBALL_KITS).toContain('lionesses');
    expect(SHIRT_KINDS).not.toContain('lionesses');
  });
});
