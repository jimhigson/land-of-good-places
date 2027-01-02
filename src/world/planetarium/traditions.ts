import { BEAR, DOG, LINE_CREAM, PALE, SKIN, bear, type Figure } from './figures';
import { Sketch, along, between, type Spot } from './sketch';
import type { SkyPlace } from './skyPlaces';

/**
 * **Whose stars they are**: the constellations of the people of a place, in
 * their own names, shown first when the sky is seen from there. Who, why and
 * from which sources, and what was left out on purpose: docs/design/SKY-PEOPLES.md.
 * Nothing goes in here that is not written up there.
 */
export interface Tradition {
  /** After "from": `the Maasai people of Kenya`. Their own country, and never said to be hers. */
  readonly people: string;
  /** Where the sky is theirs, whole degrees, edges included: south, north, west, east. */
  readonly home: readonly (readonly [number, number, number, number])[];
  readonly figures: readonly PeopleFigure[];
}

export interface PeopleFigure extends Figure {
  /** The name in English. Left out: it is only a name, or nobody is sure. */
  readonly means?: string;
}

const BROWN = '#a8714f';
const DEEP = '#7d4f38';
const HAIR = '#33241f';
const WHITE = '#fbf8f2';
const GOLD = '#ffd76a';
const RED = '#d9705f';
const BLUE = '#5f7fc4';
const GREEN = '#69b8a0';
const SKY = '#8fb7e8';
const LILAC = '#c9b6d8';
const ORANGE = '#f0a04b';
const SIX = ['Taygeta', 'Maia', 'Electra', 'Merope', 'Alcyone', 'Atlas'] as const;
const SIX_COLOURS = [GOLD, SKY, ORANGE, GREEN, WHITE, LILAC];

/** A round little star with a face; the real one shines at its top. */
function starFace(sketch: Sketch, star: Spot, size: number, colour: string): void {
  const at: Spot = [star[0], star[1] - size * 0.75];
  for (let i = 0; i < 5; i += 1) {
    const turn = Math.PI / 2 + (i * Math.PI * 2) / 5;
    sketch.limb([at, [at[0] + Math.cos(turn) * size * 1.15, at[1] + Math.sin(turn) * size * 1.15]], size * 0.75, colour);
  }
  sketch.blob(at, size * 0.85, size * 0.85, [at[0] + 1, at[1]], colour);
  for (const side of [-1, 1]) sketch.eye([at[0] + side * size * 0.32, at[1] + size * 0.12], size * 0.12);
  sketch.smile([at[0], at[1] - size * 0.22], [at[0] + size * 0.26, at[1] - size * 0.22], 0.45);
}

/** An animal on four legs, side on, its middle at `at`, looking left (-1) or right (1). Gives where its head is. */
function beast(sketch: Sketch, at: Spot, size: number, facing: 1 | -1, hide: string, face: string): (u: number, v: number) => Spot {
  const p = (u: number, v: number): Spot => [at[0] + u * size * facing, at[1] + v * size];
  for (const u of [-0.75, -0.45, 0.4, 0.7]) sketch.limb([p(u, -0.2), p(u * 1.08, -1.15)], 0.24 * size, hide);
  sketch.blob(at, size, 0.52 * size, p(2, 0), hide);
  sketch.limb([p(0.7, 0.2), p(1.15, 0.62)], 0.42 * size, hide);
  const head = (u: number, v: number): Spot => p(1.25 + u, 0.75 + v);
  sketch.blob(head(0, 0), 0.4 * size, 0.32 * size, head(1, -0.3), hide);
  sketch.blob(head(0.3, -0.12), 0.22 * size, 0.18 * size, head(1, -0.3), face);
  sketch.eye(head(0.02, 0.08), 0.06 * size);
  return head;
}

/** The Pole Star's side up, or the other way, for a people who see it so. */
const DOWN: NonNullable<Figure['upright']> = () => [[0, 0], [0, -1]];

