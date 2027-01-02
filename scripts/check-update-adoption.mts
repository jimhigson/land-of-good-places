/**
 * **Does ONE reload put a returning player on the newest build — in Chromium
 * and in WebKit, and when the new build takes a while to download?**
 *
 * Issue #341: it did not. A returning player — one whose browser already has
 * our service worker installed — kept executing the *old* bundle through reload
 * after reload after reload, because `registerType: 'prompt'` leaves the newly
 * downloaded worker in the browser's `waiting` state and **a reload does not
 * promote a waiting worker**: the tab it is reloading is still a client of the
 * old one for the whole of the navigation, so the old one is never the last
 * client to go. Only `SKIP_WAITING` (the update gate's button) or closing every
 * tab could do it. That is how Jim ended up looking at a park with no bridges in
 * it, days after the bridges shipped, and being told to open a devtools console.
 *
 * And 15 Nov 2026, on his iPhone, after #341 was fixed: *"refreshed the page a
 * few times and eventually we have it"*. The reload does adopt a build that has
 * *finished* downloading — but on a phone the download is seconds, and for
 * those seconds the page used to boot the old build, fully playable, with
 * nothing on screen saying a new one was coming. The first tap in that window
 * (she starts playing) turned "adopt it" into "ask", and a reload in that window
 * just showed the old build again. So the second half of this check holds the
 * new build's download open on purpose and makes the child touch the screen
 * while it is held.
 *
 * This check is those reports, scripted, and it is the only kind of check that
 * could have caught them: nothing about the *source* is wrong in the stale case
 * — the bundle builds, the worker registers, the gate even appears. The bug
 * lives entirely in what a second browser visit executes.
 *
 * ## What it does
 *
 * Two **real builds** of the current tree (`APP_VERSION` is the only difference,
 * which is enough to change every hashed filename — see `vite.config.ts`),
 * served from one static server whose document root can be flipped: that flip is
 * the deploy. The server can also **hold back one file of the new build** — its
 * entry chunk, which the incoming worker's install has to fetch — until the
 * check releases it: that is a slow phone download, made deterministic. One
 * **persistent** profile per engine visits it — a returning player, not a fresh
 * incognito visit — and goes through, in order:
 *
 * 1. **A returning player.** Two visits on the old build; the second is
 *    controlled by the worker. The second visit is made with `version.txt` held,
 *    so it also proves a server that does not answer only delays the boot by
 *    the bound (`ASK_SERVER_WITHIN_MS`), never hangs it.
 * 2. **One reload after a deploy, with the download held.** The gate must be up
 *    ("Getting it…") and the old park must not have started; the child presses a
 *    key; the download is released; the page must be on the new build — with
 *    nobody pressing the gate's button.
 * 3. **A deploy while she is playing.** Touched page, deploy, the poll's
 *    `update()`: the gate must come up and *wait* — no swap, no reload — and its
 *    button must then work. This is what `skipWaiting: true` would break.
 * 4. **A reload that lands mid-download.** She is playing, a deploy lands, the
 *    poll starts the download (held), and *then* she reloads — once. Same
 *    assertions as 2.
 * 5. **A download that stops.** Two files are held: all the others must come
 *    meanwhile, and the gate's bar show it. One of the two is let go: the gate
 *    waits for `FETCH_NEW_BUILD_WITHIN_MS` **from there**, then stands down and the build she already
 *    has boots — bounded, not hung. When the download does finish, she has
 *    been playing, so the gate asks rather than reloading under her.
 * 6. **A link the build she has does not answer.** She has a game; a deploy
 *    lands with its download held, and she opens a link her build has no
 *    route for (Jim, 21 Dec 2026, Mac Safari: `/balloon` on a build from
 *    before the balloon opened the character creator). Past the ordinary
 *    20 s the gate must still be getting the new build, with no park, picker
 *    or creator started under it; released, the page must be on the new
 *    build, on the same link, in her game — never "which game?" or the
 *    creator.
 *
 * 7. **A host that is half way through a release.** For some minutes parts of
 *    it still have the old build and answer a new file's name with the page
 *    (29 Dec 2026). She is playing: the new worker must not install, and her
 *    game must go on and still have its own files. She reloads: the park she
 *    has must open. The host whole again: the next look offers her the new one.
 *
 * 8. **A release while she plays**: in the open park, on a ride, and indoors.
 *    The card must be there to be seen, on top and with the keys to itself,
 *    and she must not be moved. A card that cannot be seen takes no keys:
 *    `Hud` once threw it out of the page, where it was up, unseen, and ate
 *    every key (29 Dec 2026).
 *
 * The measurement throughout is the same one #341 quotes: the `src` of the
 * module script the page is actually executing, read off the page — plus the
 * game's own "park seed" boot line, to know whether the old park started, and
 * the main frame's navigations, to know whether anything reloaded.
 *
 * ```
 * pnpm run check:update-adoption
 * ```
 *
 * `UPDATE_ADOPTION_BROWSERS=chromium` (or `webkit`) runs one engine; the
 * default is both, because the report that reopened this was Safari's.
 * `KEEP_BUILDS=<dir>` reuses (and leaves behind) the two builds while iterating
 * on the client-side fix. `HEADED=1` shows the browser. `PORT` moves the server.
 *
 * ## Why it is not in `pnpm run check`
 *
 * It drives two browsers, and needs WebKit, which the check shards do not
 * install — a check that is quietly skipped is worse than no check (CLAUDE.md),
 * so it gets its own workflow that installs both on purpose
 * (`.github/workflows/update-adoption.yml`).
 */
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, type BrowserContext, type BrowserType, type Page } from 'playwright-core';
import { SUPPORTED_PARK_SEEDS, parkFileName } from '../src/world/prebuilt/parkFileName.ts';
import { ASK_SERVER_WITHIN_MS, FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS, FETCH_NEW_BUILD_WITHIN_MS } from '../src/update-adoption.ts';
import { pathThisBuildAnswers } from '../src/deepLinkPaths.ts';
import { ALL_STORED } from '../src/worker/messages.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const PORT = Number(process.env.PORT ?? 5482);
const ORIGIN = `http://127.0.0.1:${PORT}`;
/**
 * **The page this check visits, with its park pinned.** The profile never makes
 * a character, and a character-less page whose seed was *remembered* from an
 * earlier visit forgets it and reloads itself (`startFresh` in `src/main.ts`,
 * issue #426). So on a bare `/`, every reload this check makes is followed by a
 * second one the page makes, at whatever moment the boot gets there. Measured
 * 14 Nov 2026 on a production build: two main-frame navigations per reload on
 * `/`, exactly one on `/?seed=0`. The second navigation is what failed this check
 * at visit 2 ("page.evaluate: Execution context was destroyed") on a loaded Mac
 * while CI passed, and it quietly made "one ordinary reload" two. A pinned seed
 * is never remembered, so the only navigations now are this check's and the
 * adoption's own.
 */
const PAGE = `${ORIGIN}/?seed=${SUPPORTED_PARK_SEEDS[0]}`;
/**
 * Phase 6's link: a path **neither** build answers, standing in for a newer
 * build's link (`/balloon` on a pre-balloon build) — both builds here are the
 * same tree, so no real link can be new to one and known to the other. The
 * build she has must treat it as a newer build's and wait for that; the new
 * build, which does not know it either, must still put her in her game.
 */
const NEWER_LINK = '/a-link-from-a-newer-build';
/** Phase 6: how long her game may take to be saved, from opening `/spawn` — a bound on a condition, not a sleep. */
const SAVED_WITHIN_MS = 120_000;
/** Phase 6 holds the download past the ordinary bound by this much before it releases it. */
const PAST_THE_ORDINARY_BOUND_MS = FETCH_NEW_BUILD_WITHIN_MS + 5_000;
/**
 * How long the page gets, after the download is released, to be executing the
 * new bundle. Generous on purpose: the honest answer is "a couple of seconds",
 * and a check that fails on a loaded box is a check people learn to re-run
 * rather than read. What it must never be is *infinite* — a stale build never
 * becomes fresh, so the pre-fix behaviour spends the whole budget and then
 * reports real hashes.
 */
const ADOPT_TIMEOUT_MS = 25_000;
/**
 * How long, after the one reload, the gate gets to be up. The page raises it
 * as soon as `version.txt` answers, which on this server is milliseconds; the
 * slack is for a loaded runner, and it is still well inside
 * `ASK_SERVER_WITHIN_MS` plus a boot.
 */
