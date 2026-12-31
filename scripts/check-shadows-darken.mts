/**
 * **`check:shadows-darken`: a shadow only ever darkens.**
 *
 * Jim, 27 December 2026, of a teal shadow on ground lit red: *"shadows should
 * only darken, never lighten"*. A fairy bulb's shadow brought a colour of its
 * own; and the moon's, taking the blue from warm ground, left more red on the
 * screen, by way of the tone mapping.
 *
 * In a real browser, with the park's own shaders and lights, made-up corners of
 * the park are drawn with each kind of shadow and without it: nowhere may be
 * brighter with it (but see `MOST`). That is of all its colours together: a shade has a hue of its
 * own (`core/oneLight.ts`), so one of the three may go up while the pixel darkens.
 *
 * ```
 * pnpm run check:served-shadows-darken
 * MUTATE=sun pnpm run check:served-shadows-darken          # control: its shadows a little lighter; or figures, or spotlights
 * CHECK_SHADOWS_DARKEN_URL=http://127.0.0.1:5947 pnpm run check:shadows-darken
 * ```
 */
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { modelsReachedBy } from './lib/modelClosure.mjs';
import type { Trial } from './lib/shadowsDarkenPage.ts';

const BASE = (process.env.CHECK_SHADOWS_DARKEN_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const CORNERS = 12;
/**
 * Of 255. Three is a step of lamplight in the colour of the next lamp, and roundings: no eye sees it. The spotlights' shadows on the statue are a true
 * exception: greyer than the stone beside them, and lighter where the light's steps are the same with a shadow and
 * without. Jim approved that picture on 31 December 2026, so it is held where it is.
 */
const MOST = { sun: 3, figures: 3, spotlights: 17 } as const;
/** Pixels each kind must darken, or it proves nothing: a child's shadow under a lamp is small. */
const FEWEST = { sun: 2000, figures: 30, spotlights: 2000 } as const;

interface Tools { corner(seed: number): Trial[] }

const failures: string[] = [];
const browser = await launchServedBrowser(chromium, {
  args: ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => failures.push(`page: ${error.message}`));
  await page.route('**/shadows-darken-blank*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="module" src="/@vite/client"></script>' }));
  await page.goto(`${BASE}/shadows-darken-blank${process.env.MUTATE ? `?fault=${process.env.MUTATE}` : ''}`);
  // The park's modules read their models as they load; the game's own imports fetch those first, and so must this.
  const models = modelsReachedBy([fileURLToPath(new URL('./lib/shadowsDarkenPage.ts', import.meta.url))]).map((file) => `/${relative(fileURLToPath(new URL('..', import.meta.url)), file)}`);
  await page.evaluate(async ([loader, urls, scenes]) => {
    await ((await import(loader as string)) as { loadModels(urls: readonly string[]): Promise<void> }).loadModels(urls as string[]);
    await import(scenes as string);
  }, ['/src/core/modelFile.ts', models, '/scripts/lib/shadowsDarkenPage.ts'] as const);
  const tools = <T,>(name: keyof Tools, ...args: unknown[]): Promise<T> =>
    page.evaluate(([n, a]) => (window as unknown as { shadowsDarken: Record<string, (...args: unknown[]) => unknown> }).shadowsDarken[n as string]!(...(a as unknown[])), [name, args]) as Promise<T>;

  const worst = new Map<string, Trial>();
  const darker = new Map<string, number>();
  for (let seed = 1; seed <= CORNERS; seed += 1) {
    for (const trial of await tools<Trial[]>('corner', seed)) {
      darker.set(trial.kind, (darker.get(trial.kind) ?? 0) + trial.darker);
      if (trial.brighter >= (worst.get(trial.kind)?.brighter ?? -1)) worst.set(trial.kind, trial);
    }
  }
  for (const kind of ['sun', 'figures', 'spotlights'] as const) {
    const trial = worst.get(kind);
    const many = darker.get(kind) ?? 0;
    console.log(`${kind}: ${many} pixels darkened; at most ${trial?.brighter.toFixed(1)}/255 brighter (${trial?.pixel})`);
    // No shadows in the picture proves nothing about them.
    if (!trial || many < FEWEST[kind]) failures.push(`${kind}: only ${many} pixels darkened, too few to judge its shadows by`);
    else if (trial.brighter > MOST[kind]) failures.push(`${kind}: a shadow makes a pixel ${trial.brighter.toFixed(1)}/255 brighter (${trial.pixel})`);
  }
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:shadows-darken FAILED:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('check:shadows-darken: every shadow only darkens.');
