/**
 * **Dinner at Keeb-Kerb's, as a timetable** (Jim, 26 Dec 2026: he *"invites you
 * in for dinner but then eats all the food"*). Everything here is a pure
 * function of the seconds since the curtain opened, so a pause or a hidden tab
 * leaves nothing to put right. `stage.ts` draws it.
 */
import { biteAt, EAT_BITES } from '../../../ui/chime';
import { LINED_UP, swell, type Flight, type Line } from '../timetable';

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
  { middle: 'jelly', hers: 'noodles', round: ['melon', 'sundae', 'pizza', 'corn', 'berries', 'roast', 'pie'] },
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
  plate: 22.4,
  oops: 24.3,
  hidden: 26.5,
  snap: 28.4,
  share: 29,
  /** Her half is in her hands: she has a look at it, lifts it, and bites. */
  caught: 30.3,
  lift: 31.3,
  munch: 32,
  cheer: 33.5,
  end: 35,
} as const;

/** When she, he and her pets bite. */
export const BITES: readonly number[] = Array.from({ length: EAT_BITES }, (_, n) => AT.munch + biteAt(n));

/** From here to the end we see her pets, if she has any; and their bites. */
export const PETS_EAT = AT.cheer + 0.1;
export const PET_BITES: readonly number[] = [AT.munch, PETS_EAT + 0.35, PETS_EAT + 0.9];

/** All he says. */
export const LINES: readonly Line[] = [
  { from: AT.tada, to: AT.feast - 0.1, says: 'Ta-da! I made dinner!' },
  { from: AT.feast + 0.2, to: AT.hungry, says: "It's all for you!" },
  { from: AT.eyeing + 0.2, to: AT.taste, says: 'Just one little taste...' },
  { from: AT.mmm + 0.2, to: AT.breathe, says: 'Mmm! Yummy!' },
  { from: AT.burp, to: AT.plate - 0.2, says: 'BURP!', still: true },
  { from: AT.oops, to: AT.hidden - 0.1, says: 'Oh no! I ate it all.' },
  { from: AT.hidden + 0.2, to: AT.snap + 0.2, says: 'But I hid a biscuit!' },
  { from: AT.share, to: AT.caught, says: 'Half for you!', withPets: { says: 'Some for everyone!' } },
];

/**
 * When each dish leaves the table and is swallowed: one small taste, and then
 * all the rest in one breath, faster and faster. In the order they go: from the
 * smallest to the biggest, and hers last.
 */
export function flights(count: number): readonly Flight[] {
  const rest = count - 1;
  const breath = AT.cloth - AT.breathe - 0.5;
  return Array.from({ length: count }, (_, k): Flight => {
    if (k === 0) return { from: AT.taste, to: AT.taste + 0.9 };
    const u = (k - 1) / rest;
    const from = AT.breathe + 0.5 + breath * (1 - (1 - u) * (1 - u));
    return { from, to: from + 0.95 - 0.35 * u };
  });
}

export const CLOTH_FLIGHT: Flight = { from: AT.cloth, to: AT.cloth + 0.8 };

/** How wide the mouth is for the `k`th of `count` to go in, 0 to 1: wider for each. */
export function mouthFor(k: number, count: number): number {
  return 0.72 + 0.28 * (k / (count - 1));
}

/** How wide his mouth is open: wide for each as it goes in, less between, and wider and wider. */
export function mouthOpen(at: number, going: readonly Flight[]): number {
  let open = 0;
  const wide = (flight: Flight, size: number): void => {
    const passing = flight.from + (flight.to - flight.from) * LINED_UP;
    open = Math.max(open, size * swell(at, passing - 0.24, flight.to + 0.08, 0.2, 0.1), size * 0.55 * swell(at, flight.from - 0.2, flight.to + 0.3, 0.2));
  };
  going.forEach((flight, k) => wide(flight, mouthFor(k, going.length)));
  wide(CLOTH_FLIGHT, 1);
  return Math.max(open, 0.55 * swell(at, AT.burp, AT.burp + 0.55, 0.12, 0.2));
}
