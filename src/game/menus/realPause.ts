import type { ControlGate, PlayerControls } from '../../core/input/PlayerControls';
import { gameStore } from '../../state';

/**
 * **The real pause: the one that stops the park for everybody**, and who
 * pressed it. Jim, 1 Jan 2027: only the real pause button stops both
 * players, and a menu one child opens never stops the other.
 *
 * With one player this is the toggle the pause key always was. With two,
 * `by` is what the card over the stopped park names (`PauseCard.ts`).
 */
export const realPause = {
  /** Which player's pause button stopped the park (0 is player one), or -1 while it was not a pause button that did. */
  by: -1,

  /** Player `index`'s pause button: stops the park, or carries on, whoever stopped it. */
  toggle(index: number): void {
    const stops = !gameStore.get().paused;
    gameStore.setPaused(stops);
    this.by = stops ? index : -1;
  },

  /**
   * **Player `index`'s own pause, which is a pause and nothing else** (with
   * two players: O on the keyboard, RB on a pad, the button in her corner):
   * it stops the park wherever she is, or carries on from a pause a pause
   * button made. Nothing, over a park something else is holding still (a
   * book, a controller gone to sleep): that is not a pause to carry on from.
   * True if it did either.
   */
  press(index: number): boolean {
    if (!this.pressable) return false;
    this.toggle(index);
    return true;
  },

  /** Whether a pause button would do anything just now: the park is going, or a pause button stopped it. */
  get pressable(): boolean {
    return !gameStore.get().paused || this.holder >= 0;
  },

  /**
   * **Player `index`'s pause press, in a park a pause button stopped**: it
   * carries on, as the card over it says, and that press is for nothing
   * else. The same button is her way off a ride and out of a game, which are
   * asked later in the frame of a park that is by then running again: her
   * one Escape carried on *and* threw her off the Rail Race. True if it did.
   * A park something else stopped (player one's book) is not hers to start.
   */
  carryOn(index: number, input: Pick<PlayerControls, 'justPressed'> & Pick<ControlGate, 'swallow'>): boolean {
    if (!gameStore.get().paused || this.holder < 0 || !input.justPressed('menu')) return false;
    this.toggle(index);
    input.swallow();
    return true;
  },

  /** Who the stopped park was stopped by, or -1: not stopped, or stopped by something that is not a pause button. */
  get holder(): number {
    if (!gameStore.get().paused) this.by = -1;
    return this.by;
  },
};
