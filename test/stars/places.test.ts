import { Matrix3, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import handList from '../../art/stars/by-hand.json';
import { StarShow } from '../../src/world/planetarium/show';
import { Sketch } from '../../src/world/planetarium/sketch';
import { guessFromClock, placeAt, SKY_PLACES, skyOver, type SkyPlaceId } from '../../src/world/planetarium/skyPlaces';
import { STAR_DATA } from '../../src/world/stars/catalogue';
import { equatorial, meridianAt, starsToWorld } from '../../src/world/stars/starTime';

const DEG = Math.PI / 180;
const HAND = handList.stars as [string, number, number, number, number][];
const height = (name: string, latitude: number, meridian: number): number => {
  const [, ra, dec] = HAND.find(([n]) => n === name) as (typeof HAND)[number];
  return Math.asin(equatorial(ra, dec).applyMatrix3(starsToWorld(meridian, new Matrix3(), latitude)).y) / DEG;
};
/** The highest and lowest a star stands in a day, degrees. */
const range = (name: string, latitude: number): readonly [number, number] => {
  const all = Array.from({ length: 360 }, (_, i) => height(name, latitude, i * DEG));
  return [Math.min(...all), Math.max(...all)];
};
const MONTHS = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2026, month, 21, 12)));

beforeAll(async () => {
  vi.spyOn(Sketch.prototype, 'paint').mockReturnValue({ width: 1, height: 1 } as HTMLCanvasElement);
  await STAR_DATA.load();
});

describe('the sky from other places', () => {
  it('has the Pole Star as high as the place is north, and never up in the south', () => {
    for (const [place, degrees] of [['egypt', 30], ['japan', 35], ['newYork', 41], ['sanFrancisco', 38], ['northPole', 90]] as const) {
      const [least, most] = range('Polaris', SKY_PLACES[place].latitude);
      expect(Math.abs(least - degrees), place).toBeLessThan(1);
      expect(Math.abs(most - degrees), place).toBeLessThan(1);
    }
    for (const place of ['brazil', 'australia', 'southPole'] as const) expect(range('Polaris', SKY_PLACES[place].latitude)[1], place).toBeLessThan(0);
  });

  it('never raises the Southern Cross over Britain, and never sets it in Sydney', () => {
    for (const star of ['Acrux', 'Mimosa', 'Gacrux', 'Imai']) {
      expect(range(star, SKY_PLACES.britain.latitude)[1], star).toBeLessThan(0);
      expect(range(star, SKY_PLACES.australia.latitude)[0], star).toBeGreaterThan(0);
    }
    const show = new StarShow();
    const ids = (place: SkyPlaceId, date: Date): string[] => {
      show.seenFrom(SKY_PLACES[place], date);
      return show.figures.map((figure) => figure.id);
    };
    for (const date of MONTHS) expect(ids('britain', date)).not.toContain('southernCross');
    expect(ids('australia', MONTHS[4] as Date)).toEqual(expect.arrayContaining(['southernCross', 'centaur', 'scorpion']));
  });

  it('stands Orion on his head in Australia, due north, and on his feet in Britain', () => {
    const orion = (place: SkyPlaceId): { head: number; bearing: number } => {
      const { latitude } = SKY_PLACES[place];
      const middle = HAND.find(([n]) => n === 'Alnilam') as (typeof HAND)[number];
      const meridian = middle[1] * DEG;
      const v = equatorial(middle[1], middle[2]).applyMatrix3(starsToWorld(meridian, new Matrix3(), latitude));
      return { head: height('Betelgeuse', latitude, meridian) - height('Rigel', latitude, meridian), bearing: v.z };
    };
    expect(orion('britain').head).toBeGreaterThan(10);
    expect(orion('britain').bearing).toBeGreaterThan(0);
    expect(orion('australia').head).toBeLessThan(-10);
    expect(orion('australia').bearing).toBeLessThan(0);
    const show = new StarShow();
    show.seenFrom(SKY_PLACES.australia, null);
    show.start();
    while (show.card.title !== 'Orion the Hunter') expect(show.next()).toBe(true);
    expect(show.card.fact).toContain('upside down');
    for (let i = 0; i < 120; i += 1) show.update(1 / 30, true, 1);
    // Down the picture, on her screen, is towards his head.
    const { latitude } = SKY_PLACES.australia;
    const turn = starsToWorld(skyOver(SKY_PLACES.australia, null).meridian, new Matrix3(), latitude);
    const up = new Vector3(0, 1, 0).applyQuaternion(show.camera.quaternion); // flat-ok: up in the show's own dome, not the park
    const at = (name: string): number => {
      const [, ra, dec] = HAND.find(([n]) => n === name) as (typeof HAND)[number];
      return equatorial(ra, dec).applyMatrix3(turn).dot(up);
    };
    expect(at('Betelgeuse')).toBeLessThan(at('Rigel'));
  });

  it('is the sky of this minute where it is dark, and tonight’s where it is day', () => {
    // Four in the afternoon in London, one in the morning in Tokyo; Sirius due south from Tokyo's line within the hour.
    const moment = new Date('2026-12-26T16:00:00Z');
    expect(skyOver(SKY_PLACES.japan, moment).now).toBe(true);
    expect(skyOver(SKY_PLACES.brazil, moment).now).toBe(false);
    expect(skyOver(SKY_PLACES.southPole, moment).now).toBe(false);
    expect(skyOver(SKY_PLACES.northPole, moment).now).toBe(true);
    // Greenwich's sidereal time at midnight on 1 January 2026 was 6 h 42.6 m.
    expect(meridianAt(new Date('2026-01-01T00:00:00Z'), 0) / DEG / 15).toBeCloseTo(6.71, 1);
  });

  it('has something up there everywhere, every month', () => {
    const show = new StarShow();
    const few: string[] = [];
    for (const id of Object.keys(SKY_PLACES) as SkyPlaceId[])
      for (const [i, date] of MONTHS.entries()) {
        // Its own midnight, or the show's hour where that is not dark.
        show.seenFrom(SKY_PLACES[id], new Date(date.getTime() + (12 - SKY_PLACES[id].longitude / 15) * 3_600_000));
        if (show.figures.length < 2) few.push(`${id} ${i + 1}: ${show.figures.map((f) => f.id).join(' ')}`);
      }
    expect(few).toEqual([]);
  });

  it('keeps where she is to a whole degree, and guesses by the clock when it is not told', () => {
    expect(placeAt(51.50735, -0.12776)).toEqual({ latitude: 52, longitude: -0, from: 'where you are' });
    expect(placeAt(NaN, 3).rough).toBe(true);
    expect(guessFromClock('Australia/Sydney', -600)).toMatchObject({ latitude: -32, longitude: 150, rough: true });
    expect(guessFromClock('America/Sao_Paulo', 180)).toMatchObject({ latitude: -30, longitude: -45 });
    expect(guessFromClock('Europe/London', 0)).toMatchObject({ latitude: 52, longitude: -0 });
    expect(guessFromClock('UTC', 0)).toMatchObject({ latitude: SKY_PLACES.britain.latitude, rough: true });
    expect(guessFromClock('', NaN)).toMatchObject({ latitude: SKY_PLACES.britain.latitude });
  });
});
