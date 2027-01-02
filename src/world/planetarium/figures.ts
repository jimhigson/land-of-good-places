import type { FIGURES } from '../stars/starData';
import { Sketch, along, between, type Spot } from './sketch';

/**
 * **The constellations of the show**: what each is called, one true thing about
 * it, and a friendly picture drawn round its own stars. Which stars and which
 * lines are the star list's (`stars/starData.ts`).
 *
 * In the order she is shown them, a walk across the sky from north to south.
 * Any too low there and then are left out ({@link StarShow}).
 */
export interface Figure {
  /** Its stars and lines in the star list. Another people's figure may be the same ones (`traditions.ts`). */
  readonly id: keyof typeof FIGURES;
  readonly name: string;
  readonly fact: string;
  /** The picture, in degrees about the middle of the stars: x to the right, y towards the Pole Star. */
  readonly draw: (sketch: Sketch, star: (name: string) => Spot) => void;
  /** Two places in the picture, the second straight above the first when it is the right way up. Left out: towards the Pole Star. */
  readonly upright?: (star: (name: string) => Spot) => readonly [Spot, Spot];
}

export const BEAR = '#c99a78';
export const PALE = '#f1d3b3';
export const SKIN = '#f3c9a5';
export const DOG = '#e8c07d';
const ART_BEAK = '#f0a04b';
export const LINE_CREAM = '#fbf3e4';

/** Upright, for an animal drawn with its feet towards `v`. */
const onItsFeet = (at: (u: number, v: number) => Spot): readonly [Spot, Spot] => [at(0, 1), at(0, 0)];

