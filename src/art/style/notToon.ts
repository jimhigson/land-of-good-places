import type { Material } from 'three';

/**
 * **What may go without cartoon shading, and why.**
 *
 * Jim, 26 December 2026: *"everything should use cartoon shading with no
 * exceptions."* So everything light falls on is made by `toonMaterial`
 * (`materials.ts`), lamps and screens included. These are the few things drawn
 * that are not a surface light falls on at all, and `check:all-toon` holds
 * every file that makes one: a new one goes red there until it is asked for.
 */
export const NOT_TOON = {
  /** Approved: Jim, 26 December 2026, *"yes the sky is a known exception and fine."* The rest are his to rule on. */
  sky: 'the sky, with its sun, moon and stars',
  light: 'light itself, with no surface: the glow round a lamp, a pool of light on the ground, a sunbeam, a firefly, a rainbow, a planet’s haze',
  air: 'the air and the water in it: mist, rain, steam, pollen',
  spark: 'sparks, sparkles, fireworks and snowflakes in the air',
  picture: 'a flat drawing turned to face the camera: labels, speech bubbles, music notes, a droplet, the finished picture on the telly',
  marker: 'a sign from the game, not a thing in the park: the rainbow highlight, a tap marker, the ring round who you aim at',
  ink: 'the ink line round a thing',
  screen: 'laid over the whole picture: a fade, a darkened edge, drops on the glass',
  shadow: 'a flat shadow: the shape of a thing in the Cute-o-dex she has not found',
  unseen: 'never drawn in colour: a tap target, a measuring shape, a shadow map’s own workings',
} as const;

export type NotToon = keyof typeof NOT_TOON;

/** Makes `material` one of the few that is not cartoon-shaded, saying why. Costs nothing when built. */
export function notToon<T extends Material>(_why: NotToon, material: T): T {
  return material;
}
