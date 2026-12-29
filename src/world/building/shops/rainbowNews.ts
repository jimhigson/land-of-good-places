/**
 * **What the candy floss keeper says of the rainbow candy floss** (Jim, 28 Dec
 * 2026: *"the rainbow one should be shown as something the shopkeeper
 * introduces to you"*): once a visit whether there is any today, and once more
 * if that changes while she is there.
 */

/** Jim's own words. */
export const NO_RAINBOW = "Sorry, we don't have any rainbow candy floss right now, but come back later and see!";
export const RAINBOW_TODAY = 'Look, we have rainbow candy floss today!';
export const RAINBOW_CAME = 'Look, here is some rainbow candy floss!';
export const RAINBOW_GONE = 'That was the last rainbow candy floss for now!';

export class RainbowNews {
  /** Whether there was any when it was last spoken of this visit; null when it has not been. */
  private said: boolean | null = null;

  /** She has come, and not just turned away for a moment. */
  newVisit(): void {
    this.said = null;
  }

  /** The words to be said now, or null. Asked every frame. */
  next(onSale: boolean): string | null {
    const before = this.said;
    if (before === onSale) return null;
    this.said = onSale;
    if (before === null) return onSale ? RAINBOW_TODAY : NO_RAINBOW;
    return onSale ? RAINBOW_CAME : RAINBOW_GONE;
  }
}
