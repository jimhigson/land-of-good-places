import { PALETTE } from './palette';

/**
 * **The game's one icon set — stylised pictures for what has no model.**
 *
 * Jim, 25 December 2026: *"emojis need to be stopped being used everywhere, and
 * actual renderings of our models in place where suitable, or a stylised image
 * otherwise."* A thing the game has a model of is pictured by its own model
 * (`ui/thingIcon.ts`). Everything else — an arrow, a coin, a heart, a gesture,
 * and the stand-in a thing shows where no WebGL can draw its model — is one of
 * the drawings below, and **never a character a font decides how to draw**: a
 * phone draws 🔑 in its own colours and shape, and no two devices agree.
 *
 * One family, so they sit together: a 24-unit grid, chunky rounded shapes, a
 * 1.6-unit outline in {@link PALETTE.ink} (the game's one line colour), filled
 * with colours from `core/palette.ts` and nothing else. Drawn as SVG in this
 * one file, with no image files to load and nothing to wait for — which is also
 * why they are safe on a screen drawn before any model can load.
 *
 * Add a picture here by adding a key; {@link IconName} follows, and so does
 * every place that is typed by it (an unknown name will not compile).
 * `pnpm run check:thing-icons` fails on any emoji anywhere in the source, so a new
 * icon is the only way to draw something small.
 */

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** The one line colour: the drawings', and the outline round every picture of a model (`ui/inkOutline.ts`). */
export const INK = hex(PALETTE.ink);
/** The line's thickness, in the drawings' 24 units… */
const LINE = 1.6;
/** …and as a share of the size a drawing is shown at, its `font-size`. */
export const ICON_LINE_EM = LINE / 24;
const SHINE = '#fffdf8';
const CREAM = hex(PALETTE.buildingWall);
const PINK = hex(PALETTE.markerPink);
const BLOSSOM = hex(PALETTE.blossomPink);
const MINT = hex(PALETTE.markerMint);
const SKY = hex(PALETTE.markerSky);
const LEMON = hex(PALETTE.markerLemon);
const LILAC = hex(PALETTE.markerLilac);
const YELLOW = hex(PALETTE.flowerYellow);
const RED = hex(PALETTE.flowerRed);
const BLUE = hex(PALETTE.flowerBlue);
const VIOLET = hex(PALETTE.flowerViolet);
const GREEN = hex(PALETTE.leafMid);
const GREEN_LIGHT = hex(PALETTE.leafLight);
const BARK = hex(PALETTE.bark);
const WOOD = hex(PALETTE.wood);
const WOOD_LIGHT = hex(PALETTE.woodLight);
const SKIN = hex(PALETTE.skin);
const HAIR = hex(PALETTE.hair);
const ORANGE = hex(PALETTE.slideChuteDeep);
const GLASS = hex(PALETTE.glassTint);
const STONE = hex(PALETTE.stoneGrey);
const ROOF = hex(PALETTE.buildingRoofDeep);
const IRIS = hex(PALETTE.iris);

// --- the little vocabulary every drawing is spoken in -------------------------

/** A closed shape: filled, outlined. */
export const shape = (d: string, fill: string): string => `<path d="${d}" fill="${fill}"/>`;
/** A line: no fill, in `stroke` (the ink by default). */
export const line = (d: string, stroke: string = INK, width = LINE): string =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
export const disc = (cx: number, cy: number, r: number, fill: string): string => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
export const box = (x: number, y: number, w: number, h: number, r: number, fill: string): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
/** A dot of ink with no outline: an eye, a nostril, a seed. */
export const dot = (cx: number, cy: number, r = 1): string => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}" stroke="none"/>`;
/** A fat stroke with an outline round it: a tail, a rainbow band, a snake. */
export const tube = (d: string, width: number, fill: string): string =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width + LINE * 2}"/><path d="${d}" fill="none" stroke="${fill}" stroke-width="${width}"/>`;
export const oval = (cx: number, cy: number, rx: number, ry: number, fill: string): string =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;

const STAR_PATH = 'M12 2.6l2.8 5.9 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z';
const HEART_PATH = 'M12 20.5S3 15 3 8.8A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 9 1.8c0 6.200-9 11.700-9 11.700z';
const SPARKLE_PATH = 'M12 2.5c.9 5 2.700 7.600 7.500 9.500-4.800 1.900-6.600 4.500-7.500 9.500-.9-5-2.700-7.600-7.500-9.500 4.800-1.900 6.600-4.500 7.500-9.500z';

