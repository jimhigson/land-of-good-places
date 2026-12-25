import { PALETTE } from '../../core/palette';

/**
 * **The picnic area's colours**, one entry per node in `picnicArea.glb`, which
 * carries shape only (ASSET_MANIFEST.md). `art/models/picnicArea.ts` paints
 * the game's furniture from it and `scripts/sculpt-picnic-area.mts` the review
 * render, so the two cannot disagree. Data only.
 */
export interface PicnicPartStyle {
  readonly colour: number;
  /** Inverted-hull outline thickness in metres, or omitted for none. */
  readonly outline?: number;
  /** Lit from inside: glows its own colour at night. */
  readonly glows?: boolean;
}

export const PICNIC_AREA_STYLES: Readonly<Record<string, PicnicPartStyle>> = {
  table_top: { colour: PALETTE.woodLight, outline: 0.018 },
  table_bench_front: { colour: PALETTE.woodLight, outline: 0.018 },
  table_bench_back: { colour: PALETTE.woodLight, outline: 0.018 },
  table_frame: { colour: PALETTE.wood, outline: 0.015 },

  food_plate: { colour: PALETTE.blossomWhite, outline: 0.01 },
  food_melon: { colour: PALETTE.flowerRed },
  food_rind: { colour: PALETTE.leafMid },
  food_jug: { colour: PALETTE.markerLemon, outline: 0.012 },
  food_cups: { colour: PALETTE.markerSky, outline: 0.01 },

  lantern_pole: { colour: PALETTE.woodDark, outline: 0.015 },
  lantern_globe: { colour: PALETTE.fairyWarm, glows: true },
  lantern_caps: { colour: PALETTE.stonePinkDark },

  sign_post: { colour: PALETTE.wood, outline: 0.018 },
  sign_board: { colour: 0x4b4a86, outline: 0.02 },
  sign_rim: { colour: PALETTE.woodLight, outline: 0.015 },
  sign_burst: { colour: PALETTE.markerLemon },
  sign_burst_pink: { colour: PALETTE.markerPink },
  sign_burst_mint: { colour: PALETTE.markerMint },

  rockets_crate: { colour: PALETTE.wood, outline: 0.018 },
  rockets_bodies: { colour: PALETTE.markerPink, outline: 0.012 },
  rockets_bodies_blue: { colour: PALETTE.markerSky, outline: 0.012 },
  rockets_noses: { colour: PALETTE.markerLemon, outline: 0.012 },
  rockets_sticks: { colour: PALETTE.woodLight },

  rug_cloth: { colour: PALETTE.stonePinkLight },
  rug_stripes: { colour: PALETTE.markerPink },
  basket_body: { colour: PALETTE.wood, outline: 0.015 },
  basket_lid: { colour: PALETTE.woodLight, outline: 0.012 },
  basket_handle: { colour: PALETTE.woodDark, outline: 0.01 },
};