const GATE_UP_WITHIN_MS = 10_000;
/** How long a held download is kept held while the child presses things. */
const HELD_FOR_MS = 2_000;
/**
 * How long, after the reload, the new build's install gets to reach the held
 * file. **The hold starts when the request arrives, not when the gate goes up.**
 *
 * The worker stores its files six at a time (one, when this was measured), in
 * manifest order (`src/worker/sw.ts`), and fetches only what is not already
 * cached. The entry chunk sits about half way down a
 * 111-entry manifest, behind some thirty files that change on every deploy —
 * about 3 MB, the parks and the big lazy chunks, all carrying `APP_VERSION`.
 * So the held request arrives only once all of those have been fetched and
 * written, measured 17 Dec 2026 on an idle Mac, 100–170 ms
 * after the reload, behind 32 other requests. On a loaded runner it can be
 * seconds, and on PR #936's efdf3cc the check asked "did it arrive?" a fixed
 * `HELD_FOR_MS` after the gate went up, found the install still on its way
 * there (`installing=true`, no request yet), and failed — once in some seven
 * hundred Chromium runs. Delaying every other `/assets/` answer by 150 ms
 * (held request at ~4.3 s) reproduces that failure every time; with this wait
 * it passes, and holding a path nothing requests still fails here.
 *
 * Waiting for the request itself is also the honest order: the key press
 * below is meant to land *during a held download*, and before this it could
 * land before the download had reached the hold at all.
 *
 * Half of `FETCH_NEW_BUILD_WITHIN_MS`, because the gate gives up on the
 * download that long after it goes up: the hold and the rest of the install
 * after the release have to fit in what is left, or the check would be
 * measuring the gate standing down (phase 5) instead.
 */
const HELD_REQUEST_WITHIN_MS = FETCH_NEW_BUILD_WITHIN_MS / 2;

const ENGINES: Readonly<Record<string, BrowserType>> = { chromium, webkit };

// ------------------------------------------------------------------ builds

interface Build {
  readonly label: string;
  readonly dir: string;
  readonly version: string;
  /** The hashed entry chunk, e.g. `index-cAnvqz7M.js` — the thing measured. */
  readonly entry: string;
}

function entryChunkOf(dir: string): string {
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const match = /<script[^>]+src="\/assets\/(index-[^"]+\.js)"/.exec(html);
  if (!match?.[1]) throw new Error(`no module entry script in ${dir}/index.html`);
  return match[1];
}

function build(label: string, version: string, outDir: string): Build {
  if (!fs.existsSync(path.join(outDir, 'index.html'))) {
    process.stdout.write(`building ${label} (APP_VERSION=${version}) …\n`);
    const result = spawnSync(
      process.execPath,
      [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', outDir, '--emptyOutDir'],
      { cwd: ROOT, env: { ...process.env, APP_VERSION: version }, stdio: 'inherit' },
    );
    if (result.status !== 0) throw new Error(`${label} build failed (exit ${result.status})`);
  }
  return { label, dir: outDir, version, entry: entryChunkOf(outDir) };
}

// ------------------------------------------------------------------ server

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

/**
 * The deploy, and the network. Serves one directory; point it at the other one
 * and every subsequent request is the new build — including, crucially,
 * `sw.js`, which is what the browser's own update check fetches on navigation.
 *
 * `hold` is a slow network made deterministic: a request for exactly that path
 * is not answered until {@link Server.release}. Holding **one** file is enough
 * to hold a whole install open (the worker's install finishes only when
 * every entry has arrived), and it leaves the browser's other connections to
 * this host free — holding everything would starve `version.txt` and `sw.js`
 * of a connection, and measure that instead of the app.
 *
 * A **missing file is a 404, never a fallback to `index.html`** for anything
 * under `/assets/`. That matters: after a deploy the old build's hashed chunks
 * are gone, and a server that quietly handed back HTML instead would hide
 * exactly the failure mode this whole area is about.
 */
interface Server {
  root: string;
  hold: string | null;
  /** A second file held, until {@link Server.releaseToo}. */
  holdToo: string | null;
  /** The next request for a path beginning so is cut off, once. */
  drop: string | null;
  /** Every request for a path beginning so is cut off. */
  dropEvery: string | null;
  /** Whether a request for this path is answered with the game's page and a 200, as the host does for a name it does not have. */
  pageInstead: ((path: string) => boolean) | null;
  /** The file to answer this path with, when parts of the host still have another build of it. */
  otherInstead: ((path: string) => string | null) | null;
  /** Every request for the held path that arrived while it was held. */
  readonly heldRequests: number[];
  /** How often each path was answered with a file, not a "you have it". */
  readonly given: Map<string, number>;
  release(): void;
  releaseToo(): void;
  close(): Promise<void>;
}

async function startServer(initialRoot: string): Promise<Server> {
  const parked: Array<() => void> = [];
  const parkedToo: Array<() => void> = [];
  const state: Server = {
    root: initialRoot,
    hold: null,
    holdToo: null,
    drop: null,
    dropEvery: null,
    pageInstead: null,
    otherInstead: null,
    heldRequests: [],
    given: new Map(),
    release() {
      state.hold = null;
      for (const answer of parked.splice(0)) answer();
    },
    releaseToo() {
      state.holdToo = null;
      for (const answer of parkedToo.splice(0)) answer();
    },
    close: () => new Promise<void>((resolve) => http_.close(() => resolve())),
  };
  const http_ = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', ORIGIN);
    const root = state.root;
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (url.pathname === '/' || url.pathname === '') file = path.join(root, 'index.html');
    if (state.pageInstead?.(url.pathname)) file = path.join(root, 'index.html');
    else file = state.otherInstead?.(url.pathname) ?? file;
    const answer = (): void => {
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        if (url.pathname.startsWith('/assets/')) {
          res.writeHead(404).end('gone with the last deploy');
          return;
        }
        file = path.join(root, 'index.html');
      }
      // What the live host sends for **every** file, hashed assets included —
      // measured on landofgoodplaces.blockstack.ing, 15 Nov 2026: `public,
      // max-age=0, must-revalidate` and an ETag. So a browser revalidates each
      // one, and a file it already has costs a request and a 304 rather than
      // nothing. That matters here twice: it is the real cost of a download,
      // and it is what lets a held file hold an install of a build this
      // profile has downloaded before (phase 4 installs the same build as
      // phase 2; workbox fetches a hashed file with the HTTP cache allowed).
      const stat = fs.statSync(file);
      const etag = `"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}"`;
      const headers = {
        'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'public, max-age=0, must-revalidate',
        etag,
      };
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers).end();
        return;
      }
      state.given.set(url.pathname, (state.given.get(url.pathname) ?? 0) + 1);
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(res);
    };
    if (state.dropEvery !== null && url.pathname.startsWith(state.dropEvery)) {
      req.socket.destroy();
      return;
    }
    if (state.drop !== null && url.pathname.startsWith(state.drop)) {
      state.drop = null;
      req.socket.destroy();
      return;
    }
    if (state.hold !== null && url.pathname === state.hold) {
      state.heldRequests.push(Date.now());
      parked.push(answer);
      return;
    }
    if (state.holdToo !== null && url.pathname === state.holdToo) {
      parkedToo.push(answer);
      return;
    }
    answer();
  });
  await new Promise<void>((resolve) => http_.listen(PORT, '127.0.0.1', () => resolve()));
  return state;
}

// ------------------------------------------------------------------ probing

type GateState = 'down' | 'asking' | 'getting';

interface Reading {
  /** The entry chunk the page is executing right now. */
  readonly entry: string;
  /** The service worker script controlling the page, or `none`. */
  readonly controller: string;
  readonly waiting: boolean;
  readonly installing: boolean;
  /** Down; up with its button live ("Take me there!"); or up and on its way ("Getting it…"). */
  readonly gate: GateState;
}

/**
 * Reads the page. Retried, because the page may be navigating underneath us —
 * which is the *expected* state of affairs when the new build is adopted, since
 * that reloads the tab.
 */
async function read(page: Page): Promise<Reading> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.evaluate(async () => {
        const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
        const registration = await navigator.serviceWorker?.getRegistration();
        const controllerUrl = navigator.serviceWorker?.controller?.scriptURL ?? '';
        const gate = document.querySelector<HTMLElement>('.update-gate');
        const button = gate?.querySelector<HTMLButtonElement>('.update-gate-go');
        const up = gate?.dataset.show === 'true';
        return {
          entry: script ? script.src.split('/').pop() ?? '' : '',
          controller: controllerUrl ? controllerUrl.split('/').pop() ?? '' : 'none',
          waiting: !!registration?.waiting,
          installing: !!registration?.installing,
          gate: (!up ? 'down' : button?.disabled ? 'getting' : 'asking') as GateState,
        };
      });
    } catch (error) {
      if (attempt >= 40) throw error;
      await page.waitForTimeout(250);
    }
  }
}

/** Fails loudly rather than returning false — every one of these is the check. */
function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** What the page did, from the outside: every boot of the game and every navigation. */
interface Watch {
  /** `Date.now()` of each "park seed" line — `main.ts`'s `boot()` starting a park. */
  readonly boots: number[];
  /** `Date.now()` of each main-frame navigation. */
  readonly navigations: number[];
  /** What the page has asked for and not had yet: what a page that never came up was waiting on. */
  unanswered(): string[];
  /** What failed to come, and what the page itself complained of. */
  readonly wrong: string[];
}

