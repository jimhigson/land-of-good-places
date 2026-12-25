import type { IconName } from '../../core/icons';

/**
 * **What she wins from the claw machine (#825)** — the one place that says.
 *
 * Jim has not decided yet (2 December 2026: the Overseer is asking him). Until
 * he does, a won capsule opens on a placeholder — a big shiny star — and
 * **nothing is granted to her save**: no item, no flag, no Cute-o-dex entry.
 * When the answer comes, this function is the change: return the real prize,
 * and have `grant` award it (through the store, the way
 * `keebKerbKeychain.ts`'s award does).
 */

export interface ClawPrize {
  /** What the reveal says she has won: "You won {name}!". */
  readonly name: string;
  /** The picture that rises out of the capsule. */
  readonly glyph: IconName;
  /** Hands it over. Called once, the moment the capsule opens. */
  grant(): void;
}

/** The capsule's prize. `capsule` is which one she won, should the prizes ever differ. */
export function clawPrize(_capsule: number): ClawPrize {
  return {
    name: 'a shiny star',
    glyph: 'star',
    // Placeholder: nothing is saved until Jim says what the prize is.
    grant: () => undefined,
  };
}
