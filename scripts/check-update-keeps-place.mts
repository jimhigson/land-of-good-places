/**
 * **Does a returning player come back to the same place after an update —
 * the same space, the same room, the same deck?**
 *
 * Jim, 20 Dec 2026: *"Sometimes, when the game updates, it abruptly takes the
 * player to a random starting spot again. Instead, it needs to migrate cleanly
 * so they are still in the spot where they were before, in the same building,
 * same room, etc."*
 *
 * The same two-build flow as `check:update-adoption` (one static server whose
 * root is flipped — that flip is the deploy — and a persistent profile per
 * case), but the second build is **not** the first with a new version string:
 * it carries what a real deploy carries. A cosmetic change inside the park's
 * source closure (which is what used to change `parkStamp` and throw her place
 * away on almost every deploy) and **a moved interior** — the hotel suite's
 * bedroom 2/3 partition moved 1.2 m east, onto the spot the hotel case saved
 * her at, the shape of #983's suite resize.
 *
 * Three cases, each on its own fresh profile, each a returning player (her
 * save on disk, the cat bus long behind her) and each the real update path:
 * she continues on build A and plays, a deploy lands, she reloads, the boot's
 * gate takes the new build and the page reloads into build B, she presses
 * "keep playing":
 *
 * 1. **garden** — stood in the park by `/spawn`.
 * 2. **hotel** — a save (written in the pre-`seed` format, so it is also the
 *    old-save migration) standing her in the suite, in bedroom 3 beside the
 *    partition build B moves onto her.
 * 3. **castle** — on the great hall's deck, by `/castle?deck=1`.
 *
 * Where she is, is read from **the save** — `lgp:save`'s `place`, which the
 * autosave writes from where she actually stands, and which is what the next
 * boot will read. The save the case leaves is the control: it must already be
 * in the space the case meant, or the case proved nothing. Build A must then
 * bring her back to it before any update (a castle deck did not, before this
 * check's fix), and build B must keep her where A had her.
 *
 * ```
 * pnpm run check:update-keeps-place
 * ```
 *
 * `KEEP_BUILDS=<dir>` reuses the two builds; `HEADED=1` shows the browser;
 * `PORT` moves the server; `KEEPS_PLACE_CASES=garden,castle` runs a subset
 * (announced on stderr). Chromium only: the browser engine is not what this
 * is about — `check:update-adoption` owns that.
 */
// From the module that imports nothing: this script runs with no extension
// resolver, and `parkSeedPool.ts` now imports others (save slots).
import { SUPPORTED_PARK_SEEDS } from '../src/world/prebuilt/parkFileName.ts';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext, type Page } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PORT = Number(process.env.PORT ?? 5487);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SEED = SUPPORTED_PARK_SEEDS[0];
const SAVE_KEY = 'lgp:save';

/** Unmoved geometry: the restore must put her back where she was, to within this (metres). */
const SAME_SPOT = 0.5;
/** Moved geometry: nearest standable spot, within this of where she was (metres). */
const NEAREST_SPOT = 4;

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** `promise`, or a rejection naming `what` after `ms` — a page that stops answering must fail the case, not hang it. */
function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}: no answer within ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// ------------------------------------------------------------------ builds

/**
 * **What build B changes** — each edit must match exactly once, or the patch
 * has gone stale and the case would quietly test nothing.
 */
