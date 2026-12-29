import { KEEB_KERB_LOOK, quarterAt } from '../../minigames/keebKerb/look';
import { CAR_GAP, CARRIAGE_LENGTH } from '../train/trainModel';
import { CAR_FLOOR_Y, LOCO_BODY_TOP_Y } from '../train/trainDimensions';
import type { PictureKind } from './programme';

/**
 * **The pictures the fireworks draw in the sky**, as dots of light: lines
 * sampled evenly along, in the thing's own colours. Each is drawn here by hand,
 * right and up as a child sees it, and handed over 1 from its middle to its
 * furthest edge.
 *
 * Light is added to the night, so nothing here can be dark: what is dark on the
 * thing itself (an eye, an ear's tip) is drawn round, or in a glowing brown.
 */

export interface PicturePoint {
  readonly x: number;
  readonly y: number;
  readonly colour: number;
  /** How big a dot, 1 unless said. */
  readonly dot?: number;
  /** On a turning wheel: its place off the wheel's middle, which is then `x`, `y`. */
  readonly spoke?: readonly [number, number];
}

export interface Drawing {
  readonly points: readonly PicturePoint[];
  /** Its wheels' radius, or 0 for a picture with none. */
  readonly wheel: number;
  /** Where its smoke comes from. */
  readonly funnel?: readonly [number, number];
}

type At = readonly [number, number];
type Line = readonly At[];

const TAU = Math.PI * 2;

/** An arc of an oval, from `a` to `b` radians round from its right, as a line. */
function arc(cx: number, cy: number, rx: number, ry: number, a = 0, b = TAU, lean = 0): Line {
  const line: At[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i += 1) {
    const t = a + ((b - a) * i) / steps;
    const x = Math.cos(t) * rx;
    const y = Math.sin(t) * ry;
    line.push([cx + x * Math.cos(lean) - y * Math.sin(lean), cy + x * Math.sin(lean) + y * Math.cos(lean)]);
  }
  return line;
}

/** A smooth line through `points`. */
function smooth(points: Line): Line {
  const line: At[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    for (let k = 0; k < 10; k += 1) {
      const t = k / 10;
      const at = (n: 0 | 1): number =>
        0.5 * (2 * p1[n] + (p2[n] - p0[n]) * t + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t * t * t);
      line.push([at(0), at(1)]);
    }
  }
  line.push(points[points.length - 1]!);
  return line;
}

const flip = (line: Line): Line => line.map(([x, y]) => [-x, y]);

class Pen {
  readonly points: PicturePoint[] = [];

  /** Dots `gap` apart all along `line`, its two ends among them. */
  line(line: Line, colour: number | ((x: number, y: number) => number), gap: number, given: Partial<PicturePoint> = {}): void {
    const lengths = line.slice(1).map((at, i) => Math.hypot(at[0] - line[i]![0], at[1] - line[i]![1]));
    const total = lengths.reduce((sum, one) => sum + one, 0);
    const closed = Math.hypot(line[0]![0] - line[line.length - 1]![0], line[0]![1] - line[line.length - 1]![1]) < 1e-6;
    const count = Math.max(1, Math.round(total / gap));
    let leg = 0;
    let before = 0;
    for (let i = 0; i < count + (closed ? 0 : 1); i += 1) {
      const along = (total * i) / count;
      while (leg < lengths.length - 1 && before + lengths[leg]! < along) before += lengths[leg++]!;
      const f = Math.min(1, (along - before) / Math.max(1e-9, lengths[leg]!));
      const from = line[leg]!;
      const to = line[leg + 1]!;
      const x = from[0] + (to[0] - from[0]) * f;
      const y = from[1] + (to[1] - from[1]) * f;
      this.dot(x, y, typeof colour === 'number' ? colour : colour(x, y), given);
    }
  }

  dot(x: number, y: number, colour: number, given: Partial<PicturePoint> = {}): void {
    this.points.push({ x, y, colour, ...given });
  }

  /** The drawing, its middle in the middle and 1 to its furthest edge up, down or across. */
  done(wheel = 0, funnel?: At): Drawing {
    const xs = this.points.map((p) => p.x);
    const ys = this.points.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const k = 1 / Math.max(Math.max(...xs) - cx, Math.max(...ys) - cy);
    return {
      points: this.points.map((p) => ({ ...p, x: (p.x - cx) * k, y: (p.y - cy) * k, ...(p.spoke ? { spoke: [p.spoke[0] * k, p.spoke[1] * k] as const } : {}) })),
      wheel: wheel * k,
      ...(funnel ? { funnel: [(funnel[0] - cx) * k, (funnel[1] - cy) * k] as const } : {}),
    };
  }
}

