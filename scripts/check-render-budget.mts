/**
 * **`check:render-budget` — draw calls and triangles per space, counted, not
 * timed** (120 fps plan, step 0b; `docs/perf/FRAME-DROPS-2026-11.md` on #746).
 *
 * The target is 120 fps, 8.3 ms a frame (CLAUDE.md). Wall-clock frame time
 * cannot be asserted in CI — a GitHub runner has a software rasteriser, and
 * timings there describe SwiftShader, not a phone (`gpu:frame-time` owns the
 * timed question, on a real GPU). **What CI can assert exactly is how much work
 * each frame asks for**: three.js counts every draw call and every triangle it
 * submits, and that count is the same on SwiftShader as on an iPhone. So each
 * space has a ceiling, and a change that adds a thousand draw calls to the park
 * goes red on its own PR instead of being found by a child as a stutter.
 *
 * ## How it measures
 *
 * Each scene is a deep link opened with `?perf=1`, the developer overlay's flag
 * (`core/perfProbe.ts`), so this reads **the same numbers a person sees on the
 * overlay**, not a second instrument's: `renderer.info.render` summed over every
 * render call in a frame (sky, scene, shadow pass, viewmodel, book reader).
 * It waits until the probe reports her in the expected space and the last
 * {@link SETTLE_FRAMES} frames were all *seen* — none held behind a cover, the
 * boot's included (`PerfFrame.held`) — then takes the **maximum** over a
 * fixed span of the world's own clock, a ceiling being a question about the
 * worst frame, not the typical one. A held frame in the span is a failure of
 * its own, never a count.
 *
 * **The span is of world time, the same on every machine.** Each scene opens
 * with `?clock=0` (`core/checkClock.ts`): the world is held at its first
 * moment while the boot settles, then stepped {@link SPAN_STEP} at a time to
 * {@link SPAN_SECONDS}, and every moment is read off a frame drawn once the
 * world has stopped there. This check used to stop the clock wherever it was
 * once the boot had settled, which was a different moment on every runner —
 * the park read 452, 475 and 464 draws on three CI runs of the same commit
 * (#946), because the rival carts idling past the spawn were in a different
 * place each time. Now the moments are fixed, so the worst one is too.
 *
 * The park is pinned to {@link CANONICAL_PARK_SEED} (`?seed=`), and the page is
 * held to having reported it: a different park has different stalls and a
 * different count, and a red run must be reproducible from its own transcript.
 *
 * ## The budgets
 *
 * {@link BUDGETS} are the counts measured on the commit that introduced this
 * check, plus {@link HEADROOM}. They are ceilings, ratcheted by hand: when a
 * step of the 120 fps plan lowers a count (crowd culling, chunked instancing,
 * merged props), lower the ceiling in the same PR — this check prints the slack
 * on every run so that is easy to see. **Never raise one to make a PR pass**
 * without saying, in that PR, what the new draws buy and what they cost against
 * 8.3 ms.
 *
 * ## Run it
 *
 * ```
 * pnpm run check:served-render-budget          # starts its own dev server
 * CHECK_RENDER_BUDGET_URL=http://127.0.0.1:5911 pnpm run check:render-budget
 * MEASURE=1 …                                  # print counts, assert nothing
 * CPU_THROTTLE=4 SWIFTSHADER=1 …               # a CI runner's renderer, a slower main thread
 * MUTATE=hold …                                # a cover put up mid-span: must go red
 * MUTATE=reattach …                            # a detached space put back: must go red
 * ```
 */
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_RENDER_BUDGET_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_RENDER_BUDGET_SEED ?? CANONICAL_PARK_SEED);
const MEASURE = process.env.MEASURE === '1';
/**
 * **`CPU_THROTTLE=10`** — the page's main thread slowed that many times
 * (Chrome's own CPU throttling) from the moment the game exists, so the park
 * is still built at full speed and the slow thread falls on the boot's cover
 * and the frames after it. A slow main thread is what stretched that cover
 * over the frames this check used to sample (see {@link measure}); this is how
 * to make a fast machine show it.
 */