const B_PATCH: readonly { file: string; from: string; to: string; why: string }[] = [
  {
    file: 'src/world/hotel/layout.ts',
    // The partition alone, as it always was: since #1013 its place is named
    // (`SUITE_MIDDLE_EAST_PARTITION_X`, which her wardrobe is also placed by),
    // so the line is patched, not the constant — moving the constant would
    // carry her wardrobe east with it and change what B is.
    from: "{ along: 'z', at: SUITE_MIDDLE_EAST_PARTITION_X, from: -11.15, to: -1.7, doors: [] }",
    to: "{ along: 'z', at: 12.0, from: -11.15, to: -1.7, doors: [] }",
    why: 'the moved interior: bedroom 2/3 partition 1.2 m east, onto the hotel case\'s saved spot',
  },
  {
    file: 'src/world/hotel/layout.ts',
    from: 'const SUITE_THEME: HotelTheme = {\n  wall: PALETTE.blossomWhite,',
    to: 'const SUITE_THEME: HotelTheme = {\n  wall: PALETTE.stonePink,',
    why: 'the cosmetic change, inside the park source closure',
  },
];

/** The hotel case's saved spot, suite-local metres — on bedroom 3's floor in A, inside B's moved partition. */
const HOTEL_SPOT = { x: 12.0, z: -6.0 };

function run(cmd: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(cmd, args, { cwd, env, stdio: 'inherit' });
  assert(result.status === 0, `${cmd} ${args.join(' ')} failed in ${cwd} (exit ${result.status})`);
}

function viteBuild(tree: string, version: string, outDir: string): void {
  if (fs.existsSync(path.join(outDir, 'index.html'))) return;
  process.stdout.write(`building ${version} from ${tree} …\n`);
  run(process.execPath, [path.join(tree, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', outDir, '--emptyOutDir'], tree, {
    ...process.env,
    APP_VERSION: version,
  });
}

/**
 * Build B's tree: this tree's HEAD in a detached worktree, plus this tree's
 * uncommitted changes (so a fix under test is in both builds), plus
 * {@link B_PATCH}.
 */
function treeB(buildRoot: string): string {
  const tree = path.join(buildRoot, 'tree-b');
  if (fs.existsSync(path.join(tree, 'node_modules'))) return tree;
  run('git', ['worktree', 'add', '--detach', '--force', tree, 'HEAD'], ROOT);
  const diff = spawnSync('git', ['diff', 'HEAD', '--binary'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (diff.stdout.trim()) {
    const apply = spawnSync('git', ['apply', '--whitespace=nowarn', '-'], { cwd: tree, input: diff.stdout });
    assert(apply.status === 0, `carrying this tree's uncommitted changes into build B failed: ${String(apply.stderr)}`);
  }
  for (const edit of B_PATCH) {
    const file = path.join(tree, edit.file);
    const text = fs.readFileSync(file, 'utf8');
    const count = text.split(edit.from).length - 1;
    assert(count === 1, `B_PATCH (${edit.why}): expected one match in ${edit.file}, found ${count} — the patch is stale`);
    fs.writeFileSync(file, text.replace(edit.from, edit.to));
  }
  run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline', '--silent'], tree);
  return tree;
}

function entryChunkOf(dir: string): string {
  const match = /<script[^>]+src="\/assets\/(index-[^"]+\.js)"/.exec(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
  assert(!!match?.[1], `no module entry script in ${dir}/index.html`);
  return match[1];
}

// ------------------------------------------------------------------ server

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/** One root at a time; a missing `/assets/` file is a 404, never `index.html` (see `check:update-adoption`). */
async function startServer(): Promise<{ root: string; close: () => Promise<void> }> {
  const state = { root: '', close: async (): Promise<void> => {} };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', ORIGIN);
    let file = path.join(state.root, decodeURIComponent(url.pathname));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (url.pathname.startsWith('/assets/')) {
        res.writeHead(404).end('gone with the last deploy');
        return;
      }
      file = path.join(state.root, 'index.html');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', () => resolve()));
  state.close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  return state;
}

// ------------------------------------------------------------------ the page

interface Place {
  readonly space: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The save's place once the autosave has written it after `since` (ms epoch), or null. */
async function savedPlaceAfter(page: Page, since: number, withinMs: number): Promise<Place | null> {
  const deadline = Date.now() + withinMs;
  while (Date.now() < deadline) {
    const place = await within(page
      .evaluate(
        ([key, after]) => {
          const raw = localStorage.getItem(key as string);
          if (!raw) return null;
          const save = JSON.parse(raw) as { at?: number; place?: Place };
          return (save.at ?? 0) > (after as number) && save.place ? save.place : null;
        },
        [SAVE_KEY, since] as const,
      ), 60_000, 'reading the save')
      .catch(() => null);
    if (place) return place;
    await page.waitForTimeout(500);
  }
  return null;
}

async function entryOf(page: Page): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await within(
        page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src.split('/').pop() ?? ''),
        60_000,
        'reading the entry chunk',
      );
    } catch (error) {
      if (attempt > 6) throw error;
      await page.waitForTimeout(250);
    }
  }
}

