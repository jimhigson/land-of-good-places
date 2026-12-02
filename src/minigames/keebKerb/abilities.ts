/**
 * **Copy abilities** — what Keeb-Kerb can gain by swallowing a creature that
 * carries one (Jim, 2 December: *"it needs copy abilities"*).
 *
 * Four of our own, each cute, each easy for a six-year-old, each carried by
 * one kind of creature with a hint on it so she can see what she will get:
 *
 * | ability | carried by | what X does |
 * |---------|------------|-------------|
 * | Bubble  | Bubbo (a walker with a bubble on its head) | blows a bubble that floats ahead and pops the first creature it meets |
 * | Spark   | Zippit (a walker with a spark on a stalk)   | a little zap all round her: pops creatures, cracks star blocks |
 * | Leaf    | Leafling (a flyer under a big leaf)         | a spinning glide forwards, popping whatever she spins into |
 * | Boing   | Boinker (a hopper on a spring)              | on the ground a huge bounce; in the air a stomp that shakes the ground |
 *
 * Drop one with S, ↓ or Q (or by tapping its badge, bottom left): it pops
 * out as a star she can inhale again. Holding X while she has one inhales,
 * and swallowing another ability creature swaps it (the old one pops out).
 *
 * Plain data, no three.js: the sim, the view, the HUD and the creatures all
 * read it. These are game-only; what Keeb-Kerb itself looks like stays in
 * `look.ts`.
 */

export const ABILITIES = ['bubble', 'spark', 'leaf', 'boing'] as const;
export type Ability = (typeof ABILITIES)[number];

export interface AbilityInfo {
  /** Shown in the badge and the toast. */
  readonly name: string;
  /** The badge's icon. */
  readonly icon: string;
  /** The creature that carries it. */
  readonly creature: string;
  /** The level-map character for that creature. */
  readonly char: string;
  /** Main and accent colours, for the accessory, the hint on the creature, the dropped star and the effects. */
  readonly colour: number;
  readonly accent: number;
  /** One line said when she gains it, at a keyboard. */
  readonly tip: string;
  /** The same, on a touch screen: it names the button she taps (the action button shows {@link verb}). */
  readonly touchTip: string;
  /** The action button's word while she has it. */
  readonly verb: string;
}

export const ABILITY: Readonly<Record<Ability, AbilityInfo>> = {
  bubble: {
    name: 'Bubble',
    icon: '🫧',
    creature: 'Bubbo',
    char: 'u',
    colour: 0x8fd8ff,
    accent: 0xe6f8ff,
    tip: 'Bubble! Press X to blow bubbles!',
    touchTip: 'Bubble! Tap the Bubble button to blow bubbles!',
    verb: 'Bubble',
  },
  spark: {
    name: 'Spark',
    icon: '⚡',
    creature: 'Zippit',
    char: 'z',
    colour: 0xffd23f,
    accent: 0xfff3a0,
    tip: 'Spark! Press X to zap!',
    touchTip: 'Spark! Tap the Zap! button to zap!',
    verb: 'Zap!',
  },
  leaf: {
    name: 'Leaf',
    icon: '🍃',
    creature: 'Leafling',
    char: 'l',
    colour: 0x6fcf5a,
    accent: 0xc2f28f,
    tip: 'Leaf! Press X to spin and glide!',
    touchTip: 'Leaf! Tap the Spin! button to spin and glide!',
    verb: 'Spin!',
  },
  boing: {
    name: 'Boing',
    icon: '🦘',
    creature: 'Boinker',
    char: 'k',
    colour: 0xb28cff,
    accent: 0xe4d6ff,
    tip: 'Boing! Press X to bounce — and again to stomp!',
    touchTip: 'Boing! Tap the Boing! button to bounce — and again to stomp!',
    verb: 'Boing!',
  },
};

/** The ability a level-map character's creature carries, or null for a plain one. */
export function abilityOfChar(char: string): Ability | null {
  for (const ability of ABILITIES) if (ABILITY[ability].char === char) return ability;
  return null;
}
