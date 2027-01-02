/**
 * **The star list, cut down and packed for the game**: writes
 * `src/world/stars/starData.ts` (`starPack.ts` says how), the only thing kept.
 *
 * The whole list is another project's and is not in this repo. To run this
 * again, put its files in an empty folder and name that folder:
 *
 *     for f in stars.6.json starnames.json constellations.json constellations.lines.json; do
 *       curl -fO https://raw.githubusercontent.com/ofrohn/d3-celestial/<COMMIT, below>/data/$f; done
 *     pnpm run stars <folder>
 *
 * With no folder, only the constellations are written afresh, on the list as it
 * is packed: each star is the one where `art/stars/by-hand.json` has it.
 *
 * Kept: the stars down to {@link FAINTEST}, the whole sky round, where
 * they are, how bright and what colour; and, by name, the stars of the show's
 * constellations and their lines (`art/stars/figures.json`).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BV_FROM, BV_TO, MAG_FROM, MAG_TO, STAR_BYTES } from '../src/world/stars/starPack.ts';
import { equatorial } from '../src/world/stars/starTime.ts';

const COMMIT = '7e720a3de062059d4c5400a379146a601d9010e0';
const SHA256 = {
  'stars.6.json': '0297b8fa3adfbce1dc26566f61c4abcc1df4f29c6a28729ca06b56d1c6d25602',
  'starnames.json': '19c84bc885f8a97c3b8e1f6a380084c575a9758dedfe35256e911a823ec3a695',
  'constellations.json': 'ab4ae692027cbc042c0d6791a84456a65eb7c55656107fd00c58ff6e55d4d8b2',
  'constellations.lines.json': '294f66bef5d5cf50b1e17f16d2efa1d97a15131612c68dd935adef6e7373e13c',
} as const;
/** The faintest magnitude kept: about what an eye sees from a dark field. */
const FAINTEST = 5.5;

const at = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const folder = process.argv[2];
if (!folder) {
  await figuresOnly();
  process.exit(0);
}
const raw = <T,>(file: keyof typeof SHA256): T => {
  const bytes = readFileSync(join(folder, file));
  const sum = createHash('sha256').update(bytes).digest('hex');
  if (sum !== SHA256[file]) throw new Error(`${file} is not the one from commit ${COMMIT}: sha256 ${sum}`);
  return JSON.parse(bytes.toString('utf8')) as T;
};

interface Star {
  readonly id: number;
  readonly ra: number;
  readonly dec: number;
  readonly mag: number;
  readonly bv: number;
}
const everyStar = raw<{ features: { id: number; properties: { mag: number; bv: string }; geometry: { coordinates: [number, number] } }[] }>('stars.6.json');
const stars: Star[] = everyStar.features
  .map(({ id, properties, geometry }) => ({ id, ra: geometry.coordinates[0], dec: geometry.coordinates[1], mag: properties.mag, bv: Number(properties.bv) || 0 }))
  .filter((star) => star.mag <= FAINTEST)
  .sort((a, b) => a.mag - b.mag || a.id - b.id);

/** Which star of the list a name is: its own (`Rigel`), or its letter and constellation (`Pi3 Orionis`). */
const names = raw<Record<string, { name: string; bayer: string; c: string }>>('starnames.json');
const signs = raw<{ features: { id: string; properties: { gen: string } }[] }>('constellations.json');
const GREEK = Object.fromEntries('Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega'.split(' ').map((word, i) => [word, 'αβγδεζηθικλμνξοπρστυφχψω'[i] as string]));
const find = (name: string): number => {
  const [, letter = '', number = '', of = ''] = /^([A-Z][a-z]+)(\d?) (.+)$/.exec(name) ?? [];
  const sign = signs.features.find(({ properties }) => properties.gen === of)?.id;
  const bayer = `${GREEK[letter] ?? ''}${number}`;
  const best = stars.findIndex(({ id }) => {
    const known = names[id];
    return known && (known.name === name || (sign !== undefined && known.c === sign && known.bayer === bayer));
  });
  if (best < 0) throw new Error(`art/stars/figures.json names '${name}', which is not in the list`);
  return best;
};
const drawn = tie(find);

