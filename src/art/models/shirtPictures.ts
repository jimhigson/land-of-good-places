import { hexToCss, PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';

/**
 * **The pictures printed on her shirts**, as paths: Keeb-Kerb, RiPika, the
 * castle and the space ferris wheel, and the badge and trim of the two football
 * shirts. Drawn as `core/icons.ts` draws, in the park's own colours with its one
 * ink line, so there is no picture to download. `shirts.ts` paints them.
 *
 * Each is drawn in a cell {@link CELL_W} by {@link CELL_H}, which is the whole
 * front of the shirt seen square on; what shows between chin and hem is about
 * y 45 to 215.
 *
 * The badges are the game's own. They are not the clubs' crests, and must not
 * be made to look like them.
 */
export const CELL_W = 512;
export const CELL_H = 256;

/** One stroke of the pen: a shape filled and outlined, or a line. */
export interface Mark {
  readonly d: string;
  readonly fill?: string;
  /** The line's colour; the ink, unless told. `null` for none. */
  readonly line?: string | null;
  readonly width?: number;
}

/** How a shirt's front is printed. */
export interface ShirtPicture {
  readonly marks: readonly Mark[];
  /** A pale edge all round it, so it is clear on a shirt of any colour. */
  readonly edge: boolean;
}

const c = hexToCss;
const INK = c(PALETTE.ink);
const SHINE = '#fffdf8';
const LINE = 4;

const round = (cx: number, cy: number, rx: number, ry = rx): string =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
const box = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`;
const flat = (d: string, fill: string): Mark => ({ d, fill, line: null });
const shape = (d: string, fill: string): Mark => ({ d, fill });
const pen = (d: string, line = INK, width = LINE): Mark => ({ d, line, width });
/** The same marks, mirrored about the middle of the shirt. */
const both = (make: (side: -1 | 1) => readonly Mark[]): Mark[] => [...make(-1), ...make(1)];

function star(cx: number, cy: number, r: number): string {
  let d = '';
  for (let i = 0; i < 10; i += 1) {
    const at = (i * Math.PI) / 5 - Math.PI / 2;
    const out = i % 2 === 0 ? r : r * 0.5;
    d += `${i === 0 ? 'M' : 'L'}${(cx + Math.cos(at) * out).toFixed(1)} ${(cy + Math.sin(at) * out).toFixed(1)}`;
  }
  return `${d}z`;
}

/** Two shining eyes, his and the cloud's alike. */
const eyes = (y: number, out: number, rx: number, ry: number): Mark[] =>
  both((side) => [
    flat(round(256 + side * out, y, rx, ry), INK),
    flat(round(256 + side * out - rx * 0.3, y - ry * 0.35, rx * 0.36), SHINE),
  ]);

function keebKerb(): Mark[] {
  const pink = c(PALETTE.keebCandyPink);
  const lemon = c(PALETTE.markerLemon);
  const body = 'M256 62C300 62 340 118 340 166C340 200 302 212 256 212C210 212 172 200 172 166C172 118 212 62 256 62z';
  return [
    ...both((s) => [
      shape(`M${256 + s * 34} 74C${256 + s * 72} 44 ${256 + s * 116} 74 ${256 + s * 122} 140C${256 + s * 122} 156 ${256 + s * 100} 158 ${256 + s * 94} 142C${256 + s * 88} 112 ${256 + s * 74} 96 ${256 + s * 46} 96z`, pink),
      flat(`M${256 + s * 62} 78C${256 + s * 88} 72 ${256 + s * 106} 100 ${256 + s * 109} 138C${256 + s * 102} 122 ${256 + s * 92} 92 ${256 + s * 62} 78z`, lemon),
    ]),
    pen('M256 64C254 54 256 48 260 42', INK, 11),
    pen('M256 64C254 54 256 48 260 42', c(PALETTE.leafMid), 5),
    shape('M260 44C262 28 280 24 298 28C294 44 276 50 260 44z', c(PALETTE.leafLight)),
    shape('M259 44C250 30 236 28 222 34C228 46 244 52 259 44z', c(PALETTE.leafLight)),
    shape(body, pink),
    // His checks, inside the line.
    flat('M256 64C234 64 214 80 198 104H256z', lemon),
    flat('M256 104L306 104L306 154L256 154z', lemon),
    flat('M206 104V154H174C177 135 185 119 195 104z', lemon),
    flat('M256 154L206 154L206 206C220 210 238 211 256 211z', lemon),
    flat('M306 154L339 154C343 182 332 198 306 206z', lemon),
    pen(body),
    shape(round(256, 144, 54, 42), c(PALETTE.buildingWall)),
    ...eyes(138, 22, 11, 15),
    ...both((s) => [flat(round(256 + s * 38, 160, 10, 7), pink)]),
    shape('M247 156C250 170 262 170 265 156z', c(PALETTE.flowerRed)),
  ];
}

/**
 * A little storm cloud, pleased with its lightning. Not among the shirts she can
 * choose: it waits on Jim's word. To offer it, add it to {@link SHIRT_PICTURES}
 * and to `SHIRT_KINDS`.
 */
export function stormCloud(): Mark[] {
  const cloud = c(PALETTE.flowerViolet);
  const mint = c(PALETTE.markerMint);
  const puff =
    'M178 164C146 164 140 122 172 116C166 78 212 62 230 84C246 50 304 54 306 92C342 84 362 122 340 144C336 160 324 164 312 164z';
  return [
    shape('M262 150L222 192H250L236 222L292 176H264L282 150z', c(PALETTE.flowerYellow)),
    ...both((s) => [shape(`M${256 + s * 64} 176c${s * 10} 14 ${s * 8} 26 0 26s${s * -10} -12 0 -26z`, mint)]),
    shape(puff, cloud),
    pen('M196 108C198 96 208 92 216 94', SHINE, 5),
    ...eyes(122, 26, 9, 12),
    ...both((s) => [flat(round(256 + s * 48, 140, 9, 6), c(PALETTE.markerPink))]),
    pen('M244 138C248 148 264 148 268 138'),
    shape(star(152, 82, 13), c(PALETTE.flowerYellow)),
    shape(star(366, 88, 10), c(PALETTE.flowerYellow)),
  ];
}

/** RiPika in the helmet worn beside the space ferris wheel, as `ripika.ts` has the face: tall dark-tipped ears, big eyes, red cheeks, a cowlick. */
function ripika(): Mark[] {
  const yellow = c(ART.ripikaYellow);
  const tip = c(ART.ripikaTip);
  return [
    shape(round(256, 130, 86, 82), c(PALETTE.markerSky)),
    ...both((s) => [
      shape(`M${256 + s * 12} 118C${256 + s * 10} 92 ${256 + s * 14} 64 ${256 + s * 26} 58C${256 + s * 46} 66 ${256 + s * 56} 98 ${256 + s * 48} 126z`, yellow),
      shape(`M${256 + s * 14} 82C${256 + s * 15} 68 ${256 + s * 20} 60 ${256 + s * 26} 58C${256 + s * 38} 63 ${256 + s * 46} 75 ${256 + s * 50} 90C${256 + s * 38} 82 ${256 + s * 26} 80 ${256 + s * 14} 82z`, tip),
    ]),
    shape(round(256, 154, 62, 47), yellow),
    shape('M248 110C244 98 250 90 260 92C258 98 264 102 266 110z', c(ART.ripikaBolt)),
    ...eyes(148, 25, 12, 15),
    ...both((s) => [flat(round(256 + s * 44, 172, 10, 9), c(ART.ripikaCheek))]),
    flat('M252 162h8l-4 5z', INK),
    pen('M244 172C246 179 254 179 256 172C258 179 266 179 268 172', INK, 3.5),
    // The helmet's ring under the chin, and the light on its glass.
    shape('M198 192C230 208 282 208 314 192L320 206C282 222 230 222 192 206z', c(PALETTE.buildingWall)),
    pen('M186 112C190 94 202 78 218 68', SHINE, 7),
    shape(star(150, 84, 13), c(PALETTE.flowerYellow)),
    shape(star(364, 78, 12), c(PALETTE.flowerYellow)),
    shape(star(358, 178, 9), c(PALETTE.flowerYellow)),
  ];
}

function castle(): Mark[] {
  const stone = c(PALETTE.buildingTrim);
  const cream = c(PALETTE.buildingWall);
  const roof = c(PALETTE.buildingRoofDeep);
  const warm = c(PALETTE.buildingWindowWarm);
  const teeth = (x: number, y: number, count: number, size: number, h: number): string => {
    let d = `M${x} ${y + h}V${y}`;
    for (let i = 0; i < count; i += 1) d += `h${size}${i < count - 1 ? `v${size}h${size}v${-size}` : ''}`;
    return `${d}V${y + h}z`;
  };
  return [
    pen('M256 60V34'),
    shape('M256 34L282 41L256 49z', c(PALETTE.markerLemon)),
    shape(box(230, 92, 52, 60), cream),
    shape('M222 94L256 56L290 94z', roof),
    shape(teeth(186, 124, 7, 10.8, 84), stone),
    pen('M200 152h20M232 152h12M290 152h18M208 170h12M296 172h14M196 190h20M298 192h16', c(PALETTE.markerPink), 4),
    shape(box(246, 104, 20, 24), warm),
    ...both((s) => [
      pen(`M${256 + s * 88} 68V46`),
      shape(`M${256 + s * 88} 46L${256 + s * 88 + 22} 52L${256 + s * 88} 59z`, c(PALETTE.markerPink)),
      shape(box(256 + s * 88 - 24, 104, 48, 106), cream),
      shape(`M${256 + s * 88 - 32} 106L${256 + s * 88} 64L${256 + s * 88 + 32} 106z`, roof),
      shape(box(256 + s * 88 - 8, 124, 16, 24), warm),
    ]),
    shape('M232 210V180C232 150 280 150 280 180V210z', c(PALETTE.wood)),
    pen('M256 158V210'),
  ];
}

function ferris(): Mark[] {
  const cx = 256;
  const cy = 118;
  const r = 66;
  const cars = [PALETTE.markerPink, PALETTE.markerMint, PALETTE.markerLemon, PALETTE.markerSky];
  const marks: Mark[] = [
    pen(`M${cx} ${cy}L214 212M${cx} ${cy}L298 212`, INK, 17),
    pen(`M${cx} ${cy}L214 212M${cx} ${cy}L298 212`, c(PALETTE.buildingWall), 9),
    flat(round(cx, cy, r), c(ART.underShorts)),
  ];
  for (let i = 0; i < 4; i += 1) {
    const at = (i * Math.PI) / 4;
    const x = Math.cos(at) * r;
    const y = Math.sin(at) * r;
    marks.push(pen(`M${(cx - x).toFixed(1)} ${(cy - y).toFixed(1)}L${(cx + x).toFixed(1)} ${(cy + y).toFixed(1)}`, c(PALETTE.flowerYellow), 5));
  }
  marks.push(pen(round(cx, cy, r), INK, 19), pen(round(cx, cy, r), c(PALETTE.flowerViolet), 11));
  for (let i = 0; i < 8; i += 1) {
    const at = (i * Math.PI) / 4 + Math.PI / 8;
    marks.push(flat(star(cx + Math.cos(at) * r, cy + Math.sin(at) * r, 9), c(PALETTE.flowerYellow)));
    const car = (i * Math.PI) / 4;
    const x = cx + Math.cos(car) * (r + 4);
    const y = cy + Math.sin(car) * (r + 4);
    marks.push(shape(`M${(x - 13).toFixed(1)} ${(y - 6).toFixed(1)}h26c0 14-6 20-13 20s-13-6-13-20z`, c(cars[i % 4]!)));
  }
  marks.push(shape(star(cx, cy, 24), c(PALETTE.flowerYellow)), shape(round(cx, cy, 8), c(PALETTE.markerPink)));
  // A ringed planet beside it: this one goes to space.
  marks.push(shape(round(352, 74, 17), c(PALETTE.markerLemon)), pen('M328 82C340 92 370 80 377 66', INK, 9), pen('M328 82C340 92 370 80 377 66', c(PALETTE.markerPink), 4));
  marks.push(shape(star(160, 78, 14), c(PALETTE.flowerYellow)), shape(star(176, 176, 9), c(PALETTE.flowerYellow)));
  return marks;
}

/** A football shirt's collar, all the way round: the back is given the same rows. */
const collar = (fill: string, stripe: string): Mark[] => [
  flat(box(0, 0, CELL_W, 57), fill),
  flat(box(0, 57, CELL_W, 7), stripe),
];

const BADGE_X = 330;

function arsenal(): Mark[] {
  const white = SHINE;
  const red = c(ART.arsenalRed);
  const gold = c(PALETTE.flowerYellow);
  return [
    ...collar(white, red),
    // The open neck.
    flat('M204 57H308L256 104z', white),
    flat('M220 57H292L256 90z', red),
    // Our own badge: a gold star on a shield.
    shape(`M${BADGE_X - 24} 98h48v26c0 18-12 28-24 34c-12-6-24-16-24-34z`, white),
    flat(star(BADGE_X, 124, 17), gold),
    pen(star(BADGE_X, 124, 17), INK, 2.5),
  ];
}

function lionesses(): Mark[] {
  const blue = c(ART.englandBlue);
  const mane = c(PALETTE.wood);
  const face = c(PALETTE.markerLemon);
  return [
    ...collar(blue, SHINE),
    flat('M204 57H308L256 104z', blue),
    flat('M220 57H292L256 90z', SHINE),
    // Down each side.
    flat(box(0, 0, 92, CELL_H), blue),
    flat(box(CELL_W - 92, 0, 92, CELL_H), blue),
    // Our own badge: a smiling lioness.
    shape(round(BADGE_X, 128, 31), blue),
    ...([-1, 1] as const).map((s) => shape(round(BADGE_X + s * 14, 112, 7), mane)),
    shape(round(BADGE_X, 129, 20, 19), face),
    ...([-1, 1] as const).map((s) => flat(round(BADGE_X + s * 8, 125, 3), INK)),
    flat(`M${BADGE_X - 4} 131h8l-4 5z`, INK),
    pen(`M${BADGE_X - 7} 138c3 4 6 4 7 0c1 4 4 4 7 0`, INK, 2.5),
  ];
}

/** Every printed shirt's front, in the order its cells stand in the sheet. */
export const SHIRT_PICTURES = {
  keebKerb: () => ({ marks: keebKerb(), edge: true }),
  ripika: () => ({ marks: ripika(), edge: true }),
  castle: () => ({ marks: castle(), edge: true }),
  ferris: () => ({ marks: ferris(), edge: true }),
  arsenal: () => ({ marks: arsenal(), edge: false }),
  lionesses: () => ({ marks: lionesses(), edge: false }),
} as const satisfies Record<string, () => ShirtPicture>;

/** The width of the pale edge, all told, and of the ink line. */
export const EDGE_WIDTH = 16;
export const EDGE_COLOUR = SHINE;
export const INK_LINE = { colour: INK, width: LINE } as const;