const CPU_THROTTLE = Number(process.env.CPU_THROTTLE ?? 1);
/** Frames drawn in the expected space before sampling starts: the camera's snap and any iris settle. */
const SETTLE_FRAMES = 20;
/**
 * The span of world time sampled, in seconds from the world's first moment,
 * and the step between the moments read. Eight seconds takes in the Rail
 * Race's 3 s countdown and the start of the race, and the rival carts idling
 * round the walk-past ring past the park's spawn; a quarter of a second is a
 * couple of metres of a cart. Every moment is drawn, so on CI's software
 * renderer the span is 33 drawn frames a scene — the 40 the frozen sample took.
 */
const SPAN_SECONDS = 8;
const SPAN_STEP = 0.25;
/** A cold dev server builds the park and every lazy chunk on first ask. */
const BOOT_TIMEOUT_MS = 240_000;
/**
 * Measured + 5 % (27 Dec 2026; the plan's own figure was 10 %, and it hid whole
 * features going in). Ten was set when the counts were
 * not fixed — where she and the NPCs stood when the clock was frozen differed
 * between a GPU and CI's software renderer, by up to 2.8 % (castle, 399 vs
 * 410 draws). The span of world time ({@link SPAN_SECONDS}) has fixed them;
 * the rest is the slack a ceiling gives a PR, far
 * below any regression worth catching (one unculled crowd is 80 draws and
 * 1.7 M triangles).
 */
const HEADROOM = 1.05;

/** An upright phone. */
const UPRIGHT = [402, 874] as const;

interface Scene {
  /** A deep link from `main.ts`. */
  readonly path: string;
  /** What the probe must report before sampling: a space id, or its prefix. */
  readonly space: string;
  /** For a ride: she must be riding, or the count is of the park she walked into instead. */
  readonly riding?: boolean;
  /** World seconds let go by before the span starts: the part of a long ride that is meant. */
  readonly from?: number;
  /** The picture's size, if not 1000x700: what is in view, and so what is drawn, goes by its shape. */
  readonly size?: readonly [number, number];
  /** Measured counts on the commit that set them, before {@link HEADROOM}. */
  readonly draws: number;
  readonly tris: number;
  /**
   * The triangles' own headroom where the plan's {@link HEADROOM} is not
   * wanted: `1` holds a scene to exactly what it measured (the arcade's, below).
   */
  readonly triHeadroom?: number;
}

