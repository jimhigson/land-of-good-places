import { CanvasTexture, SRGBColorSpace } from 'three';
import { PALETTE, hexToCss } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';

/** What of her front the face's canvas covers, in the chassis's own metres. */
export const FACE_WINDOW = { halfWidth: 2.75, bottom: 0.2, top: 4.6 } as const;
const SIZE = 1024;

export type CatBusLook = 'awake' | 'blink' | 'welcome';
export type FaceDesign = 'a' | 'b' | 'c';
type Ctx = CanvasRenderingContext2D;
type P = readonly [number, number];

const INK = hexToCss(PALETTE.ink);
const ORANGE = hexToCss(PALETTE.catBusOrange);
const STRIPE = hexToCss(PALETTE.catBusStripe);
const CREAM = hexToCss(PALETTE.catBusCream);
const TOOTH = '#fffaf0';
const MOUTH = '#8a2f3c';
const PINK = '#f58a93';

/** A quadratic from `a` to `b` whose middle is at height `mid`. */
const arc = (a: P, b: P, mid: number) => (t: number): P => {
  const cy = 2 * mid - (a[1] + b[1]) / 2;
  const u = 1 - t;
  return [a[0] + (b[0] - a[0]) * t, u * u * a[1] + 2 * u * t * cy + t * t * b[1]];
};

export function catBusFaceTexture(design: FaceDesign, look: CatBusLook, over: (ctx: Ctx, size: number) => void): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('catBusFace: no 2D canvas');
    paint(ctx, design, look);
    over(ctx, SIZE);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function paint(ctx: Ctx, design: FaceDesign, look: CatBusLook): void {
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
  for (const s of [-1, 1]) ctx.fillRect(s * 2.75 - 0.03, 0, 0.06, 1.42);
  marks(ctx);
  muzzle(ctx, design);
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(side * (design === 'c' ? 1.08 : 1.12), design === 'c' ? 2.52 : 2.5);
    ctx.scale(side, 1); // from here +x is away from her nose
    eye(ctx, design, look, side);
    ctx.restore();
  }
  grin(ctx, design, look === 'welcome');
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

function muzzle(ctx: Ctx, design: FaceDesign): void {
  ctx.fillStyle = CREAM;
  if (design === 'c') {
    for (const s of [-1, 1]) { blob(ctx, s * 0.72, 1.38, 1.0, 0.78); ctx.fill(); }
    blob(ctx, 0, 0.85, 1.25, 0.6); ctx.fill();
    return;
  }
  for (const s of [-1, 1]) { blob(ctx, s * 0.95, 1.42, 1.28, 0.84, s * 0.2); ctx.fill(); }
  blob(ctx, 0, 0.9, 1.7, 0.72); ctx.fill();
}

function eye(ctx: Ctx, design: FaceDesign, look: CatBusLook, side: number): void {
  const r = design === 'c' ? 0.7 : 0.74;
  if (look !== 'awake') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.13;
    ctx.beginPath();
    ctx.moveTo(-r * 0.95, -0.18);
    ctx.quadraticCurveTo(0, look === 'welcome' ? 0.72 : -0.62, r * 0.95, -0.18 + (look === 'blink' ? 0.12 : 0));
    ctx.stroke();
    return;
  }
  // The lid's lower edge: from the nose side to the far side, drooping to the nose.
  const [near, far, bow] = design === 'a' ? [0.24, 0.12, 0.13] : design === 'b' ? [0.16, 0.24, 0.1] : side > 0 ? [0.44, 0.34, 0.2] : [0.22, 0.2, 0.08];
  const open = (): void => {
    // The part of the ball under the lid.
    ctx.beginPath();
    ctx.moveTo(-1.2, near - 0.05);
    ctx.quadraticCurveTo(0, (near + far) / 2 + bow * 2, 1.2, far + 0.05);
    ctx.lineTo(1.2, -1.2);
    ctx.lineTo(-1.2, -1.2);
    ctx.closePath();
  };
  // Lid: the whole ball, in fur.
  ctx.fillStyle = STRIPE;
  blob(ctx, 0, 0, r, r); ctx.fill();
  ctx.save();
  blob(ctx, 0, 0, r, r); ctx.clip();
  open(); ctx.clip();
  const looking = design === 'b' ? -0.12 : -0.06;
  if (design === 'b') {
    ctx.fillStyle = '#fff6dc'; ctx.fillRect(-1, -1, 2, 2);
    ctx.fillStyle = '#ff8a1c'; blob(ctx, looking, -0.06, 0.5, 0.52); ctx.fill();
    ctx.strokeStyle = '#d95d10'; ctx.lineWidth = 0.07; ctx.stroke();
  } else {
    ctx.fillStyle = '#ffa81f'; ctx.fillRect(-1, -1, 2, 2);
    ctx.fillStyle = '#ffd04a'; blob(ctx, looking, -0.42, 0.62, 0.4); ctx.fill();
  }
  ctx.fillStyle = INK;
  blob(ctx, looking, -0.1, design === 'c' ? 0.24 : 0.18, 0.5); ctx.fill();
  ctx.fillStyle = '#ffffff';
  blob(ctx, looking + 0.2 * side, 0.02, 0.1, 0.13); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.075;
  blob(ctx, 0, 0, r, r); ctx.stroke();
  ctx.save();
  blob(ctx, 0, 0, r, r); ctx.clip();
  ctx.lineWidth = design === 'b' ? 0.15 : 0.11;
  ctx.beginPath();
  ctx.moveTo(-1.2, near - 0.05);
  ctx.quadraticCurveTo(0, (near + far) / 2 + bow * 2, 1.2, far + 0.05);
  ctx.stroke();
  ctx.restore();
}