/** Every picture, by name. The names say what is drawn, not where it is used. */
const DRAWINGS = {
  // ---- controls and marks
  left: shape('M16.500 4.500 6.500 12l10 7.500z', YELLOW),
  right: shape('M7.500 4.500 17.500 12l-10 7.500z', YELLOW),
  // There is more this way: a `<` and a `>`.
  before: line('M15 4.500 7.500 12l7.500 7.500', INK, 6.400) + line('M15 4.500 7.500 12l7.500 7.500', YELLOW, 3.200),
  after: line('M9 4.500 16.500 12 9 19.500', INK, 6.400) + line('M9 4.500 16.500 12 9 19.500', YELLOW, 3.200),
  pause: box(5, 4, 5.500, 16, 1.800, PINK) + box(13.500, 4, 5.500, 16, 1.800, PINK),
  hop: shape('M12 3 4.500 11.500H9V20h6v-8.500h4.500z', YELLOW),
  down: shape('M12 21 4.500 12.500H9V4h6v8.500h4.500z', YELLOW),
  ok: disc(12, 12, 9, GREEN) + line('M7.500 12.500l3 3 6-7', SHINE, 2.600),
  none: disc(12, 12, 9, SHINE) + line('M5.800 18.200 18.200 5.800', RED, 2.600),
  sparkle: shape(SPARKLE_PATH, YELLOW),
  star: shape(STAR_PATH, YELLOW),
  heart: shape(HEART_PATH, PINK),
  bolt: shape('M13.500 2 5 13.500h5.500L9.500 22 19 10h-5.800z', YELLOW),
  burst: shape('M12 2l2.200 4.800 5-1.800-1.800 5 4.800 2.200-4.800 2.200 1.800 5-5-1.800L12 22l-2.200-4.800-5 1.800 1.800-5L2 13.200l4.800-2.200-1.800-5 5 1.800z', ORANGE),
  swirl: tube('M12 3.500a8.500 8.500 0 0 1 8.500 8.500 5 5 0 0 1-10 0 1.800 1.800 0 0 1 3.600 0', 2.200, SKY),
  coin: disc(12, 12, 9, YELLOW) + disc(12, 12, 5.200, LEMON) + line('M9.500 9.800c1.500-1 3-1 5 0', SHINE, 1.400),
  gift:
    box(4, 10.500, 16, 10.500, 2, PINK) +
    box(3, 7, 18, 4.500, 1.800, BLOSSOM) +
    box(10.800, 7, 2.400, 14, 0, YELLOW) +
    line('M12 7C8 3 5 5.500 8.500 7M12 7c4-4 7-1.500 3.500 0'),
  trophy:
    shape('M7 3.500h10v6a5 5 0 0 1-10 0z', YELLOW) +
    line('M7 5.500H4v2a3 3 0 0 0 3 3M17 5.500h3v2a3 3 0 0 1-3 3') +
    box(10.600, 14, 2.800, 4, 0, ORANGE) +
    box(7.500, 18, 9, 3.200, 1.400, YELLOW),
  rainbow:
    line('M3.500 19a8.500 8.500 0 0 1 17 0', INK, 11) +
    line('M3.500 19a8.500 8.500 0 0 1 17 0', RED, 3.200) +
    line('M6.500 19a5.500 5.500 0 0 1 11 0', YELLOW, 3.200) +
    line('M9.500 19a2.500 2.500 0 0 1 5 0', SKY, 3.200),
  map:
    shape('M3 6.500l6-2.500 6 2.500 6-2.500v13.500l-6 2.500-6-2.500-6 2.500z', CREAM) +
    line('M9 4v13.500M15 6.500V20', INK, 1.400) +
    disc(17, 10.500, 1.800, RED),
  list:
    box(3.500, 4, 17, 16, 3, CREAM) +
    line('M11 9h6M11 15h6', INK, 1.800) +
    disc(7.500, 9, 1.500, RED) +
    disc(7.500, 15, 1.500, BLUE),
  // A photo with a white edge: somebody smiling, with the sky and the grass behind.
  photo:
    box(3, 2.500, 18, 19, 2, SHINE) +
    box(5.300, 4.800, 13.400, 11.600, 1, SKY) +
    disc(12, 10.800, 3.700, YELLOW) +
    dot(10.600, 10.200, 0.700) +
    dot(13.400, 10.200, 0.700) +
    line('M10.200 12.100q1.800 1.700 3.600 0', INK, 1.200),
  pad:
    shape('M6.500 7.500h11a4.500 4.500 0 0 1 4.500 4.500v1.500a3.200 3.200 0 0 1-5.600 2.100L14.800 14H9.200l-1.600 1.600A3.200 3.200 0 0 1 2 13.500V12a4.500 4.500 0 0 1 4.500-4.500z', LILAC) +
    line('M7.500 10v4M5.500 12h4', INK, 1.500) +
    dot(16, 10.800, 1.100) +
    dot(18.300, 12.800, 1.100),
  keyboard:
    box(2, 6, 20, 12.500, 2.500, SHINE) +
    `<g stroke-width="1.100">${box(4.600, 8.600, 3, 2.600, 0.700, SKY)}${box(8.600, 8.600, 3, 2.600, 0.700, PINK)}${box(12.600, 8.600, 3, 2.600, 0.700, LEMON)}${box(16.600, 8.600, 3, 2.600, 0.700, MINT)}${box(6.500, 13, 11, 2.600, 0.900, LILAC)}</g>`,
  mouse:
    shape('M12 2.500c4 0 6.500 3 6.500 7v5c0 4-2.500 7-6.500 7s-6.500-3-6.500-7v-5c0-4 2.500-7 6.500-7z', SHINE) +
    shape('M12 2.500c-4 0-6.500 3-6.500 7v1.500H12z', SKY) +
    line('M5.500 11h13M12 2.500V11', INK, 1.300),
  retry: line('M19.500 12a7.500 7.500 0 1 1-2.300-5.400', INK, 2.800) + line('M19.500 12a7.500 7.500 0 1 1-2.300-5.400', SKY, 1.400) + shape('M20.500 2.500v6.300h-6.300z', SKY),
  bin:
    shape('M6 8.500h12l-1 12H7z', BLUE) +
    box(4, 5, 16, 3.500, 1.500, SKY) +
    line('M9 5V3h6v2') +
    line('M10 11.500v6M14 11.500v6', INK, 1.300),
  phone: box(7, 2.500, 10, 19, 2.800, LILAC) + box(8.800, 5, 6.400, 11, 1, SKY) + dot(12, 18.800, 0.9),
  calendar:
    box(4, 5, 16, 15.500, 3, SHINE) +
    shape('M4 8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v2.500H4z', RED) +
    line('M8 3v4M16 3v4') +
    disc(9, 14.500, 1.300, INK) +
    disc(15, 14.500, 1.300, INK),
  clock: disc(12, 12, 9, SHINE) + line('M12 6.800V12l3.400 2.200', INK, 1.800),
  sun:
    line('M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100', ORANGE, 2.200) +
    disc(12, 12, 5, YELLOW),
  moon: shape('M15.500 3a9 9 0 1 0 5.500 12.500A7.500 7.500 0 0 1 15.500 3z', LEMON),
  drop: shape('M12 3C8.500 8.500 6 11.500 6 15a6 6 0 0 0 12 0c0-3.500-2.500-6.500-6-12z', SKY) + line('M9 15a3 3 0 0 0 2.500 3', SHINE, 1.400),
  brush:
    shape('M10.500 15.500 19.500 3.500l2 1.500-9 12z', WOOD) +
    shape('M4 20.500c0-3 1.800-4.500 4-4.500l2.500 2.500c0 2.500-2.500 4-6.500 2z', PINK),
  zzz: line('M4 5.500h6L4 12.500h6', LILAC, 2.800) + line('M13 12.500h5l-5 6h5', LILAC, 2.200),
  basket: shape('M3.500 10.500h17l-2 10.500h-13z', WOOD) + line('M7 10.500a5 5 0 0 1 10 0') + line('M8 14.500h8M7.500 17.500h9', INK, 1.200),
  bag: shape('M5 8h14l1 13H4z', MINT) + line('M9 8V6.500a3 3 0 0 1 6 0V8') + disc(9, 12, 0.9, INK) + disc(15, 12, 0.9, INK),

  // ---- reading
  book:
    shape('M12 6.500C9.500 4.500 6 4.200 3 5.200v13c3-1 6.500-.7 9 1.300z', CREAM) +
    shape('M12 6.500c2.500-2 6-2.300 9-1.300v13c-3-1-6.500-.7-9 1.300z', SHINE) +
    line('M6 9c1.500-.3 3 0 4.500.8M6 12.500c1.500-.3 3 0 4.500.8', INK, 1.100),
  books:
    box(3.500, 6, 5.500, 15, 1.500, RED) +
    box(9.500, 3.500, 5.500, 17.500, 1.500, YELLOW) +
    box(15.500, 7.500, 5.500, 13.500, 1.500, SKY) +
    line('M3.500 10h5.500M9.500 8h5.500M15.500 11.500H21', INK, 1.200),
  ribbon: shape('M7 2.500h10v19l-5-4.500-5 4.500z', RED),
  key:
    disc(7.500, 12, 4.800, YELLOW) +
    disc(7.500, 12, 1.600, SHINE) +
    box(11.500, 10.800, 10, 2.600, 1.200, YELLOW) +
    box(17, 13, 2.200, 3.200, 0.800, YELLOW) +
    box(20, 13, 1.500, 2.200, 0.600, YELLOW),

  // ---- animals and plants
  parachute:
    line('M5 10 11 20.500M19 10 13 20.500M12 10v10.500', INK, 1.200) +
    shape('M2.500 10.500a9.500 8 0 0 1 19 0c-1-1.500-2.500-1.500-3.500 0-1-1.500-2.500-1.500-3.300 0-.8-1.500-2.700-1.500-3.400 0-1-1.500-2.500-1.500-3.500 0-.9-1.500-2.500-1.500-3.800 0z', RED) +
    shape('M12 3c-2.500 1.500-3.800 4-3.800 7.500M12 3c2.500 1.500 3.800 4 3.800 7.500', PINK) +
    disc(12, 21, 1.800, SKIN),
  waterslide:
    shape('M2 7h3c5.500 0 5.500 10.500 12 10.500h5V22H2z', SKY) +
    line('M4.500 11c2.500 1.500 3.500 7.500 9 9', SHINE, 1.400) +
    line('M8 6 4 3.500M13 6.500 17 3', INK, 4.200) +
    line('M8 6 4 3.500M13 6.500 17 3', SKIN, 1.800) +
    tube('M10.800 10.500 13.500 14.800 18.500 15.800', 3, PINK) +
    disc(10.500, 7, 4.200, SKIN) +
    line('M7.500 5.600c1.800-2.400 4.200-2.400 6 0', HAIR, 2.200) +
    dot(9.200, 8.200, 0.7) +
    dot(12, 8.200, 0.7) +
    shape('M20.500 8.500c-1.200 1.700-1.700 2.500-1.700 3.300a1.700 1.700 0 0 0 3.400 0c0-.8-.5-1.600-1.700-3.300z', SHINE),
  cloud:
    shape('M6.500 19a4.500 4.500 0 0 1-.5-9 6 6 0 0 1 11.500-1A5 5 0 0 1 17.500 19z', SHINE) +
    line('M8 15.500c1-1 2-1.300 3.500-1.200', SKY, 1.300),
  paw:
    shape('M12 11c3 0 5.500 3 5.500 6 0 2-1.500 3-3 3-1 0-1.800-.5-2.500-.5s-1.500.5-2.500.5c-1.500 0-3-1-3-3 0-3 2.500-6 5.500-6z', BARK) +
    oval(5.500, 10, 2, 2.800, BARK) +
    oval(9.500, 6, 2, 2.800, BARK) +
    oval(14.500, 6, 2, 2.800, BARK) +
    oval(18.500, 10, 2, 2.800, BARK),
  snake:
    tube('M5 19c9 0 13-3 7-7-4.500-3 0-7 6.500-6', 4.400, GREEN) +
    shape('M16 3.500c2-1 5-.5 5.500 2s-2.500 3.500-5 3z', GREEN) +
    dot(19, 5.300, 0.9),
  lizard:
    tube('M3.500 20.500c2-7 6-4 8-8.500s5-5 8-5', 4.400, GREEN) +
    line('M7 15.500 4 13M10 11.500 8 8.500M13 11.500l3 3M15 8.500l1 2.500', INK, 2) +
    disc(20.500, 6, 2.800, GREEN) +
    dot(21.200, 5.200, 0.8),
  frog:
    oval(12, 14.500, 8.500, 6.500, GREEN) +
    disc(7.500, 8, 3.500, GREEN) +
    disc(16.500, 8, 3.500, GREEN) +
    disc(7.500, 8, 1.700, SHINE) +
    disc(16.500, 8, 1.700, SHINE) +
    dot(7.800, 8.200, 0.9) +
    dot(16.200, 8.200, 0.9) +
    line('M8 16c2.500 2 5.500 2 8 0', INK, 1.400),
  turtle:
    shape('M2.500 17a7.500 7 0 0 1 15 0z', GREEN) +
    line('M7.500 17c0-3 .8-5 2.500-7M12.500 17c0-3-.8-5-2.500-7', INK, 1.200) +
    shape('M16.500 16c0-3 1.500-5.500 3.800-5.500 2 0 2.700 2 2.700 3.800 0 1.200-.6 1.700-1.700 1.700z', GREEN_LIGHT) +
    dot(20.600, 12.500, 0.8) +
    box(4, 17, 3.500, 3.200, 1.200, GREEN_LIGHT) +
    box(12, 17, 3.500, 3.200, 1.200, GREEN_LIGHT),
  leaf: shape('M4 20C3.500 10 9 4.500 20 4c.5 11-4.500 16.500-16 16z', GREEN) + line('M4 20 14 10', INK, 1.300),
  tree:
    box(10.300, 14, 3.400, 7.500, 1, BARK) +
    disc(12, 8.500, 6.500, GREEN) +
    disc(7, 12.500, 4.200, GREEN) +
    disc(17, 12.500, 4.200, GREEN_LIGHT),
  flower:
    disc(12, 5.500, 3.400, BLOSSOM) +
    disc(18, 10, 3.400, BLOSSOM) +
    disc(15.800, 17, 3.400, BLOSSOM) +
    disc(8.200, 17, 3.400, BLOSSOM) +
    disc(6, 10, 3.400, BLOSSOM) +
    disc(12, 12, 3, YELLOW),
  berry:
    shape('M12 21.500C6 19 3.500 13 5 9c3.500-1.800 10.500-1.800 14 0 1.500 4-1 10-7 12.500z', RED) +
    shape('M6.500 8.500 12 4.500l5.500 4-5.500 1.500z', GREEN) +
    dot(9, 13, 0.8) +
    dot(15, 13, 0.8) +
    dot(12, 16.500, 0.8),
  egg:
    shape('M12 2.500c4.200 0 7.500 6.500 7.500 11.500a7.500 7.500 0 0 1-15 0c0-5 3.300-11.500 7.500-11.500z', CREAM) +
    disc(9.500, 13, 1.500, PINK) +
    disc(14.500, 10.500, 1.500, SKY) +
    disc(14, 16.500, 1.500, LEMON),

  // ---- toys and treats
  teddy:
    disc(6.500, 6.500, 3, WOOD) +
    disc(17.500, 6.500, 3, WOOD) +
    disc(12, 13, 8, WOOD_LIGHT) +
    oval(12, 15.500, 3.600, 2.800, CREAM) +
    dot(12, 14.500, 1.100) +
    dot(8.800, 11.500, 0.9) +
    dot(15.200, 11.500, 0.9),
  balloon:
    shape('M12 2.500c4 0 7 3 7 7 0 4-3 8-7 9-4-1-7-5-7-9 0-4 3-7 7-7z', RED) +
    shape('M12 18.500 10.500 21h3z', RED) +
    line('M12 21c-2 1 2 1.500 0 2.500', INK, 1.200) +
    line('M8.500 7.500c.5-1.500 1.500-2 2.500-2.300', SHINE, 1.400),
  candy:
    shape('M7.500 12 2 7.500v9z', VIOLET) +
    shape('M16.500 12l5.500-4.500v9z', VIOLET) +
    disc(12, 12, 5.500, PINK) +
    line('M9 9.500c1.500 1 4.500 4 6 5', SHINE, 1.500),
  iceCream:
    shape('M7 12.500l5 9.500 5-9.500z', WOOD_LIGHT) +
    line('M9.500 15.500l3 2M12 12.500l2.500 4', INK, 1) +
    disc(12, 9.500, 5.500, BLOSSOM) +
    disc(12, 4.200, 1.600, RED),
  chips:
    box(6, 3.500, 3, 11, 0.600, YELLOW) +
    box(9.300, 1.800, 3, 12, 0.600, WOOD_LIGHT) +
    box(12.600, 3, 3, 11, 0.600, YELLOW) +
    box(15.800, 5, 2.800, 10, 0.600, WOOD_LIGHT) +
    shape('M4.500 10.500h15.500l-2.200 11h-11z', RED) +
    line('M9.500 12.500l.8 7M15 12.500l-.8 7', SHINE, 1.800),
  // The three sauces, each its own bottle: a tomato, an egg and a chilli on them.
  ketchup:
    shape('M10.500 1.500h3l1 5h-5z', CREAM) +
    shape('M9 6.500h6c2 1 2.500 2.500 2.500 4.500v8.500a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V11c0-2 .500-3.500 2.500-4.500z', RED) +
    disc(12, 14.500, 3.600, CREAM) +
    dot(12, 15, 1.700) +
    line('M12 13.500v-1.300', INK, 1.200),
  mayo:
    shape('M10.800 3h2.400l.800 3.500h-4z', SKY) +
    box(8, 6, 8, 3, 0.800, SKY) +
    box(4.500, 9, 15, 12.500, 2.500, CREAM) +
    oval(12, 15.300, 4.600, 3.600, SHINE) +
    disc(12, 15.300, 1.700, YELLOW),
  salt:
    shape('M7 9.500h10l1.500 10.500a1.500 1.500 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 20z', SKY) +
    shape('M6.500 9.500V7.500C6.500 4.500 9 2.500 12 2.500s5.500 2 5.500 5v2z', CREAM) +
    shape('M12 12l2.600 3.500L12 19l-2.600-3.500z', CREAM) +
    dot(9.800, 6.800, 0.800) + dot(12, 5.300, 0.800) + dot(14.200, 6.800, 0.800),
  spicySauce:
    box(10, 1.500, 4, 3.500, 0.800, GREEN) +
    shape('M10.300 5h3.400v3.500c2 1 3 2.200 3 4V20a1.600 1.600 0 0 1-1.600 1.600H8.900A1.600 1.600 0 0 1 7.300 20v-7.500c0-1.800 1-3 3-4z', ORANGE) +
    shape('M14.300 12.500c.500 3.500-1.500 6.500-4.800 6.800 1.300-1.200 2-3.800 2.300-6.300z', RED),
  hotChilli:
    line('M7 7.500c-1.200-1.300 1.200-2.700 0-4.500M12 6c-1.200-1.300 1.200-2.700 0-4.500', SKY, 1.800) +
    shape('M19.500 8.500c1.800 6.500-3.500 13.500-14 13-1.800-.100-2.200-1.800-.500-2.200 5.500-1.300 8-4.800 8.500-9.800z', RED) +
    line('M16.800 12.500c-.500 2.500-1.800 4.300-3.800 5.700', SHINE, 1.500) +
    shape('M12.500 10.500c.500-2.500 5.500-4 7.800-1.300l-2.800 1.600-2.200-.600-1.300 1.200z', GREEN) +
    line('M16.800 7.500c0-2 .800-3.300 2.400-4', GREEN, 1.800),
  ballPit:
    disc(5, 8.800, 3.300, SKY) +
    disc(12, 4.700, 3.300, YELLOW) +
    disc(19, 8.800, 3.300, RED) +
    disc(12, 12.500, 3.300, GREEN) +
    shape('M2.500 14.500h19l-2.300 5.500a2.500 2.500 0 0 1-2.300 1.500H7.100A2.500 2.500 0 0 1 4.800 20z', PINK) +
    line('M2.500 14.500h19', BLOSSOM, 2.600),
  crown:
    shape('M3 18.500 4 7l5 5 3-7 3 7 5-5 1 11.500z', YELLOW) +
    disc(12, 14.800, 1.300, RED) +
    disc(7.200, 15.200, 1, SKY) +
    disc(16.800, 15.200, 1, SKY),
  santaHat:
    shape('M5 16.500C5.500 9 9 4 14 4c3.500 0 5.500 3 6 7.500l-3.500-1.500c.5 2 1 4 1.200 6.500z', RED) +
    box(3, 15.500, 17, 5, 2.500, CREAM) +
    disc(20, 12.500, 2.300, CREAM),
  hat:
    shape('M7 16.500V10a5 5 0 0 1 10 0v6.500z', LILAC) +
    oval(12, 17, 10, 3, PINK) +
    box(7, 13.200, 10, 2.200, 0, YELLOW),
  bow: shape('M12 12 3.500 6.500v11z', PINK) + shape('M12 12l8.500-5.500v11z', PINK) + disc(12, 12, 2.600, BLOSSOM),
  note:
    disc(7.500, 18, 3.400, VIOLET) +
    disc(16.500, 16, 3.400, VIOLET) +
    line('M10.800 18V5.500l9-2.200V16', INK, 1.700),
  firework:
    line('M12 14.500V22', WOOD, 1.700) +
    line('M12 8.500V2.500M12 8.500l4.800-4.200M12 8.500l6.500.800M12 8.500l4.300 5M12 8.500l-4.300 5M12 8.500l-6.500.800M12 8.500 7.200 4.300', INK, 4) +
    line('M12 8.500V2.500M12 8.500l4.300 5M12 8.500l-6.500.800', PINK, 2) +
    line('M12 8.500l4.800-4.200M12 8.500l-4.300 5', SKY, 2) +
    line('M12 8.500l6.500.800M12 8.500 7.200 4.300', YELLOW, 2) +
    disc(12, 8.500, 2.200, LEMON),
  rocket:
    shape('M12 2c4 3 5 8 4 13H8c-1-5 0-10 4-13z', SHINE) +
    shape('M8.500 11.500 4 16.500l4.500-.8z', RED) +
    shape('M15.500 11.500l4.500 5-4.500-.8z', RED) +
    disc(12, 9, 2.100, SKY) +
    shape('M9.800 15h4.400L12 22z', ORANGE),

  // ---- wearing
  head:
    disc(12, 12, 8.500, SKIN) +
    shape('M3.700 11.500c.5-5 4-8 8.300-8 4.500 0 7.800 3 8.300 8-3-.5-6-2-7.300-4.500-1.200 2.500-4.500 4-9.300 4.500z', HAIR) +
    dot(9, 13, 1) +
    dot(15, 13, 1) +
    line('M9.500 16.500c1.500 1.200 3.500 1.200 5 0', INK, 1.200),
  kid:
    shape('M4.500 22a7.500 7 0 0 1 15 0z', PINK) +
    disc(12, 9.500, 6, SKIN) +
    shape('M6 9.500a6 6.500 0 0 1 12 0c-2.500-.5-4.500-1.800-5.500-3.800-1 2-3.500 3.300-6.500 3.800z', HAIR) +
    dot(10, 10.500, 0.9) +
    dot(14, 10.500, 0.9),
  hair:
    disc(12, 13.500, 6.500, SKIN) +
    shape('M4.500 13.500a7.500 8 0 0 1 15 0c-3.500-.5-6-2.500-7.500-5.500-1.500 3-4 5-7.500 5.500z', HAIR) +
    shape('M18 9c3.500 1 4 6 1.500 9-.5-3-1-5.500-2.500-7z', HAIR) +
    dot(10, 14.500, 0.9) +
    dot(14, 14.500, 0.9),
  shoe:
    shape('M3 13.500c3 0 5-2 5.500-5l4.500 3c3 1.500 8 1.500 8 5.500V19H3z', SKY) +
    box(2.500, 17.800, 19, 3, 1.500, SHINE) +
    line('M9.500 11.500l1.500 1.500M12 13l1.500 1.300', INK, 1.200),
  glasses:
    disc(7, 13, 4.500, GLASS) +
    disc(17, 13, 4.500, GLASS) +
    line('M11.500 12.200c.7-.5 1.300-.5 1 0', INK, 1.400) +
    line('M2.500 12.500 2 9M21.500 12.500 22 9', INK, 1.400),
  skirt:
    shape('M8 5h8l5.200 13.500c-3 2-15.400 2-18.400 0z', VIOLET) +
    shape('M7.600 3.500h8.800V7H7.600z', PINK) +
    line('M9.500 10L8 17M12 10v7.500M14.500 10L16 17'),
  shirt: shape('M8 3 2.800 6.200l2.200 5 3-1V21h8V10.200l3 1 2.200-5L16 3c0 2-1.800 3.200-4 3.200S8 5 8 3z', PINK),
  eye:
    shape('M2 12c3-5 7-6.200 10-6.200s7 1.200 10 6.200c-3 5-7 6.200-10 6.200S5 17 2 12z', SHINE) +
    disc(12, 12, 3.800, IRIS) +
    dot(12, 12, 1.600) +
    disc(13.200, 10.800, 0.9, SHINE),
  hand:
    shape('M6.500 12.500V7a1.500 1.500 0 0 1 3 0v4.500V4.500a1.500 1.500 0 0 1 3 0v7V5.500a1.500 1.500 0 0 1 3 0V12V8.500a1.500 1.500 0 0 1 3 0v6c0 4.500-3 7-6.500 7-3 0-5-1.800-6.500-4.500z', SKIN),
  foot:
    oval(12, 16, 4.200, 5, SKIN) +
    disc(7.500, 9.200, 1.700, SKIN) +
    disc(10.300, 6.600, 1.700, SKIN) +
    disc(13.800, 6.300, 1.600, SKIN) +
    disc(16.600, 8.400, 1.500, SKIN),
  snowball:
    disc(12, 11, 8, SHINE) +
    line('M8.500 14.500c1.500 1.200 3.500 1.500 5.500.7M15.500 8.500c.8.700 1.200 1.600 1.200 2.500', SKY, 1.300) +
    disc(4.200, 19.500, 1.800, SHINE) +
    disc(19.800, 19.800, 1.400, SHINE),
  walk:
    disc(12.500, 4, 2.300, SKIN) +
    tube('M12.500 7.500 11 14M11 14l-3 6.500M11 14l3.500 3 .5 3.500M12 9l-3.500 2.500M12 9l3.500 3', 1.300, SKY),
  wheelchair:
    disc(8, 4.800, 2.200, SKIN) +
    line('M8 8v6h7l3 5M8 11h4', INK, 2.200) +
    line('M8 8v6h7l3 5M8 11h4', SKY, 1) +
    disc(9, 17, 4.800, SHINE) +
    disc(9, 17, 1.300, INK),

  // ---- places and things
  seat: box(7, 3, 10, 10, 2, WOOD) + box(5.500, 12, 13, 4.200, 1.500, WOOD_LIGHT) + line('M7.500 16.500V21M16.500 16.500V21', INK, 2),
  bowl:
    shape('M3 11h18a9 8.500 0 0 1-18 0z', SKY) +
    line('M9 7.500c-1-1.500 1-2 0-3.500M13.500 7.500c-1-1.500 1-2 0-3.500', INK, 1.300),
  toilet:
    box(7, 2.800, 10, 5.500, 1.500, SHINE) +
    shape('M4.500 10h15c0 5.500-3 8.500-7.500 8.500S4.500 15.500 4.500 10z', SHINE) +
    box(9, 18.300, 6, 3, 1, STONE),
  lift:
    box(5, 3, 14, 18, 2, YELLOW) +
    box(7.500, 9.500, 9, 11, 0.800, SHINE) +
    line('M12 9.500v11', INK, 1.200) +
    shape('M12 4.500l-2 3h4z', RED),
  tv:
    line('M9 6 6.500 2.500M15 6l2.500-3.500', INK, 1.500) +
    box(3, 5.500, 18, 13, 3, LILAC) +
    box(5.300, 7.800, 13.400, 8.400, 1.400, SKY) +
    box(6.500, 18.500, 3, 2.200, 0.600, LILAC) +
    box(14.500, 18.500, 3, 2.200, 0.600, LILAC),
  aim: tube('M12 4a8 8 0 1 1-.01 0z', 2, SHINE) + disc(12, 12, 2.600, PINK),
  frame:
    box(3, 3.500, 18, 17, 2, WOOD) +
    box(5.800, 6.300, 12.400, 11.400, 0.800, SKY) +
    shape('M5.800 17.700l4.200-5.200 3 3 2.200-2.500 3 4.700z', GREEN) +
    disc(15.500, 9.800, 1.500, YELLOW),
  window:
    box(4, 2.800, 16, 18.400, 2, WOOD) +
    box(6.200, 5, 5.200, 6.200, 0.600, SKY) +
    box(12.600, 5, 5.200, 6.200, 0.600, SKY) +
    box(6.200, 12.600, 5.200, 5.800, 0.600, SKY) +
    box(12.600, 12.600, 5.200, 5.800, 0.600, SKY),
  ferris:
    line('M12 11.500 6.500 22M12 11.500 17.500 22', INK, 2) +
    disc(12, 11, 8.500, SHINE) +
    line('M12 2.500v17M3.500 11h17M6 5l12 12M18 5 6 17', INK, 1.100) +
    disc(12, 11, 2, YELLOW) +
    disc(12, 2.800, 1.800, PINK) +
    disc(20, 11, 1.800, SKY) +
    disc(12, 19.200, 1.800, YELLOW) +
    disc(4, 11, 1.800, MINT),
  sign:
    line('M7 8v13.500M17 8v13.500', INK, 4.200) +
    line('M7 8v13.500M17 8v13.500', PINK, 1.400) +
    line('M6.500 8.500a5.500 5 0 0 1 11 0', INK, 6) +
    line('M6.500 8.500a5.500 5 0 0 1 11 0', YELLOW, 2.800) +
    box(2.500, 8.500, 19, 8, 1.800, CREAM) +
    line('M6 11.200h12M8 14h8', INK, 1.200),
  castle:
    shape('M6 21.500v-10h12v10z', BLOSSOM) +
    shape('M2.500 21.500V11h5.500v10.500zM16 21.500V11h5.500v10.500z', CREAM) +
    shape('M1.700 11 5.200 3.500 8.800 11zM15.200 11l3.600-7.500L22.300 11z', VIOLET) +
    shape('M9.500 21.500V18a2.500 2.500 0 0 1 5 0v3.500z', WOOD),
  owl:
    shape('M4.500 3.500c2 0 3 1 4 1.500h7c1-.5 2-1.500 4-1.500-.5 2 0 3 0 5v5a7.500 8 0 0 1-15 0v-5c0-2 .5-3 0-5z', WOOD) +
    oval(12, 17, 4, 3.800, CREAM) +
    disc(8.800, 9.500, 3.200, SHINE) +
    disc(15.200, 9.500, 3.200, SHINE) +
    dot(8.800, 9.500, 1.300) +
    dot(15.200, 9.500, 1.300) +
    shape('M10.700 12h2.600L12 14.500z', ORANGE),
  train:
    box(2.500, 9.500, 13, 7.500, 2, GREEN) +
    box(13, 4.500, 8.500, 12.500, 1.500, RED) +
    box(15.300, 7, 4, 4, 0.800, SKY) +
    shape('M4.500 9.500 4 4.500h4.500L8 9.500z', YELLOW) +
    disc(6, 18.500, 2.500, INK) +
    disc(12, 18.500, 2.500, INK) +
    disc(18, 18.500, 2.500, INK),
  slide:
    line('M4 5v16.500M9 5v16.500M4 10h5M4 14h5M4 18h5', INK, 1.800) +
    shape('M3 3.500h6.500c3 0 3.500 14 8 14H22V21h-5.500C9.500 21 10 8 6.500 8H3z', PINK),
  car:
    shape('M2.500 16v-3.500c0-2 1.200-3 3.200-3h.8l2-3.800h7l2 3.800h.8c2 0 3.200 1 3.200 3V16z', RED) +
    shape('M9.200 6.300h5.600l1.400 3.200H7.800z', SKY) +
    disc(7, 17, 2.500, INK) +
    disc(17, 17, 2.500, INK) +
    line('M12 5.500V2.500', INK, 1.500),
  cart:
    tube('M2 20.500h20', 1.200, ROOF) +
    shape('M3.500 7h15l-1.500 9h-12z', RED) +
    shape('M3.500 7l1.200-3.500h12.600L18.500 7z', PINK) +
    disc(7.500, 17.500, 2.200, INK) +
    disc(14.500, 17.500, 2.200, INK),
  house:
    shape('M4.500 11v10h15V11z', CREAM) +
    shape('M2.500 12 12 3l9.500 9z', RED) +
    box(10, 14.500, 4, 6.500, 1, WOOD) +
    box(6, 13, 2.600, 3, 0.500, SKY) +
    box(15.400, 13, 2.600, 3, 0.500, SKY),
  bus:
    shape('M3.500 8.500 5 2.800l3 3h8l3-3 1.500 5.700z', YELLOW) +
    box(3, 6, 18, 12.500, 3, YELLOW) +
    box(5, 8.500, 4, 4, 1, SKY) +
    box(10, 8.500, 4, 4, 1, SKY) +
    box(15, 8.500, 4, 4, 1, SKY) +
    disc(7.500, 19, 2.200, INK) +
    disc(16.500, 19, 2.200, INK),
  ghost:
    shape('M4.500 21.500V11a7.500 7.500 0 0 1 15 0v10.500l-2.500-2-2.500 2-2.500-2-2.500 2-2.500-2z', SHINE) +
    dot(9.500, 11, 1.200) +
    dot(14.500, 11, 1.200) +
    disc(12, 14.800, 1.400, INK),
  fish:
    shape('M15.500 12 21.500 7v10z', ORANGE) +
    shape('M2.500 12c3-5.500 10.500-6.500 14.500 0-4 6.500-11.500 5.500-14.500 0z', ORANGE) +
    line('M9.500 8.800c1.500 2 1.500 4.400 0 6.400', INK, 1.200) +
    dot(6.300, 11.200, 0.9),
  penguin:
    shape('M9 20.500 7 22.300h4zM15 20.500l2 1.800h-4z', ORANGE) +
    shape('M12 2c5 0 6 4 6.500 8.500 .6 5-1 10.500-6.500 10.500S4.900 15.500 5.500 10.500C6 6 7 2 12 2z', IRIS) +
    shape('M12 9c-5.500-4.500-7 1.500-4 3-1.500 4.500 0 7.500 4 7.500s5.500-3 4-7.500c3-1.500 1.500-7.500-4-3z', SHINE) +
    shape('M10.300 11h3.400L12 13.200z', ORANGE) +
    dot(9.300, 9.700, 0.9) +
    dot(14.700, 9.700, 0.9),
  /** The Penguin House, wherever it is named. Its outermost shape comes first, for {@link iconWithoutRim}. */
  penguinHead:
    shape('M10.600 4.100 9.300 1.500l2.700 1.200 1.900-1.500-.3 2.900c4.900.7 8 4.300 8 9 0 5.300-3.900 9.400-9.600 9.400S2.400 18.400 2.400 13.100c0-4.700 3.200-8.300 8.200-9z', '#3f4f8c') +
    `<g stroke="none">${shape('M12 9.600C10 6.200 4.600 7.400 4.600 13c0 4.500 3.200 7.300 7.400 7.300s7.400-2.800 7.400-7.300c0-5.600-5.400-6.800-7.400-3.400z', SHINE)}${oval(6.800, 16, 1.500, 1.100, BLOSSOM)}${oval(17.200, 16, 1.500, 1.100, BLOSSOM)}</g>` +
    dot(8.300, 12.500, 1.500) +
    dot(15.700, 12.500, 1.500) +
    `<g stroke-width="1">${shape('M8.800 14.600c2-1.300 4.400-1.300 6.400 0-.6 2.300-1.800 3.500-3.200 3.500s-2.600-1.200-3.200-3.500z', ORANGE)}</g>`,
} as const satisfies Record<string, string>;