/** From between the two ends of Cassiopeia's W, towards one of them and down to its foot. */
const anchor = (star: (name: string) => Spot): ((u: number, v: number) => Spot) => along(between(star('Caph'), star('Segin'), 0.5), star('Segin'), star('Ruchbah'));

const WALES: Tradition = {
  people: 'the people of Wales',
  home: [[50, 59, -5, 1]],
  figures: [
    {
      id: 'cassiopeia',
      name: 'Llys Dôn',
      means: 'The Court of Dôn',
      fact: 'In old Welsh stories, Dôn is the mother of a family of magicians. This is her castle.',
      upright: (star) => {
        const p = along(star('Alpha Cassiopeiae'), star('Ruchbah'), between(star('Caph'), star('Gamma Cassiopeiae'), 0.5));
        return [p(3.4, -6.4), p(3.4, 0)];
      },
      draw: (sketch, star) => {
        const p = along(star('Alpha Cassiopeiae'), star('Ruchbah'), between(star('Caph'), star('Gamma Cassiopeiae'), 0.5));
        const [west, dip, middle, drop, east] = ['Caph', 'Alpha Cassiopeiae', 'Gamma Cassiopeiae', 'Ruchbah', 'Segin'].map(star) as [Spot, Spot, Spot, Spot, Spot];
        const up: Spot = [p(0, 1)[0] - p(0, 0)[0], p(0, 1)[1] - p(0, 0)[1]];
        // The W is the tops of its walls, with a tower at each point.
        sketch.shape([p(-2.6, -6), west, dip, middle, drop, east, p(9.4, -6)], LILAC, 1.2);
        for (const top of [west, middle, east]) {
          const roof = along(top, [top[0] + up[0], top[1] + up[1]], [top[0] - up[1], top[1] + up[0]]);
          sketch.shape([roof(2.6, 0), roof(-0.3, -1.9), roof(-0.3, 1.9)], RED, 0.4);
        }
        sketch.blob(p(3.4, -5), 1.8, 1.4, p(3.4, 0), DEEP);
        for (const u of [-0.6, 7.4]) sketch.blob(p(u, -3.4), 0.9, 0.6, p(u, 0), GOLD);
      },
    },
    {
      id: 'pleiades',
      name: 'Twr Tewdws',
      fact: 'Lots of little stars, huddled close together. Twr is a Welsh word for a crowd.',
      draw: (sketch, star) => {
        const others: readonly Spot[] = [[-0.62, 0.3], [0.62, 0.34], [0.14, 0.5], [0.3, -0.42], [-0.66, -0.3], [-0.2, -0.5], [0.72, -0.14]];
        others.forEach((at, i) => starFace(sketch, at, 0.11, SIX_COLOURS[(i + 2) % 6] as string));
        SIX.forEach((name, i) => starFace(sketch, star(name), 0.13, SIX_COLOURS[i] as string));
      },
    },
  ],
};