function watch(page: Page): Watch {
  const open = new Map<object, number>();
  const seen: Watch = {
    boots: [],
    navigations: [],
    wrong: [],
    unanswered: () => [...open].map(([request, at]) => `${(request as { url(): string }).url()} (${((Date.now() - at) / 1000).toFixed(1)}s)`),
  };
  page.on('request', (request) => void open.set(request, Date.now()));
  page.on('requestfinished', (request) => void open.delete(request));
  page.on('requestfailed', (request) => {
    open.delete(request);
    seen.wrong.push(`${request.url()}: ${request.failure()?.errorText ?? 'failed'}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) seen.wrong.push(`${response.url()}: ${response.status()}`);
  });
  page.on('console', (message) => {
    if (/park seed \d+/.test(message.text())) seen.boots.push(Date.now());
    if (message.type() === 'error') seen.wrong.push(message.text());
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.navigations.push(Date.now());
  });
  return seen;
}

const since = (times: readonly number[], from: number): number => times.filter((t) => t >= from).length;

// ------------------------------------------------------------------ run

/** How long the page waits before each time it opens itself again: `index.html` says, and is asked. */
const WAITS_S = /var WAITS_S = \[([\d, ]+)\]/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))?.[1]?.split(',').map(Number) ?? [];
/** And how long before the next, once the card is up. */
const LATER_S = Number(/var LATER_S = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))?.[1]);
/** How long a park may take to be open on a runner with no graphics card. */
const OPEN_WITHIN_MS = 240_000;

/**
 * **The host answers a file's name with the game's page, and says 200** — seen
 * live on 29 Dec 2026, just after a release. A first visit, each in a profile
 * of its own, on a link that goes straight into the park:
 *
 * - wrong on the first opening only: the park must open with nobody pressing.
 *   Once for each step of the boot that fetches: the park file, the models'
 *   script (the one that was wrong that day), the game's own, a model, and the
 *   physics engine;
 * - the park file of another build on the first opening: the same;
 * - wrong as she sets off with somebody she has just made: she is not asked to
 *   make her again;
 * - wrong for longer than `WAITS_S`: the card is up and says it goes on trying,
 *   and once the host is right the park opens, with nobody pressing;
 * - wrong while the worker is storing the game: nothing wrong may be kept;
 * - kept by an older worker already: thrown out, and the park opens.
 */
async function filesAnsweredWithThePage(engine: string, server: Server, a: Build, b: Build, buildRoot: string, say: (line: string) => void): Promise<void> {
  assert(WAITS_S.length > 0 && LATER_S > Math.max(...WAITS_S), 'index.html no longer says how long it waits before it opens the page again');
  const url = `${ORIGIN}/spawn?pos=0,30&seed=${SUPPORTED_PARK_SEEDS[0]}`;
  const visit = async (what: string, run: (page: Page, opened: () => number) => Promise<void>): Promise<void> => {
    const context = await launch(engine, fs.mkdtempSync(path.join(buildRoot, `profile-${engine}-`)));
    const page = await context.newPage();
    let opened = 0;
    page.on('request', (request) => {
      if (request.isNavigationRequest()) opened += 1;
    });
    const said: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') said.push(message.text().split('\n')[0] ?? '');
    });
    const began = Date.now();
    try {
      await run(page, () => opened);
      say(`>>> 1. ${what}: opened ${opened} time(s), ${((Date.now() - began) / 1000).toFixed(1)}s`);
    } catch (error) {
      say(`>>> 1. ${what}: the page said ${said.slice(-6).join(' | ') || 'nothing'}`);
      throw error;
    } finally {
      server.pageInstead = null;
      server.otherInstead = null;
      await context.close();
    }
  };
  /** Until the park (or on `PAGE`, "How many players?" or the character creator) is open, or the card is up. */
  const settled = async (page: Page): Promise<'open' | 'card' | 'neither'> => {
    const until = Date.now() + OPEN_WITHIN_MS;
    for (;;) {
      const now = await page
        .evaluate(() => (document.querySelector('.boot-again, .park-unavailable') ? 'card' : document.querySelector('.charcreate, .start-screen') || (document.querySelector('#boot-splash.hidden') && document.querySelector('.hud-bar')) ? 'open' : 'neither'))
        .catch(() => 'neither' as const);
      if (now !== 'neither' || Date.now() > until) return now as 'open' | 'card' | 'neither';
      await page.waitForTimeout(250);
    }
  };
  const named = (start: string, end = '.js'): string => {
    const [file, more] = fs.readdirSync(path.join(a.dir, 'assets')).filter((name) => name.startsWith(start) && name.endsWith(end));
    assert(file !== undefined && more === undefined, `not one file of the build is ${start}…${end}: ${file}, ${more}`);
    return `/assets/${file}`;
  };
  const wrong = {
    'the worker itself': '/sw.js',
    'its park file': `/${parkFileName(SUPPORTED_PARK_SEEDS[0] ?? 0)}`,
    "the models' script": named('models-'),
    "the game's script": named('Game-'),
    'a model': named('welcomeSign-', '.glb'),
    'the physics engine': named('rapier_wasm3d_bg-', '.wasm'),
  };
  for (const [what, file] of Object.entries(wrong)) {
    await visit(`${what} answered with the page on the first opening`, async (page, opened) => {
      let given = 0;
      server.pageInstead = (asked) => asked === file && opened() <= 1 && ++given > 0;
      await page.goto(url, { waitUntil: 'commit' });
      const end = await settled(page);
      assert(given > 0, `1. ${file} was never asked for, so a wrong answer was not exercised`);
      assert(end === 'open', `1. ${what} was answered with the page once, and she is left with ${end === 'card' ? 'the card' : 'the splash'}: nothing tried again`);
    });
  }
  // The other half of the same few minutes (issue #1015): new code, and the last release's park.
  await visit("the other build's park file on the first opening", async (page, opened) => {
    const park = wrong['its park file'];
    let given = 0;
    server.otherInstead = (asked) => (asked === park && opened() <= 1 && ++given > 0 ? path.join(b.dir, park) : null);
    await page.goto(url, { waitUntil: 'commit' });
    const end = await settled(page);
    assert(given > 0 && end === 'open', `1. the park file was another build's once (${given}), and she has ${end}, not her park`);
  });
  await visit('the physics engine answered with the page as she sets off with somebody she has just made', async (page, opened) => {
    server.pageInstead = (asked) => asked === wrong['the physics engine'] && opened() <= 1;
    await page.goto(PAGE, { waitUntil: 'commit' });
    // "How many players?" comes first (`ui/StartScreen.ts`).
    await page.click('.start-one');
    await page.fill('.charcreate-name-input', 'Zed');
    await page.click('.charcreate-go');
    const until = Date.now() + OPEN_WITHIN_MS;
    while (opened() < 2 && Date.now() < until) await page.waitForTimeout(250);
    assert(opened() > 1, '1. the park she set off for never asked for the engine again');
    const carriedOn = (): Promise<string> =>
      page
        .evaluate(() =>
          document.querySelector('.start-screen, .charcreate, .slot-picker, .boot-again, .problem') ? 'asked again' : document.querySelector('#boot-splash.hidden') ? (/"name":"([^"]*)"/.exec(sessionStorage.getItem('lgp:slotIntent') ?? '')?.[1] ?? 'the park is here') : 'not yet',
        )
        .catch(() => 'not yet');
    let end = await carriedOn();
    while (end === 'not yet' && Date.now() < until) {
      await page.waitForTimeout(100);
      end = await carriedOn();
    }
    assert(end === 'Zed', `1. she made Zed, a file did not come, and the page opened itself again: ${end}`);
  });
  const file = wrong["the models' script"];
  await visit("the models' script answered with the page for longer than it waits", async (page, opened) => {
    server.pageInstead = (asked) => asked === file;
    await page.goto(url, { waitUntil: 'commit' });
    const end = await settled(page);
    await page.waitForTimeout(3000);
    assert(end === 'card' && opened() === 1 + WAITS_S.length, `1. a file wrong every time: opened ${opened()} time(s), not ${1 + WAITS_S.length}, and she has ${end}, not the card`);
    assert(/by itself/.test(await page.locator('#boot-splash').innerText()), '1. the card does not say that it goes on trying');
    server.pageInstead = null;
    const until = Date.now() + LATER_S * 1000 + OPEN_WITHIN_MS;
    while ((opened() === 1 + WAITS_S.length || (await settled(page)) !== 'open') && Date.now() < until) await page.waitForTimeout(250);
    assert((await settled(page)) === 'open', '1. every file is right again, and she is still at the card: it stopped trying');
  });
  await visit('each file comes once, then none, and she opens it with no connection', async (page) => {
    server.given.clear();
    const all = async (): Promise<number> =>
      page.evaluate(async () => {
        let kept = 0;
        for (const name of await caches.keys()) kept += (await (await caches.open(name)).keys()).length;
        return kept;
      });
    // Its list, less the page itself, which it carries. Every file the build made is in it, by name: a count alone moves
    // whenever the build's scripts are bundled differently.
    const listed = new Set([...fs.readFileSync(path.join(a.dir, 'sw.js'), 'utf8').matchAll(/["'`]?url["'`]?:\s*["'`]([^"'`]+)/g)].map(([, name]) => name));
    const files = listed.size - 1;
    const made = fs.readdirSync(path.join(a.dir, 'assets'));
    const unlisted = made.filter((name) => !listed.has(`assets/${name}`));
    assert(made.length > 0 && listed.has('index.html') && unlisted.length === 0, `1. the worker's list of ${files} files lacks ${unlisted.length} of the build's ${made.length}, so storing all of them was not exercised: ${unlisted.slice(0, 5).join(', ')}`);
    await page.goto(PAGE, { waitUntil: 'commit' });
    assert((await settled(page)) === 'open', '1. a first visit did not open');
    const until = Date.now() + 120_000;
    while ((await all()) < files && Date.now() < until) await page.waitForTimeout(500);
    assert((await all()) === files, `1. two minutes on, the worker has ${await all()} of the ${files} files: she could not open it with no connection`);
    const often = [...server.given].filter(([asked, times]) => times > 1 && asked !== '/version.txt');
    assert(often.length === 0, `1. downloaded more than once on a first visit: ${often.map(([asked, times]) => `${asked} x${times}`).join(', ')}`);
    say(`>>> 1. a first visit: ${files} files stored, ${server.given.size} asked for, each once`);

    server.given.clear();
    await page.goto(PAGE, { waitUntil: 'commit' });
    assert((await settled(page)) === 'open', '1. a second visit did not open');
    await page.waitForTimeout(3000);
    // Its two questions whether there is a newer build: ours, and the browser's own about the worker.
    const again = [...server.given.keys()].filter((asked) => asked !== '/version.txt' && asked !== '/sw.js');
    assert(again.length === 0, `1. downloaded again on a second visit: ${again.join(', ')}`);

    server.dropEvery = '/';
    await page.goto(PAGE, { waitUntil: 'commit' });
    const end = await settled(page);
    server.dropEvery = null;
    assert(end === 'open', `1. everything is stored, the host is gone, and she has ${end}, not the game`);
  });
  // What a browser with them does whose settings refuse them to a page: Chromium with all cookies blocked, and a page that may not even look.
  const none: Record<string, () => void> = {
    'has no worker at all': () => Reflect.deleteProperty(Navigator.prototype, 'serviceWorker'),
    'refuses its workers to this page': () => {
      const refuse = (): Promise<never> => Promise.reject(new DOMException('The user denied permission to use Service Worker.', 'NotSupportedError'));
      Object.assign(ServiceWorkerContainer.prototype, { register: refuse, getRegistration: refuse, getRegistrations: refuse });
    },
    'throws when asked for its workers': () => {
      Object.defineProperty(Navigator.prototype, 'serviceWorker', {
        configurable: true,
        get() {
          throw new DOMException('Service worker is disabled here.', 'SecurityError');
        },
      });
    },
  };
  for (const [what, rig] of Object.entries(none)) {
    await visit(`a browser that ${what}`, async (page, opened) => {
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(String(error)));
      await page.addInitScript(rig);
      server.given.clear();
      await page.goto(url, { waitUntil: 'commit' });
      assert((await settled(page)) === 'open', `1. where the browser ${what} the park does not open`);
      const often = [...server.given].filter(([asked, times]) => times > 1 && asked !== '/version.txt');
      assert(opened() === 1 && often.length === 0 && !server.given.has('/sw.js') && thrown.length === 0, `1. where the browser ${what}: opened ${opened()} time(s), more than once ${often.map(([asked]) => asked).join(', ') || 'nothing'}, thrown ${thrown.join(' | ') || 'nothing'}`);
    });
  }
  await visit('the page given for a file while the worker stores the rest', async (page, opened) => {
    const later = named('libraryRoom-', '.glb');
    const kept = (): Promise<{ all: number; pages: string[]; has: boolean }> =>
      page.evaluate(async (wanted) => {
        const asked: string[] = [];
        const pages: string[] = [];
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          // All at once: one after another, each waits its turn on a page that is drawing a park.
          await Promise.all(
            (await cache.keys()).map(async (request) => {
              const { pathname } = new URL(request.url);
              asked.push(pathname);
              if ((await (await cache.match(request))?.text())?.startsWith('<!doctype html>')) pages.push(pathname);
            }),
          );
        }
        return { all: asked.length, pages, has: asked.includes(wanted) };
      }, later);
    let asked = 0;
    server.pageInstead = (each) => each === later && ++asked > 0;
    // As far as the character creator: with no graphics card in here, a drawn park holds up everything asked of its page.
    await page.goto(PAGE, { waitUntil: 'commit' });
    assert((await settled(page)) === 'open', '1. the park did not open though every answer the page itself had was right');
    const until = Date.now() + 120_000;
    while (asked < 1 && Date.now() < until) await page.waitForTimeout(250);
    assert(asked > 0, `1. the worker never asked for ${later}, so storing a wrong answer was not exercised`);
    await page.waitForTimeout(3000);
    const during = await kept();
    assert(during.pages.length === 0 && !during.has, `1. the worker kept the game's page as ${during.pages.join(', ')}: she gets it on every visit`);
    // The host is itself again: the next look stores what is missing, and the worker
    // says when it has it all. Its word is waited for, and the store read once after
    // it. Looking again and again did not do: a look begun just before the file came
    // took a minute and more to read the rest on a runner with no graphics card, and
    // ran past the limit with an answer from before it (31 Dec 2026).
    server.pageInstead = null;
    await page.addInitScript((allStored) => {
      navigator.serviceWorker.addEventListener('message', ({ data }) => {
        if ((data as { type?: unknown } | null)?.type === allStored) Object.assign(window, { lgpAllStored: true });
      });
    }, ALL_STORED);
    await page.reload({ waitUntil: 'commit' });
    const said = await page
      .waitForFunction(() => 'lgpAllStored' in window, null, { polling: 250, timeout: Math.max(1, until + 60_000 - Date.now()) })
      .then(() => true, () => false);
    const after = await kept();
    assert(said && after.has && after.pages.length === 0, `1. with the right answers back, the worker ${said ? 'said' : 'never said'} it has everything: ${after.all} files, the one it lacked ${after.has}, wrong ones ${after.pages.length}`);
    // And one kept before there was a digest to refuse it by.
    // The page is up first: one still starting opens itself again for this one's sake.
    assert((await settled(page)) === 'open', '1. with the right answers back the park did not open');
    await page.evaluate(async (script) => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        if (await cache.match(script)) await cache.put(script, new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
      }
      // WebKit hands a page opened again within a second the script it still has in its
      // memory, and never asks the worker. A request of another kind puts that out.
      await fetch(script, { cache: 'no-cache' });
    }, file);
    const before = opened();
    await page.reload({ waitUntil: 'commit' });
    assert((await settled(page)) === 'open' && opened() > before + 1, `1. a worker that has kept the page as ${file} gives it her on every visit (opened ${opened() - before} time(s))`);
  });
}