/**
 * Measured on `perf-step4-cull-crowd` (#756, the crowd culled), canonical
 * seed 5, 1000×700 at DPR 1, the highest of three runs — Apple M4 Pro (Metal)
 * twice and SwiftShader, CI's renderer, once. Counts do not depend on
 * resolution, only on what is drawn.
 *
 * Lowered from #752's first figures, measured on `main` before the crowd was
 * culled: park 610 draws / 3,664,324 tris, library 321 / 2,109,662, reptile
 * house 435 / 2,118,554, castle 410 / 2,629,482, hotel 336 / 1,799,960, rail
 * race 2174 / 4,247,652.
 *
 * **The park and the Rail Race lowered again by static batching** (120 fps
 * plan step 14, `world/staticBatch.ts`), measured on `perf/rides-static-merge`
 * the same way, Apple M4 Pro (Metal): park 590 -> 397 draws, Rail Race 2312
 * -> 1142 (`main` bfdebfe6 measured beside it, same machine, same hour). The
 * triangle figures are the branch's own: batching draws the off-screen parts
 * of a batch that is partly on screen, so they do not fall with the draws
 * (park 888,502 -> 930,452; `check:cull-audit` counts those parts).
 *
 * **Every space lowered again by item culling**
 * (`world/itemCull.ts`, `perf/item-cull`, December 2026): every instance, every
 * few metres of a big mesh and every prop a batch merged is tested on its own
 * against the frustum and the horizon, and only the survivors are drawn; tiles
 * and per-area batch tiles are gone, so a kind is one draw call. Measured with
 * `MEASURE=1` on park 5, Apple M4 Pro (Metal), draws / triangles:
 * park 397 / 930,452 -> 324 / 411,850; library 257 / 464,190 -> 245 / 277,632;
 * reptile house 371 / 473,082 -> 358 / 189,002; castle 332 / 185,674 -> 297 /
 * 119,246; hotel 272 / 154,488 -> 270 / 106,736; Rail Race 1142 / 1,986,952 ->
 * 951 / 1,564,021. The arcade, held exact, is re-measured beside its entry.
 *
 * **Re-measured for the grid of squares** (21 Dec 2026, `world/cullSquares.ts`):
 * the world is filed once into 8 m squares and ranges of buffers already on the
 * card are drawn, nothing re-uploaded per frame; a square the edge of the view
 * crosses is drawn by cell, not item by item, and meshes whose instances are
 * rewritten every frame (the reptiles) go back to three whole. Same method,
 * every space settled only once the culler has filed the world. Per item ->
 * squares: park 324 / 411,850 -> 342 / 447,443; library 245 / 277,632 -> 247 /
 * 322,330; reptile house 358 / 189,002 -> 361 / 295,352; castle 297 / 119,246
 * -> 281 / 106,208; hotel 270 / 106,736 -> 258 / 91,910; Rail Race 951 /
 * 1,564,021 -> 997 / 1,559,658; the arcade beside its entry. Every one is under
 * main's (the figures before item culling, above).
 *
 * **Raised for the drawn lines** (26 Dec 2026, `core/inkPass.ts`): what is
 * near enough to carry a line is drawn once more, into the picture the lines
 * are found in. That is what the new draws buy: one even line round everything,
 * where most things had none. Main with #1120 -> all the looks together, same
 * method: park 421 / 425,152 -> 511 / 522,176; library 248 / 312,112 -> 327 /
 * 487,633; reptile house 365 / 192,855 -> 591 / 274,066; arcade 106 / 100,014
 * -> 144 / 111,731; castle 267 / 102,486 -> 375 / 135,151; hotel 256 / 89,248
 * -> 342 / 108,897; Rail Race 826 / 1,236,508 -> 1046 / 1,801,557 (its draws
 * stay under the old figure, so only its triangles are raised). The park was
 * over its old 377 on main already. Against 8.3 ms, whole frames on an Apple M4
 * Pro in WebKit at phone size: on foot by day 6.5-7.4 ms on main, 5.5-6.8 here;
 * Rail Race by day 8.3-14.7 on main, 8.2-10.7 here (a busy machine). Not
 * measured on a phone.
 *
 * **Set again to what main draws** (27 Dec 2026: d17bc6636 with #1135, every
 * space, the arcade's triangles still held exact), Metal; the park, the
 * castle and the Rail Race the same on SwiftShader. Things under 4 px are left
 * out (#1189) and far fewer triangles are drawn, so all but the arcade's draws fall: park
 * 264 / 180,002; library 294 / 243,715; reptile house 424 / 205,046; arcade
 * 164 / 89,722; castle 347 / 99,374; hotel 342 / 61,919; Rail Race 783 / 911,695.
 * The ticket booths beside the rides (#1204, 700127e2b) take the park to 294 / 188,888.
 * The hills (#1297) gave seed 5 another layout, and the views another set of things
 * in them: park 284 / 217,639; ferris on the wheel 714 / 818,899; Rail Race 976 /
 * 1,277,394, whose first bend now looks over the dodgems, the flume and the crowd by
 * them. The ground and the paths laid over it are some 11,000 triangles of that.
 */
