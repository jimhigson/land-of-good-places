/**
 * **Dinner at Keeb-Kerb's, as a timetable** (Jim, 26 Dec 2026: he *"invites you
 * in for dinner but then eats all the food"*). Everything here is a pure
 * function of the seconds since the curtain opened, so a pause or a hidden tab
 * leaves nothing to put right. `KeebDinner.ts` draws it.
 */

export type Dish = 'burger' | 'pizza' | 'pie' | 'cake' | 'jelly' | 'roast' | 'noodles' | 'berries' | 'melon' | 'corn' | 'loaf' | 'sundae';

export interface Menu {
  readonly middle: Dish;
  /** On her own plate. */
  readonly hers: Dish;
  /** Round the table, from her left hand. */
  readonly round: readonly [Dish, Dish, Dish, Dish, Dish, Dish, Dish];
}

/** Another dinner each time she comes. */
export const MENUS: readonly [Menu, ...Menu[]] = [
  { middle: 'cake', hers: 'burger', round: ['berries', 'pizza', 'jelly', 'noodles', 'corn', 'melon', 'loaf'] },
  { middle: 'roast', hers: 'pizza', round: ['sundae', 'corn', 'pie', 'burger', 'berries', 'loaf', 'jelly'] },
  { middle: 'jelly', hers: 'noodles', round: ['melon', 'sundae', 'pizza', 'roast', 'berries', 'corn', 'pie'] },
];

/** When each part starts, seconds. */
export const AT = {
  tada: 0.5,
  feast: 3.4,
  hungry: 6.4,
  eyeing: 8.6,
  taste: 10.8,
  mmm: 11.8,
  breathe: 13,
  cloth: 18.6,
  full: 20,
  burp: 21.2,
  plate: 22.6,
  oops: 25.2,
  hidden: 27.4,
  snap: 29.4,
  share: 30,
  munch: 31.2,
  end: 34,
} as const;

export interface Line {
  readonly from: number;
  readonly to: number;
  readonly says: string;
}

/** All he says. */
export const LINES: readonly Line[] = [
  { from: AT.tada, to: AT.feast - 0.1, says: 'Ta-da! I made dinner!' },
  { from: AT.feast + 0.2, to: AT.hungry, says: "It's all for you!" },
  { from: AT.eyeing + 0.2, to: AT.taste, says: 'Just one little taste...' },
  { from: AT.mmm + 0.2, to: AT.breathe, says: 'Mmm! Yummy!' },
  { from: AT.burp, to: AT.plate - 0.2, says: 'BURP!' },
  { from: AT.oops, to: AT.hidden - 0.1, says: 'Oh no! I ate it all.' },
  { from: AT.hidden + 0.2, to: AT.snap + 0.2, says: 'But I hid a biscuit!' },
  { from: AT.share + 0.1, to: AT.end - 0.6, says: 'Half for you!' },
];

export interface Flight {
  readonly from: number;
  readonly to: number;
}

/**
 * When each dish leaves the table and is swallowed: one small taste, and then
 * all the rest in one breath, faster and faster. In the order they go: round the
 * table, the middle, and hers last.
 */
export function flights(count: number): readonly Flight[] {
  const rest = count - 1;
  const breath = AT.cloth - AT.breathe - 0.5;
  return Array.from({ length: count }, (_, k): Flight => {
    if (k === 0) return { from: AT.taste, to: AT.taste + 0.7 };
    const u = (k - 1) / rest;
    const from = AT.breathe + 0.5 + breath * (1 - (1 - u) * (1 - u));
    return { from, to: from + 0.85 - 0.45 * u };
  });
}

export const CLOTH_FLIGHT: Flight = { from: AT.cloth, to: AT.cloth + 0.8 };

export function through({ from, to }: Flight, at: number): number {
  return Math.max(0, Math.min(1, (at - from) / (to - from)));
}

/** 0 to 1 and back: up over `rise` from `from`, down over `fall` to `to`. */
export function swell(at: number, from: number, to: number, rise = 0.3, fall = rise): number {
  return Math.max(0, Math.min(1, (at - from) / rise, (to - at) / fall));
}
