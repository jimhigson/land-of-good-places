/**
 * **check:static-freeze — a frozen or merged prop that somebody animates must
 * be caught.**
 *
 * Two browser-only passes take the park's furniture out of the per-frame work,
 * and both fail the same silent way:
 *
 * - `src/world/staticFreeze.ts` turns `matrixAutoUpdate` off on props placed
 *   once (120 fps plan, step 13). A later change animates a frozen object, its
 *   position updates, and the picture does not.
 * - `src/world/staticBatch.ts` merges static props into one mesh per material
 *   per tile and stops drawing the originals (step 14). A later change moves,
 *   hides or restyles an original, and the batch keeps drawing it as it was.
 *
 * Nothing throws, and no node check can see either, because only the browser's
 * scene is frozen and merged (`world/parkStatics.ts` says why). So this loads
 * the real park, lets it play — by day, then into the night, then on the Rail
 * Race, the scene the batching is for — and asks `auditFrozen` to recompose
 * every frozen node and `auditBatched` to hold every merged original to what
 * its batch baked (transform, `visible`, where it hangs, material, geometry,
 * shadow flags, layer). It fails on any drift, and if **either pass covered
 * too little** — a refactor that stops freezing or merging would otherwise
 * pass by measuring an empty set.
 *
 * It needs a dev server (the page imports the audits as source modules, and
 * sets the clock through `window.game`): `pnpm run check:served-static-freeze`,
 * or set `CHECK_STATIC_FREEZE_URL`.
 *
 * ## Proved red (15 November 2026, `perf/rides-static-merge`, seed 5, 1000×700 DPR 1)
 *
 * Each broken on purpose and watched fail; each restored and green after. The
 * geometry they failed on: seed 5's park with colours folded and the wider
 * areas in — 1,225 merged originals in 119 batches (665 of them out of the
 * graph), 375 frozen nodes, 2,134 scene objects (72a174fe; the wheels on
 * ae677dde). Green on 72a174fe: both scenes `ok`, exit 0.
 *
 * - **A driven prop merged as furniture** — the real failure this guards.
 *   The race carts' wheels spin and say so with `userData.spins`
 *   (`world/railRace/cart.ts`); with that one line commented out they were
 *   merged into their carts (1,241 originals), and the rivals idling round
 *   their ring in the park turned them anyway:
 *   ```
 *   park seed 5, after 6 s by day and 3 s by night: FAIL: 12 merged original(s) changed since their batch baked them — the batch still draws them as they were:
 *     moved by up to 1.68863 since it was baked  Scene > railRace > railRace:cart > wheel-fl
 *     …
 *   rail race seed 5, after 6 s riding: FAIL: 8 merged original(s) changed since their batch baked them — …
 *   ```
 * - **`MUTATE=hide`** (one original hidden in the page before the audit):
 *   ```
 *   park seed 5, after 6 s by day and 3 s by night: MUTATE=hide "(unnamed mesh)" before the audit
 *   park seed 5, after 6 s by day and 3 s by night: FAIL: 1 merged original(s) changed since their batch baked them — …
 *     hidden (itself or a parent below the area root), but its batch still draws it  Scene > scenery > wooden-walls > Mesh
 *   ```
 * - **`MUTATE=recolour`** (the first original of a folded batch repainted
 *   through its own material — the change a folded batch cannot follow):
 *   ```
 *   park seed 5, after 6 s by day and 3 s by night: MUTATE=recolour "tower-main" before the audit
 *   park seed 5, after 6 s by day and 3 s by night: FAIL: 1 merged original(s) changed since their batch baked them — …
 *     its material changed value, but its batch draws with another material object (an equal one, or a white copy with its colour baked into the vertices)  Scene > anchor-plots > anchor:hotel > the-land-hotel-outside > hotel.tower > tower-main
 *   ```
 *
 * - **Nothing frozen** (28 December 2026, 1,991 scene objects, 72 nodes that must
 *   be): with `freezeParkStatics`' line for the booths commented out, `FAIL: 33 of
 *   the 72 booth and scenery nodes that never move are not frozen`. This replaced
 *   a floor on the count, which fell with every booth that became a merged model.
 *
 * The 13 November proofs (852 originals, before colours were folded) are in
 * this file's history; the geometry under them has moved, so they were run
 * again rather than trusted.
 */
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_STATIC_FREEZE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_STATIC_FREEZE_SEED ?? CANONICAL_PARK_SEED);
/** Seconds of daytime play before the night: long enough for every per-frame animator to have run. */
const PLAY_SECONDS = Number(process.env.CHECK_STATIC_FREEZE_SECONDS ?? 6);
/** Seconds after the clock is moved to night: lamps, glows and the cables' dusk all switch on that frame. */
const NIGHT_SECONDS = 3;
/** Seconds riding the Rail Race, the first-person scene the batching was built for. */
const RIDE_SECONDS = 6;
/** `DayNight.time` for "night": its own fraction of a day, past the evening's fade. */
const NIGHT_TIME = 0.92;
/**
 * Fewest merged originals the park may have, for the same reason. Measured on
 * seed 5 at 1,260 (`perf/rides-static-merge`, colours folded and the wider
 * areas in); the floor sits well under it so a small prop added or taken away
 * does not trip it, and far above zero.
 */
