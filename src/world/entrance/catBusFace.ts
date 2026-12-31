import { CanvasTexture, SRGBColorSpace } from 'three';
import { PALETTE, hexToCss } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';

/**
 * **Her face**: half-shut golden eyes under heavy lids and a grin from cheek to
 * cheek. Jim, 31 December 2026: *"make the cat more orange, with orange eyes and
 * it is currently a bit uncanny valley - make it look a bit more chessire cat-ish"*,
 * and of the three he was shown, *"cat bus 1 pls"*. A drawing, not a real cat's
 * face: flat shapes, one ink line, and nothing sharp in the smile.
 */

/** What of her front the face's canvas covers, in the chassis's own metres. */
export const FACE_WINDOW = { halfWidth: 2.75, bottom: 0.2, top: 4.6 } as const;
const SIZE = 768;

/** Driving; for an instant now and then; and as her door opens, her eyes narrowing and then shut with the grin at its widest. */
export type CatBusLook = 'awake' | 'blink' | 'pleased' | 'welcome';
export const CAT_BUS_LOOKS: readonly CatBusLook[] = ['awake', 'blink', 'pleased', 'welcome'];
/** How far each has the grin grown, 0..1. */
const GRIN: Readonly<Record<CatBusLook, number>> = { awake: 0, blink: 0, pleased: 0.5, welcome: 1 };
type Ctx = CanvasRenderingContext2D;
type P = readonly [number, number];

const INK = hexToCss(PALETTE.ink);
const ORANGE = hexToCss(PALETTE.catBusOrange);
const STRIPE = hexToCss(PALETTE.catBusStripe);
const CREAM = hexToCss(PALETTE.catBusCream);
const TOOTH = '#fffaf0';
const MOUTH = '#8a2f3c';
const PINK = '#f58a93';
const IRIS = '#ffa81f';
const IRIS_LOW = '#ffd04a';

/** A quadratic from `a` to `b` whose middle is at height `mid`. */
const arc = (a: P, b: P, mid: number) => (t: number): P => {
  const cy = 2 * mid - (a[1] + b[1]) / 2;
  const u = 1 - t;
  return [a[0] + (b[0] - a[0]) * t, u * u * a[1] + 2 * u * t * cy + t * t * b[1]];
};

export function catBusFaceTexture(look: CatBusLook, over: (ctx: Ctx, size: number) => void): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('catBusFace: no 2D canvas');
    paint(ctx, look);
    over(ctx, SIZE);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function paint(ctx: Ctx, look: CatBusLook): void {
  ctx.fillStyle = ORANGE;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // Metres from here on: x across, y up.
  ctx.save();
  const sx = SIZE / (2 * FACE_WINDOW.halfWidth);
  const sy = SIZE / (FACE_WINDOW.top - FACE_WINDOW.bottom);
  ctx.setTransform(sx, 0, 0, -sy, SIZE / 2, FACE_WINDOW.top * sy);
  ctx.lineJoin = ctx.lineCap = 'round';
  // Her paws and chin, off the sides and the bottom of the canvas.
  ctx.fillStyle = CREAM;
  ctx.fillRect(-3, 0, 6, 0.42);
  for (const s of [-1, 1]) {
    blob(ctx, s * 2.95, 0.66, 0.95, 0.46);
    ctx.fill();
  }
  marks(ctx);
  muzzle(ctx);
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(side * 1.12, 2.5);
    ctx.scale(side, 1); // from here +x is away from her nose
    eye(ctx, look, side);
    ctx.restore();
  }
  grin(ctx, GRIN[look]);
  nose(ctx);
  whiskers(ctx);
  ctx.restore();
}

function blob(ctx: Ctx, x: number, y: number, rx: number, ry: number, turn = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
}

/** Bold wedges: three on the crown, over the board, and two on each cheek. */
function marks(ctx: Ctx): void {
  ctx.fillStyle = STRIPE;
  const wedge = (x0: number, y0: number, x1: number, y1: number, w: number): void => {
    const l = Math.hypot(x1 - x0, y1 - y0);
    const nx = (-(y1 - y0) / l) * w;
    const ny = ((x1 - x0) / l) * w;
    ctx.beginPath();
    ctx.moveTo(x0 + nx, y0 + ny);
    ctx.quadraticCurveTo((x0 + x1) / 2 + nx, (y0 + y1) / 2 + ny, x1, y1);
    ctx.quadraticCurveTo((x0 + x1) / 2 - nx, (y0 + y1) / 2 - ny, x0 - nx, y0 - ny);
    ctx.fill();
  };
  for (const [x, w] of [[-0.62, 0.17], [0, 0.22], [0.62, 0.17]] as const) wedge(x * 1.15, 4.7, x, 3.8, w);
  for (const s of [-1, 1]) {
    wedge(s * 2.9, 3.35, s * 2.0, 3.2, 0.17);
    wedge(s * 2.95, 2.72, s * 2.12, 2.68, 0.16);
  }
}

function muzzle(ctx: Ctx): void {
  ctx.fillStyle = CREAM;
  for (const s of [-1, 1]) {
    blob(ctx, s * 0.95, 1.42, 1.28, 0.84, s * 0.2);
    ctx.fill();
  }
  blob(ctx, 0, 0.9, 1.7, 0.72);
  ctx.fill();
}

