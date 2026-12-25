import { PALETTE } from '../../core/palette';

/** What colour each node of the log flume's Sculta model is (`art/sculta/log_flume.sculta`). */
export const FLUME_COLOURS = {
  bay_wall: PALETTE.woodLight,
  bay_rib: PALETTE.wood,
  bay_rim: PALETTE.woodDark,
  belt_strap: PALETTE.stoneGreyDark,
  belt_cleat: PALETTE.slideChute,
  log_bark: PALETTE.bark,
  log_sawn: PALETTE.woodLight,
  log_ring: PALETTE.woodDark,
  log_leaf: PALETTE.leafMid,
  log_seat: PALETTE.markerMint,
  log_grip: PALETTE.slideChute,
  house_post: PALETTE.wood,
  house_roof: PALETTE.markerPink,
  house_wheel: PALETTE.slideChute,
  duck_body: PALETTE.flowerYellow,
  duck_bill: PALETTE.slideChuteDeep,
  duck_eye: PALETTE.ink,
  beaver_fur: PALETTE.woodDark,
  beaver_muzzle: PALETTE.signBoard,
  beaver_dark: PALETTE.ink,
  beaver_teeth: PALETTE.waterFoam,
  post_bark: PALETTE.wood,
} as const;

export type FlumeNode = keyof typeof FLUME_COLOURS;
