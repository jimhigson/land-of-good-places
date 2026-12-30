import { iconDataUrl, type IconName } from '../core/icons';
import { PALETTE } from '../core/palette';
import { drawingColours } from '../art/models/drawnShirt';
import { drawPicture } from '../art/models/shirts';
import { SHIRT_PICTURES } from '../art/models/shirtPictures';
import { BARE } from '../state/shirtDrawing';
import type { Stamp } from './Sketch';

/**
 * **The stamps**: the game's own drawings and the pictures on its own shirts,
 * pressed on in the colours she draws with. `tint` is the colour in a drawing
 * that becomes the one she has chosen.
 */
type Source = { readonly icon: IconName; readonly tint?: number } | { readonly shirt: 'keebKerb' | 'ripika' | 'castle' | 'ferris' };

export const STAMPS = [
  { label: 'Heart', icon: 'heart', tint: PALETTE.markerPink },
  { label: 'Star', icon: 'star', tint: PALETTE.flowerYellow },
  { label: 'Flower', icon: 'flower', tint: PALETTE.blossomPink },
  { label: 'Rainbow', icon: 'rainbow' },
  { label: 'Paw', icon: 'paw' },
  { label: 'Crown', icon: 'crown' },
  { label: 'Keeb-Kerb', shirt: 'keebKerb' },
  { label: 'RiPika', shirt: 'ripika' },
  { label: 'Castle', shirt: 'castle' },
  { label: 'Space wheel', shirt: 'ferris' },
] as const satisfies readonly (Source & { readonly label: string })[];

/** The part of a shirt's cell its picture is in. */
const CROP = { x: 126, y: 16, size: 260 } as const;
/** A stamp is painted this many times finer than its squares, and each square is what most of it is. */
const FINE = 4;

/** Draws a stamp's picture `size` pixels square. */
export async function drawStamp(ctx: CanvasRenderingContext2D, source: Source, size: number): Promise<void> {
  if ('shirt' in source) {
    ctx.save();
    ctx.scale(size / CROP.size, size / CROP.size);
    ctx.translate(-CROP.x, -CROP.y);
    drawPicture(ctx, SHIRT_PICTURES[source.shirt]());
    ctx.restore();
    return;
  }
  const image = new Image();
  image.src = iconDataUrl(source.icon, size);
  await image.decode();
  ctx.drawImage(image, 0, 0, size, size);
}

function nearest(r: number, g: number, b: number): number {
  let best = 0;
  let least = Infinity;
  drawingColours().forEach(({ colour }, i) => {
    const away = (r - (colour >> 16)) ** 2 + (g - ((colour >> 8) & 255)) ** 2 + (b - (colour & 255)) ** 2;
    if (away < least) {
      least = away;
      best = i + 1;
    }
  });
  return best;
}

const made = new Map<string, Promise<Stamp>>();

/** Stamp number `which`, `size` squares each way, before it is tinted. */
function rawStamp(which: number, size: number): Promise<Stamp> {
  const key = `${which}:${size}`;
  let stamp = made.get(key);
  if (!stamp) made.set(key, (stamp = makeStamp(STAMPS[which]!, size)));
  return stamp;
}

async function makeStamp(source: Source, size: number): Promise<Stamp> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * FINE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('stamps: no 2D canvas');
  await drawStamp(ctx, source, size * FINE);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const squares = new Uint8Array(size * size);
  const votes = new Uint8Array(32);
  for (let at = 0; at < squares.length; at += 1) {
    votes.fill(0);
    for (let i = 0; i < FINE * FINE; i += 1) {
      const from = (((Math.floor(at / size) * FINE + Math.floor(i / FINE)) * size * FINE) + (at % size) * FINE + (i % FINE)) * 4;
      votes[data[from + 3]! < 128 ? BARE : nearest(data[from]!, data[from + 1]!, data[from + 2]!)]! += 1;
    }
    squares[at] = votes.indexOf(Math.max(...votes));
  }
  return { w: size, h: size, squares };
}

/** Stamp number `which` in the colour she has chosen. */
export async function stampOf(which: number, size: number, colour: number): Promise<Stamp> {
  const raw = await rawStamp(which, size);
  const source: Source = STAMPS[which]!;
  if (!('tint' in source) || source.tint === undefined) return raw;
  const { tint } = source;
  const from = nearest(tint >> 16, (tint >> 8) & 255, tint & 255);
  return { ...raw, squares: raw.squares.map((square) => (square === from ? colour : square)) };
}
