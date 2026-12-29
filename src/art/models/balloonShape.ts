import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
import { ART } from '../style/artPalette';

/**
 * **How big a toy balloon is and what colour each part of it is**: the one
 * owner, read by the game (`balloons.ts`), by the physics (`HeldBalloon.ts`)
 * and by the script that models them (`scripts/build-toy-balloons.mts`).
 * Metres, from the tie of its knot, as modelled: the game draws it
 * {@link BALLOON_SCALE} times that.
 */
export const BALLOON_SHAPE = {
  /** The middle of the skin, over the knot. */
  middle: 0.42,
  /** Round the middle, and how much taller than that it is. */
  radius: 0.27,
  tall: 1.16,
  /** What bumps into things: the skin, and most of a helmet's brim. */
  bump: 0.31,
  /** The top of each animal, as modelled (the build script measures it). */
  top: { pup: 0.83, corgi: 0.83, chicken: 0.82, snake: 1.006, keebKerb: 0.085 },
} as const;

/**
 * The snake balloon's head, as modelled: a ball, and how far up it looks,
 * radians. Its face is laid on it by the game and its tongue by the model.
 */
export const SNAKE_HEAD = { x: -0.066, y: 0.793, z: 0.132, radius: 0.22, looksUp: 0.33 } as const;

/**
 * Jim, 26 Dec 2026, of the first ones: *"The balloons themselves should also be
 * about 50% larger"*. In her hand, on the shop's counter and in the shop alike.
 */
export const BALLOON_SCALE = 1.5;

/** One of the three as the physics has it. */
export const ANIMAL_BALLOON = { radius: BALLOON_SHAPE.bump * BALLOON_SCALE, neck: BALLOON_SHAPE.middle * BALLOON_SCALE } as const;

/** The snake balloon's: its coil and its head reach further round than the others' skins. */
export const SNAKE_BALLOON = { radius: 0.32 * BALLOON_SCALE, neck: 0.5 * BALLOON_SCALE } as const;

const shine = 0xffffff;

/** Every part of each animal in `toyBalloons.glb`, and its paint. */
export const BALLOON_PARTS = {
  pup: {
    body: ART.dalmatianWhite,
    pup_muzzle: ART.dalmatianWhite,
    pup_spots: ART.dalmatianSpot,
    pup_ears: ART.dalmatianEar,
    pup_helmet: ART.helmetRed,
    pup_badge: ART.helmetGold,
  },
  corgi: {
    body: ART.corgiTan,
    corgi_ears: ART.corgiTan,
    corgi_inner: ART.blush,
    corgi_cream: ART.corgiCream,
    corgi_nose: ART.biscuitNose,
    corgi_wings: ART.wingWhite,
    corgi_goggles: ART.gogglePink,
    corgi_glass: ART.goggleGlass,
    shine,
  },
  chicken: {
    body: ART.chickenWhite,
    chicken_shade: ART.chickenShade,
    chicken_red: ART.chickenComb,
    chicken_beak: ART.chickenBeak,
    chicken_sack: ART.chickenSack,
  },
  /** One skin from knot to nose: these are the colours of its faces, not pieces of it. */
  snake: {
    snake_skin: ART.snakeCoral,
    snake_bands: ART.snakeBelly,
    snake_tongue: ART.chickenComb,
    snake_shine: shine,
  },
  /** Only its knot: the head above it is Keeb-Kerb's own (`balloons.ts`). */
  keebKerb: { knot: KEEB_KERB_LOOK.bodyShade },
} as const;