const WHITE = 0xffffff;

/** A thing's own colour as light: as bright, with most of its white taken out, which light adds back. */
function asLight(colour: number): number {
  const parts = [colour >> 16, (colour >> 8) & 255, colour & 255];
  const white = Math.min(...parts) * 0.75;
  const most = Math.max(...parts);
  return parts.reduce((all, part) => all * 256 + Math.round(((part - white) * most) / (most - white)), 0);
}

/** How big the dots are that fill his quarters. */
export const KEEB_FILL = 1.2;

/** Keeb-Kerb, one body wide (`keebKerb/look.ts`): his four quarters as sparse dots, round a clear face. */
function keeb(): Drawing {
  const pen = new Pen();
  const { shape, hero } = KEEB_KERB_LOOK;
  const glow = KEEB_KERB_LOOK.quarters.map(asLight);
  const tall = shape.bodyHeight / 2;
  // His face a little smaller and higher than it is on him, so his lower quarters are as plain as his upper two.
  const small = 0.82;
  const faceY = -tall + hero.faceY * tall * 2 + 0.05;
  const faceWide = (hero.faceWidth / 2) * small;
  const faceHigh = (hero.faceHeight / 2) * small;
  /** The colour of the quarter a place on the front of him is in. */
  const quarter = (x: number, y: number): number => glow[quarterAt(x, y)]!;
  pen.line(arc(0, 0, 0.5, tall), quarter, 0.032);
  const step = 0.062;
  for (let j = -9; j <= 8; j += 1) {
    for (let i = -9; i <= 8; i += 1) {
      const x = (i + 0.5) * step;
      const y = (j + 0.5) * step;
      if (Math.hypot(x / 0.46, y / (tall - 0.04)) > 1) continue;
      if (Math.hypot(x / (faceWide + 0.035), (y - faceY) / (faceHigh + 0.035)) < 1) continue;
      pen.dot(x, y, quarter(x, y), { dot: KEEB_FILL });
    }
  }
  pen.line(arc(0, faceY, faceWide, faceHigh), 0xffe9c0, 0.036, { dot: 0.8 });
  for (const side of [-1, 1]) {
    const eye = side * hero.eyeApart * small;
    pen.line(arc(eye, faceY + 0.04, hero.eyeWidth * 0.45, hero.eyeHeight * 0.45), 0x9fd0ff, 0.034, { dot: 0.9 });
    pen.dot(eye + 0.028, faceY + 0.07, WHITE, { dot: 1.7 });
    for (const [x, y] of [[0, 0], [0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]] as const) pen.dot(side * 0.21 + x, faceY - 0.075 + y, 0xff4b6e, { dot: 0.8 });
    // An ear, hanging from the top of his head down past his middle, and its lemon inside.
    const ear = smooth([[0.33, 0.37], [0.5, 0.43], [0.66, 0.3], [0.76, 0.05], [0.76, -0.2], [0.66, -0.3], [0.56, -0.2], [0.53, 0]]);
    const inside = smooth([[0.55, 0.3], [0.64, 0.12], [0.66, -0.12]]);
    pen.line(side > 0 ? ear : flip(ear), 0xff2e8c, 0.034);
    pen.line(side > 0 ? inside : flip(inside), 0xffe36a, 0.05, { dot: 0.75 });
    // A leaf of the sprout, and a boot with its cuff.
    const leaf = smooth([[0, 0.66], [0.07, 0.79], [0.2, 0.84], [0.29, 0.78], [0.22, 0.68], [0.1, 0.64], [0, 0.66]]);
    pen.line(side > 0 ? leaf : flip(leaf), 0x5fe04a, 0.036);
    pen.line(arc(side * 0.21, -0.6, 0.15, 0.1, Math.PI * 0.82, Math.PI * 2.18), 0x22dcb4, 0.036);
    pen.line([[side * 0.21 - 0.11, -0.525], [side * 0.21 + 0.11, -0.525]], 0xffe9c0, 0.036, { dot: 0.8 });
  }
  pen.line([[0, tall + 0.02], [0, 0.65]], 0x35c235, 0.036);
  pen.line(arc(0, faceY - 0.05, 0.075, 0.075, Math.PI * 1.08, Math.PI * 1.92), 0xff5a78, 0.03);
  return pen.done();
}

