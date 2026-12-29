import { PALETTE } from '../../core/palette';
import { KEEB_KERB_LOOK } from '../keebKerb/look';

/** Every colour in `art/sculta/keeb_dinner.sculta` and `keeb_stories.sculta`, by the word its parts end in. */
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
