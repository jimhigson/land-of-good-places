import { CHILD_FOOTPRINT } from '../../../art/models/kid';

/** What the rest of the crowd has to know of children going about together before that is here (`part.ts`). */

/** How far apart two of them keep, metres: room for both heads, and past the crowd's own stepping aside. */
export const APART = CHILD_FOOTPRINT + 0.1;
/** How far off is still "here", metres, for a spot with nothing overhead (`openSky.ts`). */
export const FURTHEST = 24;
/** How high the visitors fly, metres over the ground: among the tree tops and the lower roofs, where she sees them from the paths. She may go higher. */
export const VISITORS_FLY_CEILING = 12;
