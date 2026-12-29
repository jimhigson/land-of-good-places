import { PALETTE } from '../../core/palette';

/** What each part of `spaceAlien.glb` is painted: the game's paint, and the review picture's (`scripts/sculpt-space-alien.mts`). */
export const SPACE_ALIEN_COLOURS = {
  head: PALETTE.markerMint,
  ears: PALETTE.markerMint,
  hand: PALETTE.markerMint,
  stalks: PALETTE.buildingTrimDeep,
  bobbles: PALETTE.markerLemon,
  suit: PALETTE.markerPink,
  collar: PALETTE.stonePinkLight,
  cuff: PALETTE.stonePinkLight,
  hull: PALETTE.markerSky,
  belly: PALETTE.buildingRoofDeep,
  lip: PALETTE.markerLilac,
} as const;
