/** A place on a picture, in degrees about its middle: x to the right, y towards the Pole Star. */
export type Spot = readonly [number, number];

/** `k` of the way from one place to another; past them outside 0 to 1. */
export const between = (a: Spot, b: Spot, k: number): Spot => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** Places measured from `from`: `u` degrees towards `to`, and `v` square to that, on the side `side` is. */
export function along(from: Spot, to: Spot, side: Spot): (u: number, v: number) => Spot {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const x = (to[0] - from[0]) / length;
  const y = (to[1] - from[1]) / length;
  const hand = -(side[0] - from[0]) * y + (side[1] - from[1]) * x < 0 ? -1 : 1;
  return (u, v) => [from[0] + u * x - v * hand * y, from[1] + u * y + v * hand * x];
}

const LINE = '#fff7e6';
const INK = '#2a2440';

/**
 * **A cut-out drawing**: flat, rounded shapes with one pale line round the
 * whole of them, drawn in degrees of sky. Every shape is put down first and the
 * lot drawn by {@link paint}, line first, so nothing has a line across it.
 */
export class Sketch {
  private readonly marks: ((ctx: CanvasRenderingContext2D, grow: number, colour: string | null) => void)[] = [];
  private readonly details: ((ctx: CanvasRenderingContext2D) => void)[] = [];

  /** Places on the outside of every shape, each with how far it reaches past there. */
  private readonly edges: { readonly at: Spot; readonly past: number }[] = [];

  /** How far the drawing reaches from `middle`, and to which place. */
  farthest(middle: Spot): { readonly at: Spot; readonly reach: number } {
    let at = middle;
    let reach = 0;
    for (const edge of this.edges) {
      const away = Math.hypot(edge.at[0] - middle[0], edge.at[1] - middle[1]) + edge.past;
      if (away > reach) [at, reach] = [edge.at, away];
    }
    return { at, reach };
  }

  /** An arm, a leg, a tail: a round-ended stroke `width` wide. */
  limb(through: readonly Spot[], width: number, colour: string): void {
    this.edges.push(...through.map((at) => ({ at, past: width / 2 })));
    this.marks.push((ctx, grow, line) => {
      ctx.strokeStyle = line ?? colour;
      ctx.lineWidth = width + grow * 2;
      ctx.beginPath();
      through.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    });
  }

  /** An egg, `long` to its end towards `towards` and `wide` to its side. */
  blob(at: Spot, long: number, wide: number, towards: Spot, colour: string): void {
    const lean = Math.atan2(towards[1] - at[1], towards[0] - at[0]);
    for (let i = 0; i < 12; i += 1) {
      const [x, y] = [long * Math.cos((i * Math.PI) / 6), wide * Math.sin((i * Math.PI) / 6)];
      this.edges.push({ at: [at[0] + x * Math.cos(lean) - y * Math.sin(lean), at[1] + x * Math.sin(lean) + y * Math.cos(lean)], past: 0 });
    }
    this.marks.push((ctx, grow, line) => {
      ctx.fillStyle = line ?? colour;
      ctx.beginPath();
      ctx.ellipse(at[0], at[1], long + grow, wide + grow, lean, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  /** A filled shape through these places, its corners rounded by `round`. */
  shape(through: readonly Spot[], colour: string, round = 0.8): void {
    this.edges.push(...through.map((at) => ({ at, past: round / 2 })));
    this.marks.push((ctx, grow, line) => {
      ctx.fillStyle = line ?? colour;
      ctx.strokeStyle = line ?? colour;
      ctx.lineWidth = round + grow * 2;
      ctx.beginPath();
      through.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
  }

  eye(at: Spot, size: number): void {
    this.details.push((ctx) => {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(at[0], at[1], size, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  /** A smile, its middle at `at`, reaching `to`, and `deep` of that down; away from the eyes is away from `at`'s head. */
  smile(at: Spot, to: Spot, deep: number, away: Spot = [0, -1]): void {
    this.details.push((ctx) => {
      const x = to[0] - at[0];
      const y = to[1] - at[1];
      const reach = Math.hypot(x, y) * 2 * deep;
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.hypot(x, y) * 0.25;
      ctx.beginPath();
      ctx.moveTo(at[0] - x, at[1] - y);
      ctx.quadraticCurveTo(at[0] + away[0] * reach * 1.6, at[1] + away[1] * reach * 1.6, to[0], to[1]);
      ctx.stroke();
    });
  }

  /** A child's smiling face, its chin towards `chin`, with a cap of hair. */
  head(at: Spot, size: number, chin: Spot, skin: string, hair: string): void {
    const length = Math.hypot(chin[0] - at[0], chin[1] - at[1]) || 1;
    const down: Spot = [(chin[0] - at[0]) / length, (chin[1] - at[1]) / length];
    const p = (u: number, v: number): Spot => [at[0] + size * (v * down[0] - u * down[1]), at[1] + size * (v * down[1] + u * down[0])];
    this.blob(p(0, -0.2), size * 1.08, size * 1.02, p(1, -0.2), hair);
    this.blob(p(0, 0.14), size * 0.86, size * 0.84, p(1, 0.14), skin);
    this.eye(p(-0.34, 0.08), size * 0.11);
    this.eye(p(0.34, 0.08), size * 0.11);
    this.smile(p(0, 0.42), p(0.28, 0.42), 0.45, down);
  }

  /** The whole drawing, `half` degrees from its middle to its edge, on a canvas of its own. */
  paint(half: number, pixels: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = pixels;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    const scale = pixels / 2 / half;
    ctx.setTransform(scale, 0, 0, -scale, pixels / 2, pixels / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const line = half * 0.014;
    for (const mark of this.marks) mark(ctx, line, LINE);
    for (const mark of this.marks) mark(ctx, 0, null);
    for (const detail of this.details) detail(ctx);
    return canvas;
  }
}
