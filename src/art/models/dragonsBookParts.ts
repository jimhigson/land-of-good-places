import { PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';
import type { PartStyle } from './libraryAssets';

/** Every part of `dragonsBook.glb` and its paint. */
export const DRAGONS_BOOK_STYLES: Readonly<Record<string, PartStyle>> = {
  stand_post: { colour: PALETTE.woodDark, outline: 0.012 },
  stand_desk: { colour: PALETTE.wood, outline: 0.012 },
  book_cover: { colour: PALETTE.leafDeep, outline: 0.012 },
  book_pages: { colour: ART.cream },
  book_gold: { colour: ART.helmetGold, lift: 0.35 },
  book_ribbon: { colour: PALETTE.flowerRed },
  sign_wood: { colour: PALETTE.wood, outline: 0.008 },
  sign_words: { colour: PALETTE.ink },
  roll_bun: { colour: PALETTE.pathSand, outline: 0.008 },
  roll_ham: { colour: PALETTE.blossomPink },
  roll_cheese: { colour: PALETTE.flowerYellow },
  wool_ball: { colour: PALETTE.flowerBlue, outline: 0.008 },
  lunch_box: { colour: PALETTE.flowerRed, outline: 0.008 },
  lunch_clasp: { colour: ART.cream },
  beans_tin: { colour: PALETTE.keebBoingMetal, outline: 0.008 },
  beans_label: { colour: PALETTE.leafBlue },
  beans_spill: { colour: PALETTE.fairyWarm },
  phone_case: { colour: PALETTE.ink },
  phone_screen: { colour: PALETTE.skyDayBottom, lift: 0.5 },
  bale_hay: { colour: PALETTE.flowerYellow, outline: 0.008 },
  bale_string: { colour: PALETTE.woodDark },
  glider_tub: { colour: ART.cream, outline: 0.008 },
  glider_sail: { colour: PALETTE.blossomPink, outline: 0.008 },
  plan_paper: { colour: ART.shine, outline: 0.006 },
  plan_marks: { colour: PALETTE.escalatorRail },
  chips_tray: { colour: ART.shine, outline: 0.008 },
  chips_chips: { colour: PALETTE.flowerYellow },
  chips_gravy: { colour: PALETTE.woodDark },
  ship_hull: { colour: ART.shine, outline: 0.008 },
  ship_trim: { colour: PALETTE.flowerRed },
  ship_window: { colour: PALETTE.skyDayBottom, lift: 0.5 },
};
