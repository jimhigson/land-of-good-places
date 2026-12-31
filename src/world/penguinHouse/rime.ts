import { Color, DataTexture, LinearFilter, RGFormat, UnsignedByteType } from 'three';
import type { PoolCoat } from '../parkWater/LivePool';
import { Rng } from '../../core/mathUtils';
import { BUCKET, CHAIRS, FENCE_MIDDLE_Z, FENCE_RADIUS, inWater, ISLANDS, PENGUIN_ARRIVAL, PENGUIN_ROOM_RADIUS, poolDepth, SHEET, STALL, toPicture, type Spot } from './layout';

/**
 * **The frost on the mirror** (Jim, 31 December 2026: *"some variable frosting on
 * the surface so it isn't a totally consistent mirror"*): soft patches of it, more
 * at the rim and by the walls, swept clear where people walk, feathered at their
 * edges, and a few scratches. Drawn once, as the hall is furnished, and fixed to its floor.
 */
/** How much of the sheet stays a clear mirror, and how much of it is no more than lightly frosted. */
export const RIME = { clear: 0.6, light: 0.84 } as const;
/** Where the picture's red says light frost begins, and thick. */
export const RIME_FROM = { light: 0.5, thick: 0.75 } as const;

/** The picture's squares each way, and those of the rough one that says how near a rim is. */
const [ACROSS, ROUGH] = [320, 64];
const SEED = 0x51de;

