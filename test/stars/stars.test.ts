import { Matrix3, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import handList from '../../art/stars/by-hand.json';
import { STAR_DATA, starCatalogue, type StarCatalogue } from '../../src/world/stars/catalogue';
import { EAST, NORTH, PARK_LATITUDE } from '../../src/world/stars/compass';
import { equatorial, meridianRa, starsToWorld, sunAmongStars } from '../../src/world/stars/starTime';

const DEG = Math.PI / 180;
type HandStar = [name: string, ra: number, dec: number, mag: number, bv: number];
const HAND = handList.stars as HandStar[];
const star = (name: string): Vector3 => {
  const found = HAND.find(([n]) => n === name) as HandStar;
  return equatorial(found[1], found[2]);
};
const DECEMBER = new Date('2026-12-26T12:00:00Z');
/** Height above the ground, and bearing from north through east, both degrees, at `hour` o'clock in the park. */
const look = (name: string, date: Date, hour: number): { height: number; bearing: number } => {
  const v = star(name).applyMatrix3(starsToWorld(meridianRa(date, hour / 24), new Matrix3()));
  const bearing = Math.atan2(v.x * EAST.x + v.z * EAST.z, v.x * NORTH.x + v.z * NORTH.z) / DEG;
  return { height: Math.asin(v.y) / DEG, bearing: (bearing + 360) % 360 };
};

let stars: StarCatalogue;
beforeAll(async () => {
  await STAR_DATA.load();
  stars = starCatalogue() as StarCatalogue;
});

describe('the stars', () => {
  it('holds every star typed in by hand, where it should be and as bright', () => {
    for (const [name, ra, dec, mag] of HAND) {
      const at = equatorial(ra, dec);
      let nearest = Infinity;
      let brightness = NaN;
      for (let i = 0; i < stars.count; i += 1) {
        const off = stars.place(i).angleTo(at) / DEG;
        // The brightest there: Mizar and Alcor, Castor's pair.
        if (off < 0.05 && !(brightness <= stars.magnitude(i))) brightness = stars.magnitude(i);
        nearest = Math.min(nearest, off);
      }
      expect(nearest, `${name}: degrees off`).toBeLessThan(0.05);
      expect(Math.abs(brightness - mag), `${name}: magnitude ${brightness} against ${mag}`).toBeLessThan(0.35);
    }
  });

  it('keeps the pole star in the north, as high as Britain is north, all night and all year', () => {
    for (const month of [0, 3, 6, 9]) {
      for (let hour = 0; hour < 24; hour += 3) {
        const at = look('Polaris', new Date(Date.UTC(2026, month, 10, 12)), hour);
        expect(Math.abs(at.height - PARK_LATITUDE)).toBeLessThan(1);
        expect(Math.min(at.bearing, 360 - at.bearing)).toBeLessThan(2);
      }
    }
  });

  it('has Orion due south near midnight in December, risen in the east and setting in the west, and gone in June', () => {
    const evening = look('Alnilam', DECEMBER, 18);
    const late = look('Alnilam', DECEMBER, 23.3);
    const morning = look('Alnilam', DECEMBER, 5);
    expect(evening.bearing).toBeGreaterThan(85);
    expect(evening.bearing).toBeLessThan(110);
    expect(Math.abs(late.bearing - 180)).toBeLessThan(4);
    expect(Math.abs(late.height - (90 - PARK_LATITUDE - 1.2))).toBeLessThan(0.5);
    expect(morning.bearing).toBeGreaterThan(250);
    expect(look('Alnilam', new Date('2026-06-21T12:00:00Z'), 23).height).toBeLessThan(-30);
  });

  it('has the sun in the Archer after Christmas, and on the equator at the March equinox', () => {
    const december = sunAmongStars(DECEMBER);
    expect(december.ra / DEG / 15).toBeCloseTo(18.35, 1);
    expect(december.dec / DEG).toBeCloseTo(-23.35, 1);
    expect(Math.abs(sunAmongStars(new Date('2026-03-20T14:46:00Z')).dec / DEG)).toBeLessThan(0.05);
  });
});
