/**
 * **The ground the park keeps for the log flume** — a leaf, read by the park's
 * size (`plotRadii.ts`), its manifest and the Skyride's route. The circle holds
 * the whole channel (`circuit.ts`), the pool and the station;
 * `check:log-flume` measures that it does.
 */
export const FLUME_PLOT_ID = 'logFlume';
/** The plot's middle in the ride's own frame. */
export const FLUME_PLOT_CENTRE = { x: 0.1, z: 0.3 } as const;
export const FLUME_FOOTPRINT_RADIUS = 19.5;
export const FLUME_BOUNDING_RADIUS = FLUME_FOOTPRINT_RADIUS + 0.5;
/**
 * How far from the plot's middle her walk in from the path ends: the foot of
 * the station's stairs (`TWO_WAY_STAIRS`: 14.19 m out).
 */
export const FLUME_STAIRS_REACH = 14.2;