interface GateReading {
  readonly entry: string;
  readonly gate: 'down' | 'asking' | 'getting';
  readonly installing: boolean;
  readonly waiting: boolean;
  readonly controlled: boolean;
}

/** `check:update-adoption`'s reading of the page and its gate, polled until `done` or `ms` pass. */
async function gateUntil(page: Page, ms: number, done: (r: GateReading) => boolean): Promise<GateReading> {
  const read = async (): Promise<GateReading> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await within(page.evaluate(async () => {
          const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
          const registration = await navigator.serviceWorker?.getRegistration();
          const gate = document.querySelector<HTMLElement>('.update-gate');
          const button = gate?.querySelector<HTMLButtonElement>('.update-gate-go');
          const up = gate?.dataset.show === 'true';
          return {
            entry: script?.src.split('/').pop() ?? '',
            gate: (!up ? 'down' : button?.disabled ? 'getting' : 'asking') as 'down' | 'asking' | 'getting',
            installing: !!registration?.installing,
            waiting: !!registration?.waiting,
            controlled: !!navigator.serviceWorker?.controller,
          };
        }), 60_000, 'reading the gate');
      } catch (error) {
        if (attempt > 6) throw error;
        await page.waitForTimeout(250);
      }
    }
  };
  const deadline = Date.now() + ms;
  let reading = await read();
  while (!done(reading) && Date.now() < deadline) {
    await page.waitForTimeout(250);
    reading = await read();
  }
  return reading;
}

const show = (p: Place | null): string => (p ? `${p.space} (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})` : 'no place written');
const across = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.z - b.z);

// ------------------------------------------------------------------ cases

interface Case {
  readonly name: string;
  /** The space she is put in. */
  readonly space: string;
  /** How far B may move her: geometry unmoved, or moved onto her. */
  readonly within: number;
  /**
   * Leaves a **returning player's save** on disk with her in the case's space
   * — the cat bus behind her, as for anyone who has played — and the page on
   * a screen with no park running, so no autosave can overwrite it. Returns
   * the place in that save. On a page already controlled by A's worker.
   */
  readonly place: (page: Page, stampA: string) => Promise<Place>;
}

const keepPlaying = async (page: Page): Promise<void> => {
  // "How many players?" comes first (`ui/StartScreen.ts`).
  await page.waitForSelector('.start-one', { timeout: 180_000 });
  await page.click('.start-one');
  await page.waitForSelector('.welcome-keep', { timeout: 180_000 });
  await page.click('.welcome-keep');
};

/** Rewrites the save on disk; the page must be one with no park running. */
async function editSave(page: Page, edit: { flags?: Record<string, boolean>; place?: unknown; at?: number }): Promise<void> {
  await page.evaluate(
    ([key, change]) => {
      const raw = localStorage.getItem(key as string);
      const save = raw ? (JSON.parse(raw) as Record<string, unknown>) : { v: 2, purchases: 0, game: {} };
      const next = {
        ...save,
        ...('at' in (change as object) ? { at: (change as { at: number }).at } : {}),
        ...('place' in (change as object) ? { place: (change as { place: unknown }).place } : {}),
        flags: { ...((save.flags as object | undefined) ?? {}), ...((change as { flags?: object }).flags ?? {}) },
      };
      localStorage.setItem(key as string, JSON.stringify(next));
    },
    [SAVE_KEY, edit] as const,
  );
}