const MIN_MERGED = 1000;
/**
 * **`MUTATE=hide`** and **`MUTATE=recolour`** — prove the batch audit can go
 * red. In the page, before the audit, one merged original is changed the way
 * its owner would change it: hidden with `visible = false`, or (`recolour`)
 * the first original of a batch that folded its colours repainted through its
 * own material — neither of which the batch, drawing a copy, would ever show.
 */
const MUTATE = process.env.MUTATE === 'hide' || process.env.MUTATE === 'recolour' ? process.env.MUTATE : null;

const say = (line: string): void => void process.stderr.write(`check:static-freeze: ${line}\n`);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Drift {
  path: string;
  what: string;
}

interface PageAudit {
  sceneObjects: number;
  autoUpdateOn: number;
  frozenChecked: number;
  worldChecked: number;
  /** Standing where `freezeParkStatics` freezes, and not frozen; `should` counts those that must be. */
  should: number;
  thawed: string[];
  frozenDrifted: { path: string; kind: string; delta: number }[];
  batches: number;
  merged: number;
  mergedOutOfGraph: number;
  batchDrifted: Drift[];
  mutated: string | null;
}

/** Runs both audits in the page, on the scene with the most objects (the park). */
function auditPage(page: Page, mutate: 'hide' | 'recolour' | null): Promise<PageAudit> {
  return page.evaluate(async (mutate) => {
    type Node = { traverse(visit: (node: { matrixAutoUpdate: boolean }) => void): void };
    const scenes = (window as unknown as { __checkScenes: Node[] }).__checkScenes;
    let park: Node | undefined;
    let most = -1;
    for (const scene of scenes) {
      let n = 0;
      scene.traverse(() => n++);
      if (n > most) {
        most = n;
        park = scene;
      }
    }
    if (!park) throw new Error('no scene was observed');
    let autoUpdateOn = 0;
    park.traverse((node) => {
      if (node.matrixAutoUpdate) autoUpdateOn++;
    });
    // The same module instances the game froze and merged with, so the same markers.
    const freezeSource = '/src/world/staticFreeze.ts';
    const batchSource = '/src/world/staticBatch.ts';
    const { auditFrozen, holdsLiveNode, isLeftLive } = (await import(/* @vite-ignore */ freezeSource)) as {
      holdsLiveNode(root: unknown): boolean;
      isLeftLive(node: unknown): boolean;
      auditFrozen(scene: unknown): { checked: number; worldChecked: number; drifted: { path: string; kind: string; delta: number }[] };
    };
    const batching = (await import(/* @vite-ignore */ batchSource)) as {
      auditBatched(scene: unknown): { batches: number; sources: number; detached: number; drifted: { path: string; what: string }[] };
      batchRecordOf(
        object: unknown,
      ): { folded: unknown; sources: readonly { mesh: { visible: boolean; name: string; material: { color: { setRGB(r: number, g: number, b: number): void } } } }[] } | undefined;
    };
    let mutated: string | null = null;
    if (mutate !== null) {
      park.traverse((node) => {
        if (mutated !== null) return;
        const record = batching.batchRecordOf(node);
        if (!record || (mutate === 'recolour' && record.folded === null)) return;
        const victim = record.sources[0]?.mesh;
        if (!victim) return;
        if (mutate === 'hide') victim.visible = false;
        else victim.material.color.setRGB(1, 0, 1);
        mutated = `${mutate} "${victim.name || '(unnamed mesh)'}"`;
      });
    }
    const frozen = auditFrozen(park);
    // What `freezeParkStatics` is for: every booth, and every part of the scenery
    // with nothing live in it. All of it still in the graph is frozen, but what
    // is live by the module's own rule and the batches merged from the rest.
    type Kid = { name: string; type: string; matrixAutoUpdate: boolean; children: Kid[] };
    const world = (window as unknown as { game: { world: { stalls: { group: Kid }; scenery: { group: Kid } } } }).game.world;
    let should = 0;
    const thawed: string[] = [];
    const ask = (node: Kid, path: string): void => {
      const here = `${path} > ${node.name || node.type}`;
      if (!isLeftLive(node) && !batching.batchRecordOf(node)) {
        should++;
        if (node.matrixAutoUpdate) thawed.push(here);
      }
      for (const child of node.children) ask(child, here);
    };
    for (const booth of world.stalls.group.children) ask(booth, 'stalls');
    for (const child of world.scenery.group.children) if (!holdsLiveNode(child)) ask(child, 'scenery');
    const merged = batching.auditBatched(park);
    return {
      sceneObjects: most,
      autoUpdateOn,
      should,
      thawed,
      frozenChecked: frozen.checked,
      worldChecked: frozen.worldChecked,
      frozenDrifted: frozen.drifted,
      batches: merged.batches,
      merged: merged.sources,
      mergedOutOfGraph: merged.detached,
      batchDrifted: merged.drifted,
      mutated,
    };
  }, mutate);
}

