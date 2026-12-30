import { Mesh, SRGBColorSpace, type CanvasTexture, type MeshToonMaterial, type Object3D, type Texture } from 'three';
import { paintedTexture } from '../../core/paintedTexture';
import { PALETTE } from '../../core/palette';
import { FOOTBALL_KITS, type FootballKit, type ShirtKind } from '../../state/types';
import { ART } from '../style/artPalette';
import { markShared } from '../style/materials';
import { createHat, type HatKind } from './hats';
import { snakeFaceTextures } from './snakeFace';
import { shirtFront } from './shirts';

/**
 * **The one picture sheet of everything in her wardrobe** (`wardrobe.ts`): each
 * shirt's own button picture, the faces on the hats that have one, the lining,
 * and the mirror. `scripts/lib/wardrobeFill.mts` lays the shapes out on it.
 */

const SHEET = 1024;
/** `shirtFront`'s own box, in its own pixels, and the room over it for the hanger. */
export const FRONT = { wide: 344, high: 340, over: 92 } as const;
export interface Cell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
const SHIRT_W = 256;
const SHIRT_H = Math.round((SHIRT_W * (FRONT.high + FRONT.over)) / FRONT.wide);
export const shirtCell = (i: number): Cell => ({ x: (i % 4) * SHIRT_W, y: Math.floor(i / 4) * SHIRT_H, w: SHIRT_W, h: SHIRT_H });
const LOW = 2 * SHIRT_H;
const FACE = 208;
/** The hats with a face painted on them, in the order of their cells. */
export const FACED: readonly HatKind[] = ['snake', 'ripikaHat', 'puff'];
export const faceCell = (i: number): Cell => ({ x: i * FACE, y: LOW, w: FACE, h: FACE });
export const LINING: Cell = { x: FACED.length * FACE, y: LOW, w: 128, h: 360 };
export const MIRROR: Cell = { x: FACED.length * FACE + 128, y: LOW, w: 192, h: 360 };
const WHITE: Cell = { x: SHEET - 64, y: LOW, w: 64, h: 64 };

export type Uv = readonly [number, number];
/** A place in a cell, `u` across and `v` up it, both 0 to 1, kept a hair inside. */
export const inCell = (cell: Cell, u: number, v: number): Uv => {
  const keep = (t: number, size: number): number => Math.min(1 - 2 / size, Math.max(2 / size, t));
  return [(cell.x + keep(u, cell.w) * cell.w) / SHEET, 1 - (cell.y + (1 - keep(v, cell.h)) * cell.h) / SHEET];
};
export const NOWHERE = inCell(WHITE, 0.5, 0.5);

interface HungShirt {
  readonly kind: ShirtKind;
  readonly colour: number;
  readonly kit?: FootballKit;
}
/** Every shirt she can choose, in colours she can choose, and three of the football kits; the first three hang facing out at the back. */
export const SHIRTS: readonly HungShirt[] = [
  { kind: 'keebKerb', colour: PALETTE.markerSky },
  { kind: 'ferris', colour: PALETTE.flowerViolet },
  { kind: 'ripika', colour: PALETTE.outfit },
  { kind: 'football', kit: 'redWhite', colour: ART.shirtWhite },
  { kind: 'castle', colour: PALETTE.markerMint },
  { kind: 'plain', colour: PALETTE.markerLemon },
  { kind: 'football', kit: 'lionesses', colour: ART.shirtWhite },
  { kind: 'football', kit: 'greenWhiteHoops', colour: ART.shirtWhite },
];

const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

function drawShirt(ctx: CanvasRenderingContext2D, cell: Cell, { kind, colour, kit = FOOTBALL_KITS[0] }: HungShirt): void {
  const front = shirtFront({ shirt: kind, kit }, colour, colour, SHIRT_W);
  const top = (cell.w * FRONT.over) / FRONT.wide;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cell.x, cell.y, cell.w, cell.h);
  ctx.clip();
  ctx.fillStyle = css(PALETTE.liftFrame);
  ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
  // Spread past its own edge first, so the shirt's sides are its colour too.
  for (let i = 0; i < 12; i += 1) {
    const turn = (i / 12) * Math.PI * 2;
    ctx.drawImage(front, cell.x + Math.cos(turn) * 5, cell.y + top + Math.max(0, Math.sin(turn)) * 5);
  }
  ctx.drawImage(front, cell.x, cell.y + top);
  ctx.restore();
  front.width = front.height = 0;
}

/** The picture a hat wears its face from. */
export function hatFace(hat: Object3D): Texture {
  let face: Texture | null = null;
  hat.traverse((part) => {
    if (part instanceof Mesh) face ??= (part.material as MeshToonMaterial).map;
  });
  if (!face) throw new Error('wardrobe: a hat that should have a face has none');
  return face;
}

let sheet: CanvasTexture | null = null;
export function pictureSheet(): CanvasTexture {
  if (sheet) return sheet;
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SHEET;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('wardrobe: no 2D canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, SHEET, SHEET);
    SHIRTS.forEach((shirt, i) => drawShirt(ctx, shirtCell(i), shirt));
    FACED.forEach((kind, i) => {
      const cell = faceCell(i);
      ctx.drawImage((kind === 'snake' ? snakeFaceTextures().neutral : hatFace(createHat(kind).root)).source.data as HTMLCanvasElement, cell.x, cell.y, cell.w, cell.h);
    });
    // The lining: lilac, a rainbow along the top of the walls.
    ctx.fillStyle = css(PALETTE.markerLilac);
    ctx.fillRect(LINING.x, LINING.y, LINING.w, LINING.h);
    ART.rainbow.forEach((colour, i) => {
      ctx.fillStyle = css(colour);
      ctx.fillRect(LINING.x, LINING.y + 4 + i * 7, LINING.w, 7);
    });
    // The mirror, with a gleam across it.
    ctx.fillStyle = '#dff3ff';
    ctx.fillRect(MIRROR.x, MIRROR.y, MIRROR.w, MIRROR.h);
    ctx.strokeStyle = '#ffffff';
    for (const [at, wide] of [[0.3, 26], [0.45, 10]] as const) {
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(MIRROR.x + MIRROR.w * 0.1, MIRROR.y + MIRROR.h * at);
      ctx.lineTo(MIRROR.x + MIRROR.w * 0.9, MIRROR.y + MIRROR.h * (at - 0.22));
      ctx.stroke();
    }
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return (sheet = markShared(texture));
}