/**
 * Put her somewhere with a deep link, let the game save it, then turn that
 * save into a returning player's: a deep link skips the cat bus, and a save
 * that has not arrived by bus plays the arrival — at the gate — on its next
 * boot, which would be the case measuring the bus rather than the update.
 */
async function placedBy(page: Page, link: string): Promise<Place> {
  const since = Date.now();
  await page.goto(`${ORIGIN}${link}`, { waitUntil: 'load' });
  const placed = await savedPlaceAfter(page, since, 600_000);
  assert(placed !== null, `${link} never wrote a place`);
  // Off the park, onto "How many players?" (`ui/StartScreen.ts`): nothing autosaves there.
  await page.goto(`${ORIGIN}/?seed=${SEED}`, { waitUntil: 'load' });
  await page.waitForSelector('.start-one', { timeout: 180_000 });
  // `at: 1`: older than anything A writes next, so only a save A makes after
  // putting her back counts.
  await editSave(page, { flags: { arrivedByBus: true }, at: 1 });
  return placed;
}

const CASES: readonly Case[] = [
  {
    name: 'garden',
    space: 'garden',
    within: SAME_SPOT,
    place: (page) => placedBy(page, `/spawn?pos=0,0&facing=90&seed=${SEED}`),
  },
  {
    name: 'hotel',
    space: 'hotel.suite',
    within: NEAREST_SPOT,
    place: async (page, stampA) => {
      // A save in the format every build before this one wrote: a `park`
      // stamp and no `seed` — so this case is also the old-save migration.
      // Written on the character creator, where no autosave is running.
      const place = { space: 'hotel.suite', x: HOTEL_SPOT.x, y: 0, z: HOTEL_SPOT.z, facing: 0, park: stampA };
      await editSave(page, { flags: { createdCharacter: true, arrivedByBus: true }, place, at: 1 });
      return { space: place.space, x: place.x, y: place.y, z: place.z };
    },
  },
  {
    name: 'castle',
    space: 'castle.hall',
    within: SAME_SPOT,
    place: (page) => placedBy(page, `/castle?deck=1&seed=${SEED}`),
  },
];

interface Outcome {
  readonly name: string;
  readonly lines: string[];
  readonly failure: string | null;
}

