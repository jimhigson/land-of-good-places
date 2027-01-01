/**
 * **When two fingers become a pinch.** The one owner of that question for the
 * park, as `tapGesture.ts` is of what a tap is.
 *
 * Two fingers on the glass used to be a pinch the moment the second touched
 * it, and neither could be a tap from then on. Jim, 1 January 2027: *"Already
 * in single player, children struggle to not press [the screen] in a second
 * location by accident and their real taps don't get registered."* The second
 * location is usually the thumb of the hand that holds the phone, resting on
 * the edge of the picture, and it ate every tap the other hand made.
 *
 * So a pinch is now something two fingers **do**, not something they are:
 *
 * 1. one of them has moved further than a tap may (`TAP_MAX_DRIFT_PX`, so a
 *    finger that could still be a tap can never start a pinch on its own);
 * 2. the other is not resting: it has moved too, if less;
 * 3. and the gap between them has changed.
 *
 * All three are measured from where each finger was when the later of the two
 * came down, so a thumb that has crept across the glass over a minute is at
 * rest again for the next finger that lands.
 *
 * What each rule is for: without the first, a wobbling tap beside a shifting
 * thumb zooms. Without the second, dragging to look around with a thumb
 * resting zooms, because the gap changes whichever finger moved. Without the
 * third, two fingers dragged side by side zoom by nothing and look at nothing.
 *
 * The park map has a pinch of its own (`ui/ParkMap.ts`, with its `hadTwo`
 * guard). It is a card with nothing to tap through to, and it is not moved
 * onto this rule here.
 */
import { TAP_MAX_DRIFT_PX } from './tapGesture';

/**
 * How far a finger may shift, in CSS pixels, and still be resting. A thumb
 * gripping a phone rolls a pixel or two when the other hand taps the glass; a
 * finger that is half of a pinch, even the anchored half, goes further than
 * this in its first few moves.
 *
 * Small on purpose, and safe to be small: this alone never takes a tap away.
 * The other finger has to leave a tap's own slop before there is a pinch at
 * all. Getting it wrong costs a zoom where she meant to look around, which is
 * what every second finger cost before.
 */
export const PINCH_REST_PX = 6;

/**
 * How much the gap between two fingers must change, in CSS pixels, before they
 * are pinching. The slop a tap is allowed, read off `tapGesture.ts` and not a
 * number of its own: a pair whose gap has changed by less is still in the
 * place it came down in.
 */
export const PINCH_MIN_CHANGE_PX = TAP_MAX_DRIFT_PX;

/**
 * True once two fingers of one view are a pinch.
 *
 * @param firstMoved   how far one finger is from where it was when the pair formed
 * @param secondMoved  the same for the other
 * @param gapThen      how far apart they were when the pair formed
 * @param gapNow       how far apart they are
 */
export function pinchBegins(firstMoved: number, secondMoved: number, gapThen: number, gapNow: number): boolean {
  const further = firstMoved > secondMoved ? firstMoved : secondMoved;
  const nearer = firstMoved > secondMoved ? secondMoved : firstMoved;
  if (further <= TAP_MAX_DRIFT_PX) return false;
  if (nearer <= PINCH_REST_PX) return false;
  return Math.abs(gapNow - gapThen) > PINCH_MIN_CHANGE_PX;
}