const EGYPT: Tradition = {
  people: 'the people of ancient Egypt',
  home: [[22, 31, 25, 34]],
  figures: [
    {
      id: 'plough',
      name: 'Meskhetiu',
      means: "The Bull's Leg",
      fact: 'Egyptian painters drew these seven stars as the front leg of a bull.',
      upright: (star) => [star('Alkaid'), between(star('Dubhe'), star('Merak'), 0.5)],
      draw: (sketch, star) => {
        const [knee, shin, hoof] = [star('Alioth'), star('Mizar'), star('Alkaid')];
        sketch.shape([star('Dubhe'), star('Merak'), star('Phecda'), star('Megrez')], BROWN, 4.4);
        sketch.limb([between(star('Megrez'), star('Phecda'), 0.3), knee], 5, BROWN);
        sketch.limb([knee, shin], 3.6, BROWN);
        sketch.limb([shin, hoof], 2.8, BROWN);
        sketch.limb([between(shin, hoof, 0.82), between(shin, hoof, 1.16)], 3.6, HAIR);
        sketch.blob(between(star('Dubhe'), star('Phecda'), 0.5), 3.6, 2.4, star('Dubhe'), PALE);
      },
    },
    {
      id: 'drum',
      name: 'Sah',
      fact: 'A god who strides across the sky. He walks in front of Sopdet, his wife.',
      draw: (sketch, star) => {
        const [left, right, saiph, rigel] = [star('Betelgeuse'), star('Bellatrix'), star('Saiph'), star('Rigel')];
        const [a, b] = [star('Alnitak'), star('Mintaka')];
        const neck = between(left, right, 0.5);
        const head: Spot = [neck[0], neck[1] + 3.4];
        const hand: Spot = [right[0] + 5.4, right[1] - 4];
        sketch.limb([[hand[0], hand[1] + 6.5], [hand[0], rigel[1] - 0.6]], 0.7, GOLD);
        sketch.limb([right, hand], 1.8, BROWN);
        sketch.limb([left, [left[0] - 3, left[1] - 5], [left[0] - 1.4, left[1] - 8.6]], 1.8, BROWN);
        sketch.limb([a, saiph], 2.3, BROWN);
        sketch.limb([b, rigel], 2.3, BROWN);
        sketch.shape([left, right, b, a], BROWN, 2.2);
        sketch.shape([a, b, between(b, rigel, 0.5), between(a, saiph, 0.5)], WHITE, 1.4);
        sketch.limb([between(a, b, -0.3), between(a, b, 1.3)], 1.3, GOLD);
        sketch.limb([[left[0] + 1, left[1] + 0.2], [right[0] - 1, right[1] + 0.2]], 1.5, SKY);
        // His tall white crown.
        sketch.blob([head[0], head[1] + 3], 3.4, 1.9, [head[0], head[1] + 9], WHITE);
        sketch.blob([head[0], head[1] + 6.4], 0.9, 0.9, [head[0], head[1] + 9], WHITE);
        sketch.head(head, 2.3, neck, BROWN, WHITE);
      },
    },
    {
      id: 'sirius',
      name: 'Sopdet',
      fact: 'A goddess with a star on her head. When her star came back each summer, the river Nile soon flooded.',
      draw: (sketch, star) => {
        const top = star('Sirius');
        const p = (u: number, v: number): Spot => [top[0] + u, top[1] + v];
        sketch.shape([p(-1.3, -6), p(1.3, -6), p(2, -13.4), p(-2, -13.4)], WHITE, 1);
        sketch.limb([p(-1.5, -6), p(-3.2, -8.6), p(-2.4, -11)], 0.9, BROWN);
        sketch.limb([p(1.5, -6), p(3.4, -7.6), p(3.8, -5)], 0.9, BROWN);
        sketch.limb([p(-1.1, -5.6), p(1.1, -5.6)], 1.2, SKY);
        sketch.limb([p(-1.5, -8.6), p(1.5, -8.6)], 0.6, GOLD);
        for (const side of [-1, 1]) sketch.limb([p(side * 1.5, -3.2), p(side * 1.6, -5.6)], 1, HAIR);
        sketch.head(p(0, -3.2), 1.8, p(0, -6), BROWN, HAIR);
        for (let i = 0; i < 5; i += 1) {
          const turn = Math.PI / 2 + (i * Math.PI * 2) / 5;
          sketch.limb([top, p(Math.cos(turn) * 1.5, Math.sin(turn) * 1.5)], 0.6, GOLD);
        }
      },
    },
  ],
};