async function runCase(
  c: Case,
  server: { root: string },
  a: { dir: string; entry: string; stamp: string },
  b: { dir: string; entry: string },
  buildRoot: string,
): Promise<Outcome> {
  const started = Date.now();
  const lines: string[] = [];
  /** Said as it happens, on stderr, so a case that stalls says where. */
  const step = (what: string): void => {
    process.stderr.write(`[${c.name} +${((Date.now() - started) / 1000).toFixed(0)}s] ${what}\n`);
  };
  server.root = a.dir;
  const profile = fs.mkdtempSync(path.join(buildRoot, `profile-${c.name}-`));
  const context: BrowserContext = await chromium.launchPersistentContext(profile, {
    headless: !process.env.HEADED,
    // Small, and on the real GPU where there is one (as `check:first-entry`):
    // nothing here is judged by pixels, and a software-rendered park at full
    // size starves the update itself of time on a busy machine.
    viewport: { width: 640, height: 400 },
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--mute-audio',
      ...(process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []),
    ],
  });
  // Generous everywhere: a timeout only decides how long a failing case takes
  // to say so, and on a machine this busy a page can take minutes to boot.
  context.setDefaultTimeout(180_000);
  context.setDefaultNavigationTimeout(180_000);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning' || /put-down|restored|Land of Good Places/i.test(message.text())) {
      lines.push(`  console.${message.type()}: ${message.text().slice(0, 240)}`);
      step(`console.${message.type()}: ${message.text().slice(0, 160)}`);
    }
  });
  let failure: string | null = null;
  try {
    // A returning player: A's worker installed and controlling.
    await page.goto(`${ORIGIN}/?seed=${SEED}`, { waitUntil: 'load' });
    await within(page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined)), 300_000, 'the service worker getting ready');
    await page.reload({ waitUntil: 'load' });
    await within(page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined)), 300_000, 'the service worker getting ready');

    step('A worker controls the page; placing her');
    const saved = await c.place(page, a.stamp);
    lines.push(`  her save, as a returning player: ${show(saved)}`);
    assert(
      saved.space === c.space,
      `CONTROL: her save puts her in "${saved.space}", not "${c.space}" — the case did not put her where it meant to`,
    );

    // She comes back and plays on A — the build she has.
    step(`saved at ${show(saved)}; continuing on A`);
    const continuedAt = Date.now();
    await page.reload({ waitUntil: 'load' });
    await keepPlaying(page);
    const onA = await savedPlaceAfter(page, continuedAt, 600_000);
    lines.push(`  build A, before the update: ${show(onA)}   [entry ${await entryOf(page)}]`);
    // Said, not asserted: whether a mid-play update could ask her at all.
    const gateMounted = await within(page.evaluate(() => !!document.querySelector('.update-gate')), 60_000, 'finding the gate');
    lines.push(`  update gate in the page while she plays on A: ${gateMounted ? 'yes' : 'NO — a mid-play update cannot ask her'}`);
    assert(onA !== null, 'build A never wrote a place — the case never got going');
    // Not a control: on the build she already has, her own save must bring
    // her back. Before this fix a castle deck failed here, on every reload.
    assert(
      onA.space === c.space,
      `on build A, before any update, continuing her save put her in "${onA.space}", not "${c.space}"`,
    );

    // She is playing at an ordinary URL — a reload of a deep link would put
    // her there again by itself, which is not what this measures.
    await page.evaluate((seed) => history.replaceState(null, '', `/?seed=${seed}`), SEED);
    await page.keyboard.press('Shift');

    // The deploy, and her next reload — `check:update-adoption`'s phase 2:
    // the old worker answers, the boot asks `version.txt`, the gate goes up
    // and takes the new build, and the page reloads into it. Her place is
    // written on the way out of the page she was playing.
    //
    // Not phase 3's "the gate asks mid-play and she presses it": on a page
    // whose park is running, that gate is not on screen at all (the HUD
    // empties `#ui-root`, which the gate was mounted in — #993), so today the way an
    // update reaches a playing child is exactly this reload.
    server.root = b.dir;
    step(`on A at ${show(onA)}; deployed B, reloading`);
    const pressedAt = Date.now();
    await page.reload({ waitUntil: 'load' });
    const landed = await gateUntil(page, 600_000, (r) => r.entry === b.entry);
    lines.push(`  after the reload: ${JSON.stringify(landed)}`);
    step(`after the reload: ${JSON.stringify(landed)}`);
    const entry = landed.entry;
    assert(entry === b.entry, `the update never landed: still on ${entry}, expected ${b.entry}`);
    await keepPlaying(page);
    step('kept playing on B; waiting for the autosave');
    const onB = await savedPlaceAfter(page, pressedAt + 1, 600_000);
    step(`on B at ${show(onB)}`);
    const moved = onB ? across(onA, onB) : Number.NaN;
    lines.push(`  build B, after the update:  ${show(onB)}   [entry ${entry}]  moved ${moved.toFixed(2)} m`);
    assert(onB !== null, 'build B never wrote a place after the update');
    assert(
      onB.space === onA.space,
      `after the update she is in "${onB.space}", not "${onA.space}" where she was — taken back to the start`,
    );
    assert(
      moved <= c.within,
      `after the update she is ${moved.toFixed(2)} m from where she was (allowed ${c.within} m for this case)`,
    );
    if (errors.length > 0) lines.push(`  page errors: ${errors.slice(0, 3).join(' | ')}`);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
    step(`FAILED: ${failure.split('\n')[0]}`);
    // What the page looked like when it failed, for whoever reads the failure.
    const shot = path.join(buildRoot, `failed-${c.name}.png`);
    await within(page.screenshot({ path: shot }), 60_000, 'screenshot').then(
      () => lines.push(`  screenshot: ${shot}`),
      () => {},
    );
    lines.push(`  url at failure: ${page.url()}`);
  }
  await within(context.close(), 60_000, 'closing the browser').catch(() => {});
  return { name: c.name, lines, failure };
}