/** RiPika's head, straight on, half as wide as it is 1 (`art/models/ripika.ts`): the ears with their dark tips, big eyes, red cheeks. */
function ripika(): Drawing {
  const pen = new Pen();
  const yellow = 0xffcf1f;
  const tip = 0xc8571c;
  const headY = 0.85;
  const gap = 0.066;
  // Round, but for where the ears stand on it.
  pen.line(arc(0, 0, 1, headY, Math.PI * 0.74, Math.PI * 2.26), yellow, gap);
  pen.line(arc(0, 0, 1, headY, Math.PI * 0.43, Math.PI * 0.57), yellow, gap);
  for (const side of [-1, 1]) {
    const across = (line: Line): Line => (side > 0 ? line : flip(line));
    pen.line(across(smooth([[0.69, 0.62], [0.86, 0.76], [0.76, 1.06], [0.62, 1.3]])), yellow, gap);
    pen.line(across(smooth([[0.21, 0.83], [0.2, 1.08], [0.2, 1.3]])), yellow, gap);
    // The tip, all of it: dark on her, so the one part of her filled in.
    pen.line(across(smooth([[0.62, 1.34], [0.5, 1.6], [0.34, 1.78], [0.22, 1.74], [0.19, 1.55], [0.2, 1.34]])), tip, gap, { dot: 1.1 });
    for (const [k, [x0, x1]] of ([[0.27, 0.57], [0.27, 0.53], [0.27, 0.48], [0.27, 0.42], [0.28, 0.34]] as const).entries()) {
      pen.line(across([[x0 + (k % 2) * 0.035, 1.35 + k * 0.078], [x1, 1.35 + k * 0.078]]), tip, 0.075, { dot: 0.95 });
    }
    const eye = side * 0.38;
    pen.line(arc(eye, -0.12, 0.2, 0.255), 0x9fd0ff, gap * 0.9);
    pen.dot(eye - 0.06, 0, WHITE, { dot: 2.4 });
    pen.dot(eye + 0.07, -0.23, WHITE, { dot: KEEB_FILL });
    // A cheek: a red disc.
    for (const [r, many] of [[0.145, 11], [0.075, 5]] as const) {
      for (let i = 0; i < many; i += 1) pen.dot(side * 0.62 + Math.cos((i / many) * TAU) * r, -0.43 + Math.sin((i / many) * TAU) * r, 0xff2f2a);
    }
    pen.line(across(smooth([[0, -0.47], [0.05, -0.54], [0.12, -0.54], [0.16, -0.47]])), 0xffb0a0, 0.052, { dot: 0.9 });
  }
  pen.line([[-0.05, -0.33], [0.05, -0.33], [0, -0.39], [-0.05, -0.33]], tip, 0.05, { dot: 0.9 });
  // Her cowlick.
  pen.line(smooth([[-0.1, 0.85], [-0.08, 1], [0.04, 1.1], [0.09, 0.98], [0.08, 0.85]]), 0xff9d1f, gap);
  return pen.done();
}

/** How much taller the train is drawn than it is, so it is chunky enough to read across the sky. */
const TALLER = 1.3;

/**
 * Puffing Percy from the side, going right, with a carriage: the engine's own
 * places along and up it, metres (`train/trainModel.ts`), a little squat.
 */
