import { PALETTE } from '../../core/palette';

/** What colour each node of the planetarium's Sculta model is (`art/sculta/planetarium.sculta`). */
export const PLANETARIUM_COLOURS = {
  ext_plinth: PALETTE.stoneGrey,
  ext_drum: PALETTE.stonePinkLight,
  ext_cornice: PALETTE.markerLilac,
  ext_frame: PALETTE.markerLilac,
  ext_glass: PALETTE.fairyWarm,
  ext_dome: PALETTE.skyNightBottom,
  ext_star: PALETTE.markerLemon,
  ext_neck: PALETTE.markerLilac,
  ext_planet: PALETTE.fairyWarm,
  ext_ring: PALETTE.markerPink,
  // Not the wall's: one colour is one part to the ink line, and it drew none between them.
  ext_porch: PALETTE.stonePink,
  ext_door: PALETTE.skyNightBottom,
  ext_moon: PALETTE.markerLemon,
  ext_board: PALETTE.skyNightTop,
} as const;

export type PlanetariumNode = keyof typeof PLANETARIUM_COLOURS;
