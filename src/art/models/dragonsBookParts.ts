import { PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';
import type { PartStyle } from './libraryAssets';

/** Every part of `dragonsBook.glb` and its paint. The den is dim, so each has a little light of its own (`lift`). */
export const DRAGONS_BOOK_STYLES: Readonly<Record<string, PartStyle>> = {
  stand_post: { colour: PALETTE.woodDark, outline: 0.012, lift: 0.25 },
  stand_desk: { colour: PALETTE.wood, outline: 0.012, lift: 0.25 },
  book_cover: { colour: PALETTE.leafDeep, lift: 0.35, outline: 0.012 },
  book_pages: { colour: ART.cream, lift: 0.3 },
  book_gold: { colour: ART.helmetGold, lift: 0.55 },
  book_ribbon: { colour: PALETTE.flowerRed, lift: 0.25 },
  sign_wood: { colour: PALETTE.wood, outline: 0.008, lift: 0.25 },
  sign_words: { colour: PALETTE.ink },
  roll_bun: { colour: PALETTE.pathSand, outline: 0.008, lift: 0.25 },
  roll_ham: { colour: PALETTE.blossomPink },
  roll_cheese: { colour: PALETTE.flowerYellow, lift: 0.25 },
  wool_ball: { colour: PALETTE.flowerBlue, outline: 0.008, lift: 0.25 },
  lunch_box: { colour: PALETTE.flowerRed, outline: 0.008, lift: 0.25 },
  lunch_clasp: { colour: ART.cream, lift: 0.25 },
  beans_tin: { colour: PALETTE.keebBoingMetal, outline: 0.008, lift: 0.25 },
  beans_label: { colour: PALETTE.leafBlue, lift: 0.25 },
  beans_spill: { colour: PALETTE.fairyWarm, lift: 0.25 },
  phone_case: { colour: PALETTE.ink },
  phone_screen: { colour: PALETTE.skyDayBottom, lift: 0.5 },
  bale_hay: { colour: PALETTE.flowerYellow, outline: 0.008, lift: 0.25 },
  bale_string: { colour: PALETTE.woodDark, lift: 0.25 },
  glider_tub: { colour: ART.cream, outline: 0.008, lift: 0.25 },
  glider_sail: { colour: PALETTE.blossomPink, outline: 0.008 },
  plan_paper: { colour: ART.shine, outline: 0.006, lift: 0.25 },
  plan_marks: { colour: PALETTE.escalatorRail, lift: 0.25 },
  chips_tray: { colour: ART.shine, outline: 0.008, lift: 0.25 },
  chips_chips: { colour: PALETTE.flowerYellow, lift: 0.25 },
  chips_gravy: { colour: PALETTE.woodDark, lift: 0.25 },
  ship_hull: { colour: ART.shine, outline: 0.008, lift: 0.25 },
  ship_trim: { colour: PALETTE.flowerRed, lift: 0.25 },
  ship_window: { colour: PALETTE.skyDayBottom, lift: 0.5 },
};
