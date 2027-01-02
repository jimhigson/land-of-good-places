/**
 * **A press on something that is for the park itself, over whatever a child
 * is playing** (two players): the pause button in her corner, the card over
 * the stopped park, the card for a controller gone to sleep. Jim, 2 Jan 2027:
 * one press never does two things.
 *
 * A curtain game that hears the glass hears it on the window, in the capture
 * phase, so it has the press before the button can stop it: her press on the
 * pause was a tap on the Water Fight's grass as well, and she walked off when
 * the park carried on. So what is pressed says whose it is, here, and such a
 * game asks (`inHands`, `heldStick.ts`).
 */
export function markParkPress(element: HTMLElement): void {
  element.setAttribute(MARK, '');
}

/** Whether a press landed on something marked so. */
export function isParkPress(target: EventTarget | null | undefined): boolean {
  const closest = (target as Partial<Element> | null | undefined)?.closest;
  return typeof closest === 'function' && closest.call(target, `[${MARK}]`) !== null;
}

const MARK = 'data-park-press';