const BUDGETS: Readonly<Record<string, Scene>> = {
  park: { path: '/spawn', space: 'garden', draws: 284, tris: 217_639 },
  library: { path: '/library', space: 'library', draws: 294, tris: 243_715 },
  'reptile house': { path: '/reptile-house', space: 'reptileHouse', draws: 424, tris: 205_046 },
  // The arcade (#791) **with the claw machine in it** (#825): its room, entered
  // through `/arcade`. The empty room measured 93 / 62,980 on feat/arcade-791
  // (seed 5, Apple M4 Pro, three runs); this branch without the machine,
  // 85 / 60,868. The machine adds 10 draws and 42,752 triangles:
  //
  //   part                                               tris   draws
  //   body: the cabinet and the pile of capsules       12,428     1
  //   the body's ink (its outline hull)                12,334     1
  //   glows                                             1,726     3
  //   marquee, glass and its shine                        192     3
  //   at rest: gantry, claw, cable and the 11 loose
  //     capsules, baked into one while nothing moves    8,234     1
  //   the bake's ink                                    7,838     1
  //
  // **The triangles held to the measured count, with no headroom** — the
  // coordinator's ruling on #825 (4 Dec 2026): a new feature's ceiling is
  // re-measured with the feature in the room, not the empty room's figure
  // stretched, and taken exactly, so that any triangle added here later is a
  // decision made in its own PR, not slack quietly spent. What the machine
  // costs a frame is held where it is spent: `check:claw-machine-browser`
  // holds every frame from Play to home to the 8.3 ms budget.
  //
  // **And the wild Keeb-Kerb in it** (#799/#801), which lives in this room for
  // a player who has not caught it — `/arcade` on a fresh profile always has
  // it: the Artist's figure, +19 draws and +3,216 triangles (measured alone on
  // the room before the machine: 93 / 62,980 -> 112 / 66,196). It is there from
  // the first frame (`WildPets.nextEmergence`: a burrowless habitat's creature
  // does not surface later), so a GPU and CI's software renderer sample the
  // same room. Measured with both in the room on feat/keeb-kerb-pet-799 merged
  // with main 5bbe78e5, seed 5, 1000×700: **114 / 106,836**, every one of 20
  // frames, three runs on the Apple M4 Pro (Metal) and three under SwiftShader
  // (one of them at CPU_THROTTLE=4) — exactly the machine's 95 / 103,620 plus
  // the pet's 19 / 3,216. The triangles held to that count, no headroom, by the
  // same ruling.
  //
  // **Re-measured on main c62e93208 (20 Dec 2026)**, the same 33 moments this
  // check reads, per mesh, Metal and SwiftShader alike. Two changes since:
  // Its chip (#994) puts the rainbow outline on the Keeb-Kerb for
  // t = 1-2.75 s, a 3,214-triangle hull (and its 2-triangle speech bubble
  // went), which took the room to 110,048 over the old ceiling; then RiPika,
  // modelled (#1000), who walks in her parade, came in 10,600 triangles
  // lighter than the procedural one. Main: 106 / 99,448 (`?itemCull=0` on
  // this branch measures the same). Item culling: **106 / 99,244**. The grid
  // of squares (21 Dec): **106 / 99,444** — whole cells where items were.
  // With the drawn lines (26 Dec): **144 / 111,731**. The rainbow band (#1153)
  // draws each part of the lit Keeb-Kerb once more while it is lit, t = 1-2.75 s:
  // **164** here and 165 on CI; with the band's picture off, 143 (27 Dec).
  arcade: { path: '/arcade', space: 'arcade', draws: 164, tris: 89_722, triHeadroom: 1 },
  castle: { path: '/castle', space: 'castle.', draws: 347, tris: 99_374 },
  hotel: { path: '/hotel', space: 'hotel.', draws: 342, tris: 61_919 },
  // Riding, so the space is whatever the track passes through; `riding` is the guard.
  // The Space Ferris Wheel on an upright phone, whose tall view takes in most of
  // the park: high on the wheel, her car seen from outside as it lets go, and in space.
  'ferris: wheel': { path: '/ferris?car=saucer', space: '', riding: true, size: UPRIGHT, from: 12, draws: 714, tris: 818_899 },
  'ferris: flight': { path: '/ferris?car=saucer', space: '', riding: true, size: UPRIGHT, from: 27, draws: 634, tris: 688942 },
  'ferris: space': { path: '/ferris?car=saucer', space: '', riding: true, size: UPRIGHT, from: 52, draws: 108, tris: 61493 },
  'rail race': { path: '/rail-race', space: '', riding: true, draws: 976, tris: 1_277_394 },
};

const at = (path: string): string => `${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}&perf=1&clock=0`;

