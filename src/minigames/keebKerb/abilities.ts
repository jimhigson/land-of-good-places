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
 *
 * **A power's colours have this one table** (review of #795): its badge, her
 * quarters, ears and boots in it. Every value is a `PALETTE` name, as the
 * Artist's accents are; `outfits.ts` and the Artist's figure read her palette
 * from here, never their own.
 */

import { PALETTE } from '../../core/palette';
import type { KeebKerbPalette } from './figure';
import type { IconName } from '../../core/icons';

export const ABILITIES = ['bubble', 'spark', 'leaf', 'boing'] as const;
export type Ability = (typeof ABILITIES)[number];

export interface AbilityInfo {
  /** Shown in the badge and the toast. */
  readonly name: string;
  /** The badge's icon. */
  readonly icon: IconName;
  /** The creature that carries it. */
  readonly creature: string;
  /** The level-map character for that creature. */
  readonly char: string;
  /** Main and accent colours, for the accessory, the hint on the creature, the dropped star and the effects. */
  readonly colour: number;
  readonly accent: number;
  /** Her quarters, ears and boots while she wears it. */
  readonly palette: KeebKerbPalette;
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
    icon: 'sparkle',
    creature: 'Bubbo',
    char: 'u',
    colour: PALETTE.keebBubble,
    accent: PALETTE.keebBubblePale,
    palette: {
      quarters: [PALETTE.keebBubbleA, PALETTE.keebBubbleB, PALETTE.keebBubbleC, PALETTE.keebBubbleD],
      ear: PALETTE.keebBubbleEar,
      earInner: PALETTE.keebBubbleEarInner,
      boot: PALETTE.keebBubbleBoot,
      cuff: PALETTE.keebBubbleCuff,
    },
    tip: 'Bubble! Press X to blow bubbles!',
    touchTip: 'Bubble! Tap the Bubble button to blow bubbles!',
    verb: 'Bubble',
  },
  spark: {
    name: 'Spark',
    icon: 'bolt',
    creature: 'Zippit',
    char: 'z',
    colour: PALETTE.keebSpark,
    accent: PALETTE.keebSparkPale,
    palette: {
      quarters: [PALETTE.keebSparkYellow, PALETTE.keebSparkBlue, PALETTE.keebSparkAmber, PALETTE.keebSparkSky],
      ear: PALETTE.keebSparkEar,
      earInner: PALETTE.keebSparkBlue,
      boot: PALETTE.keebSparkBoot,
      cuff: PALETTE.keebSparkYellow,
    },
    tip: 'Spark! Press X to zap!',
    touchTip: 'Spark! Tap the Zap! button to zap!',
    verb: 'Zap!',
  },
  leaf: {
    name: 'Leaf',
    icon: 'leaf',
    creature: 'Leafling',
    char: 'l',
    colour: PALETTE.keebLeaf,
    accent: PALETTE.keebLeafPale,
    palette: {
      quarters: [PALETTE.keebLeafLight, PALETTE.keebLeafDeep, PALETTE.keebLeafLime, PALETTE.keebLeafForest],
      ear: PALETTE.keebLeafEar,
      earInner: PALETTE.keebLeafLight,
      boot: PALETTE.keebLeafBoot,
      cuff: PALETTE.keebLeafCuff,
    },
    tip: 'Leaf! Press X to spin and glide!',
    touchTip: 'Leaf! Tap the Spin! button to spin and glide!',
    verb: 'Spin!',
  },
  boing: {
    name: 'Boing',
    icon: 'hop',
    creature: 'Boinker',
    char: 'k',
    colour: PALETTE.keebBoing,
    accent: PALETTE.keebBoingPale,
    palette: {
      quarters: [PALETTE.keebBoingA, PALETTE.keebBoingB, PALETTE.keebBoingC, PALETTE.keebBoingD],
      ear: PALETTE.keebBoingEar,
      earInner: PALETTE.keebBoingEarInner,
      boot: PALETTE.keebBoingBoot,
      cuff: PALETTE.keebBoingCuff,
    },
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
