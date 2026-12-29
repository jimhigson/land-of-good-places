/**
 * **The sauces at the chips stall**: Jim, 28 December 2026: *"make sauce like
 * ketchup, mayo, spicy sauce 3 bottles to choose from ... Can choose more than
 * one sauce and as many times as you like, adding more."* Data only.
 */
export const SAUCES = ['ketchup', 'mayo', 'spicy'] as const;
export type Sauce = (typeof SAUCES)[number];
/** …and salt: *"also allow salt to be added"* (Jim, the same day). */
export const TOPPINGS = [...SAUCES, 'salt'] as const;
export type Topping = (typeof TOPPINGS)[number];
/** What she has put on, in the order she did. */
export type Squeezes = readonly Topping[];

/** How tall each bottle stands on the counter, to the end of its nozzle, metres: no two the same shape. */
export const BOTTLE_HIGH = { ketchup: 0.56, mayo: 0.44, spicy: 0.62, salt: 0.36 } as const satisfies Record<Topping, number>;
/** Half across the widest of each. */
export const BOTTLE_ROUND = { ketchup: 0.105, mayo: 0.135, spicy: 0.075, salt: 0.085 } as const satisfies Record<Topping, number>;

/** On the keyboard, and in a link. */
export const LETTERS = { k: 'ketchup', m: 'mayo', s: 'spicy', a: 'salt' } as const satisfies Record<string, Topping>;
/** `kkms`, as `/eat?food=chips&sauce=kkms` has it. */
export function squeezesFrom(letters: string): Squeezes {
  return [...letters].flatMap((letter) => (letter in LETTERS ? [LETTERS[letter as keyof typeof LETTERS]] : []));
}