/** One eye, about its own middle, with +x away from her nose. */
function eye(ctx: Ctx, look: CatBusLook, side: number): void {
  const r = 0.74;
  if (look === 'blink' || look === 'welcome') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.13;
    ctx.beginPath();
    ctx.moveTo(-r * 0.95, -0.18);
    ctx.quadraticCurveTo(0, look === 'welcome' ? 0.72 : -0.62, r * 0.95, look === 'welcome' ? -0.18 : -0.06);
    ctx.stroke();
    return;
  }
  /** The edge of the upper lid, dipping to her nose, and of the lower one, which comes up as she smiles. */
  const upper = (): void => {
    ctx.moveTo(-1.2, 0.19);
    ctx.quadraticCurveTo(0, 0.44, 1.2, 0.17);
  };
  const lift = look === 'pleased' ? 0.34 : 0;
  const lower = (): void => {
    ctx.moveTo(-1.2, -0.9 + lift);
    ctx.quadraticCurveTo(0, -0.56 + lift * 1.5, 1.2, -0.9 + lift);
  };
  const ball = (): void => blob(ctx, 0, 0, r, r);
  ctx.save();
  ball();
  ctx.clip();
  ctx.fillStyle = IRIS;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.fillStyle = IRIS_LOW;
  blob(ctx, -0.06, -0.42, 0.62, 0.4);
  ctx.fill();
  ctx.fillStyle = INK;
  blob(ctx, -0.06, -0.1, 0.18, 0.5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  blob(ctx, -0.06 + 0.2 * side, 0.02, 0.1, 0.13);
  ctx.fill();
  // The lids, in fur, each with its own bold edge.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.11;
  for (const [edge, beyond] of lift > 0 ? ([[upper, 1.2], [lower, -1.2]] as const) : ([[upper, 1.2]] as const)) {
    ctx.beginPath();
    edge();
    ctx.lineTo(1.2, beyond);
    ctx.lineTo(-1.2, beyond);
    ctx.fillStyle = beyond > 0 ? STRIPE : ORANGE;
    ctx.fill();
    ctx.beginPath();
    edge();
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.075;
  ball();
  ctx.stroke();
}

const TEETH = 11;

/** The grin, all teeth: a crescent from one cheek to the other, `grown` 0..1 wider and deeper. */
function grin(ctx: Ctx, grown: number): void {
  const half = 2.12 + 0.13 * grown;
  const end = 1.98 + 0.06 * grown;
  const upper = arc([-half, end], [half, end], 1.46);
  const lower = arc([-half, end], [half, end], 0.82 - 0.24 * grown);
  const crescent = (): void => {
    ctx.beginPath();
    for (let i = 0; i <= 24; i += 1) ctx.lineTo(...upper(i / 24));
    for (let i = 24; i >= 0; i -= 1) ctx.lineTo(...lower(i / 24));
    ctx.closePath();
  };
  crescent();
  ctx.fillStyle = MOUTH;
  ctx.fill();
  ctx.save();
  crescent();
  ctx.clip();
  // Teeth: the same width along the curve, each with round corners.
  ctx.fillStyle = TOOTH;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.04;
  for (let i = 0; i < TEETH; i += 1) {
    const [from, to] = [0.03 + (0.94 * i) / TEETH, 0.03 + (0.94 * (i + 1)) / TEETH];
    const [a, b, c, d] = [upper(from), upper(to), lower(to), lower(from)];
    const k = 0.35;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1] + 0.05);
    ctx.lineTo(b[0], b[1] + 0.05);
    ctx.lineTo(b[0] + (c[0] - b[0]) * (1 - k), b[1] + (c[1] - b[1]) * (1 - k));
    ctx.quadraticCurveTo(c[0], c[1], (d[0] + c[0]) / 2, (d[1] + c[1]) / 2);
    ctx.quadraticCurveTo(d[0], d[1], d[0] + (a[0] - d[0]) * k, d[1] + (a[1] - d[1]) * k);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.085;
  crescent();
  ctx.stroke();
  // A curl at each end, up into the cheek.
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * (half - 0.16), end + 0.2);
    ctx.quadraticCurveTo(s * (half + 0.2), end + 0.12, s * (half + 0.06), end - 0.24);
    ctx.stroke();
  }
}

function nose(ctx: Ctx): void {
  ctx.fillStyle = PINK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(0, 1.76);
  ctx.quadraticCurveTo(-0.36, 1.95, -0.3, 2.1);
  ctx.quadraticCurveTo(0, 2.22, 0.3, 2.1);
  ctx.quadraticCurveTo(0.36, 1.95, 0, 1.76);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 1.76);
  ctx.lineTo(0, 1.45);
  ctx.stroke();
}

/** Two bold ones each side, ending short of the canvas's edge, which is drawn out round her sides. */
function whiskers(ctx: Ctx): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.055;
  for (const s of [-1, 1]) for (const [y0, y1] of [[1.62, 1.72], [1.34, 1.24]] as const) {
    ctx.beginPath();
    ctx.moveTo(s * 2.1, y0);
    ctx.quadraticCurveTo(s * 2.32, (y0 + y1) / 2 + 0.05, s * 2.52, y1);
    ctx.stroke();
  }
}
