import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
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
  /** Of a picture that goes along, a part that stays. */
  readonly still?: boolean;
}

export interface Drawing {
  readonly points: readonly PicturePoint[];
  /** Its wheels' radius, or 0 for a picture that stays where it is. */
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

/** Keeb-Kerb, one body wide (`keebKerb/look.ts`): his checks as sparse dots, round a clear face. */
function keeb(): Drawing {
  const pen = new Pen();
  const { shape, hero } = KEEB_KERB_LOOK;
  const yellow = 0xffc52e;
  const pink = 0xff4f9e;
  const tall = shape.bodyHeight / 2;
  const faceY = -tall + hero.faceY * tall * 2;
  /** The check a place on the front of the ball is in: four across, four down. */
  const check = (x: number, y: number): number => {
    const up = Math.asin(Math.max(-1, Math.min(1, y / tall)));
    const round = Math.asin(Math.max(-1, Math.min(1, (x * 2) / Math.max(0.01, Math.cos(up)))));
    const column = Math.min(3, Math.floor((round / Math.PI + 0.5) * 4));
    const row = Math.min(3, Math.floor((up / Math.PI + 0.5) * 4));
    return (column + row) % 2 === 0 ? yellow : pink;
  };
  pen.line(arc(0, 0, 0.5, tall), check, 0.032);
  const step = 0.062;
  for (let j = -8; j <= 8; j += 1) {
    for (let i = -8; i <= 8; i += 1) {
      const x = (i + 0.5) * step;
      const y = j * step;
      if (Math.hypot(x / 0.46, y / (tall - 0.04)) > 1) continue;
      if (Math.hypot(x / (hero.faceWidth / 2 + 0.035), (y - faceY) / (hero.faceHeight / 2 + 0.035)) < 1) continue;
      pen.dot(x, y, check(x, y), { dot: 1.05 });
    }
  }
  pen.line(arc(0, faceY, hero.faceWidth / 2, hero.faceHeight / 2), 0xffe9c0, 0.036, { dot: 0.8 });
  for (const side of [-1, 1]) {
    const eye = side * hero.eyeApart;
    pen.line(arc(eye, faceY + 0.05, hero.eyeWidth / 2, hero.eyeHeight / 2), 0x9fd0ff, 0.034, { dot: 0.9 });
    pen.dot(eye + 0.028, faceY + 0.085, WHITE, { dot: 1.7 });
    for (const [x, y] of [[0, 0], [0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]] as const) pen.dot(side * 0.275 + x, faceY - 0.075 + y, 0xff4b6e, { dot: 0.8 });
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
  pen.line(arc(0, faceY - 0.055, 0.085, 0.085, Math.PI * 1.08, Math.PI * 1.92), 0xff5a78, 0.03);
  return pen.done();
}

const DRAWINGS: Readonly<Record<PictureKind, () => Drawing>> = { keeb, ripika: keeb, train: keeb };

export function drawPicture(kind: PictureKind): Drawing {
  return DRAWINGS[kind]();
}
