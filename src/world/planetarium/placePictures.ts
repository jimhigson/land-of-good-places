import { box, disc, dot, INK, line, oval, shape, tube } from '../../core/icons';
import { PALETTE } from '../../core/palette';
import type { SkyPlaceId } from './skyPlaces';

/**
 * **A picture of each place**, in the icon family's own line and colours
 * (`core/icons.ts`). Kept here, in the planetarium's chunk, because nothing else
 * shows them. `here` is the pin on "Where I am", `world` the globe.
 */
const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
const SHINE = '#fffdf8';
const SKY = hex(PALETTE.markerSky);
const YELLOW = hex(PALETTE.flowerYellow);
const RED = hex(PALETTE.flowerRed);
const BLUE = hex(PALETTE.flowerBlue);
const GREEN = hex(PALETTE.leafMid);
const PINK = hex(PALETTE.markerPink);
const MINT = hex(PALETTE.markerMint);
const CREAM = hex(PALETTE.buildingWall);
const WOOD = hex(PALETTE.wood);
const ORANGE = hex(PALETTE.slideChuteDeep);
const SAND = hex(PALETTE.markerLemon);

export const PLACE_PICTURES: Readonly<Record<SkyPlaceId | 'here' | 'world', string>> = {
  here: oval(12, 20.4, 5.5, 1.6, MINT) + shape('M12 19.500S5.200 13.300 5.200 8.700a6.800 6.800 0 0 1 13.600 0c0 4.600-6.800 10.800-6.800 10.800z', PINK) + disc(12, 8.700, 2.500, SHINE),
  world:
    disc(12, 12, 9.200, SKY) +
    shape('M5 6.500c2-2.600 5.500-3 6.500-1.500s-1 2.500-.5 4-2 3-3.500 2.500S3.500 9 5 6.500z', GREEN) +
    shape('M14 10.500c2-1.200 5-1 5.500.8s-1.500 5.500-3.500 6.200-2.500-1.500-2.200-3S12.500 11.500 14 10.500z', GREEN) +
    shape('M7.500 16c1.500-.6 3 .3 3 1.700s-1.300 1.900-2.300 1.300-1.900-2.500-.7-3z', GREEN),
  // The clock tower.
  britain: shape('M8.500 6.500 12 1.500l3.500 5z', BLUE) + box(8, 6.500, 8, 15, 0.8, SAND) + disc(12, 11, 2.700, SHINE) + line('M12 9.500V11l1.200.8', INK, 1.200) + line('M10.500 21v-3.500M13.500 21v-3.500', INK, 1.200),
  // Two pyramids and the sun.
  egypt: disc(18, 5.500, 2.800, YELLOW) + shape('M13 20.500 18 11.500l4.500 9z', ORANGE) + shape('M1.500 20.500 9.500 6l8 14.500z', SAND) + line('M6 16h7M8 11.500h3.500', INK, 1.200),
  // The Taj Mahal.
  india:
    box(2.500, 10, 2.600, 11, 0.8, SHINE) +
    box(18.900, 10, 2.600, 11, 0.8, SHINE) +
    shape('M12 2.500c.5 2 4.500 3.300 4.500 6.300 0 1.700-1 2.700-1 2.700h-7s-1-1-1-2.700c0-3 4-4.300 4.500-6.300z', SHINE) +
    box(6.500, 11.500, 11, 9.500, 0.8, CREAM) +
    shape('M9.800 21v-4a2.200 2.200 0 0 1 4.400 0v4z', PINK),
  // The red gate on its hill.
  japan:
    shape('M2 21.500c1.500-3 5-4 10-4s8.500 1 10 4z', GREEN) +
    box(5.200, 6, 2.800, 14, 0.6, RED) +
    box(16, 6, 2.800, 14, 0.6, RED) +
    box(3.500, 9.500, 17, 2.700, 0.6, RED) +
    shape('M1.500 3q10.500 2.500 21 0l-1 3.800H2.500z', RED),
  // A giraffe.
  kenya:
    line('M10 5.500 9.500 2.500M13 5 13.500 2.200', INK, 1.500) +
    shape('M9 21.500 9.500 10 7.500 9C5 9 3.500 8 4 6.800 5 5.500 8 4 11 4.300c2.500.2 4 1.700 4 3.700l2 13.500z', YELLOW) +
    shape('M12.500 4.800 17 3.800 14.800 7z', YELLOW) +
    dot(10.300, 7, 1) +
    `<g fill="${WOOD}" stroke="none"><circle cx="12.500" cy="11" r="1.300"/><circle cx="11.500" cy="15" r="1.200"/><circle cx="14.300" cy="14" r="1.100"/><circle cx="13.300" cy="18.500" r="1.400"/></g>`,
  // A toucan.
  brazil:
    shape('M6 21.500C3.500 15 4.500 4 11 4c4.500 0 5 4 4.500 7.500S12.500 19 6 21.500z', BLUE) +
    shape('M9.500 13.500c-1-3.500 1-6 3.500-6s3 2 2 4.500-3.500 4-5.500 1.500z', SHINE) +
    shape('M14 5.500c4-1.700 8.500.3 8.300 5.700-1.500-1.200-4.500-1.200-7-1z', ORANGE) +
    dot(11.800, 7.500, 1) +
    line('M4 21.500h9', WOOD, 2),
  // A kangaroo.
  australia:
    tube('M10 18.500c-3 2-6 1.500-8-.5', 1.600, ORANGE) +
    shape('M14.500 9.500c2 3 1.500 8-1.500 10.500h4.500v1.700H9.500C6.500 19 7 13 10.500 10c1.300-1.200 1.800-3 2.200-4.500z', ORANGE) +
    shape('M12.500 6.500 11 1.500l3 2.500 2-2.500.5 3.500 4 1.700c.6 1.700-1.500 2.800-4 2.600-2.500 0-3.800-1-4-2.800z', ORANGE) +
    dot(16.500, 6.300, 0.900) +
    line('M14.500 12.500l3 2.200', INK, 1.800),
  // The tall tower with the point on top.
  newYork:
    line('M12 5V1.500', INK, 1.700) +
    box(2, 12, 5.500, 9.500, 0.8, MINT) +
    box(16.500, 10, 5.500, 11.500, 0.8, PINK) +
    shape('M7.500 21.500V9.500h1.700V6.500L12 4l2.800 2.500v3h1.700v12z', SKY) +
    `<g fill="${YELLOW}" stroke="none"><rect x="9.600" y="11" width="1.500" height="2"/><rect x="12.900" y="11" width="1.500" height="2"/><rect x="9.600" y="15" width="1.500" height="2"/><rect x="12.900" y="15" width="1.500" height="2"/></g>`,
  // The Golden Gate Bridge.
  sanFrancisco:
    shape('M1.500 17.500q2.600-1.600 5.200 0t5.300 0 5.300 0 5.200 0v4h-21z', SKY) +
    line('M1.500 11.500Q5 10.500 7 4.500 12 17 17 4.500 19 10.500 22.500 11.500', INK, 1.300) +
    line('M12 11v3', INK, 1.100) +
    box(5.500, 3, 3, 15.500, 0.6, RED) +
    box(15.500, 3, 3, 15.500, 0.6, RED) +
    box(1.500, 13, 21, 2.600, 0.6, RED),
  // A polar bear's face.
  northPole: disc(6.500, 6.500, 2.700, SHINE) + disc(17.500, 6.500, 2.700, SHINE) + disc(12, 12.500, 8.700, SHINE) + oval(12, 15.700, 4, 3, SKY) + dot(8.800, 11, 1.100) + dot(15.200, 11, 1.100) + oval(12, 14.300, 1.500, 1, INK),
  // A penguin.
  southPole:
    shape('M12 2c4.500 0 6 3.500 6 7.500 0 1 2.500 3 3 6l-2.500-.5c0 3-2 6-6.500 6s-6.500-3-6.500-6L3 15.500c.5-3 3-5 3-6C6 5.500 7.500 2 12 2z', BLUE) +
    shape('M12 7c2.500-1.800 4.300 0 3.800 2 1.200 6-.3 10-3.800 10s-5-4-3.800-10C7.700 7 9.500 5.200 12 7z', SHINE) +
    dot(10, 8.500, 0.9) +
    dot(14, 8.500, 0.9) +
    shape('M10.700 10h2.600L12 12z', ORANGE) +
    oval(9.300, 21, 2.200, 1.100, ORANGE) +
    oval(14.700, 21, 2.200, 1.100, ORANGE),
};