async function main(): Promise<void> {
  const keep = process.env.KEEP_BUILDS;
  const buildRoot = keep ? path.resolve(keep) : fs.mkdtempSync(path.join(ROOT, 'node_modules', '.update-keeps-place-'));
  fs.mkdirSync(buildRoot, { recursive: true });
  const asked = process.env.KEEPS_PLACE_CASES?.split(',').map((s) => s.trim()).filter(Boolean);
  const cases = asked ? CASES.filter((c) => asked.includes(c.name)) : CASES;
  if (asked) {
    process.stderr.write(
      `check:update-keeps-place: KEEPS_PLACE_CASES=${asked.join(',')} — ` +
        `${CASES.filter((c) => !cases.includes(c)).map((c) => c.name).join(', ') || 'nothing'} SKIPPED and asserted nothing.\n`,
    );
  }
  assert(cases.length > 0, `KEEPS_PLACE_CASES named no case (cases are ${CASES.map((c) => c.name).join(', ')})`);

  const aDir = path.join(buildRoot, 'a');
  const bDir = path.join(buildRoot, 'b');
  viteBuild(ROOT, 'keeps-place-a', aDir);
  const tree = treeB(buildRoot);
  viteBuild(tree, 'keeps-place-b', bDir);
  const a = { dir: aDir, entry: entryChunkOf(aDir), stamp: String((JSON.parse(fs.readFileSync(path.join(aDir, 'parks', `${SEED}.json`), 'utf8')) as { digest?: string }).digest) };
  const b = { dir: bDir, entry: entryChunkOf(bDir), stamp: String((JSON.parse(fs.readFileSync(path.join(bDir, 'parks', `${SEED}.json`), 'utf8')) as { digest?: string }).digest) };
  assert(a.entry !== b.entry, `the two builds are the same bundle (${a.entry}) — nothing to update to`);
  process.stdout.write(`build A ${a.entry} park stamp ${a.stamp}\nbuild B ${b.entry} park stamp ${b.stamp}\n`);
  for (const edit of B_PATCH) process.stdout.write(`  B: ${edit.why}\n`);

  const server = await startServer();
  const outcomes: Outcome[] = [];
  // Every wait inside a case is bounded, so a case ends on its own; no outer
  // cap, which would walk away from a browser still open.
  for (const c of cases) outcomes.push(await runCase(c, server, a, b, buildRoot));
  await server.close();
  if (!keep) {
    spawnSync('git', ['worktree', 'remove', '--force', tree], { cwd: ROOT });
    fs.rmSync(buildRoot, { recursive: true, force: true });
  }

  for (const o of outcomes) {
    process.stdout.write(`\n── ${o.name}: ${o.failure ? 'FAILED' : 'ok'}\n${o.lines.join('\n')}\n${o.failure ? `  ${o.failure}\n` : ''}`);
  }
  const failed = outcomes.filter((o) => o.failure);
  if (failed.length > 0) {
    process.stdout.write(`\ncheck:update-keeps-place FAILED: ${failed.map((o) => o.name).join(', ')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    `\ncheck:update-keeps-place OK — after an update she came back to the same place: ${outcomes.map((o) => o.name).join(', ')}.\n`,
  );
}

await main();
