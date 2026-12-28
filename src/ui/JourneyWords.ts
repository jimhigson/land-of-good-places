import { JOURNEY_SECONDS } from '../world/entrance/BusJourney';

/**
 * **What the game says to her on the ride in** — Jim's own words, 28 December
 * 2026, in five short messages one after another (*"intro over 4 or 5
 * messages, however many fit"*). Only the punctuation is cut to the breaks.
 */
export const JOURNEY_WORDS: readonly string[] = [
  'Welcome to Land of Good Places!',
  'A free game made just for fun. I hope you enjoy it!',
  'The aim is to explore the theme park…',
  '…and to find as many cute things as you can,',
  'which are stored in your Cute-o-dex.',
];

/** The splash is still going for the first moments of the ride. */
const FIRST_AT = 0.4;
/** Finding a new message takes a reader about as long as reading this many words. */
const WORDS_TO_FIND_IT = 3;

/** When each message comes and goes, in ride seconds: the whole ride, shared out by length. */
export function planJourneyWords(): { readonly text: string; readonly from: number; readonly to: number }[] {
  const weights = JOURNEY_WORDS.map((text) => WORDS_TO_FIND_IT + text.split(' ').length);
  const each = (JOURNEY_SECONDS - FIRST_AT) / weights.reduce((sum, weight) => sum + weight, 0);
  let at = FIRST_AT;
  return JOURNEY_WORDS.map((text, i) => ({ text, from: at, to: (at += (weights[i] ?? 0) * each) }));
}

/**
 * Draws {@link JOURNEY_WORDS} over the ride, in the telly's subtitle style
 * (`.tv-subtitles-text`), just above where "Go to the park!" pops up.
 *
 * On the ride's own clock, so a slow device's longer ride leaves them up
 * longer. The last goes as `JourneyDirector.rideOver` comes true, which is the
 * soonest `JourneyWait` can want the same place. Mounted on `document.body`
 * for `JourneySkip`'s reason, and disposed with it, so a skip skips these too.
 */
export class JourneyWords {
  private readonly root = document.createElement('div');
  private readonly text = document.createElement('span');
  private readonly plan = planJourneyWords();
  private said: string | null = null;

  constructor() {
    this.root.className = 'journey-words';
    this.root.dataset.shown = 'false';
    this.root.setAttribute('aria-live', 'polite');
    this.text.className = 'tv-subtitles-text';
    this.root.append(this.text);
    document.body.append(this.root);
  }

  /** Every frame, with the ride's elapsed seconds. */
  update(elapsed: number): void {
    const line = this.plan.find(({ from, to }) => elapsed >= from && elapsed < to)?.text ?? null;
    if (line === this.said) return;
    this.said = line;
    if (line !== null) this.text.textContent = line;
    this.root.dataset.shown = line === null ? 'false' : 'true';
  }

  dispose(): void {
    this.root.remove();
  }
}
