import type { FIGURES } from '../stars/starData';
import { Sketch, along, between, type Spot } from './sketch';

/**
 * **The constellations of the show**: what each is called, one true thing about
 * it, and a friendly picture drawn round its own stars. Which stars and which
 * lines are the star list's (`stars/starData.ts`).
 *
 * In the order she is shown them, a walk across the winter sky: the Plough
 * points to the Pole Star, and so on round to the south. Any too low in the sky
 * on the night are left out ({@link StarShow}).
 */
export interface Figure {
  readonly id: keyof typeof FIGURES;
  readonly name: string;
  readonly fact: string;
  /** The picture, in degrees about the middle of the stars: x to the right, y towards the Pole Star. */
  readonly draw: (sketch: Sketch, star: (name: string) => Spot) => void;
  /** Two places in the picture, the second straight above the first when it is the right way up. Left out: towards the Pole Star. */
  readonly upright?: (star: (name: string) => Spot) => readonly [Spot, Spot];
}

const BEAR = '#c99a78';
const PALE = '#f1d3b3';
const SKIN = '#f3c9a5';
const DOG = '#e8c07d';

/** Upright, for an animal drawn with its feet towards `v`. */
const onItsFeet = (at: (u: number, v: number) => Spot): readonly [Spot, Spot] => [at(0, 1), at(0, 0)];

/** Four legs, a round body, a head with ears and a nose: a bear walking along `u`, `v` its feet. */
function bear(sketch: Sketch, at: (u: number, v: number) => Spot, size: number, tail: readonly Spot[]): void {
  const p = (u: number, v: number): Spot => at(u * size, v * size);
  sketch.limb(tail, 2.1 * size, BEAR);
  for (const [top, foot] of [[1, -1], [3.6, 3.4], [10, 11], [12.6, 14.6]] as const) sketch.limb([p(top, 5), p(foot, 12.4)], 3.3 * size, BEAR);
  sketch.blob(p(6.4, 2.8), 8.8 * size, 5 * size, p(20, 2.8), BEAR);
  sketch.blob(p(14.6, -3.3), 1.5 * size, 1.5 * size, p(15, -4), BEAR);
  sketch.blob(p(18, -3.6), 1.5 * size, 1.5 * size, p(19, -4), BEAR);
  sketch.blob(p(16.6, 0), 4 * size, 3.7 * size, p(20, 0), BEAR);
  sketch.blob(p(19.6, 1.2), 2.2 * size, 1.6 * size, p(22, 1.6), PALE);
  sketch.eye(p(17.2, -0.9), 0.48 * size);
  sketch.eye(p(21, 0.7), 0.7 * size);
}