/** Opens `path` in a fresh page with the devtools hook installed, and waits for the park. */
async function openPark(context: BrowserContext, path: string, seeds: number[]): Promise<Page> {
  const page = await context.newPage();
  countNavigations(page);
  page.on('console', (message) => {
    const said = /park seed (\d+)/.exec(message.text());
    if (said) seeds.push(Number(said[1]));
  });
  // three.js announces every Scene it constructs on this hook; it is the
  // official devtools channel, so no game code has to expose its scene.
  await page.addInitScript(() => {
    const scenes: unknown[] = [];
    const hook = new EventTarget();
    hook.addEventListener('observe', (event) => {
      const detail = (event as CustomEvent<{ isScene?: boolean }>).detail;
      if (detail?.isScene) scenes.push(detail);
    });
    Object.assign(window, { __THREE_DEVTOOLS__: hook, __checkScenes: scenes });
  });
  await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  // The park is up once the game says so (`window.game`, there in a dev build),
  // she is in it and nothing covers it. It was a count of objects in the scene,
  // over 2,000: scenery merged into fewer meshes took a whole park to 1,961 (26
  // Dec 2026), and this waited three minutes for one that was up. A reload while
  // it boots is harmless — vite reloads the first page to connect after a
  // source edit — so a navigation here is waited out; one *after* the park is
  // up is fatal (`assertSameBoot`), since the audit would see a fresh boot.
  const deadline = Date.now() + 180_000;
  for (;;) {
    const up = await page.evaluate(() => {
      const g = (window as unknown as { game?: { player?: unknown; transitions?: { wiping: boolean } } }).game;
      return Boolean(g?.player) && g?.transitions?.wiping === false;
    }).catch((error: unknown) => {
      if (/context was destroyed|navigation/i.test(String(error))) return false;
      throw error;
    });
    if (up) break;
    if (Date.now() > deadline) throw new Error(`the park never appeared at ${BASE}${path} within three minutes`);
    await sleep(500);
  }
  boots.set(page, navigations(page));
  return page;
}

/** Main-frame navigations per page, counted from its first load. */
const navigationCounts = new WeakMap<Page, number>();
const boots = new WeakMap<Page, number>();
function navigations(page: Page): number {
  return navigationCounts.get(page) ?? 0;
}
function countNavigations(page: Page): void {
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigationCounts.set(page, navigations(page) + 1);
  });
}
function assertSameBoot(page: Page, where: string): void {
  if (navigations(page) !== boots.get(page)) {
    throw new Error(`${where}: the page loaded again after the park was up — the audit would have measured a fresh boot, not the one that played`);
  }
}