const INDIA: Tradition = {
  people: 'the old star books of India',
  home: [[9, 31, 73, 88]],
  figures: [
    {
      id: 'plough',
      name: 'Saptarishi',
      means: 'The Seven Sages',
      fact: 'Seven wise old men, one for each star. Arundhati, the wife of one of them, is a tiny star beside him.',
      draw: (sketch, star) => {
        const ROBES = [ORANGE, WHITE, GOLD, RED, ORANGE, WHITE, GOLD];
        const wife: Spot = [star('Mizar')[0] + 2.2, star('Mizar')[1] + 0.9];
        ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid'].map(star).forEach((at, i) => {
          const below = (v: number): Spot => [at[0], at[1] + v];
          sketch.blob(below(-4), 1.5, 1.3, below(-9), ROBES[i] as string);
          sketch.head(below(-1.6), 1.5, below(-5), BROWN, WHITE);
          sketch.blob(below(-3.1), 1, 0.62, below(-5), WHITE);
        });
        sketch.head(wife, 0.8, [wife[0], wife[1] - 5], BROWN, HAIR);
      },
    },
    {
      id: 'pleiades',
      name: 'Krittika',
      means: 'The Cutters',
      fact: 'In Hindu stories they are six mothers. Together they looked after a baby god called Kartikeya.',
      draw: (sketch, star) => {
        SIX.forEach((name, i) => {
          const at: Spot = [star(name)[0], star(name)[1] - 0.1];
          const below: Spot = [at[0], at[1] - 1];
          sketch.blob([at[0], at[1] - 0.17], 0.1, 0.13, below, SIX_COLOURS[i] as string);
          sketch.head(at, 0.12, below, BROWN, i % 2 ? RED : ORANGE);
        });
        const baby: Spot = [between(star('Merope'), star('Maia'), 0.45)[0], between(star('Merope'), star('Maia'), 0.45)[1]];
        sketch.head(baby, 0.085, [baby[0], baby[1] - 1], BROWN, HAIR);
      },
    },
    {
      id: 'deerHead',
      name: 'Mrigashira',
      means: "The Deer's Head",
      fact: "Three little stars, close together, make a deer's head. They are just above Orion's shoulders.",
      upright: (star) => {
        const p = along(between(star('Phi1 Orionis'), star('Phi2 Orionis'), 0.5), star('Phi1 Orionis'), star('Meissa'));
        return [p(0, 0), p(0, 1)];
      },
      draw: (sketch, star) => {
        const [one, two, top] = [star('Phi1 Orionis'), star('Phi2 Orionis'), star('Meissa')];
        const p = along(between(one, two, 0.5), one, top);
        for (const side of [-1, 1]) {
          sketch.limb([p(side * 0.16, 0.5), p(side * 0.4, 0.95), p(side * 0.34, 1.4)], 0.09, PALE);
          sketch.limb([p(side * 0.38, 0.9), p(side * 0.68, 1.2)], 0.08, PALE);
          sketch.blob(p(side * 0.56, 0.3), 0.27, 0.13, p(side * 2, 0.8), BEAR);
        }
        sketch.blob(p(0, 0.08), 0.56, 0.44, p(0, 2), BEAR);
        sketch.blob(p(0, -0.42), 0.34, 0.25, p(0, -2), BEAR);
        sketch.blob(p(0, -0.52), 0.18, 0.2, p(0, -2), PALE);
        for (const side of [-1, 1]) sketch.eye(p(side * 0.26, 0), 0.065);
        sketch.eye(p(0, -0.5), 0.07);
      },
    },
  ],
};