function grin(ctx: Ctx, design: FaceDesign, wider: boolean): void {
  const g = wider ? 1.06 : 1;
  const half = (design === 'c' ? 1.72 : 2.12) * g;
  const end = design === 'c' ? 1.72 : 1.98;
  const upper = arc([-half, end], [half, end], design === 'a' ? 1.46 : design === 'b' ? 1.44 : 1.38);
  const lower = arc([-half, end], [half, end], (design === 'a' ? 0.82 : design === 'b' ? 0.72 : 0.98) - (wider ? 0.14 : 0));
  const trace = (f: (t: number) => P, from: number, to: number, first: boolean): void => {
    for (let i = 0; i <= 24; i += 1) {
      const [x, y] = f(from + ((to - from) * i) / 24);
      if (i === 0 && first) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };
  const crescent = (): void => { ctx.beginPath(); trace(upper, 0, 1, true); trace(lower, 1, 0, false); ctx.closePath(); };
  crescent();
  ctx.fillStyle = MOUTH;
  ctx.fill();
  ctx.save();
  crescent();
  ctx.clip();
  if (design === 'b') {
    ctx.fillStyle = PINK;
    blob(ctx, 0, 0.62, 0.8, 0.34); ctx.fill();
  }
  // Teeth: the same width along the curve, each with round corners.
  const count = design === 'a' ? 11 : design === 'b' ? 10 : 9;
  const reach = design === 'b' ? 0.55 : 1;
  ctx.fillStyle = TOOTH;
  ctx.strokeStyle = design === 'b' ? MOUTH : INK;
  ctx.lineWidth = design === 'b' ? 0.05 : 0.04;
  for (let i = 0; i < count; i += 1) {
    const t0 = 0.03 + (0.94 * i) / count;
    const t1 = 0.03 + (0.94 * (i + 1)) / count;
    const a = upper(t0), b = upper(t1);
    const down = (t: number): P => { const u = upper(t), l = lower(t); return [u[0] + (l[0] - u[0]) * reach, u[1] + (l[1] - u[1]) * reach]; };
    const c = down(t1), d = down(t0);
    ctx.beginPath();
    const mid: P = [(d[0] + c[0]) / 2, (d[1] + c[1]) / 2 - (reach < 1 ? 0.03 : 0)];
    const k = 0.35;
    ctx.moveTo(a[0], a[1] + 0.05);
    ctx.lineTo(b[0], b[1] + 0.05);
    ctx.lineTo(b[0] + (c[0] - b[0]) * (1 - k), b[1] + (c[1] - b[1]) * (1 - k));
    ctx.quadraticCurveTo(c[0], c[1], mid[0], mid[1]);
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

/** Two bold ones each side. */
function whiskers(ctx: Ctx): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.055;
  for (const s of [-1, 1]) for (const [y0, y1] of [[1.62, 1.72], [1.32, 1.12]] as const) {
    ctx.beginPath();
    ctx.moveTo(s * 2.2, y0);
    ctx.quadraticCurveTo(s * 2.5, (y0 + y1) / 2 + 0.05, s * 2.72, y1);
    ctx.stroke();
  }
}
