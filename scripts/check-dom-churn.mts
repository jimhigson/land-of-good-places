/**
 * **`check:dom-churn` — an idle park does not touch the DOM** (120 fps plan,
 * items 8 and 17; `docs/perf/FRAME-DROPS-2026-11.md`).
 *
 * Counts, never milliseconds, so it means the same on CI's software renderer
 * as on a GPU. With the real player standing at the park spawn on the
 * canonical seed, for {@link SAMPLE_FRAMES} frames:
 *
 * - **DOM mutation records per frame** (a `MutationObserver` over the whole
 *   document: attributes, text, children). A setter called from the frame loop
 *   that writes an unchanged value shows up here as exactly 1.00 a frame.
 * - **Style recalculations and layouts per frame** (Chromium's own counters,
 *   `Performance.getMetrics`). One dirty attribute a frame is one style
 *   recalculation a frame, for a page on which nothing moved.
 * - **`renderer.render` calls per frame** — the sky and the scene, and nothing
 *   else. Item 8 found no post-processing and nothing to win; this is the
 *   line that says so on every run, and goes red the day a full-screen pass
 *   is added without anyone deciding to pay for it.
 *
 * Before `ui/dataFlag.ts`: 3.00 mutation records and 1.00 style recalculation
 * a frame (seed 5, 1000×700, DPR 1, 602 frames). After: see the ceilings.
 *
 * Then, as a note and not an assertion, the same counts **with something
 * selected** (she is stood on the nearest interact zone's stand spot, so the
 * rainbow outline and the action chips are up): the outline's extra draw
 * calls, and whether the chips are written every frame.
 *
 * Run against a dev server (`pnpm run check:served-dom-churn`): it reads
 * `window.game`, which only the dev build exposes. `SWIFTSHADER=1` runs it on
 * the software rasteriser CI's runners have.
 *
 * ## Its frames draw no pixels — the whole frame runs, the rasteriser does not
 *
 * Everything asserted here is a count made by the frame's JavaScript or the
 * page's style engine; nothing here looks at a pixel. But a frame of the park
 * is ~550 GL draws, its VSM shadow pass among them, and a hosted runner has no
 * GPU, so SwiftShader rasterises them on its CPU. The 1200 frames this waits
 * for (two samples of {@link SETTLE_FRAMES} + {@link SAMPLE_FRAMES}) took 15 s
 * on an M4 Pro's GPU and never arrived on the runner: its first wait, for 360
 * frames, timed out at 240 s (run 43439027681, shard 12, 13 Nov 2026) — under
 * 1.5 fps. Measured at the spawn, seed 5, 1000×700, DPR 1, frames counted over
 * 5 s or more:
 *
 * | M4 Pro, 13 Nov 2026                                              | fps     |
 * |------------------------------------------------------------------|---------|
 * | GPU                                                              | 120     |
 * | SwiftShader                                                      | 3.0     |
 * | SwiftShader, DSF 0.25 (a sixteenth of the pixels to fill)        | 3.3     |
 * | SwiftShader, shadow map not re-rendered                          | 5.7     |
 * | SwiftShader, sky only (`scene.visible = false`)                  | 120     |
 * | SwiftShader, GL draw calls skipped                               | 120     |
 * | SwiftShader on the efficiency cores (`taskpolicy -c background`) | 0.4–0.8 |
 * | the same, GL draw calls skipped (three runs)                     | 5–11    |
 *
 * It is the draws — not the fill, and not the DOM. So once the park is up,
 * `ready()` replaces the context's draw entry points with a counter. The whole
 * frame still runs: `Game.tick`, every HUD setter, the label resolve, and all
 * of three's own side of `renderer.render` — traversal, culling,
 * `onBeforeRender`, programs, uniforms, and the `info.render.calls` tally the
 * draw-call figures below are read from. Only the rasteriser is left out, on
 * a GPU exactly as on CI, so this is one instrument everywhere, not two.
 *
 * **Its control, asserted on both samples**: the draws skipped equal the draws
 * three counted, at least one a frame. Unequal means something drew around
 * `renderer.render`, or three draws through an entry point not skipped here
 * and CI is paying for pixels again; none means nothing was skipped at all.
 *
 * Not fewer frames instead: an unguarded per-frame setter is 1.00 a frame at
 * any frame rate, but the prompts, fades, CSS transitions and wandering NPCs
 * the ceilings must sit above run on the clock. Below 12 fps every frame
 * carries ten times the game time a 120 fps frame does (`MAX_FRAME_DELTA` is
 * 1/12 s) and at 1 fps 120 times the wall-clock time, so a slow frame inflates
 * precisely the noise this has to see past — measured: the action chips'
 * writes in the selected sample, 0.11 a frame at 120 fps, read 0.65 at 11.
 * Fast frames keep the sample the shape it has on the family's machines.
 *
 * ## Proved red, 13 Nov 2026
 *
 * On 87d4f415 (main 23b6f0db plus this file), `pnpm run check:served-dom-churn`
 * on an M4 Pro, seed 5's checked-in park, standing at the spawn (-1.6, 51.6),
 * 1000×700, DPR 1, 360 frames settled then 240 sampled:
 *
 * - **SwiftShader, `Hud.setGamepadConnected` with its guard removed**, so it
 *   writes the same `data-connected` every frame — the bug `ui/dataFlag.ts`
 *   was written for:
 *   ```
 *   DOM mutation records: 245 in 245 frames = 1.00 a frame, ceiling 0.05 — standing
 *   still at the spawn. Busiest: 245× attributes[data-connected] div.pill.pill--pad
 *   ```
 *   Style recalculations stayed at 1.00 a frame: the hidden animations already
 *   cost one, and a second dirty element shares it. It is the mutation
 *   ceiling, not the style one, that sees this class of bug.
 * - **GPU, `drawElements` left out of the stub** — the control:
 *   ```
 *   idle: the GL draw stub skipped 39713 draws in 244 frames while three counted
 *   132464 — a draw went around `renderer.render`, or three drew through an
 *   entry point this does not skip
 *   ```
 *
 * Green on that commit: GPU 18.7 s, SwiftShader 35.8 s, whole runs including
 * the dev server. On SwiftShader with every process held to the efficiency
 * cores (`taskpolicy -c background`, the nearest this Mac comes to a runner,
 * and slower than one: boot took 17–48 s there, 9.6 s on CI), the whole of
 * shard 12 under its watchdog passed in 4m32s of the 30m cap, at 11 fps, its
 * slowest single wait 43.3 s of the 240 s allowed (34768dcb). Main's own
 * version, on c1bdb168 with the browser held there the same way, timed out
 * after 300.7 s on CI's own stack (`frames` ← `sample`).
 */
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_DOM_CHURN_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_DOM_CHURN_SEED ?? CANONICAL_PARK_SEED);
const MEASURE = process.env.MEASURE === '1';
const BOOT_TIMEOUT_MS = 240_000;
/** Frames drawn before sampling: the arrival's own DOM work (prompts, fades) is not the subject. */
const SETTLE_FRAMES = 360;
const SAMPLE_FRAMES = 240;

