import { PALETTE } from '../../core/palette';

/**
 * **The ferris wheel ticket kiosk's colours**, one entry per node in
 * `ferrisKiosk.glb`. The `.glb` carries shape only (ASSET_MANIFEST.md, "The GLB
 * carries geometry and nothing else"); this table is the one place its colours
 * live. `art/models/ferrisKiosk.ts` paints the game's kiosk from it, and
 * `scripts/sculpt-ferris-kiosk.mts` paints the review render from it, so the
 * picture and the park cannot disagree.
 *
 * Every colour is one the space wheel is built from (`spaceWheel.ts`,
 * `wheelProp.ts`): the launch pad's grey for its floor, the legs' cream, the
 * rims' violet, the braces' pink, and a ringed planet on its roof. That is most
 * of what makes it read as part of the ride rather than a stall stood beside it.
 *
 * Data only — no imports but the palette — so the sculpt script can read it.
 */
export interface FerrisKioskPartStyle {
  readonly colour: number;
}

export const FERRIS_KIOSK_STYLES: Readonly<Record<string, FerrisKioskPartStyle>> = {
  // The launch pad's top: its floor is the pier's carried on.
  ferris_kiosk_plinth: { colour: PALETTE.stoneGreyLight },
  ferris_kiosk_walls: { colour: PALETTE.buildingWall },
  // Darker inside, so the window is a hole with somebody in it.
  ferris_kiosk_lining: { colour: PALETTE.skyDawnTop },
  ferris_kiosk_posts: { colour: PALETTE.trampolinePad },
  ferris_kiosk_fins: { colour: PALETTE.slideRail },
  ferris_kiosk_ledge: { colour: PALETTE.markerLemon },
  ferris_kiosk_eave: { colour: PALETTE.slideRail },
  ferris_kiosk_roof: { colour: PALETTE.trampolinePad },
  ferris_kiosk_mast: { colour: PALETTE.buildingWall },
  ferris_kiosk_finial: { colour: PALETTE.slideChute },
  ferris_kiosk_ring: { colour: PALETTE.markerLilac },
  ferris_gate_pad: { colour: PALETTE.trampolinePad },
  ferris_gate_post: { colour: PALETTE.buildingWall },
  ferris_gate_bands: { colour: PALETTE.trampolinePad },
  ferris_gate_nose: { colour: PALETTE.slideRail },
  ferris_gate_beam: { colour: PALETTE.slideRail },
};