// Our lines beside theirs: every star theirs join up in these constellations that ours leave out, said, not refused.
const theirs = raw<{ features: { id: string; geometry: { coordinates: [number, number][][] } }[] }>('constellations.lines.json');
for (const [id, { stars: ours }] of Object.entries(drawn)) {
  const used = new Set(Object.values(ours));
  const sign = names[(stars[Math.min(...used)] as Star).id]?.c;
  const there = theirs.features.find((feature) => feature.id === sign)?.geometry.coordinates.flat() ?? [];
  const joined = new Set(there.map(([ra, dec]) => stars.findIndex((star) => Math.abs(star.dec - dec) < 0.01 && Math.abs(star.ra - ra) < 0.01)));
  console.log(`${id} (${sign}): ${[...used].filter((i) => joined.has(i)).length} of our ${used.size} stars are among the ${joined.size} theirs joins`);
}

const byte = (value: number, from: number, to: number): number => Math.round(Math.min(1, Math.max(0, (value - from) / (to - from))) * 255);
const bytes = Buffer.alloc(stars.length * STAR_BYTES);
stars.forEach((star, i) => {
  const v = equatorial(star.ra, star.dec);
  [v.x, v.y, v.z].forEach((part, axis) => bytes.writeInt16LE(Math.round(part * 32767), i * STAR_BYTES + axis * 2));
  bytes[i * STAR_BYTES + 6] = byte(star.mag, MAG_FROM, MAG_TO);
  bytes[i * STAR_BYTES + 7] = byte(star.bv, BV_FROM, BV_TO);
});
const licence = readFileSync(at('art/stars/LICENCE-d3-celestial.txt'), 'utf8').trimEnd();
writeFileSync(
  at('src/world/stars/starData.ts'),
  `/*!\n * Written by scripts/build-stars.mts (\`pnpm run stars\`): ${stars.length} stars, cut down from\n * https://github.com/ofrohn/d3-celestial at ${COMMIT}\n *\n${licence.split('\n').map((line) => ` * ${line}`.trimEnd()).join('\n')}\n */\nexport const STARS =\n  '${bytes.toString('base64')}';\n\n/** Each constellation's stars by name, and its lines: places in the list above (\`art/stars/figures.json\`). */\nexport const FIGURES = ${JSON.stringify(drawn)} as const;\n`,
);
console.log(`${stars.length} stars, ${bytes.length} bytes`);

/** Each figure's stars by name, and its lines, as places in the list. */
function tie(find: (name: string) => number): Record<string, { stars: Record<string, number>; lines: number[][] }> {
  const { figures } = JSON.parse(readFileSync(at('art/stars/figures.json'), 'utf8')) as { figures: Record<string, string[][]> };
  return Object.fromEntries(
    Object.entries(figures).map(([id, lines]) => [id, { stars: Object.fromEntries([...new Set(lines.flat())].map((name) => [name, find(name)])), lines: lines.map((line) => line.map(find)) }]),
  );
}

/** Everything in `starData.ts` but the constellations stays to the letter. */
async function figuresOnly(): Promise<void> {
  const file = at('src/world/stars/starData.ts');
  const { STARS } = await import('../src/world/stars/starData.ts');
  const packed = Buffer.from(STARS, 'base64');
  const rows = (JSON.parse(readFileSync(at('art/stars/by-hand.json'), 'utf8')) as { stars: [string, number, number, number, number][] }).stars;
  const brightness = (i: number): number => MAG_FROM + ((packed[i * STAR_BYTES + 6] as number) / 255) * (MAG_TO - MAG_FROM);
  const find = (name: string): number => {
    const row = rows.find(([known]) => known === name);
    if (!row) throw new Error(`art/stars/figures.json names '${name}', which art/stars/by-hand.json does not have`);
    const way = equatorial(row[1], row[2]);
    const near: number[] = [];
    for (let i = 0; i < packed.length / STAR_BYTES; i += 1) {
      const [x, y, z] = [0, 2, 4].map((part) => packed.readInt16LE(i * STAR_BYTES + part) / 32767) as [number, number, number];
      if (Math.hypot(x - way.x, y - way.y, z - way.z) < (0.05 * Math.PI) / 180) near.push(i);
    }
    // A double star is two here: the brighter.
    const best = near.sort((a, b) => a - b)[0];
    if (best === undefined || Math.abs(brightness(best) - row[3]) > 0.5) throw new Error(`no star of the list is where '${name}' is, and as bright`);
    return best;
  };
  const text = readFileSync(file, 'utf8');
  const from = text.indexOf('export const FIGURES = ');
  writeFileSync(file, `${text.slice(0, from)}export const FIGURES = ${JSON.stringify(tie(find))} as const;\n`);
  console.log(`${Object.keys(tie(find)).length} constellations on the list as it was`);
}
