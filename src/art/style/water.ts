import type { MeshToonMaterial } from 'three';
import { groundMaterial, toonMaterial, type ToonOptions } from './materials';

/**
 * **What every bit of water in the game is made of**: the one owner.
 *
 * Jim, 27 December 2026, of the fountain after dark: *"the water at night looks
 * too blue and not normally lit. I think it should use standard lighting"*. So
 * water has no light of its own, and cannot be given one here: it is as bright
 * as the sun, the moon, the lamps and the fairy lights make it.
 * `check:water-light` holds every water in the park to it.
 */
export interface WaterOptions extends Omit<ToonOptions, 'glow' | 'emissive' | 'emissiveIntensity'> {
  /** The toys' hard steps, for water that pours, water with its flow painted on, and water indoors, where all round it has them. Still water has the blended ones of the ground. */
  readonly banded?: boolean;
}

export function waterMaterial(colour: number, { banded = false, ...options }: WaterOptions = {}): MeshToonMaterial {
  return (banded ? toonMaterial : groundMaterial)(colour, options);
}
