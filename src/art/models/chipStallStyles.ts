import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';

/** What colour each part of `chipStall.glb` is, and so which parts it must have. */
export const CHIP_STALL_COLOURS = {
  box: 0xe0393f,
  inside: 0x4a2b33,
  stripe_blue: 0x3f7fd0,
  stripe_white: ART.cream,
  counter: PALETTE.woodLight,
  awning_red: 0xe0393f,
  awning_white: ART.cream,
  awning_blue: 0x3f7fd0,
  chips_gold: 0xffc93f,
  chips_pale: 0xffdc74,
  chips_brown: 0xf2ae2e,
  chips_bed: 0xd99a24,
  heap_ketchup: 0xd8232c,
  table_top: ART.cream,
  table_post: PALETTE.wood,
  parasol_red: 0xe0393f,
  parasol_white: ART.cream,
  carton_box: 0xe0393f,
  carton_white: ART.cream,
  chip: 0xffc93f,
  chip_half: 0xffc93f,
  chip_sauce: 0xd8232c,
  pot: ART.cream,
  pot_sauce: 0xd8232c,
} as const;
export type ChipStallPart = keyof typeof CHIP_STALL_COLOURS;