const JAPAN: Tradition = {
  people: 'the people of Japan',
  home: [[30, 41, 130, 142]],
  figures: [
    {
      id: 'drum',
      name: 'Tsuzumi-boshi',
      means: 'The Drum Star',
      fact: 'A tsuzumi is a little drum with a thin waist. You tap it with your fingers.',
      draw: (sketch, star) => {
        const [left, right, saiph, rigel] = [star('Betelgeuse'), star('Bellatrix'), star('Saiph'), star('Rigel')];
        const [a, b] = [star('Alnitak'), star('Mintaka')];
        sketch.shape([left, right, b, a], RED, 1);
        sketch.shape([a, b, rigel, saiph], RED, 1);
        for (const k of [0.04, 0.5, 0.96]) {
          sketch.limb([between(left, right, k), between(a, b, k)], 0.45, ORANGE);
          sketch.limb([between(a, b, k), between(saiph, rigel, k)], 0.45, ORANGE);
        }
        sketch.limb([between(a, b, -0.15), between(a, b, 1.15)], 1.3, GOLD);
        for (const [from, to] of [[left, right], [saiph, rigel]] as const) {
          const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
          sketch.blob(between(from, to, 0.5), length * 0.66, 1.9, to, HAIR);
          sketch.blob(between(from, to, 0.5), length * 0.58, 1.4, to, LINE_CREAM);
        }
      },
    },
    {
      id: 'cassiopeia',
      name: 'Ikari-boshi',
      means: 'The Anchor Star',
      fact: 'Fishermen saw an anchor here. An anchor holds a boat still, so it cannot float away.',
      upright: (star) => {
        const p = anchor(star);
        return [p(0, 1), p(0, 0)];
      },
      draw: (sketch, star) => {
        const [west, dip, drop, east] = ['Caph', 'Alpha Cassiopeiae', 'Ruchbah', 'Segin'].map(star) as [Spot, Spot, Spot, Spot];
        const p = anchor(star);
        const [foot, ring] = [p(0, 7), p(0, -5)];
        const IRON = '#8c9ab5';
        sketch.limb([foot, ring], 1.5, IRON);
        sketch.limb([west, dip, foot, drop, east], 1.5, IRON);
        for (const [tip, from] of [[west, dip], [east, drop]] as const) {
          const q = along(tip, between(from, tip, 2), foot);
          sketch.shape([q(1.5, 0), q(-1, -1.5), q(-1, 1.5)], IRON, 0.5);
        }
        sketch.limb([p(-2.8, -2.6), p(2.8, -2.6)], 1.1, DEEP);
        sketch.blob(ring, 1.5, 1.5, foot, ORANGE);
        sketch.eye(ring, 0.7);
      },
    },
    {
      id: 'pleiades',
      name: 'Subaru',
      means: 'Gathered Together',
      fact: 'A little bunch of stars, sitting close together. A giant telescope is named after them.',
      draw: (sketch, star) => {
        const all = SIX.map(star) as Spot[];
        const middle: Spot = [(Math.min(...all.map(([x]) => x)) + Math.max(...all.map(([x]) => x))) / 2, (Math.min(...all.map(([, y]) => y)) + Math.max(...all.map(([, y]) => y))) / 2 - 0.1];
        sketch.blob(middle, 0.78, 0.58, [middle[0] + 1, middle[1]], BLUE);
        for (const at of all) starFace(sketch, at, 0.14, GOLD);
      },
    },
  ],
};

const MAASAI: Tradition = {
  people: 'the Maasai people of Kenya',
  home: [[-5, 0, 35, 38]],
  figures: [
    {
      id: 'pleiades',
      name: 'Inkokua',
      fact: 'Six stars, walking along behind each other like cows. They help Maasai people know when the rains will come.',
      draw: (sketch, star) => {
        const HIDES = [BROWN, WHITE, DEEP, WHITE, BROWN, PALE];
        SIX.forEach((name, i) => {
          const hide = HIDES[i] as string;
          const head = beast(sketch, star(name), 0.14, 1, hide, PALE);
          for (const side of [-1, 1]) sketch.limb([head(-0.1, 0.2), head(-0.1 + side * 0.35, 0.45), head(-0.1 + side * 0.3, 0.75)], 0.02, LINE_CREAM);
        });
      },
    },
  ],
};

