import { Color, SRGBColorSpace, type Texture } from 'three';
import { PALETTE } from '../../core/palette';
import { Rng, clamp01, lerp, smoothstep } from '../../core/mathUtils';
import { paintedTexture } from '../../core/paintedTexture';

/**
 * **What the planets in space are painted with**: one picture each, wrapped
 * round a ball, as on a globe. Clear flat shapes with a clean edge, as
 * everything in the park is drawn, and no photograph.
 *
 * Painted when the ride is boarded (its textures are uploaded then) and let go
 * with it.
 */

const DEG = 180 / Math.PI;
type Paint = readonly [number, number, number];
const paint = (hex: number): Paint => {
  const c = new Color(hex);
  c.convertLinearToSRGB();
  return [c.r * 255, c.g * 255, c.b * 255];
};
/** `out` towards `to`, by `share`. */
const over = (out: number[], to: Paint, share: number): void => {
  for (let k = 0; k < 3; k += 1) out[k] = lerp(out[k]!, to[k]!, share);
};

/** Soft noise that joins up round the ball, 0 to 1: `u` once round it, `v` pole to pole. */
function noise(seed: number): (u: number, v: number, round: number, tall: number) => number {
  const rng = new Rng(seed);
  const table = Float32Array.from({ length: 256 * 256 }, () => rng.unit());
  const eased = (t: number): number => t * t * (3 - 2 * t);
  return (u, v, round, tall) => {
    let [sum, all, size] = [0, 0, 1];
    for (let octave = 0; octave < 4; octave += 1) {
      const wide = round << octave;
      const [x, y] = [u * wide, v * tall * (1 << octave) + octave * 37];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [s, t] = [eased(x - i), eased(y - j)];
      const [a, b] = [((i % wide) + wide) % wide, (((i + 1) % wide) + wide) % wide];
      const [low, high] = [(j & 255) * 256, ((j + 1) & 255) * 256];
      sum += size * lerp(lerp(table[low + a]!, table[low + b]!, s), lerp(table[high + a]!, table[high + b]!, s), t);
      all += size;
      size *= 0.5;
    }
    return sum / all;
  };
}

/**
 * Something smooth over the ball, worked out at only `wide` places round it and
 * evened out between them. The pictures are painted as she gets in, and at every
 * pixel the noise and the shores would keep her waiting.
 */
function smooth(wide: number, at: (u: number, v: number) => number): (u: number, v: number) => number {
  const tall = wide / 2;
  const table = new Float32Array(wide * (tall + 1));
  for (let j = 0; j <= tall; j += 1) for (let i = 0; i < wide; i += 1) table[j * wide + i] = at(i / wide, j / tall);
  return (u, v) => {
    const x = (u - Math.floor(u)) * wide;
    const y = Math.min(tall - 1e-4, Math.max(0, v * tall));
    const [i, j] = [Math.floor(x) % wide, Math.floor(y)];
    const [s, t, k] = [x - Math.floor(x), y - j, (i + 1) % wide];
    const [low, high] = [j * wide, (j + 1) * wide];
    return lerp(lerp(table[low + i]!, table[low + k]!, s), lerp(table[high + i]!, table[high + k]!, s), t);
  };
}