interface Measured {
  readonly space: string;
  readonly riding: boolean;
  readonly draws: number;
  readonly tris: number;
  readonly drawsMin: number;
  readonly trisMin: number;
  /** World seconds (`?clock=`) of the moment the most draws were counted at. */
  readonly worstAt: number;
  /** Moments read in the span — every {@link SPAN_STEP} to {@link SPAN_SECONDS}, or the span is short. */
  readonly sampled: number;
  /** Sampled frames a cover held back (`PerfFrame.held`). Must be 0: they are not what she sees. */
  readonly heldInSample: number;
  /** Frames held behind a cover before the span — the boot's, as a rule. Reported, so the wait is audible. */
  readonly heldBefore: number;
  readonly gpu: string;
  /** Objects reachable from the scene — what `updateMatrixWorld` and the render walk. */
  readonly sceneObjects: number;
  /** Objects under registered space roots that are out of the graph. */
  readonly keptOut: number;
  /** Whether the live game is taking undrawn spaces out of the graph at all. */
  readonly detaching: boolean;
  /** Roots of a space she is not in that are in the graph anyway. Must be empty. */
  readonly strays: readonly { readonly space: string; readonly name: string; readonly objects: number }[];
  /** The registered roots, as counted: `space/name objects in|out`. */
  readonly census: readonly string[];
}

/**
 * **`MUTATE=reattach`** — proves the stray count can go red. In the page,
 * before the census, one detached space root is put back in the scene the way
 * a careless `scene.add` would: straight past `DrawnSpaces`.
 */
const MUTATE_REATTACH = process.env.MUTATE === 'reattach';

/**
 * **`MUTATE=hold`** — proves a held frame in the span goes red. Halfway
 * through the span a cover is put up over the view and let go
 * (`RevealHold.request`, what every iris does), so the frames drawn while it
 * is up are held behind it.
 */
const MUTATE_HOLD = process.env.MUTATE === 'hold';

/** What this check reads of `window.__perf` (`core/perfProbe.ts`). */
interface PerfApi {
  readonly frameCount: number;
  frames(): { draws: number; tris: number; held: boolean }[];
  context(): Record<string, unknown>;
}

