import { iconWithoutRim, type IconName } from '../core/icons';
import type { ModelIcon } from './modelIcon';

/** The features drawn on the map by hand and not from their models (Jim, 31 December 2026: *"make the icon on the map for the penguin house a penguin's head"*). */
export const DRAWN_ON_THE_MAP: Readonly<Record<string, IconName>> = { penguinHouse: 'penguinHead' };

/** A drawing of `core/icons.ts` as a picture for the map, once the browser has decoded it. Null where there is no browser. */
export async function drawnMapPicture(name: IconName, pixels: number): Promise<ModelIcon | null> {
  if (typeof Image === 'undefined') return null;
  const image = new Image();
  image.src = iconWithoutRim(name, pixels);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, pixels, pixels);
  const { data } = ctx.getImageData(0, 0, pixels, pixels);
  let url: string | null = null;
  return {
    canvas,
    alphaAt: (x, y) => (x < 0 || y < 0 || x >= pixels || y >= pixels ? 0 : data[(Math.floor(y) * pixels + Math.floor(x)) * 4 + 3]!),
    dataUrl: () => (url ??= canvas.toDataURL('image/png')),
  };
}
