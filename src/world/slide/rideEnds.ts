/**
 * **How a ride down the ginormous slide starts and ends** — the numbers every
 * rider of it is judged by, hers (`Building`) and the crowd's
 * (`roofRiders.ts`). Moved here out of `Building` so the crowd's ride reads
 * the same ones rather than a copy of them.
 */

/**
 * Metres of chute left clear behind her head where she is laid in it to set
 * off. Her **whole length** is on the chute, measured off her (`riderSpan`):
 * laid by her feet 0.3 m in, her head hung past the chute's top end with
 * nothing under it, fell, and folded her into the trough.
 */
export const SLIDE_BOARD_AT = 0.3;
/** Slower than this, m/s, she is going nowhere on the slide. */
export const SLIDE_STILL_SPEED = 0.2;
/**
 * Seconds going nowhere on the slide before the ride gives up and ends, into
 * the balls. She pushes herself along whenever she is slow, so only something
 * standing in the chute can hold her this long — and nothing should
 * (`nothingStandsInTheSlide`); this is so that if something ever does, she is
 * not left lying there.
 */
export const SLIDE_GIVE_UP = 3;

/**
 * **Out of the chute, she has come to rest once she is down to this**, m/s,
 * for {@link SLIDE_AT_REST_FOR}: lying in the balls, stopped by them. The ride
 * hands her back then, and she gets up from there (`Player.getUpFrom`) — it
 * used to hand her back at a wade, 1 m/s, still moving, stood upright in one
 * frame behind a wipe, and she seemed to appear at the bottom of the slide
 * (Jim, 14 December 2026).
 */
export const SLIDE_LANDED_SPEED = 0.4;
/** Seconds she must stay under {@link SLIDE_LANDED_SPEED} to have come to rest: the balls still settling round her nudge her. */
export const SLIDE_AT_REST_FOR = 0.3;
/**
 * Seconds out of the chute before the ride hands her back however fast she is
 * still going: a dead-man's handle, so a landing that somehow never slows her
 * (it always has) still ends.
 */
export const SLIDE_FLIGHT_PATIENCE = 5;

/**
 * How far clear of the trough's drawn floor the **lowest vertex** of a child
 * lying in the ginormous slide rests, in metres.
 *
 * This replaced `RECLINED_LIFT` (0.18 m on top of `RIDER_LIFT`), a constant set
 * for a backpack and never measured against the rest of her: on the canonical
 * ride a party hat's tip was 0.72 m through the trough and some vertex of her
 * was inside it on every one of 743 frames. The lift is now measured off her
 * own posed body at boarding (`Player.restingUnderside`), whatever she is
 * wearing, and lifted clear of the chute where each part of her actually is
 * (`SlideRide.restLift`) — so this is the only number left: two centimetres,
 * so she lies *on* the slide rather than hovering over it. `check:slide-rider`
 * measures every vertex of her against the bent chute and holds it at zero.
 */
export const TROUGH_REST_MARGIN = 0.02;

/**
 * How long a stretch of her body one underside point stands for, in metres.
 * A tenth of a metre of a 1.3 m child is thirteen or so points along her,
 * which is what `SlideRide.restLift` walks every frame.
 */
export const REST_BIN = 0.1;
