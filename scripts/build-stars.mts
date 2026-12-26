/**
 * **The star list, packed for the game**: `pnpm run stars` writes
 * `src/world/stars/starData.ts` (`starPack.ts` says how) from
 * `art/stars/by-hand.json`, and the constellations' lines from `art/stars/figures.json`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BV_FROM, BV_TO, MAG_FROM, MAG_TO, STAR_BYTES } from '../src/world/stars/starPack.ts';
import { equatorial } from '../src/world/stars/starTime.ts';

const at = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));

interface Star {
  readonly ra: number;
  readonly dec: number;
  readonly mag: number;
  readonly bv: number;
}

const byHand = JSON.parse(readFileSync(at('art/stars/by-hand.json'), 'utf8')) as { stars: [string, number, number, number, number][] };
const stars: Star[] = byHand.stars.map(([, ra, dec, mag, bv]) => ({ ra, dec, mag, bv })).sort((a, b) => a.mag - b.mag);

/** Which star of the list the one named is: the nearest to where it was typed in, and near enough to be it. */
const placed = stars.map((star) => equatorial(star.ra, star.dec));
const find = (name: string): number => {
  const row = byHand.stars.find((star) => star[0] === name);
  if (!row) throw new Error(`art/stars/figures.json names '${name}', which art/stars/by-hand.json does not have`);
  const where = equatorial(row[1], row[2]);
  let best = 0;
  placed.forEach((at, i) => {
    if (at.angleTo(where) < (placed[best] as typeof at).angleTo(where)) best = i;
  });
  if ((placed[best] as typeof where).angleTo(where) > 0.002) throw new Error(`no star in the list where '${name}' should be`);
  return best;
};
const { figures } = JSON.parse(readFileSync(at('art/stars/figures.json'), 'utf8')) as { figures: Record<string, string[][]> };
/** Each figure's stars by name, and its lines, as places in the list. */
const drawn = Object.fromEntries(
  Object.entries(figures).map(([id, lines]) => [id, { stars: Object.fromEntries([...new Set(lines.flat())].map((name) => [name, find(name)])), lines: lines.map((line) => line.map(find)) }]),
);

const byte = (value: number, from: number, to: number): number => Math.round(Math.min(1, Math.max(0, (value - from) / (to - from))) * 255);
const bytes = Buffer.alloc(stars.length * STAR_BYTES);
stars.forEach((star, i) => {
  const v = equatorial(star.ra, star.dec);
  [v.x, v.y, v.z].forEach((part, axis) => bytes.writeInt16LE(Math.round(part * 32767), i * STAR_BYTES + axis * 2));
  bytes[i * STAR_BYTES + 6] = byte(star.mag, MAG_FROM, MAG_TO);
  bytes[i * STAR_BYTES + 7] = byte(star.bv, BV_FROM, BV_TO);
});
writeFileSync(at('src/world/stars/starData.ts'), `// Written by scripts/build-stars.mts (\`pnpm run stars\`). ${stars.length} stars.\nexport const STARS =\n  '${bytes.toString('base64')}';\n\n/** Each constellation's stars by name, and its lines: places in the list above (\`art/stars/figures.json\`). */\nexport const FIGURES = ${JSON.stringify(drawn)} as const;\n`);
console.log(`${stars.length} stars, ${bytes.length} bytes`);
