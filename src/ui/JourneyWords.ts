import { JOURNEY_MESSAGES } from '../world/entrance/journeyWords';

/**
 * Draws the ride's messages (`world/entrance/journeyWords.ts`) over it, in the
 * telly's subtitle style (`.tv-subtitles-text`), beside "Go to the park!".
 *
 * The last one belongs to **the approach to the park**, not to the clock: it
 * comes up as the bus reaches the park and goes as she arrives, however long a
 * slow device drove round first. `JourneyWait` is only ever up *before* the
 * approach and after the others have gone, so the two can never be up together.
 *
 * Mounted on `document.body` for `JourneySkip`'s reason, and disposed with it,
 * so a skip skips these too.
 */
export class JourneyWords {
  private readonly root = document.createElement('div');
  private readonly text = document.createElement('span');
  private said: string | null = null;

  constructor() {
    this.root.className = 'journey-words';
    this.root.dataset.shown = 'false';
    this.root.setAttribute('aria-live', 'polite');
    this.text.className = 'tv-subtitles-text';
    this.root.append(this.text);
    document.body.append(this.root);
  }

  /** Every frame: the ride's elapsed seconds, and whether it is on its approach to the park. */
  update(elapsed: number, arriving: boolean): void {
    const line =
      (arriving
        ? JOURNEY_MESSAGES.at(-1)
        : JOURNEY_MESSAGES.slice(0, -1).find(({ from, to }) => elapsed >= from && elapsed < to)
      )?.text ?? null;
    if (line === this.said) return;
    this.said = line;
    if (line !== null) this.text.textContent = line;
    this.root.dataset.shown = line === null ? 'false' : 'true';
  }

  dispose(): void {
    this.root.remove();
  }
}
