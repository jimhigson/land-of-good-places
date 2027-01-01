import type { HintDevice } from '../ui/useKey';

/** The same thing said for each way of playing. */
export interface HintWords {
  /** A finger on the screen. */
  readonly touch: string;
  /** Keys: the only words that name one. */
  readonly keyboard: string;
  /** A controller: its own buttons. */
  readonly gamepad: string;
  /** A mouse: no key at all (Jim, 1 Jan 2027: "for the mouse none since clicking is obvious enough"). */
  readonly mouse: string;
}

/** What of a game's start says how its child plays (`MiniGameContext`). */
export interface HintFor {
  readonly touch: boolean;
  hint?(): HintDevice;
}

/**
 * **A game's own words, for what the child playing it holds**: with two
 * players each half names only its own child's buttons, and a mouse player
 * is shown no key. With one player (`hint` not given) they are what they
 * always were: the touch words on a touch screen, the keyboard's otherwise.
 *
 * The host reads it too (`MiniGameHost`, the hold pad), which keeps this file
 * in the boot: two games share it, and a shared file of its own that failed
 * to fetch would keep both from loading (`check:boot-chunk`).
 */
export function hintWords(context: HintFor | null | undefined, words: HintWords): string {
  const device = context?.hint?.();
  if (device === 'keyboard') return words.keyboard;
  if (device === 'gamepad') return words.gamepad;
  if (context?.touch) return words.touch;
  return device === 'none' ? words.mouse : words.keyboard;
}

/** The line under a game's result: how she goes back. */
export const BACK_TO_THE_PARK: HintWords = {
  touch: 'Tap to go back to the park',
  keyboard: 'Press Space to go back to the park',
  gamepad: 'Press A to go back to the park',
  mouse: 'Click to go back to the park',
};

/** The words on the hold pad (`overlay.ts`). */
export const HOLD_TO_GO: HintWords = {
  touch: 'HOLD anywhere to go!',
  keyboard: 'HOLD Space to go!',
  gamepad: 'HOLD to go!',
  mouse: 'HOLD anywhere to go!',
};
