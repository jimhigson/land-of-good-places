import { CART_ENVELOPE } from '../../coaster/cart';
import { WINDOW_HALF_WIDTH } from '../cruiserWindow';
import type { CastlePass } from './pass';

/** From the track's middle line to the foot of either stage: clear of the window's stone surround. */
export const SHOW_STAGE_GAP = WINDOW_HALF_WIDTH + 0.35;
/** Nothing on show comes nearer the cars' own sweep than this, metres. */
export const SHOW_CLEARANCE = 0.9;
/** How far off the middle line the front row stands: a plinth's half and its halberd clear of the cars. */
export const FRONT_ROW = Math.max(SHOW_STAGE_GAP + 0.72, CART_ENVELOPE.halfWidth + SHOW_CLEARANCE + 0.95);
/** Where the front rows stand, along the way she goes: a knight on one side and a suit on the other, so that she meets the knights one at a time. */
export const ALONG = [-7.8, -4.8, -1.8, 1.2, 4.2, 7.4] as const;

/** Where each knight stands, castle-local, in the order the ride comes to them: what the show stands them on and the ride pauses at. */
export function knightsStand(pass: CastlePass): { readonly x: number; readonly z: number; readonly side: 1 | -1 }[] {
  return ALONG.map((ahead, i) => {
    const x = ahead * pass.along;
    const side = i % 2 === 0 ? -1 : 1;
    return { x, z: pass.zAt(x) + side * FRONT_ROW, side };
  });
}