/**
 * Ceilings, per frame, standing still at the spawn with nothing selected.
 * Measured 0 / 0 / 0 on this commit; the headroom is one stray write in
 * {@link SAMPLE_FRAMES} frames ×12, far below the 1.00 a frame that a single
 * unguarded per-frame setter costs — which is the thing this exists to catch.
 */
const MAX_MUTATIONS_PER_FRAME = 0.05;
/**
 * **Still 1.00 a frame, and this ceiling is that measurement, not a goal.**
 * With the DOM writes gone, what recalculates style every frame is infinite
 * CSS animations ticking on elements nobody can see: `iris-wait-breathe` ×3
 * (the iris's waiting dots) and `boot-breathe` (the boot splash's hint, under
 * `#boot-splash.hidden`). Each fades out before it is hidden, so pausing it
 * needs a "the fade has finished" signal CSS does not have; see
 * {@link MAX_HIDDEN_RUNNING_ANIMATIONS}. Lower this to 0.05 with that fix.
 *
 * 1.25, not 1.05: the count is not exactly frame-locked. It read 249 in 249
 * frames on one run and 257 in 251 (1.02) on another of the same code, and
 * 1.05 left a 3 % margin on a check that had never run on a software
 * renderer. What this ceiling is for is a second recalculation a frame (2.0).
 */
const MAX_STYLE_RECALCS_PER_FRAME = 1.25;
/**
 * Animations in `playState: 'running'` whose target is not painted (an
 * ancestor at `visibility: hidden` or `opacity: 0`), on the idle park.
 * Measured 6 before `lift-glow` was paused under a hidden lift panel, 4 after.
 */