function report(where: string, audit: PageAudit): boolean {
  let failed = false;
  say(
    `${where}: ${audit.frozenChecked} frozen nodes recomposed (${audit.worldChecked} of them world-frozen; ${audit.should} booth and scenery nodes must be) of ${audit.sceneObjects} scene objects; ` +
      `${audit.autoUpdateOn} still have matrixAutoUpdate on. ${audit.merged} merged originals held to their ${audit.batches} batches ` +
      `(${audit.mergedOutOfGraph} of them out of the graph).`,
  );
  if (audit.mutated !== null) say(`${where}: MUTATE=${audit.mutated} before the audit`);
  if (!(audit.should > 0 && audit.frozenChecked > 0)) {
    say(`${where}: FAIL: ${audit.should} nodes stand where the park freezes its props and ${audit.frozenChecked} are frozen — nothing was audited`);
    failed = true;
  }
  if (audit.thawed.length > 0) {
    say(`${where}: FAIL: ${audit.thawed.length} of the ${audit.should} booth and scenery nodes that never move are not frozen:`);
    for (const path of audit.thawed.slice(0, 12)) say(`  ${path}`);
    failed = true;
  }
  if (audit.frozenDrifted.length > 0) {
    say(`${where}: FAIL: ${audit.frozenDrifted.length} frozen node(s) no longer match their stored matrix — something moves them, and they are not being redrawn where it puts them:`);
    for (const drift of audit.frozenDrifted.slice(0, 12)) say(`  ${drift.kind} drift ${drift.delta.toFixed(5)}  ${drift.path}`);
    if (audit.frozenDrifted.length > 12) say(`  …and ${audit.frozenDrifted.length - 12} more`);
    failed = true;
  }
  if (audit.batchDrifted.length > 0) {
    say(`${where}: FAIL: ${audit.batchDrifted.length} merged original(s) changed since their batch baked them — the batch still draws them as they were:`);
    for (const drift of audit.batchDrifted.slice(0, 12)) say(`  ${drift.what}  ${drift.path}`);
    if (audit.batchDrifted.length > 12) say(`  …and ${audit.batchDrifted.length - 12} more`);
    failed = true;
  }
  return failed;
}

const args = ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args });
let failed = false;
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const seeds: number[] = [];

  // The park, by day and then by night.
  const park = await openPark(context, '/spawn', seeds);
  await sleep(PLAY_SECONDS * 1000);
  const night = await park.evaluate((time) => {
    const game = (window as unknown as { game?: { world: { dayNight: { time: number } } } }).game;
    if (!game) return false;
    game.world.dayNight.time = time;
    return true;
  }, NIGHT_TIME);
  if (!night) throw new Error('no window.game to set the clock — run against the dev server (`check:served-static-freeze`), not a production build');
  await sleep(NIGHT_SECONDS * 1000);
  assertSameBoot(park, 'park');
  failed = report(`park seed ${SEED}, after ${PLAY_SECONDS} s by day and ${NIGHT_SECONDS} s by night`, await auditPage(park, MUTATE)) || failed;
  await park.close();

  // The Rail Race: the camera that sees the most of the park, while the park plays on behind it.
  const ride = await openPark(context, '/rail-race', seeds);
  const riding = await ride
    .waitForFunction(() => (window as unknown as { game?: { player: { riding: boolean } } }).game?.player.riding === true, undefined, { timeout: 120_000, polling: 200 })
    .then(() => true)
    .catch(() => false);
  if (!riding) {
    say('FAIL: /rail-race never put her on the ride, so the ride was not audited');
    failed = true;
  } else {
    await ride.keyboard.down('KeyW');
    const until = Date.now() + RIDE_SECONDS * 1000;
    while (Date.now() < until) {
      await ride.keyboard.press('Space');
      await sleep(300);
    }
    await ride.keyboard.up('KeyW');
    assertSameBoot(ride, 'rail race');
    failed = report(`rail race seed ${SEED}, after ${RIDE_SECONDS} s riding`, await auditPage(ride, null)) || failed;
  }
  await ride.close();

  if (seeds.length === 0 || seeds.some((seed) => seed !== SEED)) {
    say(`FAIL: asked for park seed ${SEED}, the pages reported [${seeds.join(', ')}]`);
    failed = true;
  }
  say('Covers the park (day and night) and the Rail Race — no other ride, no interior: nothing indoors is frozen or merged.');
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
else say('ok');
