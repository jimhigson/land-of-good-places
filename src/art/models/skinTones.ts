import { ART } from '../style/artPalette';

/** One named swatch — a skin tone or an eye colour, ready to drop onto a button. */
export interface ToneSwatch {
  readonly colour: number;
  readonly label: string;
}

/**
 * The character creator's skin-tone swatches — and the range the park's NPC
 * crowd draws from (see `entities/npc/kidCrowd.ts`, which imports this same
 * list rather than keeping its own).
 *
 * Hand-picked, not one base hue scaled darker and lighter: a uniform scale
 * drifts warm skin towards grey at the low end, which is exactly what an
 * inclusive range must not do. Every entry keeps its own warm undertone
 * instead, chosen to sit comfortably in the toon ramp next to `ART.blush`.
 * `Fair` is `ART.kidSkin`, the game's long-standing default, so a save from
 * before this list existed still renders identically.
 */
export const KID_SKIN_TONES: readonly ToneSwatch[] = [
  { colour: 0xffe6d1, label: 'Porcelain' },
  { colour: ART.kidSkin, label: 'Fair' },
  { colour: 0xf0b787, label: 'Honey' },
  { colour: 0xd99b6c, label: 'Caramel' },
  { colour: 0xb97748, label: 'Sienna' },
  { colour: 0x8f5a37, label: 'Umber' },
  { colour: 0x6b4226, label: 'Espresso' },
] as const;
