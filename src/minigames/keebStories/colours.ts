import { PALETTE } from '../../core/palette';
import { KEEB_KERB_LOOK } from '../keebKerb/look';

/**
 * Every colour in `art/sculta/keeb_dinner.sculta` and `keeb_stories.sculta`, by the word its parts end in.
 * The files hold the places of these in this list ({@link colourKey}): put a new one last, or sculpt both again.
 */
export const HOUSE_COLOURS = {
  wood: PALETTE.wood,
  cream: PALETTE.keebPlasterLight,
  plaster: PALETTE.keebPlaster,
  stone: PALETTE.stoneGreyMid,
  stem: PALETTE.woodDark,
  pink: KEEB_KERB_LOOK.checkB,
  yellow: KEEB_KERB_LOOK.checkA,
  mint: KEEB_KERB_LOOK.boot,
  orange: PALETTE.keebHouseOrange,
  bun: 0xe8a552,
  meat: 0x8a4b32,
  red: 0xe8485a,
  green: 0x6cc24a,
  sky: PALETTE.markerSky,
  glow: PALETTE.fairyWarm,
} as const;
export type HouseColour = keyof typeof HOUSE_COLOURS;
/** Lit from within. */
export const HOUSE_GLOWS: ReadonlySet<HouseColour> = new Set<HouseColour>(['glow', 'sky']);

/** The word after the `_` in a thing that is one shape in several colours. */
export const MIXED = 'mixed';
const WORDS = Object.keys(HOUSE_COLOURS) as HouseColour[];
const KEYS = 32;
/** The red a corner of such a thing is given in its source (the file keeps it linear), for the colour it is to have. */
export const colourKey = (word: HouseColour): number => (WORDS.indexOf(word) + 1) / KEYS;
/** The colour a corner of one has, from the red it was given; undefined for none of them. */
export const colourOfKey = (red: number): HouseColour | undefined => WORDS[Math.round(red * KEYS) - 1];
