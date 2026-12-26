import { Vector3 } from 'three';
import { smoothstep } from '../../core/mathUtils';
import { sunOnWet, type WeatherMix } from './weather';

/** How far under the level the middle of the arc is: low enough to stand on the ground, high enough to be tall. */
const LOW = 0.35;
/** Seconds it takes to gather, and to go. */
const GATHERS_IN = 6;
/** It is going by the time the sun is this high (the sine of it), and gone by this low, before it sets. */
const SUN_LOW = { going: 0.3, gone: 0.05 } as const;
/** The sun this near the middle of the arc, as a cosine, and it has gone; this far, and it is whole. */
const SUN_NEAR = { gone: Math.cos((62 * Math.PI) / 180), whole: Math.cos((85 * Math.PI) / 180) } as const;
/** Further than this in one look, as a cosine, and the clock was put forward: it did not run. */
const JUMPED = Math.cos((8 * Math.PI) / 180);

/**
 * **Where the big rainbow is, and how much of it there is.**
 *
 * A real one is always opposite the sun, but a day here is a few minutes, and a
 * rainbow sinking as fast as the sun climbs looks wrong (Jim, 26 Dec 2026). So
 * its place is chosen as it appears, on the side away from the sun and always
 * as tall, and it **stays there until it has quite gone**. It may come at any
 * hour of the day, and has gone by the time the sun sets.
 */
export class Bow {
  /** The middle of the arc, as a direction. */
  readonly at = new Vector3();
  /** How much there is, 0..1. */
  shown = 0;
  private readonly sun = new Vector3();

  update(dt: number, mix: Readonly<WeatherMix>, sun: Readonly<Vector3>, space: number): void {
    const jumped = this.sun.dot(sun) < JUMPED;
    this.sun.copy(sun);
    if (jumped) this.shown = 0;
    if (this.shown <= 0) this.at.set(-sun.x, 0, -sun.z).normalize().multiplyScalar(Math.sqrt(1 - LOW * LOW)).setY(-LOW);
    const day = smoothstep(SUN_LOW.gone, SUN_LOW.going, sun.y);
    const most = day * (1 - smoothstep(SUN_NEAR.whole, SUN_NEAR.gone, this.at.dot(sun))) * (1 - space);
    const wanted = sunOnWet(mix) * most;
    const step = jumped ? 1 : dt / GATHERS_IN;
    this.shown = Math.min(most, this.shown + Math.min(step, Math.max(-step, wanted - this.shown)));
  }
}
