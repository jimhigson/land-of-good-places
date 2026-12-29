import type { Line } from '../timetable';

/**
 * **Hiccups!** Fizzy juice gives Keeb-Kerb the hiccups, and each is bigger than
 * the last: the glasses hop, then the table, then his whole house. She cures
 * him with a "Boo!", and then the house has them.
 */

/** When each part starts, seconds. */
export const AT = {
  juice: 0.4,
  hic: 3.2,
  table: 5.4,
  hic2: 6.2,
  hold: 7.8,
  outside: 9.9,
  hic3: 10.7,
  hic4: 12.1,
  stop: 13.6,
  hide: 15.4,
  hic5: 16.9,
  boo: 18.8,
  gone: 21,
  thanks: 23.1,
  quiet: 25.1,
  houseHic: 26,
  door: 27.5,
  bless: 28.3,
  end: 31.2,
} as const;

/** When he hiccups, and how far it throws things: 1 is his whole house. */
export const HICS: readonly { readonly at: number; readonly big: number }[] = [
  { at: AT.hic, big: 0.3 },
  { at: AT.hic2, big: 0.65 },
  { at: AT.hic3, big: 1 },
  { at: AT.hic4, big: 1.2 },
  { at: AT.hic5, big: 0.5 },
];

export const LINES: readonly Line[] = [
  { from: AT.juice, to: AT.hic - 0.4, says: 'I love fizzy juice!' },
  { from: AT.hic, to: AT.hic + 1.3, says: 'Hic!', still: true },
  { from: AT.hic2, to: AT.hic2 + 1.3, says: 'HIC!', still: true },
  { from: AT.hold, to: AT.outside - 0.1, says: 'I will hold my breath!' },
  { from: AT.hic3, to: AT.stop - 0.3, says: 'HIC!', still: true },
  { from: AT.stop, to: AT.hide - 0.1, says: "I can't stop!" },
  { from: AT.hic5, to: AT.hic5 + 1.1, says: 'HIC!', still: true },
  { from: AT.boo, to: AT.boo + 1.5, says: 'BOO!' },
  { from: AT.gone, to: AT.thanks - 0.2, says: 'My hiccups are gone!' },
  { from: AT.thanks, to: AT.quiet - 0.2, says: 'Thank you!' },
  { from: AT.houseHic, to: AT.door - 0.1, says: 'HIC!', still: true },
  { from: AT.bless, to: AT.end - 0.6, says: 'Bless you, house!' },
];
