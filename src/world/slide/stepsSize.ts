/**
 * **The slide steps' sizes**, metres: read by the model
 * (`scripts/build-slide-steps.mts` hands them to `art/sculta/slide_steps.sculta`),
 * by what stands it on each roof (`steps.ts`, `art/models/slideSteps.ts`) and by
 * nobody's copy. Numbers only, so Node can read it without the park.
 *
 * The flight falls a metre for every metre along (45°): steep, as a
 * playground slide's is, and under the 50° she walks up.
 */
/** Half the width over the stringers: the chute's own. */
export const STEPS_HALF_WIDTH = 0.95;
/** The platform she sits down on, front to back. */
export const STEPS_PLATFORM_LENGTH = 1.5;
/** The platform's slab, and how far its round front runs on under the chute. */
export const STEPS_PLATFORM_THICK = 0.12;
export const STEPS_PLATFORM_LIP = 0.35;
/** The handrail's middle over the platform and over the slope, and the lower rail's. */
export const STEPS_RAIL_HEIGHT = 0.9;
export const STEPS_LOW_RAIL_HEIGHT = 0.45;
/** How deep a stringer is, straight down, and how thick across. */
export const STEPS_STRINGER_DEPTH = 0.3;
export const STEPS_STRINGER_THICK = 0.1;
/** About how far apart the treads are, up and along. */
export const STEPS_TREAD_RISE = 0.27;
/** How thick a tread is. */
export const STEPS_TREAD_THICK = 0.06;
/** How far from the middle the poles stand. */
export const STEPS_POLE_ACROSS = 0.88;
/** The rise the model is drawn at; the game lengthens it from there (`art/models/slideSteps.ts`). */
export const STEPS_MODEL_RISE = 2;
