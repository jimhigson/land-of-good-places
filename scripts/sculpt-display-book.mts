/**
 * **Makes the big books she can read in the Library**, in Sculta (never Blender).
 *
 * ```
 * pnpm run sculpt:display-book
 * ```
 *
 * 1. The shape, from `art/sculta/display_book.sculta`, its sizes read from
 *    `src/art/models/displayBookPlan.ts`.
 * 2. The covers: the game itself, served here and opened in a silent headless
 *    browser, draws every book's title picture and lays them on one sheet
 *    (`scripts/lib/coverSheetPage.ts`).
 * 3. Both into `src/art/assets/displayBook.glb`, stamped with what the covers
 *    were painted from, so `check:library` can say when they are out of date.
 *
 * Run it whenever a book is added, or its cover or title picture changes.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { DISPLAY_BOOK_HEIGHT, DISPLAY_BOOK_REACH, DISPLAY_BOOK_THICKNESS, DISPLAY_BOOK_WIDTH, DISPLAY_STAND_BOARD } from '../src/art/models/displayBookPlan.ts';
import { holdToBudget } from './lib/modelBudgets.mts';
import { coverStamp } from './lib/coverStamp.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
const PORT = Number(process.env['SCULPT_PORT'] ?? 6531);
const glbPath = resolve(repo, 'src/art/assets/displayBook.glb');

/** The shape's `.glb` with one picture put in it, and what `displayBook.ts` reads off its cover's node. */
function withCovers(shape: Uint8Array, webp: Uint8Array, extras: Record<string, unknown>): Uint8Array {
  const view = new DataView(shape.buffer, shape.byteOffset, shape.byteLength);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(shape.subarray(20, 20 + jsonLength)));
  const binLength = view.getUint32(20 + jsonLength, true);
  const bin = shape.subarray(28 + jsonLength, 28 + jsonLength + binLength);
  const pad = (n: number): number => (n + 3) & ~3;
  const at = pad(bin.length);
  const out = new Uint8Array(at + pad(webp.length));
  out.set(bin);
  out.set(webp, at);
  json.images = [{ name: 'covers', mimeType: 'image/webp', bufferView: json.bufferViews.length }];
  json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: webp.length });
  json.buffers = [{ byteLength: out.length }];
  const front = json.nodes.find((node: { name?: string }) => node.name === 'book_front');
  if (!front) throw new Error("sculpt-display-book: Sculta wrote no 'book_front'");
  front.extras = extras;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const file = new Uint8Array(20 + pad(text.length) + 8 + out.length).fill(0x20);
  const header = new DataView(file.buffer);
  [0x46546c67, 2, file.length, pad(text.length), 0x4e4f534a].forEach((word, i) => header.setUint32(i * 4, word, true));
  file.set(text, 20);
  header.setUint32(20 + pad(text.length), out.length, true);
  header.setUint32(24 + pad(text.length), 0x004e4942, true);
  file.set(out, 28 + pad(text.length));
  return file;
}

const sizes = { W: DISPLAY_BOOK_WIDTH, H: DISPLAY_BOOK_HEIGHT, T: DISPLAY_BOOK_THICKNESS, REACH: DISPLAY_BOOK_REACH, BOARD: DISPLAY_STAND_BOARD };
const scratch = mkdtempSync(join(tmpdir(), 'display-book-'));
const scriptPath = join(scratch, 'display_book.sculta');
const shapePath = join(scratch, 'shape.glb');
writeFileSync(
  scriptPath,
  `${Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/display_book.sculta'), 'utf8')}`,
);
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', shapePath, scriptPath], { cwd: repo, stdio: 'inherit' });
const shape = new Uint8Array(readFileSync(shapePath));

// The page that paints the covers loads the reading room, which reads this file: so first the shape, with nothing on its covers.
writeFileSync(glbPath, withCovers(shape, new Uint8Array(0), { rows: 1, whiteShare: 1, covers: '' }));

const server = await createServer({ root: repo, server: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--mute-audio'] });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(240_000);
  await page.goto(`http://127.0.0.1:${PORT}/book?id=ripikaBalloon`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { game?: { bookReader: { loaded: boolean } } }).game?.bookReader.loaded === true);
  // As a string: the paths are the served page's, not this script's.
  const made = (await page.evaluate(`(async () => {
    const { paintCoverSheet } = await import('/scripts/lib/coverSheetPage.ts');
    const { kidLookOf } = await import('/src/entities/kidLook.ts');
    const { gameStore } = await import('/src/state/index.ts');
    return paintCoverSheet(kidLookOf(gameStore.get()));
  })()`)) as { webp: string; rows: number; whiteShare: number };
  const webp = new Uint8Array(Buffer.from(made.webp, 'base64'));
  writeFileSync(glbPath, withCovers(shape, webp, { rows: made.rows, whiteShare: made.whiteShare, covers: coverStamp() }));
  const sheetAt = process.argv.indexOf('--sheet');
  if (sheetAt >= 0) writeFileSync(resolve(process.argv[sheetAt + 1]!), webp);
} finally {
  await browser.close();
  await server.close();
}
holdToBudget(glbPath);
