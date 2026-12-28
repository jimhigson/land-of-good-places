/**
 * **What the game says to her on the ride in, and so how long the ride is.**
 *
 * Jim's own words, 28 December 2026, in short messages one after another, each
 * up long enough for somebody just learning to read. **The ride's length is
 * the end of the last one**: {@link JOURNEY_SECONDS} is read off this plan, and
 * the shots, the road and the closing approach all follow from it. Change a
 * message or its pace here and the whole ride goes with it.
 *
 * No imports: `ui/JourneyWords.ts` draws these and `BusJourney.ts` is timed by
 * them.
 */
export const JOURNEY_WORDS: readonly string[] = [
  'Welcome to Land of Good Places!',
  'A free game made just for fun. I hope you enjoy it!',
  'The aim is to explore the theme park…',
  '…and to find as many cute things as you can,',
  'which are stored in your Cute-o-dex.',
  'Now go explore!',
];

/** The splash is still going for the first moments of the ride. */
const FIRST_AT = 0.4;
/** For somebody just learning to read: under one and a half words a second. */
const SECONDS_PER_WORD = 0.69;
/** Finding a new message takes her about as long as reading this many words. */
const WORDS_TO_FIND_IT = 3;
/** However short the message. */
const SHORTEST = 5;

export interface JourneyMessage {
  readonly text: string;
  /** When it comes and goes, in ride seconds. */
  readonly from: number;
  readonly to: number;
}

function plan(): readonly JourneyMessage[] {
  let at = FIRST_AT;
  return JOURNEY_WORDS.map((text) => {
    const from = at;
    at += Math.max(SHORTEST, (WORDS_TO_FIND_IT + text.split(' ').length) * SECONDS_PER_WORD);
    return { text, from, to: at };
  });
}

export const JOURNEY_MESSAGES = plan();
const last = JOURNEY_MESSAGES[JOURNEY_MESSAGES.length - 1]!;

/** How long the ride lasts: until the last message has been read. */
export const JOURNEY_SECONDS = last.to;

/** When the last message comes up, which is when the bus may start its approach to the park. */
export const LAST_MESSAGE_AT = last.from;
