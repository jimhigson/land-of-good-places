import { MathUtils, type Color, type Vector3 } from 'three';
import { phoneLight } from '../core/phoneLightShader';

/**
 * **When a selfie is taken with a flash**, and how bright: the one owner — Jim,
 * 30 Dec 2026: *"use a visible flash when dark, and also when outside at night
 * even if not very dark in the scene"*.
 */

/** How much of the light her skin gives back in a good picture of her: what a cloudless afternoon in the park measures. */
const WELL_LIT = 0.5;
/**
 * Dark: less light on her than this, in shares of her own colour. Measured, 30 Dec 2026: her back to the
 * midday sun 0.26, half past six in the evening 0.33, a dim corner of the library 0.16, the castle's hall 0.01.
 */
const DARK = 0.22;
/** The most the photo is brightened with no flash. */
const MOST_LIFT = 6;
/** On her face, in shares of her own colour: the flash, and the screen's glow while she holds it up. */
const FLASH = 0.62;
const GLOW = 0.13;
/** The flash falls this much on what is bright already, so it is seen in any light. */
const SHOWS = 0.3;
/** Seconds the flash takes to go, however long the photo of it took to draw. */
const FLASH_OUT = 0.55;

/**
 * How a photo of her is lit, when her face measures `seen` in the light that is on her, with skin of
 * `skin`: against her own skin, so a dark one is never taken for a dark place. `night`: outside, by night.
 * With no flash the photo is `exposure` times as bright as the park, never less than one.
 */
export function photoLight(seen: number, skin: Readonly<Color>, night: boolean): { readonly flash: boolean; readonly exposure: number } {
  const flash = night || seen < drawnAs(skin, DARK);
  return { flash, exposure: flash ? 1 : MathUtils.clamp((WELL_LIT * luminance(skin)) / seen, 1, MOST_LIFT) };
}

/** How bright `colour` is drawn with `light` on it: three's `NeutralToneMapping`, which takes some of the grey out of what is dark. */
function drawnAs({ r, g, b }: Readonly<Color>, light: number): number {
  const least = Math.min(r, g, b) * light;
  return luminance({ r, g, b }) * light - (least < 0.08 ? least - 6.25 * least * least : 0.04);
}

export function luminance({ r, g, b }: Pick<Color, 'r' | 'g' | 'b'>): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The phone's lamp and its screen, held at `lens`, `far` from her face. */
export class PhoneLight {
  /** How much of the flash is left, 1 to 0. */
  left = 0;

  /** The flash goes, once. */
  fire(): void {
    this.left = 1;
  }

  /** `up`: how far up she holds it, 0 to 1. */
  shine(dt: number, lens: Readonly<Vector3>, far: number, up: number): void {
    this.left = Math.max(0, this.left - Math.min(dt, 0.05) / FLASH_OUT);
    const flash = this.left * this.left;
    phoneLight.at.set(lens.x, lens.y, lens.z, MathUtils.lerp(GLOW * up, FLASH, flash));
    phoneLight.look.set(far, SHOWS * flash, 0, 0);
  }

  /** `draw` with none of it. */
  without<T>(draw: () => T): T {
    const was = phoneLight.at.w;
    phoneLight.at.w = 0;
    try {
      return draw();
    } finally {
      phoneLight.at.w = was;
    }
  }

  off(): void {
    this.left = 0;
    phoneLight.at.w = 0;
  }
}
