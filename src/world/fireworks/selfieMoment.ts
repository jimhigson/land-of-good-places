import type { PerspectiveCamera, Vector3 } from 'three';
import type { Shell } from './programme';

/**
 * **When to take a selfie with the fireworks behind her** (Jim, 30 Dec 2026: *"the player should turn around
 * so fireworks are visible behind them"*): the show is known beforehand, so the flash waits for a moment with
 * bursts open in the picture and none of them behind her head. In its own chunk, with the rest of the show.
 */

/** A burst is at its best between these, seconds after it goes off. */
const OPEN = 0.45;
const FADING = 1.5;
/** The flash waits no longer than this, seconds. */
export const MOST_WAIT = 4.5;
/** Her head and hat, a share of half the picture's height either side of the middle of them. */
const HER_HALF = 0.55;

/** How much of a picture's worth of fireworks is open in what `lens` sees at `seconds`, `place` being where a shell bursts; `her` is where her face is in it. */
function shows(shells: readonly Shell[], seconds: number, lens: PerspectiveCamera, place: (shell: Shell) => Vector3, her: number): number {
  let good = 0;
  for (const shell of shells) {
    const age = seconds - shell.at;
    if (age < OPEN || age > FADING) continue;
    const at = place(shell).project(lens);
    if (at.z > 1 || Math.abs(at.y) > 0.95) continue;
    const across = Math.abs(at.x);
    if (across > 0.98) continue;
    // Beside her is best, right behind her head is worth nothing.
    const beside = Math.min(1, Math.max(0, (Math.abs(at.x - her) * lens.aspect - HER_HALF * 0.6) / (HER_HALF * 0.8)));
    good += beside * (shell.size / 16) * (across > 0.85 ? 0.6 : 1);
  }
  return good;
}

/** The best moment from `earliest`, seconds into the show, for a picture through `lens`. */
export function bestMoment(shells: readonly Shell[], earliest: number, lens: PerspectiveCamera, place: (shell: Shell) => Vector3, her: number): number {
  let best = { at: earliest, good: 0 };
  for (let wait = 0; wait <= MOST_WAIT; wait += 0.1) {
    // A little sooner is worth a little less of a picture.
    const good = shows(shells, earliest + wait, lens, place, her) - wait * 0.04;
    if (good > best.good) best = { at: earliest + wait, good };
  }
  return best.at;
}

/** Whether there is any such moment at all from `earliest` on: the button is there only then. */
export function anyBurst(shells: readonly Shell[], earliest: number): boolean {
  return shells.some(({ at }) => at + FADING - 0.3 > earliest && at + OPEN < earliest + MOST_WAIT);
}
