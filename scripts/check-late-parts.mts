/**
 * **What the park opens without comes after it, quietly, and is never a jolt.**
 *
 * ```
 * pnpm run check:served-late-parts                          # serves the game itself
 * CHECK_LATE_PARTS_URL=http://127.0.0.1:5953 pnpm run check:late-parts
 * ```
 *
 * In a real browser (`src/world/laterParts.ts`, `src/core/arrivals.ts`):
 *
 * - no late model is asked for before every model the start waits for is here,
 *   and those nobody is waiting for are asked for in their order, at the
 *   browser's low priority;
 * - one that does not come is asked for again, and says nothing to her;
 * - a pair of glasses that lands on her while she is in the picture fades in,
 *   through values in between, with its line, its shadow from half way, and nothing
 *   of the fade is left on it; a pair out of the picture is simply there;
 * - no frame that is drawn meanwhile has to make a shader;
 * - a bridge she stands on is there and solid before its stones up close have
 *   come, and while they come: every frame draws one level or the other whole,
 *   and the far one is dissolved off the stones.
 *
 * `LATE_PARTS_BREAK=early|pop` breaks it on purpose: a late model asked for with
 * the start, and things shown the moment they land.
 */
import { basename } from 'node:path';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { START_PARTS } from '../src/startParts.ts';
import { LATER_PARTS } from '../src/world/laterParts.ts';

