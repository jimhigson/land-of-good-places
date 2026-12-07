/**
 * **Today's bridge textures, painted by the game's own code, to PNG** — the
 * "before" half of the one-shell bridge comparison renders
 * (`art/blend/bridge_shell_render.py`).
 *
 *   node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
 *     scripts/export-bridge-old-textures.mts <out-dir>
 *
 * Writes `<out-dir>/pinkStone.png` and `<out-dir>/archStone.png`: exactly the
 * canvases `pinkStoneTexture(1, 1)` and `archStoneTexture(1, 1)` paint for the
 * bridge today (`bridgeMaterials()` in `src/world/train/bridges.ts`).
 *
 * Node has no 2D canvas, and a hand port of those two painters to another
 * language would be a second copy of them, free to drift (CLAUDE.md: one
 * owner). So the game's own functions are run against a *recording* canvas,
 * which keeps every drawing call and style assignment in order, and the
 * recording is replayed into a real canvas in a headless Chromium of this
 * script's own (Playwright, its own process and profile — not the shared
 * browser), which is then read back as PNG. Whatever the painters draw, the
 * PNG is it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const OUT = process.argv[2];
if (!OUT) throw new Error('usage: export-bridge-old-textures.mts <out-dir>');

type Op = [kind: 'set' | 'call', name: string, args: unknown[]];
interface Recorded {
  width: number;
  height: number;
  ops: Op[];
}

/** A 2D context that records, in order, every property set and method call. */
function recordingContext(canvas: Recorded): unknown {
  return new Proxy(
    {},
    {
      get(_target, key) {
        if (key === 'canvas') return canvas;
        return (...args: unknown[]) => {
          canvas.ops.push(['call', String(key), args]);
          return undefined;
        };
      },
      set(_target, key, value) {
        canvas.ops.push(['set', String(key), [value]]);
        return true;
      },
    },
  );
}

const canvases: Recorded[] = [];
(globalThis as unknown as { document: unknown }).document = {
  createElement(tag: string) {
    if (tag !== 'canvas') throw new Error(`export-bridge-old-textures: unexpected <${tag}>`);
    const canvas: Recorded & { getContext(kind: string): unknown; style: object } = {
      width: 1,
      height: 1,
      ops: [],
      style: {},
      getContext: (kind: string) => (kind === '2d' ? recordingContext(canvas) : null),
    };
    canvases.push(canvas);
    return canvas;
  },
};

const { pinkStoneTexture, archStoneTexture } = await import('../src/core/textures.ts');
const painted = {
  pinkStone: pinkStoneTexture(1, 1).image as Recorded,
  archStone: archStoneTexture(1, 1).image as Recorded,
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [name, canvas] of Object.entries(painted)) {
    const url = await page.evaluate(
      ({ width, height, ops }) => {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const ctx = c.getContext('2d') as unknown as Record<string, unknown>;
        for (const [kind, key, args] of ops) {
          if (kind === 'set') ctx[key] = args[0];
          else (ctx[key] as (...a: unknown[]) => void)(...args);
        }
        return c.toDataURL('image/png');
      },
      { width: canvas.width, height: canvas.height, ops: canvas.ops },
    );
    const path = `${OUT}/${name}.png`;
    writeFileSync(path, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    console.log(`export-bridge-old-textures: ${name} ${canvas.width}x${canvas.height}, ${canvas.ops.length} drawing ops → ${path}`);
  }
} finally {
  await browser.close();
}
