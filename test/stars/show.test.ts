import { Matrix3, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import handList from '../../art/stars/by-hand.json';
import { SHOW_FIGURES } from '../../src/world/planetarium/figures';
import { traditionAt, TRADITIONS } from '../../src/world/planetarium/traditions';
import { guessFromClock, placeAt, SKY_PLACES, type SkyPlaceId } from '../../src/world/planetarium/skyPlaces';
import { StarShow } from '../../src/world/planetarium/show';
import { Sketch } from '../../src/world/planetarium/sketch';
import { STAR_DATA, starCatalogue } from '../../src/world/stars/catalogue';
import { equatorial, meridianRa, SKY_DATE, starsToWorld } from '../../src/world/stars/starTime';

const DEG = Math.PI / 180;

beforeAll(async () => {
  // There is no canvas to paint a picture on here.
  vi.spyOn(Sketch.prototype, 'paint').mockReturnValue({ width: 1, height: 1 } as HTMLCanvasElement);
  await STAR_DATA.load();
});

describe("the planetarium's show", () => {
  it('draws each constellation through the stars it names, in the sky’s own list', () => {
    const list = starCatalogue();
    const figures = STAR_DATA.loaded?.FIGURES;
    if (!list || !figures) throw new Error('no stars');
    let checked = 0;
    for (const { id } of [...SHOW_FIGURES, ...TRADITIONS.flatMap(({ figures: own }) => own)]) {
      const { stars, lines } = figures[id];
      for (const [name, index] of Object.entries(stars)) {
        const row = handList.stars.find(([n]) => n === name) as [string, number, number, number, number];
        expect(list.place(index).angleTo(equatorial(row[1], row[2])) / DEG, name).toBeLessThan(0.05);
        checked += 1;
      }
      expect(new Set(lines.flat()), id).toEqual(new Set(Object.values(stars)));
    }
    expect(checked).toBeGreaterThan(60);
  });

  it('points the camera at each constellation, above the ground and the right way up', () => {
    const show = new StarShow();
    show.root.updateMatrixWorld(true);
    show.start();
    const turn = starsToWorld(meridianRa(SKY_DATE, 23.5 / 24), new Matrix3());
    const list = starCatalogue();
    const figures = STAR_DATA.loaded?.FIGURES;
    if (!list || !figures) throw new Error('no stars');
    for (const aspect of [16 / 9, 9 / 19.5]) {
      show.start();
      for (const figure of show.figures) {
        expect(show.next()).toBe(true);
        for (let i = 0; i < 120; i += 1) show.update(1 / 30, true, aspect);
        expect(show.card.title).toBe(figure.name);
        show.root.updateMatrixWorld(true);
        expect(new Vector3(0, 1, 0).applyQuaternion(show.camera.quaternion).y, figure.name).toBeGreaterThan(0); // flat-ok: up in the show's own dome, not the park
        const eye = show.camera.getWorldPosition(new Vector3());
        for (const i of Object.values(figures[figure.id].stars)) {
          const way = list.place(i).applyMatrix3(turn);
          const seen = way.clone().add(eye).project(show.camera);
          expect(Math.abs(seen.x), `${figure.name} across at ${aspect.toFixed(2)}`).toBeLessThan(0.95);
          // Above the words, which take the bottom third.
          expect(seen.y, `${figure.name} up at ${aspect.toFixed(2)}`).toBeGreaterThan(-0.45);
          expect(seen.y, `${figure.name} up at ${aspect.toFixed(2)}`).toBeLessThan(0.98);
        }
      }
      expect(show.next()).toBe(true);
      expect(show.card.title).toBe('The end');
      expect(show.next()).toBe(false);
    }
  });

  it('shows the winter sky tonight: the Plough, the Pole Star’s bear and Orion among at least nine', () => {
    const ids = new StarShow().figures.map((figure) => figure.id);
    expect(ids).toEqual(expect.arrayContaining(['plough', 'littleBear', 'orion', 'bull']));
    expect(ids.length).toBeGreaterThanOrEqual(9);
  });

  const WHOSE: Readonly<Record<SkyPlaceId, string | null>> = {
    britain: 'Wales', egypt: 'ancient Egypt', india: 'India', japan: 'Japan', kenya: 'Maasai', brazil: 'Guarani', australia: 'Kamilaroi', newYork: 'Lenape', northPole: 'Inuit',
    // Why there are none: docs/design/SKY-PEOPLES.md.
    sanFrancisco: null, southPole: null,
  };

  it('gives every place its own people, or plainly nobody, and no place two', () => {
    for (const [id, whose] of Object.entries(WHOSE)) {
      const people = traditionAt(SKY_PLACES[id as SkyPlaceId])?.people ?? null;
      if (whose === null) expect(people, id).toBeNull();
      else expect(people ?? 'nobody', id).toContain(whose);
    }
    expect(Object.keys(WHOSE).sort()).toEqual(Object.keys(SKY_PLACES).sort());
    for (let latitude = -90; latitude <= 90; latitude += 1)
      for (let longitude = -180; longitude <= 180; longitude += 1) {
        const over = TRADITIONS.filter(({ home }) => home.some(([south, north, west, east]) => latitude >= south && latitude <= north && longitude >= west && longitude <= east));
        if (over.length > 1) expect.unreachable(`${latitude}, ${longitude}: ${over.map(({ people }) => people).join(' and ')}`);
      }
    // Where she is, and a guess at it, go the same way; her neighbours' skies are not handed out.
    expect(traditionAt(placeAt(51.5, -0.13))?.people).toContain('Wales');
    expect(traditionAt(guessFromClock('Asia/Tokyo', -540))?.people).toContain('Japan');
    for (const [latitude, longitude] of [[48.9, 2.35], [53.3, -6.3], [43, 141.4], [37.6, 127], [40.4, -3.7], [45.5, -73.6]] as const) expect(traditionAt(placeAt(latitude, longitude)), `${latitude}, ${longitude}`).toBeNull();
  });

  it('shows their figures first, under their own names, and only those that are up', () => {
    const show = new StarShow();
    for (const id of Object.keys(SKY_PLACES) as SkyPlaceId[]) {
      const own = traditionAt(SKY_PLACES[id]);
      show.seenFrom(SKY_PLACES[id], null);
      show.start();
      const names = show.figures.map(({ name }) => name);
      if (own) expect(show.card.fact, id).toContain(own.people);
      else expect(show.card.fact, id).not.toContain('First');
      for (const [i, { name }] of (own?.figures ?? []).entries()) {
        // The show's own hour, 26 December: every one of them is up over its people's place.
        expect(names[i], id).toBe(name);
        expect(show.next(), name).toBe(true);
        expect(show.card.title).toBe(name);
        expect(show.card.whose, name).toContain(own?.people);
        expect(show.card.fact, name).not.toContain('upside down');
      }
      // Today's are all still there.
      expect(names.filter((name) => SHOW_FIGURES.some((figure) => figure.name === name)).length, id).toBe(names.length - (own?.figures.length ?? 0));
    }
    // Six months on, the Pleiades are behind the sun in Kenya, and Inkokua with them.
    show.seenFrom(SKY_PLACES.kenya, new Date('2026-06-10T21:00:00Z'));
    show.start();
    expect(show.figures.map(({ name }) => name)).not.toContain('Inkokua');
    expect(show.card.fact).not.toContain('Maasai');
  });

  it('writes every name in letters the game can draw, and keeps the words short', () => {
    for (const { people, figures } of TRADITIONS)
      for (const { name, means = '', fact } of figures) {
        // The game uses the device's own fonts. These letters, Latin-1, are in all of them; a letter and a loose accent are two.
        for (const words of [name, means, fact, people].filter((words) => words !== '')) {
          expect(words.normalize('NFC'), name).toBe(words);
          expect(words, name).toMatch(/^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ,.?!'-]+$/);
        }
        expect(fact.length, name).toBeLessThanOrEqual(115);
      }
  });
});