/** Four legs, a round body, a head with ears and a nose: a bear walking along `u`, `v` its feet. */
export function bear(sketch: Sketch, at: (u: number, v: number) => Spot, size: number, tail: readonly Spot[], fur = BEAR, muzzle = PALE): void {
  const p = (u: number, v: number): Spot => at(u * size, v * size);
  sketch.limb(tail, 2.1 * size, fur);
  for (const [top, foot] of [[1, -1], [3.6, 3.4], [10, 11], [12.6, 14.6]] as const) sketch.limb([p(top, 5), p(foot, 12.4)], 3.3 * size, fur);
  sketch.blob(p(6.4, 2.8), 8.8 * size, 5 * size, p(20, 2.8), fur);
  sketch.blob(p(14.6, -3.3), 1.5 * size, 1.5 * size, p(15, -4), fur);
  sketch.blob(p(18, -3.6), 1.5 * size, 1.5 * size, p(19, -4), fur);
  sketch.blob(p(16.6, 0), 4 * size, 3.7 * size, p(20, 0), fur);
  sketch.blob(p(19.6, 1.2), 2.2 * size, 1.6 * size, p(22, 1.6), muzzle);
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
  {
    id: 'lion',
    name: 'The Lion',
    fact: 'Look for a backwards question mark. That is his mane, and Regulus is his heart.',
    upright: (star) => onItsFeet(along(star('Regulus'), star('Chertan'), [star('Regulus')[0], star('Regulus')[1] - 9])),
    draw: (sketch, star) => {
      const [heart, hip, rump] = [star('Regulus'), star('Chertan'), star('Zosma')];
      const p = along(heart, hip, [heart[0], heart[1] - 9]);
      const face = between(star('Rasalas'), star('Al Jabhah'), 0.42);
      sketch.limb([hip, star('Denebola'), between(hip, star('Denebola'), 1.3)], 1.1, DOG);
      sketch.blob(between(hip, star('Denebola'), 1.42), 1.7, 1.2, between(hip, star('Denebola'), 3), '#a86a3c');
      for (const [top, foot] of [[0.5, -0.8], [3, 3], [13, 12.4], [16, 16.6]] as const) sketch.limb([p(top, -1), p(foot, 7)], 2.4, DOG);
      sketch.limb([between(heart, star('Algieba'), 0.4), between(hip, rump, 0.4)], 6.4, DOG);
      sketch.blob(face, 5.8, 5.6, heart, '#a86a3c');
      sketch.blob(face, 3.7, 3.6, heart, DOG);
      const q = along(face, [face[0] + 5, face[1]], [face[0], face[1] - 5]);
      sketch.blob(q(0, 1.4), 1.7, 1.2, q(4, 1.4), PALE);
      sketch.eye(q(-1.3, -0.5), 0.45);
      sketch.eye(q(1.3, -0.5), 0.45);
      sketch.eye(q(0, 0.8), 0.5);
    },
  },
  {
    id: 'swan',
    name: 'The Swan',
    fact: 'She is flying along the Milky Way with her wings spread wide. Deneb is her tail.',
    upright: (star) => [star('Albireo'), star('Deneb')],
    draw: (sketch, star) => {
      const [tail, middle, beak] = [star('Deneb'), star('Sadr'), star('Albireo')];
      const WHITE = '#fbf8f2';
      for (const [near, far] of [['Delta Cygni', 'Kappa Cygni'], ['Aljanah', 'Zeta Cygni']] as const) {
        const [elbow, tip] = [star(near), star(far)];
        const back = between(middle, tail, 0.75);
        sketch.shape([between(middle, beak, 0.2), elbow, tip, between(tip, back, 0.45), back], WHITE, 1.4);
      }
      sketch.shape([middle, between(tail, star('Aljanah'), 0.16), between(middle, tail, 1.25), between(tail, star('Delta Cygni'), 0.16)], WHITE, 1.2);
      sketch.blob(middle, 4.4, 2.6, tail, WHITE);
      sketch.limb([middle, between(middle, beak, 0.9)], 1.5, WHITE);
      sketch.blob(beak, 1.7, 0.7, between(middle, beak, 2), ART_BEAK);
      sketch.blob(between(middle, beak, 0.88), 1.5, 1.25, beak, WHITE);
      const p = along(between(middle, beak, 0.9), between(middle, beak, 2), star('Aljanah'));
      for (const side of [-0.6, 0.6]) sketch.eye(p(0, side), 0.26);
    },
  },
  {
    id: 'wingedHorse',
    name: 'The Flying Horse',
    fact: 'His name is Pegasus. Four stars make the big square of his body and wing.',
    upright: (star) => onItsFeet(along(star('Markab'), star('Algenib'), star('Scheat'))),
    draw: (sketch, star) => {
      const HORSE = '#f3ece2';
      const p = along(star('Markab'), star('Algenib'), star('Scheat'));
      const [neck, crown, nose] = [star('Homam'), star('Biham'), star('Enif')];
      sketch.limb([p(16, 6), p(20, 6), p(21.5, 11)], 1.8, '#c9b6d8');
      for (const [top, foot] of [[1, -4], [4, 1.5], [13, 12], [16, 17]] as const) sketch.limb([p(top, 9), p((top + foot) / 2, 14), p(foot, 17.5)], 1.9, HORSE);
      sketch.blob(p(8.6, 7.4), 9, 4.6, p(20, 7.4), HORSE);
      sketch.limb([p(2, 5), star('Markab'), neck], 4.2, HORSE);
      sketch.limb([neck, crown], 3.2, HORSE);
      sketch.limb([p(1.6, 0), between(neck, p(-4, -6), 0.35), between(crown, p(-6, -8), 0.16)], 1.6, '#c9b6d8');
      sketch.limb([crown, nose], 2.8, HORSE);
      sketch.blob(nose, 1.8, 1.6, crown, PALE);
      sketch.eye(between(crown, nose, 0.25), 0.45);
      sketch.shape([p(4, 6), p(5, -1), star('Algenib'), p(17.4, 3), p(13, 7.4)], '#8fb7e8', 1.6);
    },
  },
  {
    id: 'crane',
    name: 'The Crane',
    fact: 'A bird with a very long neck and thin legs. A real crane is as tall as you are.',
    draw: (sketch, star) => {
      const GREY = '#b9c6d8';
      const [head, neck, body, foot] = [star('Gamma Gruis'), star('Alpha Gruis'), star('Beta Gruis'), star('Epsilon Gruis')];
      sketch.limb([body, foot, between(body, foot, 1.9)], 0.7, '#7a4b36');
      sketch.limb([between(body, neck, 0.25), between(neck, foot, 0.7), between(neck, foot, 1.05)], 0.7, '#7a4b36');
      sketch.shape([between(body, neck, 0.3), star('Iota Gruis'), between(star('Iota Gruis'), foot, 0.5)], '#7f8fa8', 1);
      sketch.limb([head, between(head, neck, 0.6), neck, between(neck, body, 0.3)], 1.2, GREY);
      sketch.blob(between(neck, body, 0.62), 3.7, 2.3, body, GREY);
      const beak: Spot = [head[0] + 3.4, head[1] + 0.2];
      sketch.blob(between(head, beak, 0.7), 1.6, 0.4, beak, ART_BEAK);
      sketch.blob(head, 1.3, 1.1, beak, GREY);
      sketch.blob([head[0] - 0.2, head[1] + 0.8], 0.8, 0.4, [head[0] + 2, head[1] + 0.8], '#d9705f');
      sketch.eye([head[0] + 0.4, head[1] + 0.1], 0.24);
    },
  },
  {
    id: 'southernCross',
    name: 'The Southern Cross',
    fact: 'Four bright stars, like a kite. In the south of the world, people use it to find their way.',
    draw: (sketch, star) => {
      const [top, foot, left, right] = [star('Gacrux'), star('Acrux'), star('Mimosa'), star('Imai')];
      const past = (at: Spot): Spot => between(between(top, foot, 0.4), at, 1.22);
      const p = along(foot, between(top, foot, 2), left);
      const string = [past(foot), p(3, 0.9), p(4.4, -0.7), p(6, 0.6)];
      sketch.limb(string, 0.22, LINE_CREAM);
      for (const [i, colour] of ['#69b8a0', '#ffd76a', '#5f7fc4'].entries()) {
        const at = string[i + 1] as Spot;
        for (const side of [-1, 1]) sketch.blob([at[0] + side * 0.5, at[1]], 0.55, 0.34, [at[0] + side * 2, at[1] + 0.6], colour);
      }
      sketch.shape([past(top), past(left), past(foot), past(right)], '#d9705f', 0.4);
      const middle = between(top, foot, 0.42);
      sketch.eye([middle[0] - 0.62, middle[1]], 0.17);
      sketch.eye([middle[0] + 0.62, middle[1]], 0.17);
      sketch.smile([middle[0], middle[1] - 0.6], [middle[0] + 0.55, middle[1] - 0.6], 0.5);
    },
  },
  {
    id: 'centaur',
    name: 'The Centaur',
    fact: 'Half man and half horse. The bright star in his front foot is the nearest one to our Sun.',
    draw: (sketch, star) => {
      const HORSE = '#a87850';
      const [chest, back, rump] = [star('Zeta Centauri'), star('Muhlifain'), star('Delta Centauri')];
      const neck = between(star('Nu Centauri'), between(star('Menkent'), star('Iota Centauri'), 0.5), 0.35);
      sketch.limb([rump, [rump[0] + 3.4, rump[1] + 0.6], [rump[0] + 5.2, rump[1] - 3.6]], 1.8, '#6e4a34');
      sketch.limb([star('Epsilon Centauri'), star('Hadar')], 2, HORSE);
      sketch.limb([chest, star('Rigil Kentaurus')], 2, HORSE);
      sketch.limb([back, [back[0] - 1.6, back[1] - 9]], 2, HORSE);
      sketch.limb([rump, [rump[0] - 0.6, rump[1] - 8]], 2, HORSE);
      sketch.limb([between(chest, star('Epsilon Centauri'), 0.3), back, rump], 6, HORSE);
      sketch.limb([neck, star('Menkent')], 1.6, SKIN);
      sketch.limb([neck, star('Iota Centauri')], 1.6, SKIN);
      sketch.limb([chest, star('Eta Centauri')], 1.2, '#69b8a0');
      sketch.limb([neck, chest], 4, '#69b8a0');
      sketch.head(between(chest, neck, 1.62), 2.5, neck, SKIN, '#5a3c2e');
    },
  },
  {
    id: 'scorpion',
    name: 'The Scorpion',
    fact: 'It has a long curly tail with a sting at the end. Antares is its red heart.',
    draw: (sketch, star) => {
      const SHELL = '#d9705f';
      const chain = ['Alniyat', 'Antares', 'Paikauhale', 'Larawag', 'Xamidimura', 'Grafias', 'Eta Scorpii', 'Sargas', 'Girtab', 'Mula', 'Shaula'].map(star) as Spot[];
      const head = star('Dschubba');
      for (const [claw, other] of [['Acrab', 'Fang'], ['Fang', 'Acrab']] as const) {
        const hand = between(star(other), star(claw), 1.35);
        const tip = between(head, hand, 1.55);
        sketch.limb([between(head, chain[0] as Spot, 0.4), hand], 0.9, SHELL);
        for (const k of [-0.9, 0.9]) sketch.blob([hand[0] + (tip[0] - hand[0]) * 0.8 + k * 0.5, hand[1] + (tip[1] - hand[1]) * 0.5 + k * 0.7], 1.5, 0.75, tip, SHELL);
      }
      const body = along(chain[0] as Spot, chain[2] as Spot, star('Fang'));
      for (const u of [1, 3, 5]) for (const side of [-1, 1]) sketch.limb([body(u, 0), body(u - 0.4, side * 3), body(u + 1, side * 4.4)], 0.6, SHELL);
      sketch.limb(chain.slice(3), 1.7, SHELL);
      sketch.limb(chain.slice(0, 4), 3.4, SHELL);
      sketch.blob(between(head, chain[0] as Spot, 0.35), 2.3, 2.1, chain[0] as Spot, SHELL);
      sketch.blob(star('Lesath'), 0.9, 0.55, between(star('Shaula'), star('Lesath'), 3), '#7a4b36');
      sketch.eye(between(head, star('Acrab'), 0.32), 0.36);
      sketch.eye(between(head, star('Fang'), 0.32), 0.36);
    },
  },
  {
    id: 'ship',
    name: 'The Great Ship',
    fact: 'Canopus shines at one end of it. Only one star in the whole night sky is brighter.',
    upright: (star) => [between(star('Avior'), star('Aspidiske'), 0.6), between(star('Regor'), star('Suhail'), 0.55)],
    draw: (sketch, star) => {
      const [stern, a, b, prow, keel] = [star('Canopus'), star('Avior'), star('Aspidiske'), star('Theta Carinae'), star('Miaplacidus')];
      const deck = between(a, b, 0.6);
      const top = between(deck, between(star('Regor'), star('Suhail'), 0.55), 1.25);
      sketch.limb([deck, top], 0.9, '#7a4b36');
      sketch.shape([top, between(top, star('Suhail'), 1.7), between(top, star('Regor'), 1.7)], '#d9705f', 0.4);
      sketch.shape([star('Regor'), star('Suhail'), star('Kappa Velorum'), star('Alsephina')], '#fbf3e4', 1.6);
      sketch.shape([stern, a, b, prow, keel], '#a87850', 2.4);
      sketch.limb([stern, a, b, prow], 1.3, '#ffd76a');
      for (const k of [0.3, 0.55, 0.8]) sketch.eye(between(between(stern, keel, 0.62), between(prow, keel, 0.45), k), 0.75);
    },
  },
];
