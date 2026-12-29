import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import type { Sauce } from './saucePlan';

/** On the chips, and in its bottle. */
export const SAUCE_COLOURS = { ketchup: 0xd8232c, mayo: 0xfff3cf, spicy: 0xf27a1a } as const satisfies Record<Sauce, number>;

export const SALT_COLOUR = 0xffffff;

/** What colour each part of `chipStall.glb` is, and so which parts it must have. */
export const CHIP_STALL_COLOURS = {
  box: 0xe0393f,
  inside: 0xf0b888,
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
  table_top: ART.cream,
  table_post: PALETTE.wood,
  parasol_red: 0xe0393f,
  parasol_white: ART.cream,
  carton_box: 0xe0393f,
  carton_white: ART.cream,
  chip: 0xffc93f,
  chip_half: 0xffc93f,
  far_ketchup: SAUCE_COLOURS.ketchup,
  far_ketchup_cap: ART.cream,
  far_mayo: SAUCE_COLOURS.mayo,
  far_mayo_cap: 0x3f7fd0,
  far_spicy: SAUCE_COLOURS.spicy,
  far_spicy_cap: 0x4f9c45,
  far_salt: 0xbfe6f5,
  far_salt_cap: 0xaeb6c4,
} as const;
export type ChipStallPart = keyof typeof CHIP_STALL_COLOURS;

/** …and of `sauceBottles.glb`. */
export const BOTTLE_COLOURS = {
  ketchup_body: SAUCE_COLOURS.ketchup,
  ketchup_cap: ART.cream,
  ketchup_label: ART.cream,
  ketchup_tomato: 0xe0393f,
  ketchup_leaf: 0x4f9c45,
  mayo_body: SAUCE_COLOURS.mayo,
  mayo_cap: 0x3f7fd0,
  mayo_label: 0x3f7fd0,
  mayo_egg: 0xffffff,
  mayo_yolk: 0xffc93f,
  spicy_body: SAUCE_COLOURS.spicy,
  spicy_cap: 0x4f9c45,
  spicy_label: 0xffdc74,
  spicy_chilli: 0xd8232c,
  spicy_stalk: 0x4f9c45,
  salt_body: 0xbfe6f5,
  salt_cap: 0xaeb6c4,
  salt_holes: 0x4a3a52,
  salt_label: 0x3f7fd0,
  salt_crystal: 0xffffff,
} as const;

/** How much of their own colour things in the stall, and who keeps it, show in its shade. */
export const LAMP = 0.45;
