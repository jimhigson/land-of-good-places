import { PALETTE } from '../style/bridge';

/** What a part of `mallStalls.glb` is painted: the stall's own first colour, or this one. */
interface Paint {
  readonly colour: number | 'accent';
  /** It stands in the shade of the roof, and is painted brighter for it, as the goods are (`shops/goods.ts`). */
  readonly bright?: true;
}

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
  floss_puff_pink: { colour: PALETTE.blossomPink },
  floss_puff_blue: { colour: PALETTE.markerSky },
  floss_skirt: { colour: 'accent' },
  floss_skirt_hem: { colour: PALETTE.buildingWall },
  floss_bowl: { colour: PALETTE.buildingWall },
  floss_rim: { colour: PALETTE.blossomPink },
  floss_head: { colour: PALETTE.markerPink },
  floss_wisp: { colour: PALETTE.blossomPink, bright: true },
  floss_pot: { colour: PALETTE.markerSky },
  floss_sticks: { colour: PALETTE.woodLight },
} as const satisfies Readonly<Record<string, Paint>>;
export type MallStallPart = keyof typeof MALL_STALL_PAINT;