async function measure(page: Page, scene: Scene): Promise<Measured> {
  // Settled = the probe exists, she is where the link says, and the last
  // SETTLE_FRAMES frames were drawn there **and seen** — none of them held
  // behind a cover (`PerfFrame.held`). Counting frames alone was not enough:
  // a deep link boots behind a cover that holds the frames back until the
  // whole park is warm (`Game.holdFirstFrames`), and the probe counts those
  // frames too. Each draws nothing while the programs link, then one draws
  // the entire park unculled under each of its lightings
  // (`ShaderWarmup.drawEverything`, ~3,800 draws). She is in the garden from
  // the first of them, so on a runner slow enough for that cover to outlast
  // twenty frames the sample took it in: 3762 draws against a ceiling of 437,
  // min 0 (Checks shard 10, run 46868420240, 2 Dec 2026). Waiting on the
  // frames' own record rather than on a count is waiting on the thing itself.
  const settledFrom = await page.waitForFunction(
    ({ space, riding }) => {
      const perf = (window as unknown as { __perf?: PerfApi }).__perf;
      if (!perf) return false;
      const context = perf.context();
      if (!String(context['space']).startsWith(space)) return false;
      if (riding && context['riding'] !== true) return false;
      return perf.frameCount;
    },
    { space: scene.space, riding: scene.riding === true },
    { timeout: BOOT_TIMEOUT_MS, polling: 200 },
  );
  const from = Number(await settledFrom.jsonValue());
  await page.waitForFunction(
    ({ until, settle, space, riding }) => {
      const perf = (window as unknown as { __perf: PerfApi }).__perf;
      if (perf.frameCount < until) return false;
      const context = perf.context();
      if (!String(context['space']).startsWith(space)) return false;
      if (riding && context['riding'] !== true) return false;
      const recent = perf.frames().slice(-settle);
      if (!(recent.length === settle && recent.every((frame) => !frame.held))) return false;
      // And the culler has filed the world: it is a lazy chunk, and builds its
      // squares a few milliseconds a frame, drawing whole whatever it has not
      // filed yet — a warm-up, like a held frame, not what she sees after it.
      const cull = (window as unknown as { __itemCull?: { enabled: boolean; last: { filed: number; queued: number } } }).__itemCull;
      return cull !== undefined && (!cull.enabled || (cull.last.filed > 0 && cull.last.queued === 0));
    },
    { until: from + SETTLE_FRAMES, settle: SETTLE_FRAMES, space: scene.space, riding: scene.riding === true },
    { timeout: BOOT_TIMEOUT_MS, polling: 200 },
  );
  // **Then walk the world through one fixed span of its own clock**, and keep
  // the worst moment. The page opened with `?clock=0` (`core/checkClock.ts`),
  // so the world has been held at its first moment while the boot settled;
  // here it is stepped {@link SPAN_STEP} at a time to {@link SPAN_SECONDS},
  // and each moment is read off a frame drawn once the world has stopped
  // there. The moments are the same on every machine, and so is the worst.
  const span = await page.evaluate(
    async ({ from, seconds, step, hold }) => {
      const perf = (window as unknown as { __perf: PerfApi }).__perf;
      const clock = (window as unknown as { __checkClock?: { extend(s: number): void; state(): { seconds: number; stopped: boolean } } }).__checkClock;
      if (!clock) return null;
      const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));
      if (from > 0) {
        clock.extend(from);
        while (!clock.state().stopped) await nextFrame();
        for (let i = 0; i < 3; i += 1) await nextFrame();
      }
      const spanFrom = perf.frameCount;
      const heldBefore = perf.frames().filter((f) => f.held).length;
      const moments: { t: number; draws: number; tris: number }[] = [];
      const count = Math.round(seconds / step);
      for (let i = 0; i <= count; i++) {
        if (i > 0) clock.extend(step);
        if (hold && i === Math.floor(count / 2)) {
          void (window as unknown as { game: { revealHold: { request(why: string): Promise<void> } } }).game.revealHold.request('MUTATE=hold');
        }
        while (!clock.state().stopped) await nextFrame();
        const stoppedAt = perf.frameCount;
        while (perf.frameCount < stoppedAt + 1) await nextFrame();
        const frame = perf.frames().slice(-1)[0]!;
        moments.push({ t: clock.state().seconds, draws: frame.draws, tris: frame.tris });
      }
      const inSpan = perf.frames().slice(-(perf.frameCount - spanFrom));
      return { moments, heldInSpan: inSpan.filter((f) => f.held).length, heldBefore };
    },
    { from: scene.from ?? 0, seconds: SPAN_SECONDS, step: SPAN_STEP, hold: MUTATE_HOLD },
  );
  if (!span) throw new Error('no window.__checkClock — the page ignored ?clock=0, so the span would run on the wall clock (`core/checkClock.ts`)');
  const worst = span.moments.reduce((a, b) => (b.draws > a.draws ? b : a));
  const census = await page.evaluate(({ reattach }) => {
    const perf = (window as unknown as { __perf: PerfApi }).__perf;
    const context = perf.context();
    const space = String(context['space']);
    // **The graph census** (120 fps plan, step 2). `DrawnSpaces` says which
    // roots it owns and what space each belongs to; whether one is *in the
    // graph* is not taken from it — the scene is walked here, the way the
    // renderer walks it, and a root is "in" if that walk reaches it.
    interface Node { uuid: string; name: string; parent: Node | null; traverse(visit: (o: Node) => void): void; add(o: Node): void }
    const game = (window as unknown as {
      game: {
        engine: { scene: Node };
        world: {
          drawnSpaces: {
            isDetaching: boolean;
            detachedRoots(): Node[];
            census(): { space: string; name: string; uuid: string; objects: number }[];
          };
        };
      };
    }).game;
    const spaces = game.world.drawnSpaces;
    if (reattach) {
      const victim = spaces.detachedRoots()[0];
      if (victim) game.engine.scene.add(victim);
    }
    const reachable = new Set<string>();
    game.engine.scene.traverse((o) => reachable.add(o.uuid));
    const rows = spaces.census();
    return {
      space,
      riding: context['riding'] === true,
      gpu: String(context['gpu']),
      sceneObjects: reachable.size,
      keptOut: rows.filter((r) => !reachable.has(r.uuid)).reduce((sum, r) => sum + r.objects, 0),
      detaching: spaces.isDetaching === true,
      // A root may be in the graph only in its own space: the row's label is
      // the stem of that space's id (`castle` for `castle.great-hall`).
      strays: rows.filter((r) => reachable.has(r.uuid) && !space.startsWith(r.space)).map((r) => ({ space: r.space, name: r.name, objects: r.objects })),
      census: rows.map((r) => `${r.space}/${r.name} ${r.objects} ${reachable.has(r.uuid) ? 'in' : 'out'}`),
    };
  }, { reattach: MUTATE_REATTACH });
  return {
    ...census,
    draws: worst.draws,
    tris: Math.max(...span.moments.map((m) => m.tris)),
    drawsMin: Math.min(...span.moments.map((m) => m.draws)),
    trisMin: Math.min(...span.moments.map((m) => m.tris)),
    worstAt: worst.t,
    sampled: span.moments.length,
    heldInSample: span.heldInSpan,
    heldBefore: span.heldBefore,
  };
}