/** The name of a picture in the set. */
export type IconName = keyof typeof DRAWINGS;

/** Every name, for the contact sheet and the checks. */
export const ICON_NAMES = Object.keys(DRAWINGS) as readonly IconName[];

const NAMES = new Set<string>(ICON_NAMES);

/** Is `value` the name of a picture? A saved game may hold a name this build does not know. */
export function isIconName(value: unknown): value is IconName {
  return typeof value === 'string' && NAMES.has(value);
}

/** The picture called `value`, or a sparkle when this build has never heard of it. */
export function iconNameOr(value: unknown): IconName {
  return isIconName(value) ? value : 'sparkle';
}

/** The size a drawing is decoded at for a canvas (the Cute-o-dex shelf): a heading or a cubby, at a phone's pixel ratio. */
export const CANVAS_ICON_PX = 128;

/** A drawing in the family's own line, sized by the `font-size` round it: {@link iconSvg}'s, and a set kept with the room that uses it (`world/planetarium/placePictures.ts`). */
export const drawingSvg = (drawing: string): string =>
  `<svg class="lgp-icon" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false" ` +
  `stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round" stroke-linecap="round">${drawing}</svg>`;

/** One of the drawings as it is written, on the 24-unit grid, for a caller that frames it itself: a mouse cursor (`game/pointer/cursors.ts`). */
export const iconDrawing = (name: IconName): string => DRAWINGS[name];

