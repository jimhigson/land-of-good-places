import { PALETTE } from '../../core/palette';

/**
 * **The ferris wheel ticket kiosk's colours**, one entry per node in
 * `ferrisKiosk.glb`. The `.glb` carries shape only (ASSET_MANIFEST.md, "The GLB
 * carries geometry and nothing else"); this table is the one place its colours
 * live. `art/models/ferrisKiosk.ts` paints the game's kiosk from it, and
 * `scripts/sculpt-ferris-kiosk.mts` paints the review render from it, so the
 * picture and the park cannot disagree.
 *
 * Every colour is one the wheel itself is built from (`wheelProp.ts`): its
 * stone-pink frame, the deeper pink of its feet and braces, its cream mast,
 * its lilac rails and finial, its wooden deck — the kiosk's floor is the deck's
 * wood carried on round the corner. That is most of what makes it read as part
 * of the ride rather than a stall stood beside it.
 *
 * Data only — no imports but the palette — so the sculpt script can read it.
 */
export interface FerrisKioskPartStyle {
  readonly colour: number;
  /** Inverted-hull outline thickness in metres, or omitted for none. */
  readonly outline?: number;
}

export const FERRIS_KIOSK_STYLES: Readonly<Record<string, FerrisKioskPartStyle>> = {
  // The deck's wood: the kiosk's floor is the deck carried on round the corner.
  ferris_kiosk_plinth: { colour: PALETTE.wood, outline: 0.02 },
  ferris_kiosk_walls: { colour: PALETTE.buildingWall, outline: 0.02 },
  // Darker inside, so the window is a hole with somebody in it.
  ferris_kiosk_lining: { colour: PALETTE.woodDark },
  ferris_kiosk_posts: { colour: PALETTE.stonePink, outline: 0.018 },
  ferris_kiosk_ledge: { colour: PALETTE.wood, outline: 0.015 },
  ferris_kiosk_eave: { colour: PALETTE.stonePinkDark, outline: 0.02 },
  ferris_kiosk_roof: { colour: PALETTE.markerLilac, outline: 0.02 },
  ferris_kiosk_mast: { colour: PALETTE.buildingWall, outline: 0.012 },
  ferris_kiosk_finial: { colour: PALETTE.markerLilac, outline: 0.012 },
};
