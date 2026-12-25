import { describe, expect, it } from 'vitest';
import { personalityOf } from '../../src/entities/parade/personality';

describe('what each pet is like', () => {
  it('the axolotl loves water most, and stays there longest', () => {
    const axolotl = personalityOf('pet.axolotl');
    const { water, ...rest } = axolotl.likes;
    expect(axolotl.name).toBe('paddler');
    expect(water).toBeGreaterThan(Math.max(...Object.values(rest)));
    expect(axolotl.loves).toEqual({ kind: 'water', longer: 3 });
  });

  it('a pet nobody has written out still has a character, the same every time', () => {
    const one = personalityOf('pet.never-heard-of-it');
    expect(one.roams).toBeGreaterThan(0);
    expect(personalityOf('pet.never-heard-of-it')).toBe(one);
  });
});
