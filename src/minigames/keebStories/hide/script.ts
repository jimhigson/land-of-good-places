import type { Line } from '../timetable';

/**
 * **Hide and seek.** He is not good at it: behind a book, under a cushion, in a
 * pie. Then he hides so well, and for so long, that he falls asleep.
 */

/** When each part starts, seconds. */
export const AT = {
  never: 0.4,
  count: 3.2,
  book: 6.4,
  cushion: 11.2,
  pie: 16,
  lost: 21,
  asleep: 24.4,
  blanket: 26.9,
  sit: 28.6,
  end: 33.5,
} as const;

/** Into each place she looks, she comes in, and points at him this long after. */
export const FINDS = 1.7;

export const LINES: readonly Line[] = [
  { from: AT.never, to: AT.count - 0.2, says: "You'll never find me!" },
  { from: AT.count, to: AT.book - 0.4, says: 'One... two... three!', still: true },
  { from: AT.book + FINDS, to: AT.cushion - 0.4, says: 'I can see you!', still: true },
  { from: AT.cushion + FINDS, to: AT.pie - 0.4, says: 'That cushion has ears!', still: true },
  { from: AT.pie + FINDS, to: AT.lost - 0.4, says: 'That pie has a face!', still: true },
  { from: AT.lost + 0.3, to: AT.asleep - 0.5, says: 'Where is he now?', still: true },
  { from: AT.asleep + 0.2, to: AT.blanket - 0.2, says: 'Zzz... zzz...', still: true },
  { from: AT.blanket + 0.2, to: AT.sit + 0.3, says: 'Found you!', still: true },
  { from: AT.sit + 0.9, to: AT.end - 0.7, says: 'Good night!', still: true },
];