interface Outcome {
  readonly engine: string;
  readonly trace: string[];
  readonly failure: Error | null;
}

/** How long {@link runEngine}'s `drawn` waits for a page to have built its shaders. */
const DRAWN_WITHIN_MS = 180_000;

async function launch(engine: string, profile: string): Promise<BrowserContext> {
  const type = ENGINES[engine];
  assert(type !== undefined, `unknown engine "${engine}" — expected one of ${Object.keys(ENGINES).join(', ')}`);
  return type.launchPersistentContext(profile, {
    headless: !process.env.HEADED,
    ...(engine === 'chromium'
      ? {
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
          ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
        }
      : {}),
  });
}

/**
 * Which phases run. All of them, always, unless `UPDATE_ADOPTION_PHASES` names
 * a subset (`2,4`) — which exists so each phase can be proved red on its own
 * against an old tree, and is announced on stderr every time it is used.
 * Phase 1 is the returning player every other phase stands on, so it always
 * runs.
 */
const ALL_PHASES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
type Phase = (typeof ALL_PHASES)[number];
function phasesAsked(): ReadonlySet<Phase> {
  const asked = process.env.UPDATE_ADOPTION_PHASES;
  if (!asked) return new Set(ALL_PHASES);
  const picked = new Set<Phase>([1]);
  for (const part of asked.split(',')) {
    const n = Number(part.trim()) as Phase;
    assert(ALL_PHASES.includes(n), `UPDATE_ADOPTION_PHASES: no phase "${part}" (phases are ${ALL_PHASES.join(', ')})`);
    picked.add(n);
  }
  const skipped = ALL_PHASES.filter((n) => !picked.has(n));
  if (skipped.length > 0) {
    process.stderr.write(
      `check:update-adoption: UPDATE_ADOPTION_PHASES=${asked} — phase(s) ${skipped.join(', ')} SKIPPED, ` +
        'and this run asserts nothing about them.\n',
    );
  }
  return picked;
}

/**
 * One of the files her game cannot start without, asked of the build itself.
 * `src/main.ts` is the whole game's way in and keeps its name; a chunk named
 * by hand here (`InputSystem-`) had stopped being one, and nothing was dropped.
 */
function firstGameFile(build: Build): string {
  const [file, more] = fs.readdirSync(path.join(build.dir, 'assets')).filter((name) => name.startsWith('main-') && name.endsWith('.js'));
  assert(file !== undefined && more === undefined, `not one file of the build is main-….js: ${file}, ${more}`);
  return `/assets/${file}`;
}

