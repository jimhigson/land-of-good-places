import { TWO_ABREAST } from '../../core/constants';

/**
 * **The slide steps' sizes**, metres: read by the model
 * (`scripts/build-slide-steps.mts` hands them to `art/sculta/slide_steps.sculta`),
 * by what stands it on each roof (`steps.ts`, `art/models/slideSteps.ts`) and by
 * nobody's copy. Numbers only, so Node can read it without the park.
 *
 * The flight falls a metre for every metre along (45°): steep, as a
 * playground slide's is, and under the 50° she walks up.
 */
/** The platform she sits down on, front to back. */
export const STEPS_PLATFORM_LENGTH = 1.5;
/** The platform's slab, and how far its round front runs on under the chute. */
export const STEPS_PLATFORM_THICK = 0.12;
export const STEPS_PLATFORM_LIP = 0.35;
/** The handrail's middle over the platform and over the slope, and the lower rail's. */
export const STEPS_RAIL_HEIGHT = 1.18;
/** Over her step up, or she steps onto it and over the handrail. */
export const STEPS_LOW_RAIL_HEIGHT = 0.65;
/** Half as thick as the handrail is through. */
export const STEPS_RAIL_RADIUS = 0.042;
/** How deep a stringer is, straight down, and how thick across. */
export const STEPS_STRINGER_DEPTH = 0.3;
export const STEPS_STRINGER_THICK = 0.1;
/**
 * Half the width over the stringers, the handrails standing on their middles:
 * two can pass between them (Jim, 31 Dec 2026, of the Rollercoaster's, and of
 * these after them; they were 1.9 m wide, the chute's own width).
 */
export const STEPS_HALF_WIDTH = TWO_ABREAST / 2 + STEPS_RAIL_RADIUS + STEPS_STRINGER_THICK / 2;
/** How far from the middle the handrails stop across the platform's front, beside the chute she goes down. */
export const STEPS_FRONT_RAIL_TO = 1.03;
/** About how far apart the treads are, up and along. */
export const STEPS_TREAD_RISE = 0.27;
/** How thick a tread is. */
export const STEPS_TREAD_THICK = 0.06;
/** How far from the middle the poles stand. */
export const STEPS_POLE_ACROSS = STEPS_HALF_WIDTH - 0.07;
/** The rise the model is drawn at; the game lengthens it from there (`art/models/slideSteps.ts`). */
export const STEPS_MODEL_RISE = 2;
