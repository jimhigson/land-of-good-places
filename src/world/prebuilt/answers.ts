import { offeredParkFile } from './parkFileStore';
import type { Json } from './plainData';

/**
 * **Questions about the finished park, answered once and saved with it.**
 *
 * Jim, 27 December 2026: *"Why do we need to check if trees touch the track on
 * boot? I think this is a question for park generation, not on every boot."*
 *
 * Some of what the park decides is decided after its solve, by the code that
 * builds it: which woodland trees stand clear of the track, where the picnic
 * tables go, where the waypoints stand. The same park always gives the same
 * answers, so `pnpm run save:park-answers` works them out and writes them into
 * `parks/<seed>.json`, and the game reads them there.
 *
 * **One owner of each rule: the `compute` handed in here.** Generation runs it
 * and saves what it says; `validate:parks` runs it again and fails if the file
 * says anything else; and a park file without the answer, or with one that
 * does not fit, runs it on the spot — slower to open, never a different park.
 */
export type ParkAnswerKey =
  | 'picnicSite'
  | 'slideShots'
  | 'treeline'
  | 'farTrees';

/** While a tool is working the answers out: every one is computed, and noted here. */
interface AnswerNotes {
  __LGP_PARK_ANSWERS__?: Map<string, Json>;
}

/** How many answers this page read, and which it had to work out: for a check, which counts them. */
export const PARK_ANSWERS = { read: [] as string[], computed: [] as string[] };

/**
 * The saved answer to `key`, or `compute`'s.
 *
 * `fits` says whether a saved answer is about the park in hand (the right
 * number of trees, laid from the same solids); one that is not is worked out
 * afresh. It is a cheap look, not the proof: that is `validate:parks`.
 */
export function savedAnswer<T extends Json>(key: ParkAnswerKey, compute: () => T, fits: (saved: T) => boolean = () => true): T {
  const notes = (globalThis as AnswerNotes).__LGP_PARK_ANSWERS__;
  if (!notes) {
    const saved = offeredParkFile()?.answers?.[key] as T | undefined;
    if (saved !== undefined && fits(saved)) {
      PARK_ANSWERS.read.push(key);
      return saved;
    }
  }
  const answer = compute();
  PARK_ANSWERS.computed.push(key);
  notes?.set(key, answer);
  return answer;
}
