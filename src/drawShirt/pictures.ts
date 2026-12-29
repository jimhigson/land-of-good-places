import { drawingSvg, line, shape, box, disc } from '../core/icons';
import { PALETTE, hexToCss } from '../core/palette';

/** The drawing screen's own buttons, in the family of `core/icons.ts`, fetched with the screen. */
const PINK = hexToCss(PALETTE.markerPink);
const BLOSSOM = hexToCss(PALETTE.blossomPink);
const SKY = hexToCss(PALETTE.markerSky);
const YELLOW = hexToCss(PALETTE.flowerYellow);
const VIOLET = hexToCss(PALETTE.flowerViolet);
const GREEN = hexToCss(PALETTE.leafMid);
const WOOD = hexToCss(PALETTE.wood);
const CREAM = hexToCss(PALETTE.buildingWall);

export const RUBBER = drawingSvg(
  shape('M3 15.500 12.500 6l7 7-7.500 7.500H8z', PINK) + shape('M9 9.500 12.500 6l7 7-3.500 3.500z', CREAM) + line('M4 21.500h16'),
);
/** A tipped pot, and the paint running out of it in the colour she has. */
export const bucket = (paint: string): string =>
  drawingSvg(
    line('M7 9C5 3 12 1 14 6') +
      shape('M4.500 11.500 13 4l7 8-8.500 7.500z', SKY) +
      shape('M4.500 11.500 20 12l-2 1.800C14 11.500 9 14 6.500 13.800z', paint) +
      shape('M4.500 12C2 15 1.500 17 1.500 18.500a2.500 2.500 0 0 0 5 0C6.500 16.500 6 14.500 4.500 12z', paint),
  );
export const STAMP = drawingSvg(
  shape('M9.500 13.500C10.500 10 7.500 8.500 7.500 6a4.500 4.500 0 0 1 9 0c0 2.500-3 4-2 7.500z', WOOD) + box(4, 13.500, 16, 4, 1.500, YELLOW) + line('M6 21h12'),
);
/** The shirt itself, in the colour it is. */
export const shirtIcon = (cloth: string): string =>
  drawingSvg(shape('M8 3 2.800 6.200l2.200 5 3-1V21h8V10.200l3 1 2.200-5L16 3c0 2-1.800 3.200-4 3.200S8 5 8 3z', cloth));
export const UNDO = drawingSvg(shape('M9.500 3v4.500c6 0 11 2.500 11 12.500-2.500-4.500-5.500-6-11-6V18.500L2.500 10.500z', YELLOW));
export const REDO = drawingSvg(shape('M14.500 3v4.500c-6 0-11 2.500-11 12.500 2.500-4.500 5.500-6 11-6V18.500l7-8z', YELLOW));
/** The shirt, and an arrow going round it. */
export const TURN = drawingSvg(
  shape('M9 1.500 4.500 4.200l1.800 4 2.200-.7V15h7V7.500l2.200.7 1.800-4L15 1.500c0 1.600-1.300 2.600-3 2.600S9 3.100 9 1.500z', '#fffdf8') +
    line('M3 14.500c0 3.500 4 5.500 9 5.500 4.500 0 8-1.600 8.800-4.300', YELLOW, 5) + line('M3 14.500c0 3.500 4 5.500 9 5.500 4.500 0 8-1.600 8.800-4.300') + shape('M17 16.500l4.500-4.500 1.500 6z', YELLOW),
);
/** A looking glass: her in it. */
export const MIRROR = drawingSvg(
  shape('M12 1.800c4.500 0 7 3 7 7.700s-2.500 8.200-7 8.200-7-3.500-7-8.200 2.500-7.700 7-7.700z', VIOLET) +
    shape('M12 4.300c3 0 4.700 2 4.700 5.200S15 15.200 12 15.200s-4.700-2.500-4.700-5.700S9 4.300 12 4.300z', SKY) +
    line('M9.800 9.500c.3-1.500 1-2.300 2-2.700', '#fffdf8') +
    box(10.200, 17.500, 3.600, 4.800, 1.200, VIOLET),
);
/** A clean one: the drawing swept off. */
export const CLEAN = drawingSvg(
  shape('M8 3 2.800 6.200l2.200 5 3-1V21h8V10.200l3 1 2.200-5L16 3c0 2-1.800 3.200-4 3.200S8 5 8 3z', '#fffdf8') +
    line('M12 9.500l.8 2.700 2.700.8-2.700.8-.8 2.700-.8-2.700-2.700-.8 2.700-.8z', BLOSSOM),
);
export const DONE = drawingSvg(disc(12, 12, 10, GREEN) + line('M7 12.500l3.500 3.500 7-7.500', '#fffdf8', 3));
