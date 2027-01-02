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
 * **Two fingers that came down together are a pair before they are a pinch**
 * ({@link cameDownTogether}). The rules above take a few moves to be met, and
 * a pinch that one finger leads spends those moves looking like a drag beside
 * a resting finger. It was taken for one: the park panned, then zoomed by
 * less (found in review, 1 January 2027). So a finger does not look around
 * while one it came down with is on the glass. A finger that was there
 * longer than a tap lasts before the next came down is the resting one, the
 * hand that holds the phone, and the next may look around beside it at once.
 *
 * And of two that came down together, the one that stays put while the other
 * drags away is one of two things. For as long as a tap lasts it may be a
 * tap, beside a hand sliding across the glass, and that tap is the one Jim
 * asked not to lose. Once it has outstayed a tap it is the thumb a pinch is
 * anchored on, and rule 2 no longer asks it to have moved: they zoom, as two
 * fingers down together always did, and by the whole spread.
 *
 * The park map has a pinch of its own (`ui/ParkMap.ts`, with its `hadTwo`
 * guard). It is a card with nothing to tap through to, and it is not moved
 * onto this rule here.
 */
import { completesTap, TAP_MAX_DRIFT_PX, type TapCandidate } from './tapGesture';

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
 * @param anchored     the two came down together ({@link cameDownTogether})
 *                     and the one that has moved less can no longer be a tap:
 *                     it need not have moved at all
 */
export function pinchBegins(
  firstMoved: number,
  secondMoved: number,
  gapThen: number,
  gapNow: number,
  anchored = false,
): boolean {
  const further = firstMoved > secondMoved ? firstMoved : secondMoved;
  const nearer = firstMoved > secondMoved ? secondMoved : firstMoved;
  if (further <= TAP_MAX_DRIFT_PX) return false;
  if (nearer <= PINCH_REST_PX && !anchored) return false;
  return Math.abs(gapNow - gapThen) > PINCH_MIN_CHANGE_PX;
}

/**
 * True when a finger comes down beside one that **could still be a tap**: it
 * has been on the glass no longer than a tap lasts and is where it came down.
 * Those two came down together, and what either does next they do as a pair:
 * a pinch if they go on to be one, two taps if they both lift, and never a
 * look-around by one while the other is down.
 *
 * `tapGesture.ts`'s own answer and no second number: a finger that can no
 * longer be a tap has shown what it is, resting or already dragging, and the
 * next finger to land is not its partner.
 *
 * @param earlier  the finger already down, which nothing else has ruled out as a tap
 * @param x        where it is now
 * @param y
 * @param now      the `timeStamp` of the later finger's `pointerdown`
 */
export function cameDownTogether(earlier: TapCandidate, x: number, y: number, now: number): boolean {
  return completesTap(earlier, x, y, now);
}
