/**
 * **The parachute pack's own numbers**, metres, in the kid's `body` frame (her
 * feet at 0, +Z her front, +X her left). `scripts/build-parachute-pack.mts`
 * gives them to Sculta and `parachutePack.ts` and the ride read them here, so
 * the straps the strings run from and the strings are one description.
 */

/** Where the pack mounts, `kid.ts`'s `jetpackAnchor` — the build checks it still is. */
export const PACK_ANCHOR = { y: 0.56, z: -0.32 } as const;

/**
 * One riser, the strap from the pack's shoulder up to where the strings are
 * tied: up off the pack, out round her head (0.68 m from the middle of it to its side)
 * and up beside it. A Bezier curve's four points: the strap starts at the first and
 * ends at the last. For her left; her right is its mirror.
 */
export const PACK_RISER = [
  [0.21, 0.7, -0.42],
  [0.62, 0.62, -0.52],
  [1.02, 0.98, -0.34],
  [0.86, 1.62, -0.12],
] as const;

/** Where the strings are tied: the riser's top. */
export const PACK_STRINGS_AT = { x: PACK_RISER[3][0], y: PACK_RISER[3][1], z: PACK_RISER[3][2] } as const;

/** The nodes of the .glb. */
export const PACK_PARTS = ['pack', 'flap', 'straps', 'buckle', 'risers'] as const;