const GUARANI: Tradition = {
  people: 'the Guarani people of Brazil',
  home: [[-30, -20, -57, -41]],
  figures: [
    {
      id: 'oldMan',
      name: "Tuya'i",
      means: 'The Old Man',
      fact: 'He has a feather on his head and a stick in his hand. When he comes up as it gets dark, summer is starting.',
      upright: (star) => [star('Saiph'), star('Aldebaran')],
      draw: (sketch, star) => {
        const [groin, knee, foot, stump] = [star('Bellatrix'), star('Alnilam'), star('Saiph'), star('Betelgeuse')];
        const face = between(star('Aldebaran'), star('Secunda Hyadum'), 0.5);
        const p = along(face, groin, stump);
        const body = Math.hypot(groin[0] - face[0], groin[1] - face[1]);
        const hand = p(body * 0.72, 7);
        sketch.limb([between(face, star('Alcyone'), 0.3), star('Alcyone')], 1.7, RED);
        sketch.limb([between(face, star('Alcyone'), 0.55), star('Alcyone')], 0.7, GOLD);
        sketch.limb([p(body * 0.3, 8), p(body * 2.1, 8.6)], 0.8, DEEP);
        sketch.limb([groin, stump], 2.6, BROWN);
        sketch.limb([groin, knee, foot], 2.6, BROWN);
        sketch.limb([p(body * 0.36, 0), hand], 1.8, BROWN);
        sketch.limb([p(body * 0.36, 0), p(body * 0.6, -4.4), p(body * 0.95, -4)], 1.8, BROWN);
        sketch.limb([p(body * 0.34, 0), groin], 5, GREEN);
        sketch.head(face, 3.6, groin, BROWN, WHITE);
      },
    },
  ],
};

const KAMILAROI: Tradition = {
  people: 'the Kamilaroi people of Australia',
  home: [[-34, -28, 147, 152]],
  figures: [
    {
      id: 'pleiades',
      name: 'Miyay Miyay',
      means: 'Many Girls',
      fact: 'Seven sisters. One is shy and hides behind the others, so most people only see six.',
      upright: DOWN,
      draw: (sketch, star) => {
        const shy: Spot = [star('Atlas')[0] + 0.12, star('Atlas')[1] - 0.14];
        sketch.head(shy, 0.1, [shy[0], shy[1] + 1], BROWN, HAIR);
        SIX.forEach((name, i) => {
          const at: Spot = [star(name)[0], star(name)[1] + 0.1];
          sketch.blob([at[0], at[1] + 0.17], 0.1, 0.12, [at[0], at[1] + 1], SIX_COLOURS[i] as string);
          sketch.head(at, 0.12, [at[0], at[1] + 1], BROWN, HAIR);
        });
      },
    },
    {
      id: 'belt',
      name: 'Birray Birray',
      means: 'Many Boys',
      fact: 'Three boys who love the Miyay Miyay girls. At night they dance, and the girls make the music.',
      upright: DOWN,
      draw: (sketch, star) => {
        for (const [i, name] of ['Alnitak', 'Alnilam', 'Mintaka'].entries()) {
          const at = star(name);
          const hand = i === 1 ? -1 : 1;
          const p = (u: number, v: number): Spot => [at[0] + u * hand, at[1] + 0.24 - v];
          sketch.limb([p(-0.1, -0.8), p(-0.36, -1.1), p(-0.2, -1.42)], 0.17, BROWN);
          sketch.limb([p(0.1, -0.8), p(0.3, -1.15), p(0.52, -1.3)], 0.17, BROWN);
          sketch.limb([p(-0.12, -0.42), p(-0.46, -0.2), p(-0.44, 0.14)], 0.14, BROWN);
          sketch.limb([p(0.12, -0.42), p(0.46, -0.5), p(0.5, -0.16)], 0.14, BROWN);
          sketch.limb([p(0, -0.42), p(0, -0.78)], 0.38, [GOLD, GREEN, RED][i] as string);
          sketch.head(p(0, 0), 0.27, p(0, -1), BROWN, HAIR);
        }
      },
    },
  ],
};

const LENAPE: Tradition = {
  people: 'the Lenape people of New York',
  home: [[39, 42, -76, -74]],
  figures: [
    {
      id: 'pleiades',
      name: 'Ansisktayèsàk',
      means: 'The Seven Stars',
      fact: 'A little bunch of stars, close together. How many can you count? Most people see six.',
      draw: (sketch, star) => {
        starFace(sketch, [star('Atlas')[0] - 0.02, star('Atlas')[1] + 0.3], 0.1, SKY);
        for (const name of SIX) starFace(sketch, star(name), 0.13, SKY);
      },
    },
  ],
};

