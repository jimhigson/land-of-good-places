import { PALETTE } from '../style/bridge';

/** What a part of `mallStalls.glb` is painted: the stall's own first colour, or this one. */
export interface StallPaint {
  readonly colour: number | 'accent';
  /** It stands in the shade of the roof, and is painted brighter for it, as the goods are (`shops/goods.ts`). */
  readonly bright?: true;
  /**
   * It is on the counter's front, and worn on the boards behind the stall too:
   * that is the side some stalls are seen from. Its own back is left out.
   */
  readonly front?: true;
}

const FRONT = { front: true } as const;

/** Every part of `mallStalls.glb`, and its paint. `frame_*` is the frame the stalls share; the rest is named after its stall. */
export const MALL_STALL_PAINT = {
  frame_carcass: { colour: 'accent' },
  frame_ends: { colour: 'accent' },
  frame_top: { colour: PALETTE.buildingWall, bright: true },
  frame_back: { colour: PALETTE.buildingWall, bright: true },
  frame_shelf: { colour: PALETTE.wood },
  frame_upright: { colour: PALETTE.woodDark },
  frame_sign_panel: { colour: 'accent' },
  frame_sign_rails: { colour: 'accent' },
  frame_sign_stiles: { colour: 'accent' },

  floss_cloth: { colour: 'accent' },
  floss_tape: { colour: PALETTE.blossomWhite },
  floss_hem: { colour: PALETTE.blossomWhite },
  floss_tips: { colour: PALETTE.markerPink },
  floss_pole: { colour: PALETTE.buildingWall },
  floss_twist: { colour: PALETTE.markerPink },
  floss_posts: { colour: PALETTE.buildingWall },
  floss_caps: { colour: PALETTE.markerPink },
  floss_skirt: { colour: 'accent', ...FRONT },
  floss_skirt_hem: { colour: PALETTE.buildingWall, ...FRONT },
  floss_bowl: { colour: PALETTE.buildingWall },
  floss_rim: { colour: PALETTE.blossomPink },
  floss_wisp: { colour: PALETTE.blossomPink, bright: true },
  floss_pot: { colour: PALETTE.markerSky },
  floss_sticks: { colour: PALETTE.woodLight },

  toy_shingles: { colour: 'accent' },
  toy_trim: { colour: PALETTE.blossomWhite },
  toy_post: { colour: PALETTE.woodDark },
  toy_sign_post: { colour: PALETTE.wood },
  toy_brick_white: { colour: PALETTE.blossomWhite, ...FRONT },
  toy_brick_pink: { colour: 'accent', ...FRONT },
  toy_mark_pink: { colour: 'accent', ...FRONT },
  toy_mark_white: { colour: PALETTE.blossomWhite, ...FRONT },
  toy_plinth: { colour: PALETTE.blossomWhite, ...FRONT },
  toy_chest: { colour: PALETTE.woodLight },
  toy_lid: { colour: PALETTE.woodLight },
  toy_strap: { colour: PALETTE.woodDark },

  balloon_pole: { colour: 'accent' },
  balloon_ribbon: { colour: PALETTE.markerLemon },
  balloon_bow: { colour: PALETTE.markerLemon },
  balloon_swag: { colour: PALETTE.markerLemon, ...FRONT },
  balloon_rosette: { colour: PALETTE.blossomWhite, ...FRONT },
  balloon_button: { colour: 'accent', ...FRONT },
  balloon_foot: { colour: PALETTE.markerLemon, ...FRONT },
  balloon_weight: { colour: PALETTE.markerSky },

  ice_cloth_mint: { colour: 'accent' },
  ice_cloth_white: { colour: PALETTE.blossomWhite },
  ice_icing: { colour: PALETTE.blossomWhite },
  ice_post: { colour: PALETTE.woodDark },
  ice_hoop: { colour: PALETTE.woodDark },
  ice_sign_post: { colour: PALETTE.wood },
  ice_wafer: { colour: PALETTE.blossomWhite, ...FRONT },
  ice_box: { colour: PALETTE.woodLight },
  ice_lid: { colour: PALETTE.woodLight },
  ice_tray: { colour: PALETTE.buildingWall },
  ice_scoop: { colour: PALETTE.markerPink },

  hat_planks: { colour: 'accent' },
  hat_pelmet: { colour: PALETTE.woodDark },
  hat_post: { colour: PALETTE.woodDark },
  hat_fret: { colour: PALETTE.woodDark },
  hat_sign_post: { colour: PALETTE.wood },
  hat_panel: { colour: 'accent', ...FRONT },
  hat_band: { colour: PALETTE.woodDark, ...FRONT },
  hat_buckle: { colour: PALETTE.flowerYellow, ...FRONT },
  hat_dresser: { colour: PALETTE.woodLight },
  hat_block: { colour: PALETTE.markerLilac },
  hat_stem: { colour: PALETTE.woodDark },
  hat_foot: { colour: PALETTE.markerLilac },

  pet_post: { colour: 'accent' },
  pet_rope: { colour: PALETTE.woodDark },
  pet_flag_lemon: { colour: PALETTE.markerLemon },
  pet_flag_sky: { colour: PALETTE.markerSky },
  pet_picket: { colour: PALETTE.markerSky },
  pet_grass: { colour: PALETTE.grassLight },
  pet_crate: { colour: PALETTE.wood },
  pet_batten: { colour: PALETTE.woodDark },
  pet_paw: { colour: PALETTE.markerSky, ...FRONT },
  pet_foot: { colour: PALETTE.markerSky, ...FRONT },

  egg_cloth: { colour: 'accent' },
  egg_beam: { colour: 'accent' },
  egg_pennants: { colour: PALETTE.markerLemon },
  egg_post: { colour: PALETTE.woodDark },
  egg_sign_post: { colour: PALETTE.wood },
  egg_shell: { colour: PALETTE.markerLemon, ...FRONT },
  egg_basket: { colour: PALETTE.wood },
  egg_weave: { colour: PALETTE.woodLight },
  egg_little: { colour: PALETTE.blossomWhite },
  egg_spot: { colour: PALETTE.markerPink },

  shirt_pencil_post: { colour: PALETTE.flowerYellow },
  shirt_ferrule: { colour: PALETTE.stoneGrey },
  shirt_rubber: { colour: PALETTE.markerPink },
  shirt_rail: { colour: PALETTE.woodDark },
  shirt_flat: { colour: PALETTE.blossomWhite, bright: true },
  shirt_peg: { colour: PALETTE.woodLight },
  shirt_easel: { colour: PALETTE.wood },
  shirt_jar: { colour: PALETTE.markerLilac },
  shirt_brush: { colour: PALETTE.woodLight },
  shirt_bristle: { colour: PALETTE.markerPink },
  shirt_pot: { colour: PALETTE.blossomWhite },
  shirt_paint: { colour: PALETTE.flowerRed },
  shirt_run_pink: { colour: PALETTE.markerPink, ...FRONT },
  shirt_run_lemon: { colour: PALETTE.flowerYellow, ...FRONT },
  shirt_run_sky: { colour: PALETTE.leafMid, ...FRONT },
} as const satisfies Readonly<Record<string, StallPaint>>;
export type MallStallPart = keyof typeof MALL_STALL_PAINT;
