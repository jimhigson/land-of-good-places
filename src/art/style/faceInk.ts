import { DataTexture, LinearFilter, RGFormat, UnsignedByteType } from 'three';
import { ART } from './artPalette';

/**
 * **A painted feature's edges, found by running its own painter again** with a
 * pen that keeps only edges: solid shapes give their rim, strokes their middle.
 * So nobody writes an eye's shape down twice. What has no edge is left out:
 * a soft blush, a catchlight, and anything drawn inside a shape already there.
 */
const SIZE = 128;
/** Field texels from an edge at which the field runs out. */
export const FIELD_REACH = 12;
const FORWARD = ['beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'ellipse', 'arc', 'closePath', 'rect', 'save', 'restore', 'translate', 'scale', 'rotate', 'transform'] as const;
const shine = `#${ART.shine.toString(16).padStart(6, '0')}`;

export type Painter = (ctx: CanvasRenderingContext2D) => void;
export interface EdgePen { readonly edgesOnly?: boolean }

function pad(size: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

/** Is this fill a shape with an edge? */
const solid = (style: unknown): boolean => typeof style === 'string' && style.length === 7 && style !== shine;

/** `ctx` as the painter sees it, with its fills and strokes answered by `on`. */
export function pen(ctx: CanvasRenderingContext2D, also: readonly CanvasRenderingContext2D[], on: { fill?: (solidShape: boolean) => void; stroke?: () => void; extra?: Record<string, unknown> }): CanvasRenderingContext2D {
  let clipped = 0;
  const stack: number[] = [];
  let fill: unknown = '#000000';
  return new Proxy(ctx, {
    get(_, name: string) {
      if (on.extra && name in on.extra) return on.extra[name];
      if (name === 'fill') return () => (on.fill ? on.fill(solid(fill) && clipped === 0) : ctx.fill());
      if (name === 'stroke') return () => (on.stroke ? on.stroke() : ctx.stroke());
      const own = (ctx as unknown as Record<string, unknown>)[name];
      if (typeof own !== 'function') return own;
      return (...args: unknown[]) => {
        if (name === 'save') stack.push(clipped);
        if (name === 'restore') clipped = stack.pop() ?? 0;
        if (name === 'clip') clipped += 1;
        if ((FORWARD as readonly string[]).includes(name)) for (const other of also) (other as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!(...args);
        return (own as (...a: unknown[]) => unknown).apply(ctx, args);
      };
    },
    set(_, name: string, value: unknown) {
      if (name === 'fillStyle') fill = value;
      (ctx as unknown as Record<string, unknown>)[name] = value;
      return true;
    },
  });
}

/** Squared distance to the nearest zero of `f`, along one row (Felzenszwalb). */
function sweep(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q += 1) {
    let s = 0;
    do { const r = v[k]!; s = (f[q]! + q * q - (f[r]! + r * r)) / (2 * q - 2 * r); } while (s <= z[k]! && (k -= 1) > -1);
    k += 1; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) { while (z[k + 1]! < q) k += 1; const r = v[k]!; d[q] = (q - r) * (q - r) + f[r]!; }
}
function distances(inside: (i: number) => boolean, n: number): Float64Array {
  const grid = new Float64Array(n * n);
  for (let i = 0; i < n * n; i += 1) grid[i] = inside(i) ? 0 : 1e10;
  const [f, d, v, z] = [new Float64Array(n), new Float64Array(n), new Int32Array(n), new Float64Array(n + 1)];
  for (let x = 0; x < n; x += 1) { for (let y = 0; y < n; y += 1) f[y] = grid[y * n + x]!; sweep(f, n, d, v, z); for (let y = 0; y < n; y += 1) grid[y * n + x] = d[y]!; }
  for (let y = 0; y < n; y += 1) { f.set(grid.subarray(y * n, y * n + n)); sweep(f, n, d, v, z); grid.set(d, y * n); }
  return grid.map(Math.sqrt);
}

/** Red: how far the nearest edge is. Green: inside a feature or not. Two bytes a texel. */
export function edgeField(size: number, paint: Painter): DataTexture {
  const fine = SIZE * 2;
  const shapes = pad(fine);
  const strokes = pad(fine);
  for (const ctx of [shapes, strokes]) ctx.scale(fine / size, fine / size);
  shapes.fillStyle = '#ffffff';
  const recorder = pen(pad(1), [shapes, strokes], {
    fill: (shape) => { if (shape) shapes.fill(); },
    stroke: () => { strokes.lineWidth = size / fine; strokes.stroke(); },
    extra: { edgesOnly: true, fillRect: () => undefined, clearRect: () => undefined, drawImage: () => undefined },
  });
  paint(recorder);
  const [a, b] = [shapes, strokes].map((ctx) => ctx.getImageData(0, 0, fine, fine).data);
  const inside = distances((i) => a![i * 4 + 3]! > 127, fine);
  const outside = distances((i) => a![i * 4 + 3]! <= 127, fine);
  const line = distances((i) => b![i * 4 + 3]! > 60, fine);
  const data = new Uint8Array(SIZE * SIZE * 2);
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
    let sum = 0; let cover = 0;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const at = (2 * y + j) * fine + 2 * x + i;
      sum += Math.min(Math.abs(inside[at]! - outside[at]!) - 0.5, line[at]!) / 2;
      cover += inside[at]! === 0 ? 1 : 0;
    }
    // Row 0 of a canvas texture is its top, and three turns the upload over.
    const at = ((SIZE - 1 - y) * SIZE + x) * 2;
    data[at] = Math.round((Math.min(Math.max(sum / 4, 0), FIELD_REACH) / FIELD_REACH) * 255);
    data[at + 1] = Math.round((cover / 4) * 255);
  }
  const texture = new DataTexture(data, SIZE, SIZE, RGFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** TRIAL: how a painted face takes its lines. */
export const faceInk: { mode: 'none' | 'painted' | 'field' } = { mode: 'none' };
/** The painter's own context with the trial's lines put in, or with strokes left to the shader. */
export function inkedPen(ctx: CanvasRenderingContext2D, size: number): CanvasRenderingContext2D {
  if (faceInk.mode === 'field') return pen(ctx, [], { stroke: () => undefined });
  if (faceInk.mode === 'painted') {
    return pen(ctx, [], { fill: (shape) => {
      ctx.fill();
      if (!shape) return;
      ctx.save(); ctx.strokeStyle = `#${ART.ink.toString(16).padStart(6, '0')}`; ctx.lineWidth = size * 0.026; ctx.stroke(); ctx.restore();
    } });
  }
  return ctx;
}