function hash(x: number, y: number, of: number): number {
  let n = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(of + SEED, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n ^= n >>> 13;
  return (n >>> 0) / 0xffffffff;
}
/** Soft hills between 0 and 1, about a unit across. */
function hills(x: number, y: number, of: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const low = hash(i, j, of) + (hash(i + 1, j, of) - hash(i, j, of)) * a;
  const high = hash(i, j + 1, of) + (hash(i + 1, j + 1, of) - hash(i, j + 1, of)) * a;
  return low + (high - low) * b;
}

const toLine = (x: number, z: number, a: Spot, b: Spot): number => {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};
const near = (far: number, reach: number): number => Math.max(0, 1 - far / reach);

/** Where people walk: from the way in to the bucket, along the chairs, and to the stall. */
const SWEPT = ((): readonly (readonly [Spot, Spot])[] => {
  const door = toPicture(PENGUIN_ARRIVAL.x, PENGUIN_ARRIVAL.z);
  const [first, last] = [CHAIRS[0]!, CHAIRS[CHAIRS.length - 1]!];
  return [[door, { x: BUCKET.x - 1, z: BUCKET.z + 1 }], [{ x: first.x, z: first.z - 1 }, { x: last.x, z: last.z - 1 }], [door, { x: STALL.x - 1, z: STALL.z + 3 }]];
})();

/** `box`: what the picture lies over, in the hall's frame. */
export function mirrorRime(box: { readonly x: number; readonly z: number; readonly halfX: number; readonly halfZ: number }): DataTexture {
  const place = (i: number, j: number, across: number): Spot => ({ x: box.x + ((i + 0.5) / across * 2 - 1) * box.halfX, z: box.z + ((j + 0.5) / across * 2 - 1) * box.halfZ });
  const edges = [SHEET, ...ISLANDS];
  const rim = new Float32Array(ROUGH * ROUGH);
  /** Which rough squares have any of the sheet in them, or beside them: nothing is worked out for the rest. */
  const sheet = new Uint8Array(ROUGH * ROUGH);
  const square = (box.halfX * 2) / ROUGH;
  for (let j = 0; j < ROUGH; j += 1) {
    for (let i = 0; i < ROUGH; i += 1) {
      const { x, z } = place(i, j, ROUGH);
      let far = 9;
      for (const edge of edges) for (let k = 0; k < edge.length; k += 1) far = Math.min(far, toLine(x, z, edge[k]!, edge[(k + 1) % edge.length]!));
      if (far > square * 1.5 && !inWater(x, z)) continue;
      sheet[j * ROUGH + i] = 1;
      const wall = Math.min(PENGUIN_ROOM_RADIUS - Math.hypot(x, z), Math.abs(Math.hypot(x, z - FENCE_MIDDLE_Z) - FENCE_RADIUS));
      const swept = Math.max(...SWEPT.map(([a, b]) => near(toLine(x, z, a, b), 1.5)));
      rim[j * ROUGH + i] = 0.36 * near(far, 0.9) + 0.14 * near(wall, 2) - 0.18 * swept;
    }
  }
  const roughly = (i: number, j: number): number => {
    const at = (n: number): number => Math.min(ROUGH - 1.001, Math.max(0, ((n + 0.5) * ROUGH) / ACROSS - 0.5));
    const [x, y] = [at(i), at(j)];
    const [p, q] = [Math.floor(x), Math.floor(y)];
    const row = (r: number): number => rim[r * ROUGH + p]! + (rim[r * ROUGH + p + 1]! - rim[r * ROUGH + p]!) * (x - p);
    return row(q) + (row(q + 1) - row(q)) * (y - q);
  };

  const frost = new Float32Array(ACROSS * ACROSS);
  const wet: number[] = [];
  for (let j = 0; j < ACROSS; j += 1) {
    for (let i = 0; i < ACROSS; i += 1) {
      if (!sheet[Math.floor((j * ROUGH) / ACROSS) * ROUGH + Math.floor((i * ROUGH) / ACROSS)]) continue;
      const { x, z } = place(i, j, ACROSS);
      const [bentX, bentZ] = [x + 1.3 * hills(x * 0.7, z * 0.7, 1), z + 1.3 * hills(x * 0.7, z * 0.7, 2)];
      // Crystals: thin ridges, longer one way than the other, and that way turns from place to place.
      const way = hills(x * 0.45, z * 0.45, 3) * 6;
      const [c, s] = [Math.cos(way), Math.sin(way)];
      const ridge = 1 - Math.abs(2 * hills((x * c + z * s) * 1.1, (z * c - x * s) * 4.6, 4) - 1);
      const value = hills(bentX * 0.42, bentZ * 0.42, 5) + 0.3 * hills(bentX * 0.8, bentZ * 0.8, 6) + 0.11 * ridge + roughly(i, j);
      // The penguins' pool is water, and has none.
      if (poolDepth(x, z) > 0) continue;
      frost[j * ACROSS + i] = value;
      if ((i + 2 * j) % 5 === 0 && inWater(x, z)) wet.push(value);
    }
  }
  // So much of it clear and so much light, whatever the hills came to.
  wet.sort((a, b) => a - b);
  const [low, light, thick, high] = [0, RIME.clear, RIME.light, 0.999].map((share) => wet[Math.floor(share * (wet.length - 1))]!) as [number, number, number, number];
  const bytes = new Uint8Array(ACROSS * ACROSS * 2);
  frost.forEach((value, k) => {
    const v = value < light ? ((value - low) / (light - low)) * RIME_FROM.light : value < thick ? RIME_FROM.light + ((value - light) / (thick - light)) * (RIME_FROM.thick - RIME_FROM.light) : RIME_FROM.thick + ((value - thick) / (high - thick)) * (1 - RIME_FROM.thick);
    bytes[k * 2] = Math.round(255 * Math.min(1, Math.max(0, v)));
  });

  // Scratches: long shallow bends, in twos, as a skate or a belly leaves them.
  const rng = new Rng(SEED);
  const across = (box.halfX * 2) / ACROSS;
  for (let n = 0; n < 26; n += 1) {
    let [x, z, turn] = [box.x + rng.range(-1, 1) * box.halfX, box.z + rng.range(-1, 1) * box.halfZ, rng.range(0, Math.PI * 2)];
    const [bend, long, strong] = [rng.range(-0.25, 0.25), rng.range(1, 3.6), rng.range(0.55, 1)];
    for (let gone = 0; gone < long; gone += across * 0.5) {
      turn += bend * across * 0.5;
      x += Math.sin(turn) * across * 0.5;
      z += Math.cos(turn) * across * 0.5;
      for (const beside of n % 3 === 0 ? [0, 0.16] : [0]) {
        // Each square by how near the line is to its middle, so that it is a line close to and not a stair.
        const [u, v] = [((x + Math.cos(turn) * beside - box.x) / box.halfX + 1) * (ACROSS / 2) - 0.5, ((z - Math.sin(turn) * beside - box.z) / box.halfZ + 1) * (ACROSS / 2) - 0.5];
        const ends = strong * Math.min(1, (4 * Math.min(gone, long - gone)) / long);
        for (let j = Math.floor(v) - 1; j <= v + 2; j += 1) {
          for (let i = Math.floor(u) - 1; i <= u + 2; i += 1) {
            if (i < 0 || j < 0 || i >= ACROSS || j >= ACROSS) continue;
            const at = (j * ACROSS + i) * 2 + 1;
            const spot = place(i, j, ACROSS);
            if (poolDepth(spot.x, spot.z) === 0) bytes[at] = Math.max(bytes[at]!, Math.round(255 * ends * near(Math.hypot(i - u, j - v), 1.7)));
          }
        }
      }
    }
  }
  const texture = new DataTexture(bytes, ACROSS, ACROSS, RGFormat, UnsignedByteType);
  texture.name = 'penguin-house-rime';
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const glsl = (hex: number): string => `vec3(${new Color(hex).toArray().map((n) => n.toFixed(4)).join(', ')})`;
const [LIGHT_RIME, THICK_RIME] = [glsl(0xa9d3ee), glsl(0xd3e6f5)];
const over = (from: number): string => `smoothstep(${from.toFixed(3)} - poolSoft, ${from.toFixed(3)} + poolSoft, poolRimed.r)`;

/**
 * The hall's mirror: deeper in colour than what it shows, as dark ice is, though
 * what has a strong colour of its own keeps more of it; and with frost on it, in
 * steps a hand wide at their softest, where it shows less, and that blurred.
 */
export function icyCoat(box: Parameters<typeof mirrorRime>[0]): PoolCoat {
  return {
    uniforms: { poolRime: { value: mirrorRime(box) } },
    declare: 'uniform sampler2D poolRime;\n',
    first: /* glsl */ `
  vec2 poolRimed = texture2D(poolRime, vPool / (2.0 * poolSize.xz) + 0.5).rg;
  float poolSoft = max(fwidth(poolRimed.r), 0.012);
  float poolThin = ${over(RIME_FROM.light)};
  float poolThick = ${over(RIME_FROM.thick)};
  vec3 poolIce = mix(${LIGHT_RIME}, ${THICK_RIME}, poolThick) * outgoingLight / max(diffuseColor.rgb, vec3(0.01));
  float poolFrosted = max(0.42 * poolThin + 0.36 * poolThick, 0.45 * smoothstep(0.3, 0.6, poolRimed.g));
`,
    spread: '(0.75 + 4.5 * poolThin + 6.0 * poolThick)',
    last: /* glsl */ `
  float poolMost = max(poolOver.r, max(poolOver.g, poolOver.b));
  float poolOwn = smoothstep(0.35, 0.6, 1.0 - min(poolOver.r, min(poolOver.g, poolOver.b)) / max(poolMost, 0.001)) * poolThing.a;
  poolOver = mix(pow(max(poolOver, vec3(0.0)), vec3(1.6)) * vec3(0.47, 0.71, 0.89), poolOver * vec3(0.8, 0.86, 0.94), poolOwn);
  poolOver = mix(poolOver, poolIce, poolFrosted);
`,
  };
}
