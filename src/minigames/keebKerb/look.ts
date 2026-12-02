/**
 * **What Keeb-Kerb looks like — the one owner** (issue #791).
 *
 * Jim's design, 2 December 2026: *"Keeb-Kerb should look like Kirby, but be
 * yellow and pink checks."* So Keeb-Kerb is a round, puffy ball covered in a
 * butter-yellow and bubblegum-pink checkerboard.
 *
 * Round and puffy is the genre. What keeps it ours, and not a copy of anyone
 * else's puffball, is everything else:
 * - long floppy pink ears hanging down its sides;
 * - a two-leaf sprout on top;
 * - a cream face patch with **round button eyes** (not tall ovals);
 * - **no arms at all** (the ears do the waving);
 * - small **mint boots with cream cuffs** (not big red ovals).
 *
 * Everything that draws Keeb-Kerb reads from here: the game
 * (`keebKerb/hero.ts`), the exclusive keychain (`art/models/keychains.ts`,
 * which loads at boot), the arcade's art, and the Keeb-Kerb pet (#799). So this
 * file is a **leaf**: plain numbers, no three.js, no imports at all. Recolour or
 * reshape it here, and every one of them follows.
 *
 * Sizes are in **body widths** (the ball is 1 wide), so whoever draws it picks
 * the scale and the proportions come along.
 */
export const KEEB_KERB_LOOK = {
  /** The checkerboard over the whole ball: the light squares, butter yellow. */
  checkA: 0xffe27a,
  /** …and the dark squares, bubblegum pink. */
  checkB: 0xff8fbf,
  /**
   * One colour standing for the whole body, for anything too small to show
   * checks (an icon, a far-away sprite) and for tinting the body's outline.
   */
  body: 0xffb79c,
  /** The floppy ears' outsides: a deeper pink than the checks, so they read against them. */
  bodyShade: 0xf2689f,
  /** The inside of the floppy ears, pale lemon. */
  earInner: 0xfff2b3,
  /** The face patch on the front of the ball, cream: it keeps the face readable on the busy checks. */
  face: 0xfff6e2,
  /** The two round cheek blushes on the face patch, rose. */
  cheek: 0xff9bb3,
  /** The eyes: round buttons, dark plum. */
  eye: 0x3b2a4a,
  /** The highlight dot in each eye. */
  eyeShine: 0xffffff,
  /** The little smile, and the open mouth when inhaling. */
  mouth: 0x7a2f4a,
  /** The boots, mint: cool against the warm checks. */
  boot: 0x4fcfb8,
  /** The cuff round the top of each boot. */
  bootCuff: 0xfff6e2,
  /** The sprout's stem. */
  sproutStem: 0x4caf50,
  /** The sprout's two leaves. */
  sproutLeaf: 0x8ee06b,
  /** The tongue, seen in a big open grin. */
  tongue: 0xff7f9f,

  shape: {
    /** Ball height over width: a shade under 1, so it sits a little squashed and puffy. */
    bodyHeight: 0.96,
    /**
     * Checks around the ball's middle; must be even, so the pattern meets
     * itself. Rows from top to bottom are half this, which makes the squares
     * square at the middle. 8 gives four big checks across the front, chunky
     * enough to read at game scale.
     */
    checksAround: 8,
    /** The cream face patch: width and height of its oval. */
    faceWidth: 0.62,
    faceHeight: 0.44,
    /** The face patch's centre, as a share of the ball's height from the bottom. */
    faceY: 0.5,
    /** Each floppy ear's length, hanging from the top of the head: down past the middle. */
    earLength: 0.74,
    /** Each ear's width. */
    earWidth: 0.26,
    /** The sprout's stem height above the top of the head. */
    sproutHeight: 0.28,
    /** Each sprout leaf's length. */
    sproutLeaf: 0.26,
    /** Eye height and width: equal, because the eyes are round buttons. */
    eyeHeight: 0.13,
    eyeWidth: 0.13,
    /** How far each eye sits from the middle of the face. */
    eyeApart: 0.15,
    /** Each boot: length front to back, width, and height of the toe. */
    bootLength: 0.3,
    bootWidth: 0.22,
    bootHeight: 0.14,
    /** How much bigger the body grows when puffed up to float. */
    puffScale: 1.35,
  },

  /**
   * **The game's hero**: the same Keeb-Kerb, drawn to act (`figure.ts`'s
   * `expressive: true`). Jim, 2 December: *"a stylised version of the keychain
   * … cute and expressive, not just a circle."* So the ball softens into a
   * bean, a little wider at the bottom and sat down on its boots, and the face
   * grows: bigger eyes, two shines each, brows, lids and mouths that change.
   * The keychain and the pet keep the charm above; this only adds.
   */
  hero: {
    /** Height over width. */
    bodyHeight: 1.04,
    /** How much wider the bottom is than the top, 0..1: the bean. */
    bodyFlare: 0.15,
    /** The bottom half's height, as a share of the top's: below 1, it sits down soft. */
    bottomFlatten: 0.86,
    /** The face patch: width, height and centre (share of the body's height from the bottom). */
    faceWidth: 0.7,
    faceHeight: 0.5,
    faceY: 0.47,
    /** Big round eyes: width, height, how far each sits from the middle. */
    eyeWidth: 0.17,
    eyeHeight: 0.19,
    eyeApart: 0.155,
    /** Where the ears hang from: share of the body's height. */
    earY: 0.8,
  },
} as const;

export type KeebKerbLook = typeof KEEB_KERB_LOOK;
