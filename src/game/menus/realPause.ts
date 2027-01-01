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

  /** Who the stopped park was stopped by, or -1: not stopped, or stopped by something that is not a pause button. */
  get holder(): number {
    if (!gameStore.get().paused) this.by = -1;
    return this.by;
  },
};