const svgCache = new Map<IconName, string>();

/**
 * The picture as an `<svg>` string: sized by the surrounding `font-size` (1em
 * square, via `.lgp-icon` in `style.css`), the way the character it replaces
 * was, and hidden from a screen reader — a label beside it says what it is.
 */
export function iconSvg(name: IconName): string {
  let svg = svgCache.get(name);
  if (svg === undefined) {
    svg = drawingSvg(DRAWINGS[name]);
    svgCache.set(name, svg);
  }
  return svg;
}

/** The picture as an element, for a caller that builds its DOM by hand. */
export function iconEl(name: IconName): HTMLElement {
  const element = document.createElement('span');
  element.className = 'lgp-icon-wrap';
  element.innerHTML = iconSvg(name);
  return element;
}

/**
 * The picture as a self-contained `data:` URL at its own size, for a caller that
 * paints rather than lays out — a canvas heading, a texture. The `<svg>` needs
 * an explicit pixel size to be drawn at all, which the in-page one gets from CSS.
 */
export function iconDataUrl(name: IconName, pixels = 96, drawing: string = DRAWINGS[name]): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${pixels}" height="${pixels}" ` +
    `stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round" stroke-linecap="round">${drawing}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** A drawing without the line round its first, outermost shape, for the park map, which draws that round every picture alike. */
export const iconWithoutRim = (name: IconName, pixels: number): string => iconDataUrl(name, pixels, DRAWINGS[name].replace('<path ', '<path stroke="none" '));

const images = new Map<string, HTMLImageElement>();

/**
 * Starts decoding pictures a canvas will want, so they are ready to draw by the
 * time it paints. A screen paints from behind the loading cover or on opening;
 * either way a picture first asked for at that moment would be blank.
 */
export function warmIcons(names: Iterable<IconName>, pixels: number): void {
  for (const name of names) iconImage(name, pixels);
}

/**
 * The picture as a loaded image to `drawImage` with — `null` the first time it
 * is asked for (an SVG data URL decodes a frame later), by which point `onReady`
 * has been told to draw again. Kept, so each picture is decoded once.
 */
export function iconImage(name: IconName, pixels: number, onReady?: () => void): HTMLImageElement | null {
  // No images where there is no DOM (the checks run the game's modules on Node).
  if (typeof Image === 'undefined') return null;
  const key = `${name}@${pixels}`;
  let image = images.get(key);
  if (!image) {
    image = new Image();
    image.src = iconDataUrl(name, pixels);
    if (onReady) image.addEventListener('load', onReady, { once: true });
    images.set(key, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}
