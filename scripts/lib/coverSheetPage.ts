/**
 * **The library's covers, painted** — run inside the game's own page by
 * `scripts/sculpt-display-book.mts`, never shipped: each book's title picture,
 * drawn by the reader's own `renderPicture` (the one owner of a picture), cut
 * out and set big on its cover's colour. Left half bright, right half the same
 * covers as they look once read. A strip of white along the foot is what the
 * parts of a book with no picture on them read.
 */
import { WebGLRenderer } from 'three';
import { PALETTE } from '../../src/core/palette';
import { ART } from '../../src/art/style/artPalette';
import { COVER_COLUMNS, COVER_TILE_HEIGHT as TH, COVER_TILE_WIDTH as TW } from '../../src/art/models/displayBookPlan';
import { HOTEL_SHARED_GLB } from '../../src/art/models/hotelAssets';
import { TOY_BALLOONS_GLB } from '../../src/art/models/balloons';
import { REPTILE_CREATURES_GLB } from '../../src/art/models/reptileCreaturesAssets';
import { loadLook } from '../../src/entities/kidDressing';
import { BOOKS, type LibraryBook } from '../../src/world/library/books';
import { renderPicture, type PictureModels, type ReaderLook } from '../../src/world/library/reader/pagePictures';

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
const WHITE = 8;

function mix(a: number, b: number, t: number): string {
  const one = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return `rgb(${one(16)},${one(8)},${one(0)})`;
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? r : r * 0.5;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

function cutOut(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
  const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3]! < 40) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function paintCover(renderer: WebGLRenderer, book: LibraryBook, look: ReaderLook, models: PictureModels): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = TW;
  tile.height = TH;
  const ctx = tile.getContext('2d')!;
  const cover = PALETTE[book.cover];
  ctx.fillStyle = css(cover);
  ctx.fillRect(0, 0, TW, TH);
  ctx.beginPath();
  ctx.ellipse(TW / 2, TH / 2, TW * 0.42, TH * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = mix(cover, ART.cream, 0.82);
  ctx.fill();
  // No ground: the hill it would stand on fills the picture from edge to edge.
  const { ground: _ground, ...picture } = book.titlePicture;
  const { canvas } = renderPicture(renderer, picture, look, models);
  const box = cutOut(canvas);
  const scale = Math.min((TW * 0.86) / box.w, (TH * 0.8) / box.h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, box.x, box.y, box.w, box.h, (TW - box.w * scale) / 2, (TH - box.h * scale) / 2, box.w * scale, box.h * scale);
  return tile;
}

function paintRead(bright: HTMLCanvasElement): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = TW;
  tile.height = TH;
  const ctx = tile.getContext('2d')!;
  ctx.drawImage(bright, 0, 0);
  const image = ctx.getImageData(0, 0, TW, TH);
  for (let i = 0; i < image.data.length; i += 4) {
    const grey = 0.3 * image.data[i]! + 0.59 * image.data[i + 1]! + 0.11 * image.data[i + 2]!;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = 130 + grey * 0.42;
  }
  ctx.putImageData(image, 0, 0);
  // The ribbon down from the top, and the star on it.
  const [x, w, h] = [TW * 0.66, TW * 0.2, TH * 0.44];
  ctx.beginPath();
  ctx.moveTo(x, -4);
  ctx.lineTo(x + w, -4);
  ctx.lineTo(x + w, h);
  ctx.lineTo(x + w / 2, h - w * 0.4);
  ctx.lineTo(x, h);
  ctx.closePath();
  ctx.lineWidth = 5;
  ctx.strokeStyle = css(PALETTE.ink);
  ctx.fillStyle = css(PALETTE.markerPink);
  ctx.fill();
  ctx.stroke();
  star(ctx, x + w / 2, TH * 0.2, TW * 0.2);
  ctx.lineJoin = 'round';
  ctx.fillStyle = css(PALETTE.markerLemon);
  ctx.stroke();
  ctx.fill();
  return tile;
}

/** The whole sheet as a WebP, base64, and what `displayBook.ts` needs to read it. */
export async function paintCoverSheet(look: ReaderLook): Promise<{ readonly webp: string; readonly rows: number; readonly whiteShare: number }> {
  const [toys, creatures, hotel] = await Promise.all([TOY_BALLOONS_GLB.load(), REPTILE_CREATURES_GLB.load(), HOTEL_SHARED_GLB.load(), loadLook(look)]);
  const models = { toys, creatures, hotel };
  const rows = Math.ceil(BOOKS.length / COVER_COLUMNS);
  const sheet = document.createElement('canvas');
  sheet.width = TW * COVER_COLUMNS * 2;
  sheet.height = TH * rows + WHITE;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  const renderer = new WebGLRenderer({ antialias: true });
  for (const [i, book] of BOOKS.entries()) {
    const x = (i % COVER_COLUMNS) * TW;
    const y = Math.floor(i / COVER_COLUMNS) * TH;
    const bright = paintCover(renderer, book, look, models);
    ctx.drawImage(bright, x, y);
    ctx.drawImage(paintRead(bright), x + sheet.width / 2, y);
  }
  renderer.dispose();
  return { webp: sheet.toDataURL('image/webp', 0.88).replace(/^data:image\/webp;base64,/, ''), rows, whiteShare: WHITE / sheet.height };
}
