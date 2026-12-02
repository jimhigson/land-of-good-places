/**
 * **What Keeb-Kerb looks like — the one owner** (issue #791).
 *
 * Keeb-Kerb is ours: a teal, gumdrop-shaped little sprite, taller than wide,
 * with two long floppy ears, a two-leaf sprout on top, a cream belly, rosy
 * cheeks and violet boots. Deliberately nobody else's puffball: the silhouette
 * is a bean with ears and a sprout, not a ball, and there is no pink and no red
 * anywhere on it.
 *
 * Everything that draws Keeb-Kerb reads from here — the game
 * (`keebKerb/hero.ts`) and the exclusive keychain (`art/models/keychains.ts`,
 * which loads at boot). So this file is a **leaf**: plain numbers, no three.js,
 * no imports at all. Eleri may well have her own design in mind; recolour or
 * reshape it here and the game and the keychain both follow.
 *
 * Sizes are in **body widths** (the body is 1 wide), so whoever draws it picks
 * the scale and the proportions come along.
 */
export const KEEB_KERB_LOOK = {
  /** The body: a gumdrop, teal-mint. */
  body: 0x5fd3c4,
  /** A slightly deeper teal for the ears' backs and the body's underside. */
  bodyShade: 0x3fb3a8,
  /** The belly patch, cream. */
  belly: 0xfff1c9,
  /** The two round cheek blushes, rose. */
  cheek: 0xff9bb3,
  /** The eyes: tall ovals, dark plum. */
  eye: 0x3b2a4a,
  /** The highlight dot in each eye. */
  eyeShine: 0xffffff,
  /** The little smile, and the open mouth when inhaling. */
  mouth: 0x7a2f4a,
  /** Stubby arms and the boots, violet. */
  limb: 0x8a6cf0,
  /** The inside of the floppy ears, apricot. */
  earInner: 0xffc6a8,
  /** The sprout's stem. */
  sproutStem: 0x4caf50,
  /** The sprout's two leaves. */
  sproutLeaf: 0x8ee06b,

  shape: {
    /** Body height over body width: above 1 is what makes it a gumdrop, not a ball. */
    bodyHeight: 1.15,
    /** How much wider the bottom is than the top, 0..1 (0 = egg, 1 = very bottom-heavy). */
    bodyFlare: 0.18,
    /** Each floppy ear's length, hanging from the top of the head. */
    earLength: 0.62,
    /** Each ear's width. */
    earWidth: 0.24,
    /** The sprout's stem height above the top of the head. */
    sproutHeight: 0.3,
    /** Each sprout leaf's length. */
    sproutLeaf: 0.24,
    /** Eye height and width. */
    eyeHeight: 0.26,
    eyeWidth: 0.13,
    /** How much bigger the body grows when puffed up to float. */
    puffScale: 1.35,
  },
} as const;

export type KeebKerbLook = typeof KEEB_KERB_LOOK;
