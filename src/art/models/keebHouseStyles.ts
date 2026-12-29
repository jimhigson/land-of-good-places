import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
import { PALETTE } from '../../core/palette';

/**
 * What colour each part of Keeb-Kerb's house is (`art/sculta/keeb_house.sculta`).
 * The chimney's top is in his own four quarters, and the sprout on the roof is the one
 * on his head.
 */
export const KEEB_HOUSE_COLOURS = {
  ring: PALETTE.woodLight,
  dome: PALETTE.keebPlaster,
  arch: PALETTE.keebPlasterLight,
  hall: PALETTE.fairyWarm,
  chimney: PALETTE.stoneGreyMid,
  cap_topLeft: KEEB_KERB_LOOK.quarters[0],
  cap_topRight: KEEB_KERB_LOOK.quarters[1],
  cap_bottomRight: KEEB_KERB_LOOK.quarters[2],
  cap_bottomLeft: KEEB_KERB_LOOK.quarters[3],
  frame: PALETTE.keebHouseOrange,
  glass: PALETTE.fairyWarm,
  stem: KEEB_KERB_LOOK.sproutStem,
  leaf: KEEB_KERB_LOOK.sproutLeaf,
  grass: PALETTE.keebLeafDeep,
  door: PALETTE.keebHouseDoor,
  star: PALETTE.keebSpark,
} as const;

export type KeebHousePart = keyof typeof KEEB_HOUSE_COLOURS;