const MAX_HIDDEN_RUNNING_ANIMATIONS = 4;
const MAX_LAYOUTS_PER_FRAME = 0.05;
/** The sky, then the scene (`Game.render`). A third is a new full-screen pass. */
const MAX_RENDER_CALLS_PER_FRAME = 2;

const say = (line: string): void => {
  // stderr: a passing run's coverage note must be audible (CLAUDE.md).
  process.stderr.write(`[dom-churn] ${line}\n`);
};

interface Sample {
  readonly frames: number;
  /** The frames {@link mutations}, style recalculations and layouts were counted in. */
  readonly quietFrames: number;
  readonly mutations: number;
  readonly top: readonly (readonly [string, number])[];
  readonly renders: number;
  readonly targetBinds: number;
  readonly draws: number;
  /** Draw calls three counted over the sample (`info.render.calls`, summed). */
  readonly drawsCounted: number;
  /** GL draw calls the stub skipped over the same frames — the control. */
  readonly drawsSkipped: number;
  readonly styleRecalcs: number;
  readonly layouts: number;
  readonly selected: string | null;
  readonly at: readonly [number, number];
  /** Names of running animations on targets that are not painted. */
  readonly hiddenAnimations: readonly string[];
  /** Wall-clock ms the {@link SAMPLE_FRAMES} took — printed, so every run shows its frame rate. */
  readonly sampleMs: number;
  /** The WebGL renderer string: which rasteriser the frames would have gone to. */
  readonly glRenderer: string;
}

/**
 * The longest any one wait took, against the {@link BOOT_TIMEOUT_MS} each is
 * allowed — printed at the end of every run, so a CI log shows the margin
 * this check has left rather than only whether it ran out.
 */
let slowestWait = { ms: 0, what: 'nothing' };
async function timed<T>(what: string, wait: Promise<T>): Promise<T> {
  const started = Date.now();
  const result = await wait;
  const ms = Date.now() - started;
  if (ms > slowestWait.ms) slowestWait = { ms, what };
  return result;
}

