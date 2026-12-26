import { Matrix3, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import handList from '../../art/stars/by-hand.json';
import { SHOW_FIGURES } from '../../src/world/planetarium/figures';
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
    for (const { id } of SHOW_FIGURES) {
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
});
