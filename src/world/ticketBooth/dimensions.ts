/**
 * **The shared ticket booth's sizes**, metres: the one owner, read by the
 * sculpt script (`scripts/sculpt-ticket-booth.mts`), by the ground it claims
 * and by the spot chosen for it (`spots.ts`). Data only.
 */
export const TICKET_BOOTH_WIDTH = 2.1;
export const TICKET_BOOTH_DEPTH = 1.6;
export const TICKET_BOOTH_WALL_TOP = 2.7;
export const TICKET_BOOTH_SILL = 1.2;
export const TICKET_BOOTH_WINDOW_TOP = 2.42;
export const TICKET_BOOTH_WINDOW_WIDTH = 1.5;
/** The floor inside, over the ground. */
export const TICKET_BOOTH_FLOOR = 0.15;
/** How far the plinth stands proud of the walls all round. */
export const TICKET_BOOTH_PLINTH_PROUD = 0.1;
/** How far the ticket ledge reaches out of the front wall. */
export const TICKET_BOOTH_LEDGE = 0.3;
/** The step its keeper stands on: her chin just over the ledge, whatever the sill. */
export const TICKET_BOOTH_KEEPER = TICKET_BOOTH_SILL - 0.88;
/** How far the awning reaches out of the front wall. */
export const TICKET_BOOTH_AWNING = 0.6;

/** The name board over the roof, or over any ride's own way in. */
export const RIDE_SIGN_WIDTH = 3.7;
export const RIDE_SIGN_HEIGHT = 1.35;
export const RIDE_SIGN_THICKNESS = 0.14;
/** The board's foot over the booth's roof, on its two short posts. */
export const RIDE_SIGN_LIFT = 0.22;

/** How far in front of the booth's middle she stands: clear of the awning, with room for the paving that ends there. */
export const TICKET_BOOTH_STAND = 3.05;
