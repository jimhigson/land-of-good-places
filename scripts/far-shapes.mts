/**
 * **`pnpm run save:far-shapes`** builds the park with every far-away shape
 * worked out, and writes them to `src/art/farShapes.json`
 * (`src/core/farShapes.ts`). `pnpm run build` does it first (`scripts/save-start.mts`).
 *
 * Built once as the park is and once at Christmas, when there are hats: a season
 * is fixed for a process, so each is a run of this file of its own.
 */
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const FILE = 'src/art/farShapes.json';
const MARK = 'far-shapes: ';
const season = process.argv.find((arg) => arg.startsWith('--season='));

if (season !== undefined) {
  const noted = new Map<string, string | null>();
  Object.assign(globalThis, { __LGP_FAR_SHAPES__: noted, location: { search: `?${season.slice(2)}` } });
  await import('./headless-canvas.mjs');
  const { buildHeadlessPark } = await import('./park-harness.mts');
  const { batchParkStatics } = await import('../src/world/parkStatics.ts');
  batchParkStatics(buildHeadlessPark().world);
  await new Promise<void>((done) => process.stdout.write(`${MARK}${JSON.stringify([...noted])}\n`, () => done()));
  process.exit(0);
}

const notes = new Map<string, string | null>();
const built = (each: string): Promise<{ stdout: string }> =>
  promisify(execFile)(process.execPath, [...process.execArgv, 'scripts/far-shapes.mts', `--season=${each}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
for (const [each, { stdout: out }] of await Promise.all(['none', 'christmas'].map(async (each) => [each, await built(each)] as const))) {
  const line = out.split('\n').find((said) => said.startsWith(MARK));
  if (!line) throw new Error(`far-shapes: the park built for ${each} said nothing`);
  for (const [key, shape] of JSON.parse(line.slice(MARK.length)) as [string, string | null][]) notes.set(key, shape);
}

const text = `{\n${[...notes]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([key, shape]) => `${JSON.stringify(key)}:${JSON.stringify(shape)}`)
  .join(',\n')}\n}\n`;
if (notes.size < 100) throw new Error(`far-shapes: the park asked for ${notes.size} shapes, and it is made of hundreds: this is measuring nothing`);
writeFileSync(FILE, text);
console.log(`save:far-shapes: ${notes.size} shapes, ${(text.length / 1024).toFixed(0)} KB`);
process.exit(0);
