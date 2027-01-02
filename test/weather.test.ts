import { describe, expect, it } from 'vitest';
import { Weather, weatherAsked, weatherOfSpell, type WeatherKind } from '../src/world/weather/weather';

const SEEDS = Array.from({ length: 40 }, (_, seed) => seed + 1);

describe('the weather', () => {
  it('snows about one spell in ten, and never twice running', () => {
    const count: Partial<Record<WeatherKind, number>> = {};
    let all = 0;
    for (const seed of SEEDS) {
      for (let spell = 0; spell < 200; spell += 1) {
        const kind = weatherOfSpell(spell, seed);
        count[kind] = (count[kind] ?? 0) + 1;
        all += 1;
        if (kind === 'snowy') expect(weatherOfSpell(spell + 1, seed)).not.toBe('snowy');
      }
    }
    expect((count.snowy ?? 0) / all).toBeGreaterThan(0.08);
    expect((count.snowy ?? 0) / all).toBeLessThan(0.12);
    expect((count.rainy ?? 0) / all).toBeGreaterThan(count.snowy! / all);
  });

  it('is snow where the link says so, and clear in a check that asks for nothing', () => {
    expect(weatherAsked('?weather=snow')).toBe('snowy');
    expect(weatherAsked('', '/snowballs')).toBe('snowy');
    expect(weatherAsked('?weather=rain', '/snowballs')).toBe('rainy');
    const weather = new Weather();
    for (let clock = 0; clock < 60; clock += 0.05) weather.update(0.1, clock, 0, true);
    expect(weather.mix).toMatchObject({ cloud: 0, rain: 0, snow: 0, lying: 0 });
  });

  // Every minute of a year of days, as played and with the clock jumping about.
  it.each([['as the clock runs', 1 / 180, 1], ['with the clock jumped more than a day at a time', 1.3, 8]] as const)('never rains and snows at once, and is eased, %s', (_, step, frames) => {
    const weather = new Weather();
    (weather as unknown as { held: null }).held = null;
    let [snowed, rained, lay, last] = [0, 0, 0, 0];
    for (let clock = 0; clock < 400; clock += step) {
      for (let i = 0; i < frames; i += 1) {
        weather.update(1, clock, 0, false);
        const { rain, snow, cloud, lying, mist, sun } = weather.mix;
        expect(rain * snow).toBe(0);
        if (snow > 0.02 && step < 1) expect(cloud).toBeGreaterThan(0.4);
        if (clock > 0) expect(Math.abs(lying - last)).toBeLessThan(0.13);
        for (const each of [rain, snow, cloud, lying, mist, sun]) expect(each).toBeGreaterThanOrEqual(0);
        last = lying;
        snowed = Math.max(snowed, snow);
        rained = Math.max(rained, rain);
        lay = Math.max(lay, lying);
      }
    }
    expect([snowed, rained]).toEqual([1, 1]);
    expect(lay).toBeGreaterThan(0.9);
  });
});
