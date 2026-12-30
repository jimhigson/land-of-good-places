import { describe, expect, it } from 'vitest';
import { Glide, sortedByName } from '../../src/ui/parkMapGlide.ts';

describe('the glide between the map and its list', () => {
  it('starts and ends exactly on the map and in the list, still', () => {
    for (const [from, to] of [[0, 1], [1, 0]] as const) {
      const glide = new Glide(from, to);
      expect(glide.at(0)).toBe(from);
      expect(glide.at(glide.ms)).toBe(to);
      expect(glide.speedAt(0)).toBeCloseTo(0, 12);
      expect(glide.speedAt(glide.ms)).toBeCloseTo(0, 12);
    }
  });

  it.each([0.1, 0.3, 0.5, 0.8, 0.97])('turned round %d of the way, goes on from where it was and as fast', (share) => {
    const out = new Glide(0, 1);
    const t = out.ms * share;
    const back = out.turned(t, 0);
    expect(back.at(0)).toBeCloseTo(out.at(t), 12);
    expect(back.speedAt(0)).toBeCloseTo(out.speedAt(t), 12);
    expect(back.at(back.ms)).toBe(0);
    // It is where its speed says it will be a moment later: the two agree.
    expect(back.at(0.01)).toBeCloseTo(back.at(0) + back.speedAt(0) * 0.01, 6);
    for (let i = 0; i <= 50; i += 1) expect(back.at((back.ms * i) / 50)).toBeLessThan(1.1);
  });

  it('is written for the page with its own start and end', () => {
    const points = new Glide(0, 1).turned(200, 0).easing().match(/-?\d+\.\d+/g)?.map(Number) ?? [];
    expect(points[0]).toBeCloseTo(new Glide(0, 1).at(200), 4);
    expect(points.at(-1)).toBe(0);
  });
});

it('sorts by the name shown, a "The" in front not counting', () => {
  const names = ['Water Fight', 'The Castle', 'chips', 'Ball Pit', "Keeb-Kerb's House", 'Theatre', 'Keyrings', 'Cat Bus 67', 'Cat Bus 9'];
  expect(sortedByName(names.map((name) => ({ name }))).map((each) => each.name)).toEqual([
    'Ball Pit', 'The Castle', 'Cat Bus 9', 'Cat Bus 67', 'chips', "Keeb-Kerb's House", 'Keyrings', 'Theatre', 'Water Fight',
  ]);
});
