/**
 * **A kerb stone's sizes**, metres: read by the model
 * (`scripts/build-kerb-stones.mts` hands them to `art/sculta/kerb_stones.sculta`),
 * by what lays the stones and by what feet meet. Numbers only, so Node can read it without the park.
 */
/** From the paving's edge out over the lawn. */
export const KERB_WIDTH = 0.3;
/** Its top over the lawn: 8 cm over the paving's edge. */
export const KERB_TOP = 0.135;
/** How far it goes down into the ground. */
export const KERB_BASE = 0.09;
/** How long one is, as modelled and as near as a run divides. */
export const KERB_STONE = 0.5;
/** Between two. */
export const KERB_GAP = 0.024;
/** How far the stone reaches in under the paving's edge, so no lawn shows between. */
export const KERB_UNDER_PAVING = 0.012;