async function ready(page: Page): Promise<void> {
  await timed(
    'the park to boot',
    page.waitForFunction(
      () => {
        const g = (window as unknown as { game?: { player?: unknown; engine?: unknown } }).game;
        return Boolean(g && g.player && g.engine);
      },
      undefined,
      { timeout: BOOT_TIMEOUT_MS, polling: 250 },
    ),
  );
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const counts = new Map<string, number>();
    const describe = (n: Node): string => {
      const e = (n.nodeType === 1 ? n : n.parentElement) as Element | null;
      if (!e) return '(detached)';
      const cls = typeof e.className === 'string' && e.className ? `.${e.className.split(/\s+/).slice(0, 2).join('.')}` : '';
      return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${cls}`;
    };
    const chosen = (): boolean => Boolean((w['game'] as { selection?: { selected: unknown } }).selection?.selected);
    const whileSelected = new Map<string, number>();
    new MutationObserver((records) => {
      const into = chosen() ? whileSelected : counts;
      for (const r of records) {
        const key = `${r.type}${r.attributeName ? `[${r.attributeName}]` : ''} ${describe(r.target)}`;
        into.set(key, (into.get(key) ?? 0) + 1);
      }
    }).observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
    w['__domCounts'] = counts;
    w['__domWhileSelected'] = whileSelected;

    const game = w['game'] as {
      engine: {
        renderer: {
          render: (...a: unknown[]) => void;
          setRenderTarget: (...a: unknown[]) => void;
          getContext: () => WebGL2RenderingContext;
          info: { autoReset: boolean; reset: () => void; render: { calls: number } };
        };
      };
    };
    const renderer = game.engine.renderer;
    const tally = { frames: 0, idleFrames: 0, renders: 0, targets: 0, draws: 0, drawsThisFrame: 0, drawsCounted: 0, drawsSkipped: 0 };
    const render = renderer.render.bind(renderer);
    // One picture can be drawn inside another (the sky, inside the frame the
    // drawn lines are found in: `core/inkPass.ts`), and left to itself three
    // starts its count again at each. So the count is reset here, by the
    // outermost only, and holds everything drawn within it.
    renderer.info.autoReset = false;
    let within = 0;
    renderer.render = (...a: unknown[]) => {
      tally.renders++;
      if (within === 0) renderer.info.reset();
      within++;
      try { render(...a); } finally { within--; }
      if (within > 0) return;
      const calls = renderer.info.render.calls;
      tally.drawsThisFrame += calls;
      tally.drawsCounted += calls;
    };
    // **No pixels** (see the file comment): every draw entry point WebGL 2
    // has, and the two `WEBGL_multi_draw` ones three r185 calls, become a
    // counter. Own properties shadow the prototype's; three looks each one up
    // per call (`gl.drawElements(…)`), and `getExtension` hands back the same
    // object three holds.
    const gl = renderer.getContext();
    const skip = (): void => {
      tally.drawsSkipped++;
    };
    const entryPoints = gl as unknown as Record<string, unknown>;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      entryPoints[name] = skip;
    }
    const multiDraw = gl.getExtension('WEBGL_multi_draw') as unknown as Record<string, unknown> | null;
    if (multiDraw) {
      multiDraw['multiDrawArraysWEBGL'] = skip;
      multiDraw['multiDrawElementsWEBGL'] = skip;
    }
    // Which rasteriser this ran on, for the log: a CI run should say SwiftShader.
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    w['__glRenderer'] = String(debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const setTarget = renderer.setRenderTarget.bind(renderer);
    renderer.setRenderTarget = (...a: unknown[]) => {
      if (a[0]) tally.targets++;
      setTarget(...a);
    };
    const onFrame = (): void => {
      tally.frames++;
      if (!chosen()) tally.idleFrames++;
      tally.draws = Math.max(tally.draws, tally.drawsThisFrame);
      tally.drawsThisFrame = 0;
      requestAnimationFrame(onFrame);
    };
    requestAnimationFrame(onFrame);
    w['__tally'] = tally;
  });
}

async function frames(page: Page, n: number): Promise<void> {
  const from = await page.evaluate(() => (window as unknown as { __tally: { frames: number } }).__tally.frames);
  await timed(
    `${n} frames`,
    page.waitForFunction(
      (until) => (window as unknown as { __tally: { frames: number } }).__tally.frames >= until,
      from + n,
      { timeout: BOOT_TIMEOUT_MS, polling: 100 },
    ),
  );
}

/**
 * `idle`: until {@link SAMPLE_FRAMES} frames had nothing selected, the page's
 * changes counted in those alone. A pet that wanders by is offered to her for
 * a second (RiPika, about 4 s after every boot), and its chip follows it across
 * the screen, as it should: that is not an idle park, and CI's frames, half as
 * fast as here, put it inside the sample (28 Dec 2026). The renderer's counts
 * are of every frame. What was left out is printed.
 */
async function sample(context: BrowserContext, page: Page, idle: boolean): Promise<Sample> {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async (): Promise<Record<string, number>> => {
    const { metrics: list } = await cdp.send('Performance.getMetrics');
    return Object.fromEntries(list.map((m) => [m.name, m.value]));
  };
  await frames(page, SETTLE_FRAMES);
  await page.evaluate(() => {
    const w = window as unknown as {
      __domCounts: Map<string, number>;
      __domWhileSelected: Map<string, number>;
      __tally: { frames: number; idleFrames: number; renders: number; targets: number; draws: number; drawsCounted: number; drawsSkipped: number };
      __sampleStarted: number;
    };
    w.__domCounts.clear();
    w.__tally.frames = 0;
    w.__tally.idleFrames = 0;
    w.__domWhileSelected.clear();
    w.__tally.renders = 0;
    w.__tally.targets = 0;
    w.__tally.draws = 0;
    w.__tally.drawsCounted = 0;
    w.__tally.drawsSkipped = 0;
    w.__sampleStarted = performance.now();
  });
  // Chromium's counters know nothing of the selection, so an idle sample takes
  // them over each stretch with nothing selected, and adds the stretches up.
  let styleRecalcs = 0;
  let layouts = 0;
  const stretch = async (wait: () => Promise<unknown>): Promise<void> => {
    const before = await metrics();
    await wait();
    const after = await metrics();
    styleRecalcs += (after['RecalcStyleCount'] ?? NaN) - (before['RecalcStyleCount'] ?? NaN);
    layouts += (after['LayoutCount'] ?? NaN) - (before['LayoutCount'] ?? NaN);
  };
  const until = (selected: boolean): Promise<unknown> =>
    timed(
      selected ? 'a stretch with nothing selected' : 'nothing to be selected',
      page.waitForFunction(
        ([wanted, enough]) => {
          const w = window as unknown as { game: { selection?: { selected: unknown } }; __tally: { idleFrames: number } };
          return Boolean(w.game.selection?.selected) === wanted || (wanted && w.__tally.idleFrames >= enough);
        },
        [selected, SAMPLE_FRAMES] as const,
        { timeout: BOOT_TIMEOUT_MS, polling: 'raf' },
      ),
    );
  if (!idle) await stretch(() => frames(page, SAMPLE_FRAMES));
  else
    do {
      await until(false);
      await stretch(() => until(true));
    } while (await page.evaluate((enough) => (window as unknown as { __tally: { idleFrames: number } }).__tally.idleFrames < enough, SAMPLE_FRAMES));
  // Read the page's own tally first: the frame count and the DOM counts are
  // then of the same instant, and the browser counters trail by one round trip.
  const got = await page.evaluate((nothingSelected) => {
    const w = window as unknown as {
      __domCounts: Map<string, number>;
      __domWhileSelected: Map<string, number>;
      __tally: { frames: number; idleFrames: number; renders: number; targets: number; draws: number; drawsCounted: number; drawsSkipped: number };
      __sampleStarted: number;
      __glRenderer: string;
      game: { selection?: { selected: { id?: string } | null }; player: { position: { x: number; z: number } } };
    };
    const sampleMs = performance.now() - w.__sampleStarted;
    const selected = w.game.selection?.selected ?? null;
    const painted = (element: Element | null): boolean => {
      for (let e = element; e; e = e.parentElement) {
        const style = getComputedStyle(e);
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
      }
      return element !== null;
    };
    const hiddenAnimations = document
      .getAnimations()
      .filter((a) => a.playState === 'running' && !painted((a.effect as KeyframeEffect | null)?.target ?? null))
      .map((a) => String((a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? a.id));
    return {
      sampleMs,
      glRenderer: w.__glRenderer,
      hiddenAnimations,
      tally: { ...w.__tally },
      dom: [...w.__domCounts.entries(), ...(nothingSelected ? [] : w.__domWhileSelected.entries())].sort((a, b) => b[1] - a[1]),
      leftOut: nothingSelected ? [...w.__domWhileSelected.values()].reduce((sum, n) => sum + n, 0) : 0,
      selected: selected ? String(selected.id ?? 'something') : null,
      at: [w.game.player.position.x, w.game.player.position.z] as [number, number],
    };
  }, idle);
  if (idle && got.tally.frames > got.tally.idleFrames) {
    say(`idle: something was selected in ${got.tally.frames - got.tally.idleFrames} of ${got.tally.frames} frames; their ${got.leftOut} DOM mutations are left out`);
  }
  await cdp.detach();
  return {
    frames: got.tally.frames,
    quietFrames: idle ? got.tally.idleFrames : got.tally.frames,
    mutations: got.dom.reduce((sum, [, n]) => sum + n, 0),
    top: got.dom.slice(0, 8),
    renders: got.tally.renders,
    targetBinds: got.tally.targets,
    draws: got.tally.draws,
    drawsCounted: got.tally.drawsCounted,
    drawsSkipped: got.tally.drawsSkipped,
    styleRecalcs,
    layouts,
    selected: got.selected,
    at: got.at,
    hiddenAnimations: got.hiddenAnimations,
    sampleMs: got.sampleMs,
    glRenderer: got.glRenderer,
  };
}

const per = (n: number, s: Sample): string => (n / s.frames).toFixed(2);

function report(label: string, s: Sample): void {
  say(
    `${label}: at ${s.at.map((v) => v.toFixed(1)).join(', ')}, selected ${s.selected ?? 'nothing'}, ` +
      `${s.frames} frames in ${(s.sampleMs / 1000).toFixed(1)} s (${((s.frames * 1000) / s.sampleMs).toFixed(0)} fps) — ` +
      `DOM mutations ${s.mutations} (${(s.mutations / s.quietFrames).toFixed(2)}/frame), style recalcs ${s.styleRecalcs} (${(s.styleRecalcs / s.quietFrames).toFixed(2)}/frame), ` +
      `layouts ${s.layouts} (${(s.layouts / s.quietFrames).toFixed(2)}/frame), renderer.render ${per(s.renders, s)}/frame, ` +
      `render-target binds ${per(s.targetBinds, s)}/frame, draw calls ${s.draws} (busiest frame)`,
  );
  for (const [key, n] of s.top) say(`    ${String(n).padStart(5)}  ${(n / s.frames).toFixed(2)}/frame  ${key}`);
  say(`    running animations on unpainted elements: ${s.hiddenAnimations.length}${s.hiddenAnimations.length ? ` (${s.hiddenAnimations.join(', ')})` : ''}`);
  say(
    `    control: GL draws skipped ${s.drawsSkipped}, three counted ${s.drawsCounted} (${per(s.drawsSkipped, s)}/frame) — ` +
      (controlFailure(label, s) === null ? 'every draw skipped, the rest of every frame ran' : 'CONTROL FAILED'),
  );
}

/**
 * The instrument's own control (file comment, "Its frames draw no pixels"):
 * every draw three counted was skipped, and nothing was skipped that three did
 * not count, at least one a frame. Off this, the counts above may be of a
 * frame that is not the game's, or CI is rasterising again.
 */
function controlFailure(label: string, s: Sample): string | null {
  if (s.drawsSkipped === s.drawsCounted && s.drawsSkipped >= s.frames) return null;
  const why =
    s.drawsSkipped === 0
      ? 'nothing was skipped, so every frame is rasterised (and on CI times out)'
      : s.drawsSkipped !== s.drawsCounted
        ? 'a draw went around `renderer.render`, or three drew through an entry point this does not skip'
        : 'under one draw a frame, so the park is not being drawn at all';
  return `${label}: the GL draw stub skipped ${s.drawsSkipped} draws in ${s.frames} frames while three counted ${s.drawsCounted} — ${why}`;
}

try {
  const response = await fetch(`${BASE}/`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
} catch (error) {
  throw new Error(
    `check:dom-churn: nothing is serving ${BASE} (${String(error)}). ` +
      'Run `pnpm run check:served-dom-churn`, or point CHECK_DOM_CHURN_URL at your own dev server.',
  );
}

const failures: string[] = [];
let glRenderer = '(never reached)';
// SWIFTSHADER=1 forces the software rasteriser CI's runners have, as
// check:render-budget and check:static-freeze do, so a local run can see CI's frame.
const args = ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args });
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors: string[] = [];
  const seeds: number[] = [];
  page.on('pageerror', (e) => errors.push(String((e as Error)?.message ?? e)));
  page.on('console', (message) => {
    const said = /park seed (\d+)/.exec(message.text());
    if (said) seeds.push(Number(said[1]));
  });

  // 1. The assertion: the spawn, nothing selected.
  await page.goto(`${BASE}/spawn?seed=${SEED}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await ready(page);
  const idle = await sample(context, page, true);
  report('idle', idle);
  glRenderer = idle.glRenderer;

  if (seeds.length === 0) failures.push(`the page never reported its park seed, so the pin to ${SEED} is unproven`);
  else if (seeds.some((s) => s !== SEED)) failures.push(`asked for park seed ${SEED}, the page built ${seeds.join(', ')}`);

  if (!MEASURE) {
    // A probe that counted no frames, or whose browser counters are missing,
    // has measured nothing: say that, rather than pass on 0 <= ceiling.
    if (!(idle.frames >= SAMPLE_FRAMES)) failures.push(`sampled ${idle.frames} frames, wanted ${SAMPLE_FRAMES} — nothing is measured`);
    if (!(idle.renders >= idle.frames)) failures.push(`counted ${idle.renders} render calls in ${idle.frames} frames — the renderer hook is not counting`);
    const idleControl = controlFailure('idle', idle);
    if (idleControl) failures.push(idleControl);
    if (!Number.isFinite(idle.styleRecalcs) || !Number.isFinite(idle.layouts)) {
      failures.push(`Chromium reported no style/layout counters (${idle.styleRecalcs}, ${idle.layouts}) — nothing is measured`);
    }
    if (idle.selected !== null) failures.push(`something is selected at the spawn (${idle.selected}); the idle sample must have nothing selected — move it`);
    const check = (what: string, count: number, ceiling: number, frames = idle.frames): void => {
      const rate = count / frames;
      if (rate > ceiling) {
        failures.push(
          `${what}: ${count} in ${frames} frames = ${rate.toFixed(2)} a frame, ceiling ${ceiling} — ` +
            `standing still at the spawn. Busiest: ${idle.top.slice(0, 4).map(([k, n]) => `${n}× ${k}`).join('; ') || '(no DOM mutation recorded)'}`,
        );
      }
    };
    check('DOM mutation records', idle.mutations, MAX_MUTATIONS_PER_FRAME, idle.quietFrames);
    check('style recalculations', idle.styleRecalcs, MAX_STYLE_RECALCS_PER_FRAME, idle.quietFrames);
    check('layouts', idle.layouts, MAX_LAYOUTS_PER_FRAME, idle.quietFrames);
    check('renderer.render calls', idle.renders, MAX_RENDER_CALLS_PER_FRAME);
    if (idle.hiddenAnimations.length > MAX_HIDDEN_RUNNING_ANIMATIONS) {
      failures.push(
        `${idle.hiddenAnimations.length} CSS animations are running on elements nobody can see, ceiling ${MAX_HIDDEN_RUNNING_ANIMATIONS}: ` +
          `${idle.hiddenAnimations.join(', ')} — each one is a style recalculation every frame; pause it while its panel is hidden`,
      );
    }
  }

  // 2. A note, not an assertion: the same counts with the rainbow outline up.
  const stand = await page.evaluate(() => {
    const g = (window as unknown as {
      game: {
        world: { interactZones(): { id: string; standX: number; standZ: number }[] };
        player: { position: { x: number; z: number } };
      };
    }).game;
    const { x, z } = g.player.position;
    const zones = g.world.interactZones().filter((zone) => Number.isFinite(zone.standX) && Number.isFinite(zone.standZ));
    zones.sort((a, b) => Math.hypot(a.standX - x, a.standZ - z) - Math.hypot(b.standX - x, b.standZ - z));
    const nearest = zones[0];
    return nearest ? { id: nearest.id, x: nearest.standX, z: nearest.standZ } : null;
  });
  if (!stand) {
    say('selected: NOT MEASURED — the park reported no interact zone to stand at');
  } else {
    await page.goto(`${BASE}/spawn?pos=${stand.x.toFixed(2)},${stand.z.toFixed(2)}&seed=${SEED}`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await ready(page);
    const selected = await sample(context, page, false);
    report(`selected (stood at ${stand.id}'s stand spot)`, selected);
    const selectedControl = MEASURE ? null : controlFailure('selected', selected);
    if (selectedControl) failures.push(selectedControl);
    if (selected.selected === null) {
      say('selected: NOT MEASURED — nothing was selected there, so the outline counts above are of an unselected park');
    } else if (!MEASURE && selected.renders / selected.frames > MAX_RENDER_CALLS_PER_FRAME) {
      failures.push(
        `renderer.render ${per(selected.renders, selected)} a frame with ${selected.selected} selected, ceiling ${MAX_RENDER_CALLS_PER_FRAME} — ` +
          'the rainbow outline is a shell in the scene (one draw call), never a pass of its own',
      );
    }
  }
  if (errors.length > 0) failures.push(`page errors: ${errors.slice(0, 3).join(' | ')}`);
} finally {
  await browser.close().catch(() => {});
}

say(
  `style recalculation is still allowed up to ${MAX_STYLE_RECALCS_PER_FRAME} a frame: ` +
    'animations ticking on hidden elements (the iris dots, the boot hint) are NOT fixed, only counted',
);
say(`asserted on the idle spawn only (park seed ${SEED}, ${SAMPLE_FRAMES} frames); the selected sample is asserted for render calls alone, and other spaces and mini-games are not covered`);
say(
  `frames drawn without pixels (GL draws skipped, see the file comment) on ${glRenderer}; slowest single wait ${(slowestWait.ms / 1000).toFixed(1)} s ` +
    `(${slowestWait.what}) of the ${BOOT_TIMEOUT_MS / 1000} s each is allowed`,
);
if (MEASURE) {
  say('MEASURE=1: counts printed, nothing asserted');
} else if (failures.length > 0) {
  console.error(`\ncheck:dom-churn FAILED:\n  - ${failures.join('\n  - ')}`);
  process.exitCode = 1;
} else {
  console.log('check:dom-churn: an idle park writes nothing to the DOM and draws in two render calls.');
}