async function runEngine(
  engine: string,
  server: Server,
  a: Build,
  b: Build,
  buildRoot: string,
  phases: ReadonlySet<Phase>,
): Promise<Outcome> {
  const trace: string[] = [];
  // Said as it happens too: a run cancelled at its time limit never reaches the end, where the trace is printed.
  const began = Date.now();
  trace.push = (...lines) => {
    for (const line of lines) process.stderr.write(`[${engine} ${((Date.now() - began) / 1000).toFixed(0)}s] ${line}\n`);
    return Array.prototype.push.apply(trace, lines);
  };
  const line = (label: string, reading: Reading, extra = ''): void => {
    trace.push(
      `${label.padEnd(40)}: ${reading.entry.padEnd(22)}` +
        ` sw=${reading.controller.padEnd(6)} installing=${String(reading.installing).padEnd(5)}` +
        ` waiting=${String(reading.waiting).padEnd(5)} gate=${reading.gate}${extra ? `  ${extra}` : ''}`,
    );
  };
  /** The build the page is on, and so the one every deploy moves away from. */
  let current = a;
  const other = (): Build => (current === a ? b : a);
  const deploy = (hold: boolean, label: string): Build => {
    const to = other();
    server.root = to.dir;
    server.hold = hold ? `/assets/${to.entry}` : null;
    server.heldRequests.length = 0;
    trace.push(`>>> ${label}: ${current.entry} -> ${to.entry}${hold ? ` (its download held at /assets/${to.entry})` : ''}`);
    return to;
  };

  await filesAnsweredWithThePage(engine, server, a, b, buildRoot, (line) => trace.push(line));
  const profile = fs.mkdtempSync(path.join(buildRoot, `profile-${engine}-`));
  const context = await launch(engine, profile);
  const page = await context.newPage();
  const seen = watch(page);

  /** Polls the page until `done` holds or `ms` pass; returns the last reading either way. */
  const until = async (ms: number, done: (r: Reading) => boolean): Promise<Reading> => {
    const deadline = Date.now() + ms;
    let reading = await read(page);
    while (!done(reading) && Date.now() < deadline) {
      await page.waitForTimeout(250);
      reading = await read(page);
    }
    return reading;
  };

  /** Waits until the page's last navigation has started a park, and says whether it did. */
  const bootedSinceLastNavigation = async (): Promise<boolean> => {
    const deadline = Date.now() + 15_000;
    const started = (): boolean => (seen.boots.at(-1) ?? 0) >= (seen.navigations.at(-1) ?? 0);
    while (!started() && Date.now() < deadline) await page.waitForTimeout(250);
    return started();
  };

  /**
   * She is playing: a key pressed once the page can notice it.
   *
   * **Only once the page can notice the touch.** A wait for a new entry chunk
   * ends the moment the new build's entry script is in the DOM, which is as
   * soon as the adoption's reload has parsed its HTML — long before the page
   * starts `watchForFirstTouch`. A key pressed in that gap is pressed at
   * nothing: the page stays "untouched", adopts the next deploy on its own, and
   * this went red on PR #721's 1648d36a for a race of its own, not the app's.
   * The watch now starts as the park starts to load (`update-adoption.ts`,
   * "before the park has started"), so the park's own boot line is the sign it
   * is on.
   */
  const startPlaying = async (): Promise<number> => {
    assert(await bootedSinceLastNavigation(), 'the page never started its park, so there was nothing to be playing');
    await page.keyboard.press('Shift');
    return Date.now();
  };

  /**
   * **The page has nothing left to draw.** No graphics card in here: the park's
   * shaders are built on the processor, and a page sent somewhere while a
   * minute of that is queued up stands waiting for it, the next page with it.
   * Seen 28 Dec 2026: most runs of phases 4 and 6 "never answered", with the
   * worker and its caches all answering; 0 of 4 with a graphics card. A slow
   * picture is not an update that never came, so it is waited out first.
   *
   * Steady, not fast: ten frames together, none over a second or three times
   * the shortest of them. Asked for ten under a second it waited for ever on
   * CI, where no frame of the park is that quick (28 Dec 2026: cancelled at its
   * 25 minutes, having said nothing).
   */
  const drawn = async (): Promise<void> => {
    const frames = await page.evaluate(
      (most) =>
        new Promise<{ steady: boolean; last: number[] }>((done) => {
          const began = performance.now();
          let last = began;
          let recent: number[] = [];
          const frame = (now: number): void => {
            recent = [...recent, Math.round(now - last)].slice(-10);
            last = now;
            const steady = recent.length === 10 && Math.max(...recent) <= Math.max(1000, 3 * Math.min(...recent));
            if (steady || now - began > most) done({ steady, last: recent });
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }),
      DRAWN_WITHIN_MS,
    );
    assert(frames.steady, `the page never drew at a steady pace in ${DRAWN_WITHIN_MS / 1000}s; its last frames took ${frames.last.join(', ')} ms`);
  };

  /**
   * **A first file that never arrives** (a server that is down): the page opens
   * itself again as often as `WAITS_S` says and puts up the card; not once with no connection and no
   * worker, nor where the browser refuses it anywhere to count.
   */
  const opensAgainOnlySoOften = async (): Promise<void> => {
    const first = firstGameFile(a);
    const cases = [
      { what: 'a file that never arrives', opens: 1 + WAITS_S.length, rig: () => {} },
      { what: 'the same with no connection and no worker', opens: 1, rig: () => (Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }), Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')) },
      {
        what: 'the same with storage refused',
        opens: 1,
        rig: () => Object.defineProperty(window, 'sessionStorage', { get: () => { throw new DOMException('refused', 'SecurityError'); } }),
      },
    ];
    server.dropEvery = first;
    for (const { what, opens, rig } of cases) {
      const alone = await page.context().newPage();
      await alone.addInitScript(rig);
      let opened = 0;
      let dropped = Date.now();
      alone.on('request', (request) => {
        if (!request.isNavigationRequest()) return;
        opened += 1;
        dropped = Date.now();
      });
      alone.on('requestfailed', () => (dropped = Date.now()));
      await alone.goto(PAGE, { waitUntil: 'commit' });
      // Until nothing more has happened for longer than it ever waits: it has stopped, or it never will.
      const until = Date.now() + 90_000;
      while (Date.now() < until && opened <= opens && Date.now() - dropped < Math.max(...WAITS_S) * 1000 + 3000) await alone.waitForTimeout(100);
      const splash = await alone.locator('#boot-splash').isVisible();
      await alone.close();
      trace.push(`>>> 1. ${what}: opened ${opened} time(s), splash ${splash}`);
      assert(opened === opens, `1. ${what}: the page opened ${opened} time(s), not ${opens}`);
      assert(splash, `1. ${what}: she is not left at the splash`);
    }
    server.dropEvery = null;
  };

  /** What `version-check.ts`'s two-minute poll does when it sees a new version, minus the two minutes. */
  const poll = (): Promise<void> =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      void registration?.update();
    });

  /**
   * The shared middle of phases 2 and 4: a reload has just happened with the
   * new build's download held. The gate must be up and on its way, the old park
   * must not have started, a key press must change nothing, and releasing the
   * download must land the page on `to` with nobody pressing the button.
   */
  const heldReloadLandsOn = async (to: Build, reloadedAt: number, label: string): Promise<void> => {
    const from = current;
    const held = await until(GATE_UP_WITHIN_MS, (r) => r.gate !== 'down');
    line(`${label}: download held`, held, `old park booted=${since(seen.boots, reloadedAt)}`);
    assert(
      held.entry === from.entry,
      `${label}: expected the old build ${from.entry} while the new one's download is held, got ${held.entry}`,
    );
    assert(
      held.gate === 'getting',
      `${label}: one reload after the deploy and the gate is "${held.gate}" — nothing on screen says a new park ` +
        `is coming, so she starts playing the old one while it downloads (the 15 Nov report). Expected the gate up ` +
        `and "Getting it…" within ${GATE_UP_WITHIN_MS / 1000}s, as soon as version.txt answers.`,
    );
    assert(
      since(seen.boots, reloadedAt) === 0,
      `${label}: the old park started (${since(seen.boots, reloadedAt)} boot line(s) after the reload) while a newer ` +
        'build was known to be on its way — the boot should wait for it, bounded',
    );

    // The download has to be parked on the held file before anything below
    // means "during a slow download" — see `HELD_REQUEST_WITHIN_MS`.
    const heldDeadline = reloadedAt + HELD_REQUEST_WITHIN_MS;
    while (server.heldRequests.length === 0 && Date.now() < heldDeadline) await page.waitForTimeout(50);
    assert(
      server.heldRequests.length > 0,
      `${label}: the download was never actually held — no request for ${server.hold} arrived within ` +
        `${HELD_REQUEST_WITHIN_MS / 1000}s of the reload, so this proved nothing`,
    );
    // Phase 4's download starts before its reload, so it may be held already.
    const heldAfter = (server.heldRequests[0] ?? reloadedAt) - reloadedAt;
    const heldSince = heldAfter < 0 ? 'held since before the reload' : `held from ${heldAfter} ms after the reload`;

    // She touches the screen while it downloads. On the old flow this is the
    // moment the adoption became a question she then had to answer.
    await page.keyboard.press('Shift');
    await page.waitForTimeout(HELD_FOR_MS);
    const touched = await read(page);
    line(
      `${label}: touched, still held`,
      touched,
      `old park booted=${since(seen.boots, reloadedAt)}; ${heldSince}`,
    );
    assert(
      touched.entry === from.entry && touched.gate === 'getting',
      `${label}: a key press during the download changed the page: ${JSON.stringify(touched)}`,
    );
    // Asked again, now, and not only above: the gate goes up the instant
    // `version.txt` answers, which is before an old park that *was* booting
    // underneath it would have logged a line. Proved 15 Nov 2026 by taking the
    // boot's wait out of `bootstrap.ts`: the first reading said 0 and passed.
    // The old park boots in well under HELD_FOR_MS (visit 2 measures it), so a
    // 0 here means it was held for the whole download, not merely early.
    assert(
      since(seen.boots, reloadedAt) === 0,
      `${label}: the old park started under the gate (${since(seen.boots, reloadedAt)} boot line(s) during the ` +
        `held download) — the boot should wait for the new build, bounded, not race it`,
    );

    server.release();
    trace.push(`>>> ${label}: download released`);
    const after = await until(ADOPT_TIMEOUT_MS, (r) => r.entry === to.entry);
    line(`${label}: after the download`, after);
    assert(
      after.entry === to.entry,
      `${label}: a returning player is STILL executing ${after.entry} ${ADOPT_TIMEOUT_MS / 1000}s after the download ` +
        `finished; the deployed build is ${to.entry}. waiting=${after.waiting} gate=${after.gate} sw=${after.controller}.`,
    );
    assert(
      after.controller === 'sw.js',
      `${label}: the new build is running but no service worker controls it (sw=${after.controller}) — ` +
        'offline play would be broken even though the version is right',
    );
    // The new build boots its park — the adoption was not a dead end.
    assert(await bootedSinceLastNavigation(), `${label}: the page reached ${to.entry} but its park never started booting`);
    current = to;
  };

  let failure: Error | null = null;
  try {
    // ---- 1. A returning player: two visits on the old build, worker installed.
    // First, when opening again is no cure it must stop, and leave her the splash.
    await opensAgainOnlySoOften();
    // One of the game's first files is cut off on the way: the page must open
    // itself again (`index.html`), or nothing of the game ever runs.
    server.drop = firstGameFile(a);
    await page.goto(PAGE, { waitUntil: 'load' });
    await until(20_000, () => seen.boots.length > 0);
    assert(server.drop === null, '1. no first file was asked for by the name dropped, so a dropped one was not exercised');
    assert(seen.boots.length > 0, '1. one of the first files was dropped once, and her game never started');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    line('1. visit 1 (old build, SW installs)', await read(page));

    // Visit 2 with `version.txt` unanswered: the boot may wait for it, but only
    // for the bound.
    server.hold = '/version.txt';
    await drawn();
    const visit2At = Date.now();
    await page.reload({ waitUntil: 'load' });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    const askBound = ASK_SERVER_WITHIN_MS + 8_000;
    while (since(seen.boots, visit2At) === 0 && Date.now() < visit2At + askBound) await page.waitForTimeout(100);
    const visit2 = await read(page);
    const bootedAfter = (seen.boots.find((t) => t >= visit2At) ?? Infinity) - visit2At;
    line('1. visit 2 (old build, SW controls)', visit2, `version.txt held; park booted after ${bootedAfter} ms`);
    assert(
      server.heldRequests.length > 0,
      'visit 2 never asked for version.txt, so the "server does not answer" case was not exercised',
    );
    assert(
      Number.isFinite(bootedAfter) && bootedAfter < askBound,
      `with version.txt unanswered the park had not booted ${askBound / 1000}s after the reload — a slow server ` +
        `must cost at most ASK_SERVER_WITHIN_MS (${ASK_SERVER_WITHIN_MS} ms), never hang the boot`,
    );
    server.release();

    // Without these two, everything below could pass while proving nothing:
    // an uncontrolled page picks up a new build on any reload, service worker
    // or no service worker.
    assert(visit2.entry === a.entry, `visit 2 was executing ${visit2.entry}, expected the old build's ${a.entry}`);
    assert(
      visit2.controller !== 'none',
      'no service worker was controlling the page before the deploy — this run was not a ' +
        'returning player at all, and could not have observed the bug',
    );

    // ---- 2. The deploy, a slow download, and ONE ordinary reload.
    if (phases.has(2)) {
      await drawn();
      const to = deploy(true, '2. deploy');
      const reloadedAt = Date.now();
      await page.reload({ waitUntil: 'load' });
      await heldReloadLandsOn(to, reloadedAt, '2. one reload');
    }

    // ---- 3. A deploy while she is playing: ask, never yank.
    //
    // `skipWaiting: true` in the worker looks like the cheap way to make a
    // reload adopt the new build, and it would be **wrong**: it swaps the
    // precache under a page that is playing, so the next lazy chunk the park
    // generator asks for is already gone. (Nor does it make a reload go green:
    // measured 14 Nov 2026, the reload stays on the old build, because its own
    // navigation is answered by the old worker before the new one installs.)
    // The rule is "nobody has touched this page yet", so touch it, deploy
    // again, and prove the page now *waits* — gate up, ride intact.
    if (phases.has(3)) {
      const playingAt = await startPlaying();
      const to = deploy(false, '3. deploy while playing');
      await poll();
      await until(8_000, (r) => r.gate !== 'down');
      await page.waitForTimeout(4_000);
      const playing = await read(page);
      line('3. mid-play deploy (must ask first)', playing, `navigations=${since(seen.navigations, playingAt)}`);
      assert(
        playing.entry === current.entry && since(seen.navigations, playingAt) === 0,
        `the page swapped itself to ${playing.entry} (or reloaded: ${since(seen.navigations, playingAt)} navigation(s)) ` +
          'while someone was playing, without being asked. That loses whatever ride she was on, and it is what ' +
          '`skipWaiting: true` does.',
      );
      assert(
        playing.gate === 'asking',
        `a deploy landed mid-play and the update gate is "${playing.gate}", not asking — she would be left on the ` +
          'old build with nothing offering her the new one',
      );

      // The button a finger presses still has to work, and it is the same code
      // path the untouched page takes automatically.
      await page.click('.update-gate-go');
      const pressed = await until(ADOPT_TIMEOUT_MS, (r) => r.entry === to.entry);
      line('3. after pressing "Take me there!"', pressed);
      assert(
        pressed.entry === to.entry,
        `"Take me there!" was pressed and the page is still executing ${pressed.entry}, not the deployed ${to.entry}`,
      );
      current = to;
    }

    // ---- 7. A host that is half way through a release.
    if (phases.has(7)) {
      await drawn();
      const playingAt = await startPlaying();
      const to = deploy(false, '7. deploy, a host half way through it');
      let given = 0;
      server.pageInstead = (asked) => asked === `/assets/${to.entry}` && ++given > 0;
      const triedAndGaveUp = async (what: string, from: number): Promise<Reading> => {
        const until = Date.now() + 60_000;
        while (given <= from && Date.now() < until) await page.waitForTimeout(100);
        assert(given > from, `7. ${what}: the new worker never asked for ${to.entry}, so a half-released host was not exercised`);
        await page.waitForTimeout(3_000);
        const reading = await read(page);
        line(`7. ${what}`, reading, `navigations=${since(seen.navigations, playingAt)}`);
        assert(!reading.waiting && !reading.installing && reading.entry === current.entry, `7. ${what}: a new build with a wrong file in it was taken: ${JSON.stringify(reading)}`);
        return reading;
      };
      await poll();
      const playing = await triedAndGaveUp('playing, half the host is old', 0);
      assert(playing.gate === 'down' && since(seen.navigations, playingAt) === 0, `7. her game was disturbed: ${JSON.stringify(playing)}`);
      // The host has none of the build she is playing any more: her worker does.
      const hers = fs.readdirSync(path.join(current.dir, 'assets')).filter((name) => name.endsWith('.js') && !fs.existsSync(path.join(to.dir, 'assets', name)));
      const lost = await page.evaluate(async (names) => {
        const gone: string[] = [];
        for (const name of names) if (!(await fetch(`/assets/${name}`)).headers.get('content-type')?.includes('javascript')) gone.push(name);
        return gone;
      }, hers);
      assert(hers.length > 0 && lost.length === 0, `7. ${lost.length} of the ${hers.length} scripts only her build has are gone from under her: ${lost.join(', ')}`);

      const before = given;
      const reloadedAt = Date.now();
      await page.reload({ waitUntil: 'load' });
      const bound = FETCH_NEW_BUILD_WITHIN_MS + 15_000;
      while (since(seen.boots, reloadedAt) === 0 && Date.now() < reloadedAt + bound) await page.waitForTimeout(100);
      assert(since(seen.boots, reloadedAt) === 1, `7. she reloaded while the host was half way through a release, and in ${bound / 1000}s no park opened`);
      const again = await triedAndGaveUp('reloaded, half the host is old', before);
      assert(again.gate === 'down', `7. her park opened under a gate that is "${again.gate}"`);

      server.pageInstead = null;
      const onceMoreAt = await startPlaying();
      await poll();
      const offered = await until(ADOPT_TIMEOUT_MS, (r) => r.gate === 'asking');
      line('7. the host whole again', offered);
      assert(offered.gate === 'asking' && since(seen.navigations, onceMoreAt) === 0, `7. every file is right again, and she is not offered the new build: ${JSON.stringify(offered)}`);
      await page.click('.update-gate-go');
      const taken = await until(ADOPT_TIMEOUT_MS, (r) => r.entry === to.entry);
      assert(taken.entry === to.entry && taken.controller === 'sw.js', `7. she took the new build and is on ${JSON.stringify(taken)}`);
      current = to;
    }

    // ---- 4. A reload that lands while the new build is still downloading.
    if (phases.has(4)) {
      const playingAt = await startPlaying();
      const to = deploy(true, '4. deploy while playing');
      // The poll again — and this time the download it starts is held, so it
      // is still in flight when she reloads.
      await poll();
      const downloading = await until(10_000, (r) => r.installing);
      line('4. playing, download in flight', downloading, `navigations=${since(seen.navigations, playingAt)}`);
      assert(downloading.installing, 'the new build never started installing, so there was nothing to reload into the middle of');
      assert(
        downloading.entry === current.entry && downloading.gate === 'down' && since(seen.navigations, playingAt) === 0,
        `while she plays and the new build is still downloading, nothing may change under her: ${JSON.stringify(downloading)}`,
      );
      await drawn();
      const reloadedAt = Date.now();
      await page.reload({ waitUntil: 'load' });
      await heldReloadLandsOn(to, reloadedAt, '4. reload mid-download');
    }

    // ---- 5. A download that does not finish in time: bounded, then it asks.
    if (phases.has(5)) {
      await drawn();
      const to = deploy(true, '5. deploy, download stalls');
      const later = fs.readdirSync(path.join(to.dir, 'assets')).filter((name) => name.endsWith('.js') && name !== to.entry && !fs.existsSync(path.join(current.dir, 'assets', name)));
      assert(later.length > 20, `5. the new build has only ${later.length} scripts of its own, so files coming together were not exercised`);
      server.holdToo = `/assets/${later[0]}`;
      const reloadedAt = Date.now();
      await page.reload({ waitUntil: 'load' });
      const waitingFor = await until(GATE_UP_WITHIN_MS, (r) => r.gate !== 'down');
      line('5. download stalled', waitingFor);
      assert(
        waitingFor.gate === 'getting',
        `5. the gate is "${waitingFor.gate}" one reload after a deploy; expected it up and on its way`,
      );
      // Two files are held, and neither may hold up the others: they come several at a time, and the bar shows it.
      const barAt = (): Promise<number> => page.evaluate(() => Number(document.querySelector<HTMLElement>('.update-gate-bar:not([hidden])')?.getAttribute('aria-valuenow') ?? -1));
      let bar = await barAt();
      while (bar < 90 && Date.now() < reloadedAt + FETCH_NEW_BUILD_WITHIN_MS / 2) {
        await page.waitForTimeout(100);
        bar = await barAt();
      }
      trace.push(`>>> 5. two files held, and the bar is at ${bar}%`);
      assert(bar >= 90 && bar < 100, `5. with two files held the bar on the gate is at ${bar}% (-1: there is none): one slow file holds up all the others`);
      // One of the two comes late: the wait starts again from there.
      await page.waitForTimeout(Math.max(0, reloadedAt + FETCH_NEW_BUILD_WITHIN_MS / 2 - Date.now()));
      server.releaseToo();
      const movedAt = Date.now();
      const giveUpBound = FETCH_NEW_BUILD_WITHIN_MS + 15_000;
      const gaveUp = await until(giveUpBound, (r) => r.gate === 'down');
      const stoodDownAfter = Date.now() - reloadedAt;
      const stillFor = Date.now() - movedAt;
      // The build she has must then actually start, not sit behind a dead gate.
      const booted = await bootedSinceLastNavigation();
      line('5. gave up waiting', gaveUp, `after ${stoodDownAfter} ms; park booted=${since(seen.boots, reloadedAt)}`);
      assert(
        gaveUp.gate === 'down' && gaveUp.entry === current.entry,
        `5. the download never finished and the gate did not stand down within ${giveUpBound / 1000}s ` +
          `(${JSON.stringify(gaveUp)}) — a slow network must fall back to the build she has, not hang`,
      );
      assert(stillFor >= FETCH_NEW_BUILD_WITHIN_MS, `5. the gate gave up ${(stillFor / 1000).toFixed(1)}s after a file of the new build arrived; it waits as long as they keep coming`);
      assert(booted && since(seen.boots, reloadedAt) === 1, '5. the gate stood down but the park she has did not boot');

      // Now she is playing the build she had, and the download finally lands.
      const playingAt = await startPlaying();
      server.release();
      trace.push('>>> 5. download released while she plays');
      const asks = await until(ADOPT_TIMEOUT_MS, (r) => r.gate !== 'down');
      await page.waitForTimeout(2_000);
      const late = await read(page);
      line('5. download lands mid-play', late, `navigations=${since(seen.navigations, playingAt)}`);
      assert(
        asks.gate === 'asking' &&
          late.gate === 'asking' &&
          late.entry === current.entry &&
          since(seen.navigations, playingAt) === 0,
        `5. the late download should raise the gate and ask, without reloading under her: ${JSON.stringify(late)}, ` +
          `${since(seen.navigations, playingAt)} navigation(s)`,
      );
    }
    // ---- 6. A link the build she has does not answer.
    if (phases.has(6)) {
      assert(!pathThisBuildAnswers(NEWER_LINK), `6. ${NEWER_LINK} is a path this tree answers, so it cannot stand in for a newer build's link`);
      // Her game: a link from an empty slot makes a character and plays it,
      // and the autosave writes it. The page is reloaded first only if a
      // phase above left a gate up, so this starts from a quiet page.
      const seed = SUPPORTED_PARK_SEEDS[0];
      if (server.hold !== null) server.release();
      await drawn();
      await page.goto(`${ORIGIN}/spawn?pos=0,0&seed=${seed}`, { waitUntil: 'load' });
      assert(await bootedSinceLastNavigation(), '6. the page never started her game, so she has none to come back to');
      // Read through any navigation: phase 5 left a newer build waiting, so
      // this load adopts it (a reload) before her game starts.
      const saved = async (): Promise<boolean> =>
        page
          .evaluate(() => {
            const raw = localStorage.getItem('lgp:save');
            return raw !== null && (JSON.parse(raw) as { flags?: { createdCharacter?: boolean } }).flags?.createdCharacter === true;
          })
          .catch(() => false);
      // A condition, waited for, not a guess at how long it takes: on a CI
      // runner this is an adoption, a park booted in software and the first
      // autosave (`SaveSystem`, every 5 s). A fixed 15 s passed on a Mac and
      // failed on both runners (PR #1014, first push).
      const spawnedAt = Date.now();
      const saveBy = spawnedAt + SAVED_WITHIN_MS;
      while (!(await saved()) && Date.now() < saveBy) await page.waitForTimeout(500);
      const savedAfter = Date.now() - spawnedAt;
      assert(
        await saved(),
        `6. her game was never saved within ${SAVED_WITHIN_MS / 1000}s of opening /spawn, so a picker or creator below could ` +
          'not be told from a fresh profile',
      );
      current = (await read(page)).entry === a.entry ? a : b;
      trace.push(`>>> 6. her game saved ${savedAfter} ms after /spawn, on ${current.entry}`);

      await drawn();
      const to = deploy(true, '6. deploy, download held');
      const openedAt = Date.now();
      await page.goto(`${ORIGIN}${NEWER_LINK}?seed=${seed}`, { waitUntil: 'load' });
      const getting = await until(GATE_UP_WITHIN_MS, (r) => r.gate !== 'down');
      line('6. a newer link, download held', getting);
      assert(getting.gate === 'getting', `6. opened on ${NEWER_LINK} after a deploy and the gate is "${getting.gate}", not getting the new build`);
      await page.waitForTimeout(Math.max(0, openedAt + PAST_THE_ORDINARY_BOUND_MS - Date.now()));
      const past = await read(page);
      const screens = (): Promise<{ picker: boolean; creator: boolean }> =>
        page.evaluate(() => ({ picker: !!document.querySelector('.slot-picker'), creator: !!document.querySelector('.charcreate') }));
      const pastScreens = await screens();
      line(
        `6. ${PAST_THE_ORDINARY_BOUND_MS / 1000}s on, still held`,
        past,
        `park booted=${since(seen.boots, openedAt)} picker=${pastScreens.picker} creator=${pastScreens.creator}`,
      );
      assert(
        past.gate === 'getting' && past.entry === current.entry && since(seen.boots, openedAt) === 0 && !pastScreens.picker && !pastScreens.creator,
        `6. ${PAST_THE_ORDINARY_BOUND_MS / 1000}s after opening a link her build cannot answer, the gate is "${past.gate}" and ` +
          `${since(seen.boots, openedAt)} park(s) started (picker ${pastScreens.picker}, creator ${pastScreens.creator}). ` +
          `A build that cannot answer the link must keep waiting for one that can (up to ` +
          `${FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS / 1000}s), not stand down at ${FETCH_NEW_BUILD_WITHIN_MS / 1000}s and ` +
          'start a game that can only ask "which game?" — Jim\'s character creator on /balloon, 21 Dec 2026.',
      );

      server.release();
      trace.push('>>> 6. download released');
      const after = await until(ADOPT_TIMEOUT_MS, (r) => r.entry === to.entry);
      assert(await bootedSinceLastNavigation(), `6. the page reached ${after.entry} but its park never started`);
      await page.waitForTimeout(2_000);
      const where = await page.evaluate(() => location.pathname);
      const landed = await screens();
      line('6. after the download', after, `path=${where} picker=${landed.picker} creator=${landed.creator}`);
      assert(after.entry === to.entry, `6. the download finished and the page is still on ${after.entry}, not the deployed ${to.entry}`);
      assert(where === NEWER_LINK, `6. the update lost the link: the page is on ${where}, not ${NEWER_LINK}`);
      assert(
        !landed.picker && !landed.creator,
        `6. a link put ${landed.picker ? 'the slot picker' : 'the character creator'} in front of her game — a URL with a ` +
          'path goes straight into her game (Jim, 21 Dec 2026: "seems like a mistake for a url with a path")',
      );
      current = to;
    }

    // ---- 8. A release while she is in the park, on a ride, and indoors.
    if (phases.has(8)) {
      if (server.hold !== null) server.release();
      // A small window: with no graphics card in here, every point of a park is drawn on the processor.
      await page.setViewportSize({ width: 320, height: 240 });
      const inSpace = (indoors: boolean) => (): Promise<boolean> =>
        page.evaluate((want) => {
          const space = (JSON.parse(localStorage.getItem('lgp:save') ?? '{}') as { place?: { space?: string } }).place?.space;
          return !!document.querySelector('.hud-bar') && space !== undefined && (space !== 'garden') === want;
        }, indoors);
      const places = [
        { what: 'in the park', link: '/spawn?pos=0,30&', there: inSpace(false) },
        { what: 'on a ride', link: '/rail-race?', there: () => page.evaluate(() => !!document.querySelector('.racehud[data-shown="true"]')) },
        { what: 'indoors', link: '/hotel?', there: inSpace(true) },
      ];
      /** Whether a key she presses gets as far as the game. */
      const keyReachesTheGame = async (): Promise<boolean> => {
        await page.evaluate(() => {
          document.documentElement.dataset.key = '';
          window.addEventListener('keydown', () => (document.documentElement.dataset.key = 'heard'), { once: true });
        });
        await page.keyboard.press('Shift');
        return page.evaluate(() => document.documentElement.dataset.key === 'heard');
      };
      for (const { what, link, there } of places) {
        await page.goto(`${ORIGIN}${link}seed=${SUPPORTED_PARK_SEEDS[0]}`, { waitUntil: 'commit' });
        // Through any navigation: the place before left a build waiting, and this load takes it first.
        const deadline = Date.now() + OPEN_WITHIN_MS;
        while (!(await there().catch(() => false)) && Date.now() < deadline) await page.waitForTimeout(250);
        assert(await there(), `8. ${what}: she never got there, so a release while she is there was not exercised`);
        current = (await read(page)).entry === a.entry ? a : b;
        assert(await keyReachesTheGame(), `8. ${what}: with no card up, a key she presses does not reach the game`);
        const playingAt = Date.now();
        const to = deploy(false, `8. deploy, ${what}`);
        await poll();
        const asked = await until(60_000, (r) => r.gate !== 'down');
        await page.waitForTimeout(2_000);
        const onTop = await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.update-gate'));
        const leaked = await keyReachesTheGame();
        line(`8. ${what}`, asked, `seen=${onTop} navigations=${since(seen.navigations, playingAt)}`);
        assert(
          asked.gate === 'asking' && onTop && since(seen.navigations, playingAt) === 0,
          `8. a release came while she was ${what}: the gate is "${asked.gate}", seen ${onTop}, ${since(seen.navigations, playingAt)} navigation(s). ` +
            `She must be asked where she can see it, and not be moved. A key reaches the game: ${leaked}`,
        );
        assert(!leaked, `8. ${what}: the card is up and the game behind it still hears her keys`);
        if (what === 'indoors') {
          await page.click('.update-gate-go');
          const taken = await until(ADOPT_TIMEOUT_MS, (r) => r.entry === to.entry);
          assert(taken.entry === to.entry, `8. ${what}: she pressed "Take me there!" and is still on ${taken.entry}`);
          current = to;
        } else {
          await page.evaluate(() => document.querySelector('.update-gate')?.remove());
          assert(await keyReachesTheGame(), `8. ${what}: the card cannot be seen, and it still takes every key she presses`);
        }
      }
    }
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
    trace.push(`>>> failed with these asked for and not answered: ${seen.unanswered().join(', ') || 'none'}`);
    // Its own clock, what it has fetched and when: a page that is only slow, told from one that never asked.
    const own = page.evaluate(() => {
      const all = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const said = all.filter(({ name }) => name.includes('version.txt')).map((each) => `${Math.round(each.startTime)}-${Math.round(each.responseEnd)}`);
      const last = all.reduce((latest, each) => Math.max(latest, each.responseEnd), 0);
      return `${Math.round(performance.now())} ms old, ${document.visibilityState}, version.txt at ${said.join(' ') || 'never'}, ${all.length} files, the last at ${Math.round(last)}`;
    });
    trace.push(`>>> what went wrong in the page: ${seen.wrong.slice(-8).join(' | ') || 'nothing'}`);
    trace.push(`>>> the page: ${await Promise.race([own.catch(String), new Promise<string>((done) => setTimeout(() => done('said nothing for 30 s'), 30_000))])}`);
  }

  server.release();
  await context.close();
  return { engine, trace, failure };
}

