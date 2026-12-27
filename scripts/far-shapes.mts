/**
 * **`pnpm run save:far-shapes`** builds the park with every far-away shape
 * worked out, and writes them to `src/art/farShapes.json`
 * (`src/core/farShapes.ts`). **`pnpm run check:far-shapes`** does the same and
 * fails if the file says anything else: a model has changed since, and the game
 * is working its shapes out afresh each time it opens.
 *
 * Built once as the park is and once at Christmas, when there are hats: a season
 * is fixed for a process, so each is a run of this file of its own.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FILE = 'src/art/farShapes.json';
const MARK = 'far-shapes: ';
const season = process.argv.find((arg) => arg.startsWith('--season='));

if (season !== undefined) {
  const noted = new Map<string, string | null>();
  Object.assign(globalThis, { __LGP_FAR_SHAPES__: noted, location: { search: `?${season.slice(2)}` } });
  await import('./headless-canvas.mjs');
  const { buildHeadlessPark } = await import('./park-harness.mts');
  buildHeadlessPark();
  await new Promise<void>((done) => process.stdout.write(`${MARK}${JSON.stringify([...noted])}\n`, () => done()));
  process.exit(0);
}

const notes = new Map<string, string | null>();
for (const each of ['none', 'christmas']) {
  const out = execFileSync(process.execPath, [...process.execArgv, 'scripts/far-shapes.mts', `--season=${each}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const line = out.split('\n').find((said) => said.startsWith(MARK));
  if (!line) throw new Error(`far-shapes: the park built for ${each} said nothing`);
  for (const [key, shape] of JSON.parse(line.slice(MARK.length)) as [string, string | null][]) notes.set(key, shape);
}

const text = `{\n${[...notes]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([key, shape]) => `${JSON.stringify(key)}:${JSON.stringify(shape)}`)
  .join(',\n')}\n}\n`;
if (notes.size < 100) throw new Error(`far-shapes: the park asked for ${notes.size} shapes, and it is made of hundreds: this is measuring nothing`);
if (process.argv.includes('--save')) {
  writeFileSync(FILE, text);
  console.log(`save:far-shapes: ${notes.size} shapes, ${(text.length / 1024).toFixed(0)} KB`);
} else {
  const saved = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, string | null>) : {};
  const missing = [...notes.keys()].filter((key) => !(key in saved));
  const wrong = [...notes].filter(([key, shape]) => key in saved && saved[key] !== shape);
  const unused = Object.keys(saved).filter((key) => !notes.has(key));
  if (missing.length + wrong.length + unused.length > 0) {
    console.error(
      `check:far-shapes FAILED: of ${notes.size} shapes the park is built with, ${missing.length} are not in ${FILE}, ${wrong.length} are ` +
        `not what this source works out, and ${unused.length} in it are not used. Run \`pnpm run save:far-shapes\` and commit the file.`,
    );
    process.exit(1);
  }
  console.log(`check:far-shapes passed: all ${notes.size} far-away shapes the park is built with are in ${FILE}, as this source works them out.`);
}
process.exit(0);