/** A picture `wide` by half that, pixel by pixel: `at` fills in red, green, blue (and how solid), 0 to 255. */
function globe(wide: number, painter: () => (u: number, v: number, out: number[]) => void): Texture {
  const texture = paintedTexture(() => {
    const at = painter();
    const canvas = document.createElement('canvas');
    canvas.width = wide;
    canvas.height = wide / 2;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(wide, wide / 2);
    const out = [0, 0, 0, 255];
    for (let y = 0; y < wide / 2; y += 1) {
      for (let x = 0; x < wide; x += 1) {
        out[3] = 255;
        at((x + 0.5) / wide, (y + 0.5) / (wide / 2), out);
        const k = (y * wide + x) * 4;
        image.data[k] = out[0]!;
        image.data[k + 1] = out[1]!;
        image.data[k + 2] = out[2]!;
        image.data[k + 3] = out[3]!;
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// ---------------------------------------------------------------- the Earth

/**
 * The lands of the Earth as ovals, degrees: how far east and north its middle
 * is, how far it reaches each way, and how far it is turned. Enough for a child
 * with a globe at home to say "that's Africa".
 */
type Land = readonly [east: number, north: number, wide: number, tall: number, turn?: number];
const LANDS: readonly Land[] = [
  // Africa, and Madagascar.
  [3, 16, 20, 14], [25, 16, 15, 17], [42, 7, 9, 6, 25], [24, -6, 14, 17], [23, -23, 10, 12], [47, -19, 3, 8, 15],
  // Europe.
  [-4, 40, 6, 5], [10, 48, 13, 6], [30, 53, 22, 10], [13, 42, 2.5, 7, -35], [22, 40, 5, 6], [16, 64, 6, 9, 25], [-2, 54, 3, 6], [-19, 65, 5, 3],
  // Asia.
  [60, 57, 28, 14], [98, 62, 34, 13], [140, 64, 28, 9], [168, 66, 14, 6], [92, 42, 34, 14], [46, 23, 9, 10, -25], [56, 33, 14, 8], [79, 20, 8, 13], [103, 20, 7, 10],
  [102, 5, 2.5, 7, 15], [113, 31, 10, 11], [128, 38, 3, 5], [159, 57, 4, 8], [138, 37, 3, 8, 30], [102, -1, 3, 9, 45], [114, 0, 6, 6], [121, -2, 4, 5], [122, 13, 3, 6],
  // Australia and its neighbours.
  [141, -5, 9, 4, -15], [134, -25, 19, 11], [146, -36, 6, 5], [172, -42, 3, 7, 30],
  // The Americas.
  [-152, 65, 13, 7], [-112, 60, 28, 11], [-76, 53, 15, 9], [-99, 43, 24, 11], [-82, 34, 5, 7], [-103, 25, 7, 10, -30], [-88, 15, 3, 10, -60], [-79, 21, 6, 1.6, -15],
  [-42, 73, 14, 11], [-63, -3, 16, 12], [-48, -10, 12, 11], [-63, -25, 9, 14], [-69, -43, 4.5, 11],
];
/** Where it is sand. */
const SANDS: readonly Land[] = [[8, 23, 26, 9], [27, 22, 10, 9], [46, 24, 9, 9, -25], [58, 32, 9, 6], [62, 42, 12, 5], [100, 42, 14, 5], [132, -25, 13, 7], [19, -23, 5, 6], [-110, 33, 7, 6], [-69, -28, 3, 11], [-68, -45, 3, 7]];

/** How far in from the shore of the nearest of `lands`, degrees; below 0 out at sea. */
function inland(lands: readonly Land[], east: number, north: number): number {
  let best = -90;
  for (const [x, y, wide, tall, turn = 0] of lands) {
    const up = north - y;
    if (Math.abs(up) > wide + tall + 12) continue;
    let along = east - x;
    along -= Math.round(along / 360) * 360;
    along *= Math.cos(((north + y) / 2) / DEG) / Math.max(0.25, Math.cos(y / DEG));
    if (Math.abs(along) > wide + tall + 12) continue;
    const [c, s] = [Math.cos(turn / DEG), Math.sin(turn / DEG)];
    const [a, b] = [(along * c + up * s) / wide, (up * c - along * s) / tall];
    best = Math.max(best, (1 - Math.hypot(a, b)) * Math.min(wide, tall));
  }
  return best;
}

export function paintEarth(): Texture {
  const rough = noise(0xea47);
  const [deep, sea, shallow] = [paint(0x2f86d6), paint(0x46a2e6), paint(0x86d8f0)];
  const [grass, wood, sand, snow] = [paint(PALETTE.grass), paint(PALETTE.leafDeep), paint(0xf0cf8c), paint(0xf7fbff)];
  return globe(1024, () => {
    const wobbles = smooth(512, (u, v) => (rough(u, v, 16, 9) - 0.5) * 11);
    const woods = smooth(256, (u, v) => rough(u + 0.31, v, 12, 7));
    const lands = smooth(256, (u, v) => inland(LANDS, (u - 0.5) * 360, 90 - v * 180));
    const sands = smooth(256, (u, v) => inland(SANDS, (u - 0.5) * 360, 90 - v * 180));
    return (u, v, out) => {
      const north = 90 - v * 180;
      const wobble = wobbles(u, v);
      const land = lands(u, v) + wobble;
      over(out, deep, 1);
      over(out, sea, smoothstep(-16, -15, land));
      over(out, shallow, smoothstep(-3.2, -2.6, land));
      const dry = smoothstep(-0.25, 0.25, land);
      if (dry > 0) {
        const patch = woods(u, v);
        over(out, grass, dry);
        over(out, wood, dry * smoothstep(0.52, 0.54, patch + (Math.abs(north) < 12 ? 0.1 : 0)));
        over(out, sand, dry * smoothstep(-0.4, 0.4, sands(u, v) + wobble * 0.7));
      }
      // Ice: more of it at the south, where it lies on land.
      const cold = Math.max(north - 74, -66 - north, dry * (north - 67)) + wobble * 0.8;
      over(out, snow, smoothstep(-0.4, 0.4, cold));
    };
  });
}

/** White banks with clear sky between, drawn out along the winds. */
export function paintClouds(): Texture {
  const drift = noise(0xc10d);
  return globe(512, () => {
    const drifts = smooth(256, (u, v) => drift(u, v, 7, 9));
    return (u, v, out) => {
      const north = 90 - v * 180;
      // The winds blow round in belts: cloudy at the middle and halfway up.
      const belt = 0.045 * Math.cos((north * 6) / DEG);
      const bent = u + 0.04 * Math.sin((north * 5) / DEG);
      const there = drifts(bent, v) + belt;
      out[0] = out[1] = out[2] = 255;
      out[3] = 235 * smoothstep(0.575, 0.6, there);
    };
  });
}

// ------------------------------------------------------------ the other ones

/** Bands of colour round a ball, with a storm or two: `[how far down, colour]`, each to the next one's start. */
export function paintBands(seed: number, bands: readonly (readonly [number, number])[], storms: readonly (readonly [u: number, v: number, size: number])[], eye: number, wave: number): Texture {
  const stir = noise(seed);
  const paints = bands.map(([from, colour]) => [from, paint(colour)] as const);
  const [ring, middle] = [paint(PALETTE.blossomWhite), paint(eye)];
  return globe(512, () => {
    const curls = smooth(256, (u, v) => stir(u, v, 8, 14));
    const frays = smooth(512, (u, v) => stir(u, v, 24, 12));
    return (u, v, out) => {
      // The edges between them curl.
      let down = v + (curls(u, v) - 0.5) * wave;
      for (const [x, y, size] of storms) {
        const [a, b] = [(u - x) * 2, (v - y) * 1.7];
        const far = Math.hypot(a, b) / size;
        if (far < 2.4) down += (v < y ? -1 : 1) * 0.03 * (1 - far / 2.4);
      }
      over(out, paints[0]![1], 1);
      for (const [from, colour] of paints) over(out, colour, smoothstep(from - 0.004, from + 0.004, down));
      for (const [x, y, size] of storms) {
        const far = Math.hypot((u - x) * 2, (v - y) * 1.7) / size + (frays(u, v) - 0.5) * 0.25;
        over(out, ring, 1 - smoothstep(0.94, 1, far));
        over(out, middle, 1 - smoothstep(0.7, 0.76, far));
        over(out, ring, (1 - smoothstep(0.34, 0.4, far)) * 0.55);
      }
    };
  });
}

/** A stony ball: plains of a second colour, and craters with a bright rim and a dark floor. */
export function paintCraters(seed: number, ground: number, plain: number, floor: number, rim: number, many: number): Texture {
  const rng = new Rng(seed);
  const rough = noise(seed + 1);
  const craters = Array.from({ length: many }, (_, i) => {
    const y = rng.range(-0.92, 0.92);
    const round = rng.range(0, Math.PI * 2);
    const flat = Math.sqrt(1 - y * y);
    return [Math.cos(round) * flat, y, Math.sin(round) * flat, lerp(0.34, 0.07, clamp01(i / many) ** 0.6)] as const;
  });
  const [a, b, c, d] = [paint(ground), paint(plain), paint(floor), paint(rim)];
  return globe(512, () => {
    const plains = smooth(256, (u, v) => rough(u, v, 5, 4));
    const frays = smooth(512, (u, v) => rough(u, v, 32, 16));
    return (u, v, out) => {
      over(out, a, 1);
      over(out, b, smoothstep(0.545, 0.56, plains(u, v)));
      const [round, polar] = [u * Math.PI * 2, v * Math.PI];
      const [x, y, z] = [Math.cos(round) * Math.sin(polar), Math.cos(polar), Math.sin(round) * Math.sin(polar)];
      for (let i = craters.length - 1; i >= 0; i -= 1) {
        const [cx, cy, cz, size] = craters[i]!;
        const near = x * cx + y * cy + z * cz;
        if (near < 0.9) continue;
        const far = Math.acos(Math.min(1, near)) / size + (frays(u, v) - 0.5) * 0.12;
        over(out, d, 1 - smoothstep(0.96, 1.02, far));
        over(out, c, 1 - smoothstep(0.76, 0.82, far));
        // The floor is lighter on one side: a dish, not a spot.
        over(out, b, (1 - smoothstep(0.76, 0.82, far)) * smoothstep(0.1, 0.3, (y - cy) / size) * 0.7);
      }
    };
  });
}

/** Where a ring starts and ends, as a share of the ball's radius. */
export const RING = { from: 1.35, to: 2.35 } as const;

/**
 * A ring seen from above, with gaps, and the shadow its ball throws across it:
 * along `-X`, away from the sun.
 */
export function paintRing(colours: readonly [number, number, number]): Texture {
  const [a, b, c] = colours.map(paint) as [Paint, Paint, Paint];
  const SIZE = 512;
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(SIZE, SIZE);
    const out = [0, 0, 0, 0];
    for (let j = 0; j < SIZE; j += 1) {
      for (let i = 0; i < SIZE; i += 1) {
        const [x, y] = [(((i + 0.5) / SIZE) * 2 - 1) * RING.to, (((j + 0.5) / SIZE) * 2 - 1) * RING.to];
        const at = (Math.hypot(x, y) - RING.from) / (RING.to - RING.from);
        const within = (from: number, to: number): number => smoothstep(from - 0.008, from + 0.008, at) * (1 - smoothstep(to - 0.008, to + 0.008, at));
        over(out, at < 0.27 ? c : at < 0.66 ? a : b, 1);
        over(out, b, within(0.4, 0.46));
        over(out, a, within(0.84, 0.88));
        const there = Math.max(within(0.02, 0.22) * 0.75, within(0.27, 0.64), within(0.71, 0.97) * 0.92);
        // The ball's shadow.
        const dark = x < 0 ? 1 - smoothstep(0.95, 1.0, Math.abs(y)) : 0;
        for (let k = 0; k < 3; k += 1) out[k] = out[k]! * (1 - 0.62 * dark);
        out[3] = there * 255;
        image.data.set(out, (j * SIZE + i) * 4);
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