export const SHOW_FIGURES: readonly Figure[] = [
  {
    id: 'plough',
    name: 'The Plough',
    fact: 'Seven stars in the shape of a saucepan. They are the back and tail of the Great Bear.',
    upright: (star) => onItsFeet(along(star('Megrez'), star('Dubhe'), star('Phecda'))),
    draw: (sketch, star) => bear(sketch, along(star('Megrez'), star('Dubhe'), star('Phecda')), 1, ['Megrez', 'Alioth', 'Mizar', 'Alkaid'].map(star)),
  },
  {
    id: 'littleBear',
    name: 'The Little Bear',
    fact: 'The star at the end of its tail is the Pole Star. It always shows you the way north.',
    upright: (star) => onItsFeet(along(star('Zeta Ursae Minoris'), star('Kochab'), star('Eta Ursae Minoris'))),
    draw: (sketch, star) =>
      bear(sketch, along(star('Zeta Ursae Minoris'), star('Kochab'), star('Eta Ursae Minoris')), 0.5, ['Zeta Ursae Minoris', 'Epsilon Ursae Minoris', 'Yildun', 'Polaris'].map(star)),
  },
  {
    id: 'cassiopeia',
    name: 'Cassiopeia',
    fact: 'She was a queen. Look for a big W, like the points of her crown.',
    upright: (star) => {
      const p = along(star('Alpha Cassiopeiae'), star('Ruchbah'), between(star('Caph'), star('Gamma Cassiopeiae'), 0.5));
      return [p(3.4, -6.4), p(3.4, 0)];
    },
    draw: (sketch, star) => {
      const p = along(star('Alpha Cassiopeiae'), star('Ruchbah'), between(star('Caph'), star('Gamma Cassiopeiae'), 0.5));
      // Her crown is the W itself; her face is under it.
      sketch.blob(p(3.4, -6.4), 6.4, 6.6, p(9, -6.4), '#8a5a44');
      sketch.blob(p(3.4, -5.4), 4.6, 5, p(9, -5.4), SKIN);
      sketch.shape([p(-0.8, -2.2), star('Alpha Cassiopeiae'), star('Caph'), star('Alpha Cassiopeiae'), star('Gamma Cassiopeiae'), star('Ruchbah'), star('Segin'), star('Ruchbah'), p(7.6, -2.2)], '#ffd76a');
      sketch.eye(p(1.6, -5), 0.5);
      sketch.eye(p(5.2, -5), 0.5);
      sketch.smile(p(3.4, -7), p(5.2, -7), 0.32, [p(0, -1)[0] - p(0, 0)[0], p(0, -1)[1] - p(0, 0)[1]]);
    },
  },
  {
    id: 'perseus',
    name: 'Perseus',
    fact: 'A brave hero in shoes with wings. His star Algol goes dim about every three days.',
    upright: (star) => [star('Epsilon Persei'), star('Gamma Persei')],
    draw: (sketch, star) => {
      const [head, shoulder, hip, knee, shin, foot] = ['Gamma Persei', 'Mirfak', 'Delta Persei', 'Epsilon Persei', 'Xi Persei', 'Zeta Persei'].map(star) as [Spot, Spot, Spot, Spot, Spot, Spot];
      const p = along(shoulder, hip, knee);
      sketch.limb([star('Eta Persei'), between(star('Eta Persei'), head, -2.2)], 0.8, '#dfe7f5');
      sketch.limb([shoulder, star('Eta Persei')], 1.5, SKIN);
      sketch.limb([hip, p(8, -4), p(14, -6)], 2, SKIN);
      sketch.limb([hip, knee, shin, foot], 2, SKIN);
      sketch.limb([p(-0.6, 0), p(4.6, 0.4)], 4.4, '#d9705f');
      for (const heel of [foot, p(14, -6)]) {
        sketch.blob([heel[0] + 1.6, heel[1] + 1.3], 1.7, 0.8, [heel[0] + 4, heel[1] + 3], '#ffffff');
        sketch.blob([heel[0] - 1.6, heel[1] + 1.3], 1.7, 0.8, [heel[0] - 4, heel[1] + 3], '#ffffff');
      }
      sketch.limb([shoulder, star('Kappa Persei'), star('Algol')], 1.5, SKIN);
      sketch.blob(star('Algol'), 2.7, 2.7, head, '#8fb7e8');
      sketch.blob(star('Algol'), 1.4, 1.4, head, '#ffd76a');
      sketch.head(head, 2.2, shoulder, SKIN, '#7a4b36');
    },
  },
  {
    id: 'charioteer',
    name: 'The Charioteer',
    fact: 'He is carrying a baby goat. His bright star is called Capella, which means little goat.',
    upright: (star) => [between(star('Theta Aurigae'), star('Hassaleh'), 0.5), between(star('Capella'), star('Menkalinan'), 0.52)],
    draw: (sketch, star) => {
      const neck = between(star('Capella'), star('Menkalinan'), 0.52);
      const hips = between(star('Theta Aurigae'), star('Hassaleh'), 0.5);
      const top = between(hips, neck, 1.42);
      sketch.limb([hips, star('Elnath')], 2.6, '#5f7fc4');
      sketch.limb([hips, star('Hassaleh')], 2.6, '#5f7fc4');
      sketch.limb([neck, between(neck, hips, 0.9)], 5.4, '#69b8a0');
      sketch.limb([star('Menkalinan'), star('Theta Aurigae')], 1.8, SKIN);
      sketch.limb([star('Capella'), star('Haedus'), between(star('Haedus'), star('Almaaz'), 0.7)], 1.8, SKIN);
      const goat = along(star('Haedus'), star('Almaaz'), star('Hassaleh'));
      for (const u of [-1.2, 1.8]) sketch.limb([goat(u, 0.4), goat(u, 3)], 0.8, '#fbf3e4');
      sketch.blob(goat(0.4, 0), 2.7, 1.6, goat(4, 0), '#fbf3e4');
      sketch.limb([goat(3, -1.9), goat(2.6, -3.7)], 0.5, '#d3bfa0');
      sketch.blob(goat(3.6, -1), 1.5, 1.2, goat(6, 0), '#fbf3e4');
      sketch.eye(goat(3.9, -1.2), 0.24);
      sketch.head(top, 2.5, neck, SKIN, '#5a3c2e');
    },
  },
  {
    id: 'bull',
    name: 'The Bull',
    fact: 'His red eye is Aldebaran, a giant star much bigger than our Sun. Seven little sisters sit on his back.',
    draw: (sketch, star) => {
      const nose = star('Prima Hyadum');
      const brow = between(star('Ain'), star('Aldebaran'), 0.5);
      const HIDE = '#b77f62';
      const p = (u: number, v: number): Spot => [nose[0] + u, nose[1] + v];
      sketch.limb([p(5, 0), star('Lambda Tauri'), star('Omicron Tauri')], 2.6, HIDE);
      sketch.limb([p(3, 0), p(2.6, -6), p(5.6, -9.6)], 2.6, HIDE);
      sketch.limb([p(15, 2), p(16, -6)], 2.6, HIDE);
      sketch.limb([p(17.5, 5), p(20.5, 1), p(20, -3)], 0.8, HIDE);
      // His back comes up to the Seven Sisters.
      sketch.blob(p(9.6, 2.2), 8.8, 6.4, p(20, 2.6), HIDE);
      sketch.limb([star('Ain'), star('Elnath')], 1.2, PALE);
      sketch.limb([star('Aldebaran'), star('Tianguan')], 1.2, PALE);
      sketch.blob(between(nose, brow, 0.75), 4.6, 3.7, brow, '#c9957a');
      sketch.blob(between(nose, brow, 0.12), 1.7, 2.3, brow, PALE);
      const ear = along(brow, nose, star('Ain'));
      for (const side of [-1, 1]) sketch.blob(ear(0.4, side * 4.2), 0.9, 1.7, ear(3, side * 4.2), HIDE);
      for (const side of [-1, 1]) sketch.eye(ear(3.6, side * 0.8), 0.32);
      sketch.eye(star('Aldebaran'), 0.5);
      sketch.eye(star('Ain'), 0.45);
    },
  },
  {
    id: 'orion',
    name: 'Orion the Hunter',
    fact: 'Three stars in a row are his belt. Find the belt and you have found him.',
    draw: (sketch, star) => {
      const [left, right, saiph, rigel] = [star('Betelgeuse'), star('Bellatrix'), star('Saiph'), star('Rigel')];
      const [a, b] = [star('Alnitak'), star('Mintaka')];
      const hand = star('Mu Orionis');
      sketch.limb([hand, star('Xi Orionis'), between(hand, star('Xi Orionis'), 2.3)], 2.2, '#a87850');
      sketch.limb([left, hand], 2, SKIN);
      sketch.limb([right, star('Pi3 Orionis')], 2, SKIN);
      sketch.limb([a, saiph], 2.9, '#5f7fc4');
      sketch.limb([b, rigel], 2.9, '#5f7fc4');
      sketch.shape([left, right, b, a], '#d9705f', 2.6);
      sketch.limb([between(a, b, -0.35), between(a, b, 1.35)], 1.5, '#ffd76a');
      sketch.limb(['Pi2 Orionis', 'Pi3 Orionis', 'Pi4 Orionis', 'Pi5 Orionis'].map(star), 1.4, '#69b8a0');
      sketch.head([star('Meissa')[0], star('Meissa')[1] + 1.1], 2.6, between(left, right, 0.5), SKIN, '#5a3c2e');
    },
  },
  {
    id: 'greatDog',
    name: 'The Great Dog',
    fact: "Orion's big dog. His star Sirius is the brightest star in the whole night sky.",
    upright: (star) => onItsFeet(along(star('Sirius'), star('Wezen'), star('Mirzam'))),
    draw: (sketch, star) => {
      const [chest, rump] = [star('Sirius'), star('Wezen')];
      const p = along(chest, rump, star('Mirzam'));
      sketch.limb([rump, star('Aludra'), between(rump, star('Aludra'), 1.7)], 1.4, DOG);
      sketch.limb([chest, star('Mirzam')], 1.9, DOG);
      sketch.limb([p(2, 1), p(3, 7)], 1.9, DOG);
      sketch.limb([rump, star('Adhara'), star('Furud')], 1.9, DOG);
      sketch.limb([p(0.6, 0), p(9.6, 0)], 5, DOG);
      const head = p(-3.6, -1.2);
      sketch.limb([p(0, 0), head], 3, DOG);
      sketch.blob(head, 2.7, 2.4, p(-6, 1), DOG);
      sketch.blob(p(-5.4, 0.9), 1.6, 1.2, p(-8, 3), PALE);
      sketch.blob(p(-3.2, -3), 1, 2, p(-0.6, -4.4), '#a87850');
      sketch.eye(p(-4.3, -1.6), 0.4);
      sketch.eye(p(-6.4, 1.6), 0.5);
    },
  },
  {
    id: 'littleDog',
    name: 'The Little Dog',
    fact: 'Only two bright stars make this tiny dog. He runs along behind Orion too.',
    upright: (star) => onItsFeet(along(star('Procyon'), star('Gomeisa'), [star('Procyon')[0], star('Procyon')[1] - 5])),
    draw: (sketch, star) => {
      const p = along(star('Procyon'), star('Gomeisa'), [star('Procyon')[0], star('Procyon')[1] - 5]);
      for (const [top, foot] of [[0, -0.8], [0.9, 0.9], [3, 3], [3.8, 4.6]] as const) sketch.limb([p(top, 0.8), p(foot, 3.6)], 0.9, PALE);
      sketch.limb([p(-0.6, -0.4), p(-2, -2)], 0.7, PALE);
      sketch.limb([p(0, 0), p(3.8, 0)], 2.2, PALE);
      sketch.blob(p(5.2, -1.3), 1.6, 1.4, p(7, -1), PALE);
      sketch.blob(p(6.5, -0.8), 0.8, 0.6, p(8, -0.6), '#ffffff');
      sketch.blob(p(4.5, -2.3), 0.6, 1.1, p(3.6, -1), '#a87850');
      sketch.eye(p(5.6, -1.6), 0.2);
      sketch.eye(p(7.1, -0.9), 0.26);
    },
  },
  {
    id: 'twins',
    name: 'The Twins',
    fact: "Castor and Pollux are the twins' heads. They stand side by side, holding hands.",
    upright: (star) => [between(star('Mebsuta'), star('Wasat'), 0.5), between(star('Castor'), star('Pollux'), 0.5)],
    draw: (sketch, star) => {
      const castor = star('Tau Geminorum');
      const pollux = star('Upsilon Geminorum');
      const twin = (head: Spot, chest: Spot, hip: Spot, feet: readonly Spot[], shirt: string, hair: string): void => {
        for (const foot of feet) sketch.limb([hip, foot], 1.7, '#5f7fc4');
        sketch.limb([chest, hip], 3.4, shirt);
        sketch.head(head, 2.1, chest, SKIN, hair);
      };
      sketch.limb([castor, between(castor, pollux, 0.5), pollux], 1.3, SKIN);
      sketch.limb([castor, star('Theta Geminorum')], 1.3, SKIN);
      sketch.limb([pollux, star('Kappa Geminorum')], 1.3, SKIN);
      twin(star('Castor'), castor, star('Mebsuta'), [star('Propus'), star('Tejat')], '#69b8a0', '#7a4b36');
      twin(star('Pollux'), pollux, star('Wasat'), [star('Alhena'), star('Lambda Geminorum')], '#d9705f', '#7a4b36');
    },
  },
];
