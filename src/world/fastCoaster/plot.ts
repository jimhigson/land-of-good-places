/**
 * **The ground the park keeps for the fast coaster** — a leaf, read by the
 * park's size (`plotRadii.ts`), its manifest and the Skyride's route. The
 * circle holds the whole circuit (`circuit.ts`), a car's half-width out from
 * the track, and the station; `check:fast-coaster` measures that it does.
 */
export const FAST_COASTER_PLOT_ID = 'fastCoaster';
/** The plot's middle in the ride's own frame. */
export const FAST_PLOT_CENTRE = { x: 0.5, z: 1.5 } as const;
export const FAST_FOOTPRINT_RADIUS = 28.6;
export const FAST_BOUNDING_RADIUS = FAST_FOOTPRINT_RADIUS + 0.5;
/** How far from the plot's middle her walk in from the path ends: the foot of the station's stairs. */
export const FAST_STAIRS_REACH = 20.3;
