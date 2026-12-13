/**
 * What every room's ceiling solid is named with (`<room> ceiling (not
 * drawn)`): the census's cue, and the route map's — a ceiling's top is not
 * a floor (`physics/shapes.ts`). Its own module, with nothing in it, so the
 * physics can ask without importing the ceilings' rules (`world/ceilings.ts`,
 * which owns it and re-exports it).
 */
export const CEILING_SUFFIX = 'ceiling (not drawn)';
