import { KID_HEIGHT } from './kidHeight';

/**
 * **The room a shopkeeper needs**, metres, and the one owner of it: what is
 * built round one is sized from here, and `chipStallRoom.test.ts` holds both the
 * room and the drawn keeper to it. Data only. After a change: `pnpm run sculpt:chip-stall`.
 *
 * Of a child's build and a little taller than her (Jim, 27 Dec 2026).
 */
const AGAINST_HER = 1.08;
/** From their feet to the top of their head, no hat on. */
export const KEEPER_HEIGHT = KID_HEIGHT * AGAINST_HER;
/** To the tip of the tallest hat they wear, December's. */
export const KEEPER_TOP = 2.84 * AGAINST_HER;
/** From the line they turn on to the furthest of them, turned any way: a child's hair is further out than her elbows. */
export const KEEPER_ROUND = 0.9 * AGAINST_HER;
/** Where a counter comes to on them. */
export const KEEPER_WAIST = 0.5 * AGAINST_HER;