const INUIT: Tradition = {
  people: 'the Inuit of Arctic Canada',
  // Nobody lives at the Pole: they are the nearest.
  home: [[62, 84, -110, -62], [85, 90, -180, 180]],
  figures: [
    {
      id: 'plough',
      name: 'Tukturjuit',
      means: 'The Caribou',
      fact: 'Caribou are wild reindeer. In the long, dark winter, people told the time by these stars.',
      draw: (sketch, star) => {
        ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid'].map(star).forEach((at, i) => {
          const head = beast(sketch, at, 1.75, 1, i % 2 ? BEAR : '#b08a70', PALE);
          for (const side of [-1, 1]) {
            sketch.limb([head(-0.1, 0.2), head(-0.2 + side * 0.3, 0.6), head(-0.1 + side * 0.3, 1)], 0.2, LINE_CREAM);
            sketch.limb([head(-0.2 + side * 0.3, 0.6), head(-0.2 + side * 0.62, 0.8)], 0.18, LINE_CREAM);
          }
        });
      },
    },
    {
      id: 'bearAndDogs',
      name: 'Nanurjuk',
      means: 'Like a Polar Bear',
      fact: 'The big red star is a polar bear. The little stars are dogs, and they have it cornered.',
      draw: (sketch, star) => {
        const at = star('Aldebaran');
        const p = (u: number, v: number): Spot => [at[0] + u, at[1] - v];
        bear(sketch, (u, v) => p(u - 1.15, v - 0.36), 0.13, [p(-0.8, -0.15), p(-1.35, -0.1)], WHITE, SKY);
        for (const [name, facing] of [['Ain', -1], ['Secunda Hyadum', -1], ['Prima Hyadum', -1]] as const) {
          const head = beast(sketch, star(name), 0.5, facing, DOG, PALE);
          for (const side of [-1, 1]) sketch.limb([head(-0.1 + side * 0.14, 0.2), head(-0.1 + side * 0.18, 0.45)], 0.12, DEEP);
        }
      },
    },
    {
      id: 'collarBones',
      name: 'Quturjuuk',
      means: 'The Collar Bones',
      fact: 'Two bright stars for each bone. Can you feel yours, just under your neck?',
      upright: (star) => {
        const p = along(between(star('Capella'), star('Menkalinan'), 0.5), between(star('Castor'), star('Pollux'), 0.5), [star('Capella')[0], star('Capella')[1] + 30]);
        return [p(0, 0), p(0, 1)];
      },
      draw: (sketch, star) => {
        const [one, two] = [between(star('Capella'), star('Menkalinan'), 0.5), between(star('Castor'), star('Pollux'), 0.5)];
        const p = along(one, two, [star('Capella')[0], star('Capella')[1] + 30]);
        const half = Math.hypot(two[0] - one[0], two[1] - one[1]) / 2;
        sketch.shape([p(-5, -2), p(half - 4, 3), p(half + 4, 3), p(half * 2 + 5, -2), p(half * 2 + 4, -13), p(-4, -13)], BLUE, 4);
        sketch.limb([p(half, 0), p(half, 8)], 6.5, SKIN);
        sketch.blob(p(half, 1.5), 6.4, 3.4, p(half * 2, 1.5), SKIN);
        sketch.limb([star('Capella'), star('Menkalinan')], 2, WHITE);
        sketch.limb([star('Castor'), star('Pollux')], 2, WHITE);
        sketch.head(p(half, 13), 6.4, p(half, 0), SKIN, HAIR);
      },
    },
  ],
};

/** No two of them share a place. */
export const TRADITIONS: readonly Tradition[] = [WALES, EGYPT, INDIA, JAPAN, MAASAI, GUARANI, KAMILAROI, LENAPE, INUIT];

/** Whose sky it is over a place, worked out here on the device; or nobody's that we know well enough to say. */
export function traditionAt({ latitude, longitude }: SkyPlace): Tradition | null {
  return TRADITIONS.find(({ home }) => home.some(([south, north, west, east]) => latitude >= south && latitude <= north && longitude >= west && longitude <= east)) ?? null;
}