async function main(): Promise<void> {
  const keep = process.env.KEEP_BUILDS;
  const buildRoot = keep ?? fs.mkdtempSync(path.join(ROOT, 'node_modules', '.update-adoption-'));
  fs.mkdirSync(buildRoot, { recursive: true });
  const engines = (process.env.UPDATE_ADOPTION_BROWSERS ?? 'chromium,webkit')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  for (const engine of engines) {
    assert(engine in ENGINES, `UPDATE_ADOPTION_BROWSERS: unknown engine "${engine}" (expected ${Object.keys(ENGINES).join(', ')})`);
  }
  const phases = phasesAsked();

  const oldBuild = build('old build', 'check-old-build', path.join(buildRoot, 'old'));
  const newBuild = build('new build', 'check-new-build', path.join(buildRoot, 'new'));

  assert(
    oldBuild.entry !== newBuild.entry,
    `the two builds are the same bundle (${oldBuild.entry}) — nothing to update to, ` +
      `so this check could not fail. Is the APP_VERSION override in vite.config.ts still there?`,
  );

  const outcomes: Outcome[] = [];
  for (const engine of engines) {
    const server = await startServer(oldBuild.dir);
    try {
      outcomes.push(await runEngine(engine, server, oldBuild, newBuild, buildRoot, phases));
    } catch (error) {
      outcomes.push({ engine, trace: [], failure: error instanceof Error ? error : new Error(String(error)) });
    }
    await server.close();
  }
  if (!keep) fs.rmSync(buildRoot, { recursive: true, force: true });

  for (const outcome of outcomes) {
    process.stdout.write(`\n── ${outcome.engine}\n${outcome.trace.join('\n')}\n`);
  }
  process.stdout.write('\n');
  const failed = outcomes.filter((outcome) => outcome.failure);
  for (const outcome of failed) {
    process.stdout.write(`check:update-adoption FAILED in ${outcome.engine}\n  ${outcome.failure?.message}\n`);
  }
  if (failed.length > 0) {
    process.exitCode = 1;
    return;
  }
  // Only what actually ran: a green line describing phases that were skipped is
  // the false cover CLAUDE.md warns about.
  const proved: Record<Phase, string> = {
    1: `a file answered with the page was asked for again, never kept, and bounded; a returning player's boot waited at most ${ASK_SERVER_WITHIN_MS / 1000}s for an unanswered version.txt`,
    2: 'one reload after a deploy reached the new build with its download held and the child pressing keys',
    3: 'a deploy mid-play asked first and its button worked',
    4: 'a reload that landed mid-download reached the new build too',
    5: `a stalled download fell back to the build she had after ${FETCH_NEW_BUILD_WITHIN_MS / 1000}s, then asked`,
    7: 'a host half way through a release left her game as it was, and offered the new build once it was whole',
    8: 'a release was offered in the open park, on a ride and indoors, on a card she can see, and an unseen one takes no keys',
    6: `a link her build could not answer waited past ${FETCH_NEW_BUILD_WITHIN_MS / 1000}s for the new build, kept the link, and opened her game with no picker or creator`,
  };
  process.stdout.write(
    `check:update-adoption OK in ${engines.join(' and ')} — ` +
      `${ALL_PHASES.filter((n) => phases.has(n)).map((n) => `(${n}) ${proved[n]}`).join('; ')}.\n`,
  );
}

await main();
