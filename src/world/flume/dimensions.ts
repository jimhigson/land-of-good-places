/**
 * **The log flume's boats, channel and pool, in numbers** — one owner for the
 * drawn pieces (`art/sculta/log_flume.sculta`), the course, the seats and the
 * clearances. Metres. A height is over the water's surface where the log
 * floats, unless it says otherwise.
 */

/** A log: half its width and length, how deep it sits, and the top of its side: low, so she is seen in it. */
export const FLUME_LOG_HALF_WIDTH = 1;
export const FLUME_LOG_HALF_LENGTH = 1.7;
export const FLUME_LOG_DRAUGHT = 0.26;
export const FLUME_LOG_SIDE = 0.6;
/** A seated rider's feet, each seat's distance from the middle, and the two rows along the log. */
export const FLUME_FEET = -0.06;
export const FLUME_SEAT_X = 0.45;
export const FLUME_ROWS = [0.3, -0.75] as const;
/** The space a log and its riders sweep: a child's head at the top of it. */
export const FLUME_ENVELOPE = { halfWidth: FLUME_LOG_HALF_WIDTH + 0.12, ahead: FLUME_LOG_HALF_LENGTH, above: 2.05, below: FLUME_LOG_DRAUGHT } as const;

/** The channel: half the water's width, its walls and the ribs round them, its floor under the water and its rim over it. */
export const FLUME_CHANNEL_HALF = 1.36;
export const FLUME_WALL = 0.12;
export const FLUME_RIB = 0.08;
export const FLUME_FLOOR = -0.36;
export const FLUME_FLOOR_THICK = 0.12;
export const FLUME_RIM = 0.36;
/** The channel's outside, ribs and all. */
export const FLUME_OUTSIDE = FLUME_CHANNEL_HALF + FLUME_WALL + FLUME_RIB;
/** The length of channel each modelled bay is. */
export const FLUME_BAY = 0.75;

/** The pool's rim over its water: she hops it from the lawn and from the pool alike. */
export const FLUME_POOL_RIM = 0.32;
export const FLUME_POOL_WALL = 0.5;

/** The platform she boards from: its top over the water, its edges across, its half-length. */
export const FLUME_DECK_RISE = 0.42;
export const FLUME_DECK_GAP = 0.04;
export const FLUME_DECK_DEPTH = 2.6;
export const FLUME_DECK_HALF = 6;

/** A trestle's post, half its thickness. */
export const FLUME_POST = 0.17;
