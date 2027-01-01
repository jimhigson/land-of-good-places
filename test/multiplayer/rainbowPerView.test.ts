import { Mesh, Object3D } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { drawing } from '../../src/core/pictureView';
import { isLit, lightUp } from '../../src/core/rainbowBand';

afterEach(() => {
  drawing.view = 0;
  lightUp('a', []);
  lightUp('b', []);
});

describe('the rainbow, one picture of the screen at a time', () => {
  it('lit for one picture is lit in that picture and not in the other', () => {
    const thing = new Mesh();
    lightUp('a', [{ object: thing }], 1, 0);
    drawing.view = 0;
    expect(isLit(thing)).toBe(true);
    drawing.view = 1;
    expect(isLit(thing)).toBe(false);
  });

  it('lit with no picture named is lit in every picture, as ever', () => {
    const thing = new Mesh();
    lightUp('a', [{ object: thing }]);
    drawing.view = 0;
    expect(isLit(thing)).toBe(true);
    drawing.view = 1;
    expect(isLit(thing)).toBe(true);
  });

  it('a part of a lit thing is lit with it, in its picture only', () => {
    const whole = new Object3D();
    const part = new Mesh();
    whole.add(part);
    lightUp('a', [{ object: whole }], 1, 1);
    drawing.view = 1;
    expect(isLit(part)).toBe(true);
    drawing.view = 0;
    expect(isLit(part)).toBe(false);
  });

  it('two owners, a picture each: each picture has its own', () => {
    const hers = new Mesh();
    const other = new Mesh();
    lightUp('a', [{ object: hers }], 1, 0);
    lightUp('b', [{ object: other }], 1, 1);
    drawing.view = 0;
    expect([isLit(hers), isLit(other)]).toEqual([true, false]);
    drawing.view = 1;
    expect([isLit(hers), isLit(other)]).toEqual([false, true]);
  });

  it('lit again with no picture named, it is every picture\'s again', () => {
    const thing = new Mesh();
    lightUp('a', [{ object: thing }], 1, 0);
    lightUp('a', [{ object: thing }]);
    drawing.view = 1;
    expect(isLit(thing)).toBe(true);
  });
});
