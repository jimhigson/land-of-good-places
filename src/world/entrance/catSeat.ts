import { BufferAttribute, CanvasTexture, Color, SRGBColorSpace, type BufferGeometry } from 'three';
import { PALETTE, hexToCss } from '../../core/palette';
import { markShared } from '../../art/style/materials';
import { SEAT_BACK_HEIGHT, SEAT_PAD_HEIGHT } from './catBusSize';

/**
 * **A cat's face on every seat, but not a bold one** (Jim, 31 Dec 2026). It is
 * painted in the seat's own cloth, a little deeper than the rest of it, on the
 * front and the back of the backrest, whose top already has the ears.
 */

/** The window of the seat its picture covers, square and in metres, about the middle of its cushion's top. */
const WINDOW = Math.max(SEAT_BACK_HEIGHT + SEAT_PAD_HEIGHT, 1.7);
const CANVAS = 256;

/** The picture looked at from straight ahead, so one face is on both sides of the backrest. The cushion is all plain cloth. */
export function seatUvs(seat: BufferGeometry): BufferGeometry {
  const at = seat.getAttribute('position');
  const uv = new BufferAttribute(new Float32Array(at.count * 2), 2);
  for (let i = 0; i < at.count; i += 1) uv.setXY(i, 0.5 + at.getX(i) / WINDOW, (at.getY(i) + SEAT_PAD_HEIGHT) / WINDOW);
  seat.setAttribute('uv', uv);
  return seat;
}

let cached: CanvasTexture | null = null;

export function seatFaceTexture(): CanvasTexture {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CANVAS;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('seatFaceTexture: no 2d context');
  ctx.fillStyle = hexToCss(PALETTE.stonePink);
  ctx.fillRect(0, 0, CANVAS, CANVAS);

  // From here on in metres on the seat, up from the cushion.
  ctx.setTransform(CANVAS / WINDOW, 0, 0, -CANVAS / WINDOW, CANVAS / 2, CANVAS - (SEAT_PAD_HEIGHT * CANVAS) / WINDOW);
  const deeper = hexToCss(new Color(PALETTE.stonePink).multiplyScalar(0.62).getHex());
  ctx.strokeStyle = ctx.fillStyle = deeper;
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.032;
  const eyes = SEAT_BACK_HEIGHT * 0.6;
  for (const side of [-1, 1]) {
    // Asleep: a cat sat still for you.
    ctx.beginPath();
    ctx.arc(side * 0.27, eyes + 0.05, 0.085, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    // Half of her mouth, and two whiskers.
    ctx.beginPath();
    ctx.arc(side * 0.052, eyes - 0.15, 0.052, Math.PI, Math.PI * 2);
    ctx.stroke();
    for (const lift of [0, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.42, eyes - 0.13 + lift * 0.055);
      ctx.lineTo(side * 0.6, eyes - 0.16 + lift * 0.1);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.ellipse(0, eyes - 0.1, 0.05, 0.034, 0, 0, Math.PI * 2);
  ctx.fill();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  cached = markShared(texture);
  return texture;
}