function train(): Drawing {
  const pen = new Pen();
  const red = 0xff3b30;
  const gold = 0xffc02e;
  const cream = 0xffe6bd;
  const steel = 0x86a8ff;
  const gap = 0.125;
  const up = (y: number): number => (y - 0.4) * TALLER;
  const box = (x0: number, y0: number, x1: number, y1: number): Line => [[x0, up(y0)], [x1, up(y0)], [x1, up(y1)], [x0, up(y1)], [x0, up(y0)]];
  const wheelR = 0.36;
  const wheel = (x: number, hub: number): void => {
    const y = up(CAR_FLOOR_Y) - 0.28;
    for (let i = 0; i < 16; i += 1) pen.dot(x, y, steel, { spoke: [Math.cos((i / 16) * TAU) * wheelR, Math.sin((i / 16) * TAU) * wheelR], dot: 0.9 });
    // Four spokes, which is what is seen to turn.
    for (let i = 0; i < 4; i += 1) for (const r of [0.13, 0.24]) pen.dot(x, y, hub, { spoke: [Math.cos((i / 4) * TAU) * r, Math.sin((i / 4) * TAU) * r], dot: 0.8 });
    pen.dot(x, y, hub);
  };

  // The engine: its boiler with a round nose, two bands, the dome and whistle, the cab under its roof.
  const top = CAR_FLOOR_Y + 1.1;
  const noseY = (up(CAR_FLOOR_Y) + up(top)) / 2;
  const noseR = up(top) - noseY;
  pen.line([[-0.42, up(top)], [1.55, up(top)]], red, gap);
  pen.line([[-0.42, up(CAR_FLOOR_Y)], [1.55, up(CAR_FLOOR_Y)]], red, gap);
  pen.line(arc(1.55, noseY, 0.62, noseR, -Math.PI / 2, Math.PI / 2), red, gap);
  for (const x of [0, 0.92]) pen.line([[x, up(CAR_FLOOR_Y) + 0.14], [x, up(top) - 0.14]], gold, gap);
  pen.line(arc(0.38, up(top), 0.26, 0.3, 0, Math.PI), gold, gap);
  pen.line(box(-1.68, CAR_FLOOR_Y, -0.5, CAR_FLOOR_Y + 1.2), cream, gap);
  pen.line(box(-1.4, CAR_FLOOR_Y + 0.62, -0.78, CAR_FLOOR_Y + 1.02), 0xffd76a, gap, { dot: 0.9 });
  pen.line([[-1.9, up(CAR_FLOOR_Y + 1.32)], [-0.28, up(CAR_FLOOR_Y + 1.32)]], red, gap, { dot: 1.25 });
  pen.dot(-1.09, up(CAR_FLOOR_Y + 1.46), gold, { dot: 1.6 });
  // The funnel, wider at its rim.
  const tip = LOCO_BODY_TOP_Y + 0.12;
  pen.line([[1.12, up(top) + 0.1], [1.06, up(tip)]], steel, gap);
  pen.line([[1.4, up(top) + 0.1], [1.46, up(tip)]], steel, gap);
  pen.line([[0.94, up(tip) + 0.08], [1.58, up(tip) + 0.08]], gold, gap, { dot: 1.25 });
  // Its face, on the nose: an eye and a smile. And its lamp and buffer.
  pen.line(arc(1.68, noseY + 0.16, 0.15, 0.2), WHITE, 0.1, { dot: 0.75 });
  pen.dot(1.73, noseY + 0.18, 0x9fd0ff, { dot: 1.3 });
  pen.line(arc(1.7, noseY - 0.12, 0.24, 0.24, Math.PI * 1.15, Math.PI * 1.85), 0xffa0a0, 0.1, { dot: 0.75 });
  pen.line([[2, up(CAR_FLOOR_Y) - 0.08], [2.3, up(CAR_FLOOR_Y) - 0.08]], gold, gap, { dot: 1.25 });
  for (const x of [-1.15, 0, 1.15]) wheel(x, gold);

  // An open carriage with a child at each end, coupled on behind.
  const mint = 0x35e8a8;
  const right = -1.68 - CAR_GAP;
  const left = right - CARRIAGE_LENGTH * 0.9;
  pen.line([[right, up(CAR_FLOOR_Y) - 0.02], [-1.68, up(CAR_FLOOR_Y) - 0.02]], steel, gap);
  pen.line(box(left, CAR_FLOOR_Y, right, CAR_FLOOR_Y + 0.58), mint, gap);
  for (const side of [-1, 1]) {
    const child = (left + right) / 2 + side * 0.55;
    const y = up(CAR_FLOOR_Y + 0.58) + 0.36;
    pen.line(arc(child, y, 0.3, 0.3, -Math.PI * 0.32, Math.PI * 1.32), side < 0 ? 0xff8ad0 : 0xb48cff, 0.115, { dot: 0.85 });
    for (const eye of [0, 0.16]) pen.dot(child + eye, y + 0.02, WHITE, { dot: 0.8 });
    wheel((left + right) / 2 + side * 0.68, mint);
  }
  // The rail it runs on.
  const rail = up(CAR_FLOOR_Y) - 0.28 - wheelR - 0.12;
  pen.line([[left - 0.5, rail], [2.8, rail]], 0xb9a2ff, 0.3, { dot: 0.7 });
  return pen.done(wheelR, [1.26, up(tip) + 0.2]);
}

const DRAWINGS: Readonly<Record<PictureKind, () => Drawing>> = { keeb, ripika, train };

export function drawPicture(kind: PictureKind): Drawing {
  return DRAWINGS[kind]();
}