const BASE = (process.env.CHECK_LATE_PARTS_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const breakMode = process.env.LATE_PARTS_BREAK;
const SOON_MS = 240_000;
const GLASSES = 'glasses.glb';

interface Part {
  visible: boolean;
  position: { set(x: number, y: number, z: number): void };
  customDepthMaterial?: object;
  material: { opacity: number; alphaHash: boolean; userData: { inkShown?: number } };
  children: Part[];
  add(part: Part): void;
}
interface Sample {
  readonly shown: boolean;
  readonly opacity: number;
  readonly dissolving: boolean;
  readonly shadow: boolean;
  readonly ink: number;
}
interface Peek {
  game: {
    player: { model: { glassesAnchor: Part } };
    engine: { scene: Part; renderer: { info: { programs: unknown[] }; render(...args: unknown[]): void } };
    arrivals: { count: number; update(dt: number): void; finish(index: number): void };
    parkWarmup: { readyToDraw: boolean };
  };
  late: { here: Part; away: Part; seen: Sample[]; unseen: Sample[]; made: number; frames: number };
}

interface Level {
  readonly name: string;
  readonly visible: boolean;
  readonly material: { readonly opacity: number; readonly alphaHash: boolean };
}
interface Bridges {
  game: Peek['game'] & {
    player: { position: { y: number } };
    world: { train: { group: { getObjectByName(name: string): { children: { children: Level[] }[] } | undefined } } };
  };
  levels: { near: boolean | null; far: boolean; opacity: number; dissolving: boolean; feet: number; made: number }[];
}

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const models = (parts: readonly { readonly files: readonly string[] }[]): string[] =>
  parts.flatMap((part) => part.files).filter((file) => file.endsWith('.glb')).map((file) => basename(file));
const atStart = models(START_PARTS);
const late = models(LATER_PARTS);
if (atStart.length < 3 || late.length < 3) throw new Error(`control: ${atStart.length} models at the start and ${late.length} after it, too few to say anything about their order`);

const browser = await launchServedBrowser(chromium, { args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [])] });
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  /** Every model as it was asked for, and as it came, in the order it happened. */
  const events: { readonly what: 'asked' | 'came'; readonly model: string }[] = [];
  const nameOf = (url: string): string => basename(new URL(url).pathname);
  page.on('request', (request) => {
    if (request.url().includes('.glb') && !request.url().includes('import')) events.push({ what: 'asked', model: nameOf(request.url()) });
  });
  page.on('requestfinished', (request) => {
    if (request.url().includes('.glb')) events.push({ what: 'came', model: nameOf(request.url()) });
  });
  const complaints: string[] = [];
  page.on('pageerror', (error) => complaints.push(String(error)));

  // Her glasses do not come the first two times, and then not until they are let.
  let tries = 0;
  let letThemCome = (): void => undefined;
  const allowed = new Promise<void>((resolve) => (letThemCome = resolve));
  await page.route(
    (url) => nameOf(url.href) === GLASSES && !url.search.includes('url'),
    async (route) => {
      tries += 1;
      if (tries <= 2) return route.abort();
      await allowed;
      await route.continue();
    },
  );
  // What is asked for quietly, and not because something in the park wants it now.
  await page.addInitScript(() => {
    const quiet: string[] = [];
    (window as unknown as { quietly: string[] }).quietly = quiet;
    const own = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (init?.priority === 'low') quiet.push(String(input));
      return own(input, init);
    };
  });
  if (breakMode === 'early') await page.addInitScript((model) => void fetch(`/src/art/assets/${model}`, { priority: 'low' }), late.at(-1)!);

  await page.goto(`${BASE}/spawn?pos=0,60&seed=${CANONICAL_PARK_SEED}`);
  await page.waitForFunction(
    () => {
      const { game } = window as unknown as Partial<Peek>;
      const ui = document.querySelector<HTMLElement>('#ui-root');
      return game?.parkWarmup.readyToDraw === true && ui?.style.visibility !== 'hidden';
    },
    null,
    { timeout: SOON_MS },
  );
  for (const until = Date.now() + SOON_MS; Date.now() < until && tries < 3; ) await page.waitForTimeout(200);
  say(tries >= 3, `glasses that did not come are asked for again (${tries} times so far)`);

  const asked = (model: string): number => events.findIndex((event) => event.what === 'asked' && event.model === model);
  const lastAtStart = Math.max(...atStart.map((model) => events.findIndex((event) => event.what === 'came' && event.model === model)));
  const early = late.filter((model) => asked(model) < lastAtStart);
  say(atStart.every((model) => asked(model) >= 0), `all ${atStart.length} models of the start were fetched`);
  say(early.length === 0, `no late model is asked for before the start has its own${early.length ? `: ${early.join(', ')}` : ` (${late.length} late ones)`}`);
  const quietly = [...new Set((await page.evaluate(() => (window as unknown as { quietly: string[] }).quietly)).map((url) => basename(url.replace(/\?.*$/, ''))))];
  const inOrder = late.filter((model) => quietly.includes(model));
  say(
    late.every((model) => asked(model) >= 0) && quietly.length >= late.length - 2 && quietly.every((model, i) => model === inOrder[i]),
    `they are asked for quietly, in their order (${quietly.join(', ')}; at once because the park wanted it: ${late.filter((model) => !quietly.includes(model)).join(', ') || 'none'})`,
  );

  await page.evaluate(
    async ([source, pop]) => {
      const peek = window as unknown as Peek;
      const { game } = peek;
      const { createGlasses } = (await import(/* @vite-ignore */ source!)) as { createGlasses(kind: string): { root: Part } };
      const here = createGlasses('heart').root;
      const away = createGlasses('heart').root;
      game.player.model.glassesAnchor.add(here);
      away.position.set(0, -500, 0);
      game.engine.scene.add(away);
      if (pop) {
        const { arrivals } = game;
        arrivals.update = function () {
          while (this.count > 0) this.finish(0);
        };
      }
      peek.late = { here, away, seen: [], unseen: [], made: 0, frames: 0 };
      const { renderer } = game.engine;
      const render = renderer.render;
      renderer.render = function (...args) {
        const before = renderer.info.programs.length;
        render.apply(this, args);
        if (here.children.length > 0) peek.late.made += renderer.info.programs.length - before;
      };
      const look = (root: Part): Sample | null => {
        const mesh = root.children[0];
        return mesh ? { shown: root.visible, opacity: mesh.material.opacity, dissolving: mesh.material.alphaHash, shadow: mesh.castShadow, ink: mesh.material.userData.inkShown ?? 1 } : null;
      };
      const watch = (): void => {
        const [one, other] = [look(here), look(away)];
        if (one) peek.late.seen.push(one);
        if (other) peek.late.unseen.push(other);
        peek.late.frames += 1;
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    },
    ['/src/art/models/glasses.ts', breakMode === 'pop' ? 'yes' : ''] as const,
  );
  await page.waitForTimeout(1_000);
  say(await page.evaluate(() => (window as unknown as Peek).late.here.children.length === 0), 'control: her glasses are not here until they are let');
  letThemCome();
  await page.waitForFunction(
    () => {
      const { late: { seen, unseen }, game } = window as unknown as Peek;
      return seen.length > 5 && game.arrivals.count === 0 && seen.at(-1)!.shown && unseen.at(-1)!.shown;
    },
    null,
    { timeout: SOON_MS },
  );
  await page.waitForTimeout(500);
  const { seen, unseen, made, frames } = await page.evaluate(() => {
    const { late: { seen: s, unseen: u, made: m, frames: f } } = window as unknown as Peek;
    return { seen: s, unseen: u, made: m, frames: f };
  });
  const between = seen.filter(({ shown, dissolving, opacity }) => shown && dissolving && opacity > 0.01 && opacity < 0.99);
  const rising = between.every(({ opacity }, i) => i === 0 || opacity >= between[i - 1]!.opacity);
  say(between.length >= 3 && rising, `in the picture they fade in (${between.length} frames in between: ${between.slice(0, 12).map(({ opacity }) => opacity.toFixed(2)).join(' ')})`);
  say(between.length > 0 && between.every(({ shadow, ink, opacity }) => shadow === (opacity >= 0.5) && Math.abs(ink - opacity) < 1e-6), 'their line with them, and their shadow from half way');
  const whole = seen.findIndex(({ shown, dissolving }) => shown && !dissolving);
  say(whole >= 0 && seen.slice(whole).every(({ shown, dissolving, shadow, opacity }) => shown && !dissolving && shadow && opacity === 1), 'and nothing of the fade is left on them');
  say(unseen.length > 0 && unseen.every(({ shown, dissolving }) => !(shown && dissolving)), `out of the picture they are simply there (${unseen.length} frames looked at)`);
  say(made === 0, `no frame drawn meanwhile made a shader (${made} made, ${frames} frames)`);
  say(complaints.length === 0, `no error on the page${complaints.length ? `: ${complaints[0]}` : ''}`);
  await page.close();

  // ------------------------------------------------ a bridge and its stones
  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  other.on('pageerror', (error) => complaints.push(String(error)));
  let letTheStonesCome = (): void => undefined;
  const stonesAllowed = new Promise<void>((resolve) => (letTheStonesCome = resolve));
  await other.route(
    (url) => nameOf(url.href) === 'bridgeNear.glb' && !url.search.includes('url'),
    async (route) => {
      await stonesAllowed;
      await route.continue();
    },
  );
  await other.goto(`${BASE}/bridge?seed=${CANONICAL_PARK_SEED}`);
  await other.waitForFunction(
    () => {
      const { game } = window as unknown as Partial<Bridges>;
      return game?.parkWarmup.readyToDraw === true && document.querySelector<HTMLElement>('#ui-root')?.style.visibility !== 'hidden';
    },
    null,
    { timeout: SOON_MS },
  );
  await other.evaluate((pop) => {
    const peek = window as unknown as Bridges;
    const { game } = peek;
    if (pop) game.arrivals.update = function () {
      while (this.count > 0) this.finish(0);
    };
    peek.levels = [];
    const { renderer } = game.engine;
    const render = renderer.render;
    let made = 0;
    renderer.render = function (...args) {
      const before = renderer.info.programs.length;
      render.apply(this, args);
      made += renderer.info.programs.length - before;
    };
    const look = (): void => {
      const group = game.world.train.group.getObjectByName('railway-bridges')!.children[0]!;
      const far = group.children.find(({ name }) => name === 'shell-far')!;
      const near = group.children.find(({ name }) => name === 'shell');
      peek.levels.push({ near: near ? near.visible : null, far: far.visible, opacity: far.material.opacity, dissolving: far.material.alphaHash, feet: game.player.position.y, made });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, breakMode === 'pop');
  await other.waitForTimeout(1_000);
  const before = await other.evaluate(() => (window as unknown as Bridges).levels.at(-1)!);
  say(before.near === null && before.far && !before.dissolving, 'control: the bridge is there, and its stones up close are not yet');
  letTheStonesCome();
  await other.waitForFunction(() => {
    const { levels, game } = window as unknown as Bridges;
    const last = levels.at(-1)!;
    return last.near === true && !last.far && game.arrivals.count === 0;
  }, null, { timeout: SOON_MS });
  await other.waitForTimeout(500);
  const levels = await other.evaluate(() => (window as unknown as Bridges).levels);
  say(levels.every(({ near, far, dissolving }) => (far && !dissolving) || near === true), `there is a whole bridge on every frame (${levels.length} looked at)`);
  const going = levels.filter(({ near, far, dissolving, opacity }) => near && far && dissolving && opacity > 0.01 && opacity < 0.99);
  say(going.length >= 3 && going.every(({ opacity }, i) => i === 0 || opacity <= going[i - 1]!.opacity), `the far level is dissolved off the stones (${going.length} frames in between)`);
  const heights = levels.map(({ feet }) => feet);
  const moved = Math.max(...heights) - Math.min(...heights);
  say(moved < 0.01, `and she stands still on it throughout (${(moved * 1000).toFixed(1)} mm)`);
  say(levels.at(-1)!.made === 0, `no frame drawn meanwhile made a shader (${levels.at(-1)!.made} made)`);
  say(complaints.length === 0, `no error on that page${complaints.length ? `: ${complaints[0]}` : ''}`);
} finally {
  await browser.close();
}
if (problems.length > 0) {
  console.error(`check:late-parts: ${problems.length} failed`);
  process.exit(1);
}
console.log('check:late-parts: ok');