async function runScene(name: string, scene: Scene): Promise<{ result?: Measured; error?: string }> {
  // A fresh browser per scene: two parks in one Chromium under a software
  // renderer starve each other (check-deep-links.mts, `runInFreshBrowser`).
  // SWIFTSHADER=1 forces the software rasteriser CI's runners have, so a
  // local run can show the counts are the same there (they are counts, not
  // timings — that is the point of this check).
  const args = ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
  const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args });
  const errors: string[] = [];
  const seeds: number[] = [];
  // Every document the tab loads, and what the dev server's client said: a
  // measurement is of one page load, so a second one is named, not absorbed.
  const loads: string[] = [];
  const vite: string[] = [];
  const reloaded = (): string =>
    loads.length > 1 ? `the page loaded ${loads.length} times (${loads.join(' → ')})${vite.length ? `; vite said: ${vite.slice(-3).join(' | ')}` : ''}` : '';
  try {
    const context = await browser.newContext({ viewport: { width: scene.size?.[0] ?? 1000, height: scene.size?.[1] ?? 700 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String((e as Error)?.message ?? e)));
    page.on('console', (message) => {
      const said = /park seed (\d+)/.exec(message.text());
      if (said) seeds.push(Number(said[1]));
      if (message.text().startsWith('[vite]')) vite.push(message.text());
    });
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) loads.push(frame.url().replace(BASE, ''));
    });
    await page.goto(at(scene.path), { waitUntil: 'domcontentloaded', timeout: 60_000 });
    if (CPU_THROTTLE > 1) {
      // From the moment the game exists: the park is built at full speed,
      // and the slow thread falls on the boot's cover and what follows it.
      await page.waitForFunction(() => (window as unknown as { __perf?: unknown }).__perf !== undefined, null, { timeout: BOOT_TIMEOUT_MS, polling: 50 });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
    }
    const result = await measure(page, scene);
    if (reloaded()) return { error: `${name}: ${reloaded()}` };
    const wrong = seeds.filter((s) => s !== SEED);
    if (seeds.length === 0) return { error: `${name}: the page never reported its park seed, so the pin to ${SEED} is unproven` };
    if (wrong.length > 0) return { error: `${name}: asked for park seed ${SEED}, the page built ${wrong.join(', ')}` };
    if (errors.length > 0) return { error: `${name}: page errors: ${errors.slice(0, 3).join(' | ')}` };
    return { result };
  } catch (error) {
    return {
      error:
        `${name} (${scene.path}): ${String((error as Error)?.message ?? error).split('\n')[0]}` +
        `${errors.length ? ` — page errors: ${errors.slice(0, 3).join(' | ')}` : ''}${reloaded() ? ` — ${reloaded()}` : ''}`,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

const say = (line: string): void => {
  // stderr: a passing run's coverage note must be audible (CLAUDE.md).
  process.stderr.write(`[render-budget] ${line}\n`);
};

try {
  const response = await fetch(`${BASE}/`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
} catch (error) {
  throw new Error(
    `check:render-budget: nothing is serving ${BASE} (${String(error)}). ` +
      'Run `pnpm run check:served-render-budget`, or point CHECK_RENDER_BUDGET_URL at your own dev server.',
  );
}

const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const failures: string[] = [];
const rows: string[] = [];
let measuredScenes = 0;
for (const [name, scene] of Object.entries(BUDGETS)) {
  if (only && !only.has(name)) continue;
  const started = Date.now();
  const { result, error } = await runScene(name, scene);
  const secs = ((Date.now() - started) / 1000).toFixed(0);
  if (error || !result) {
    failures.push(error ?? `${name}: no result`);
    say(`${name}: FAILED to measure (${secs} s)`);
    continue;
  }
  measuredScenes++;
  const drawCeiling = Math.ceil(scene.draws * HEADROOM);
  const triHeadroom = scene.triHeadroom ?? HEADROOM;
  const triCeiling = Math.ceil(scene.tris * triHeadroom);
  const row =
    `${name.padEnd(14)} ${result.space.padEnd(14)} draws ${String(result.draws).padStart(5)} (min ${result.drawsMin}) / ceiling ${drawCeiling}` +
    `   tris ${String(result.tris).padStart(9)} (min ${result.trisMin}) / ceiling ${triCeiling}   ${secs} s`;
  rows.push(row);
  say(row);
  if (rows.length === 1) say(`renderer: ${result.gpu}`);
  say(`${name}: ${result.sampled} moments read, every ${SPAN_STEP} s of world time to ${SPAN_SECONDS} s; the most draws at ${result.worstAt.toFixed(2)} s; ${result.heldInSample} frames in the span held behind a cover; ${result.heldBefore} held frames waited out before it`);
  say(`${name}: scene graph ${result.sceneObjects} objects, ${result.keptOut} kept out of it — ${result.census.join('; ')}`);
  if (MEASURE) continue;
  // **Nothing from a space she is not in is in the graph the renderer walks**
  // (step 2). Asserted in every space this check visits, so the list of spaces
  // has one owner: BUDGETS above.
  if (!result.detaching) {
    failures.push(`${name}: the game is not detaching undrawn spaces at all (DrawnSpaces.isDetaching is false) — every interior is in the graph`);
  }
  for (const stray of result.strays) {
    failures.push(`${name}: she is in "${result.space}", yet "${stray.name}" (${stray.space}, ${stray.objects} objects) is in the scene graph — a space that is not drawn must be detached, not hidden`);
  }
  if (result.keptOut === 0) {
    failures.push(`${name}: 0 objects are kept out of the scene graph — nothing is registered or nothing is detached, so "no strays" says nothing here`);
  }
  // **The sample is of frames she sees, or it is not a sample.** A frame a
  // cover held back drew nothing, or drew the whole park unculled behind the
  // cover (`PerfFrame.held`); its count is neither the ceiling's question nor
  // a regression, so nothing below is asked of it.
  if (result.sampled < Math.round(SPAN_SECONDS / SPAN_STEP) + 1 || result.heldInSample > 0) {
    failures.push(
      `${name}: ${result.heldInSample} frames in the span were held behind a cover (RevealHold), ${result.sampled} moments read — ` +
        `the counts are of a warm-up, not of what she sees (max ${result.draws} draws, min ${result.drawsMin})`,
    );
    continue;
  }
  if (!(result.draws > 0 && result.tris > 0)) {
    failures.push(`${name}: counted ${result.draws} draws and ${result.tris} triangles — the probe is not counting, so nothing here is measured`);
    continue;
  }
  if (result.draws > drawCeiling) {
    failures.push(`${name}: ${result.draws} draw calls a frame, ceiling ${drawCeiling} (measured ${scene.draws} + ${Math.round((HEADROOM - 1) * 100)} %)`);
  }
  if (result.tris > triCeiling) {
    failures.push(`${name}: ${result.tris} triangles a frame, ceiling ${triCeiling} (measured ${scene.tris} + ${Math.round((triHeadroom - 1) * 100)} %)`);
  }
  if (result.draws < scene.draws * 0.8 || result.tris < scene.tris * 0.8) {
    say(`${name}: well under its measured count — lower its entry in BUDGETS in this PR so the gain is kept`);
  }
}

say(`measured ${measuredScenes} of ${Object.keys(BUDGETS).length} spaces on park seed ${SEED}; draws and triangles only — frame time is gpu:frame-time's, on a real GPU`);
if (MEASURE) {
  say('MEASURE=1: counts printed, nothing asserted');
} else if (failures.length > 0) {
  console.error(`\ncheck:render-budget FAILED:\n  - ${failures.join('\n  - ')}`);
  process.exitCode = 1;
} else {
  console.log('check:render-budget: every space is within its draw and triangle ceiling.');
}
