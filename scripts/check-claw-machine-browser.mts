/**
 * **`check:claw-machine-browser` — the arcade's claw machine, played in a real
 * browser through its real controls** (issue #825).
 *
 * `test/arcade/clawGame.test.ts` proves the round and its odds in Node, and
 * `test/arcade/arcadeRoom.test.ts` that the machine is solid. This proves the
 * machine the park actually builds:
 *
 * 1. **Desktop, 1280×800, mouse and keyboard.** From just inside the arcade's
 *    door she is **walked up** the way a child would: the mouse over the machine
 *    selects it — the rainbow outline is drawn and the "Play" chip shows —
 *    and a click on the chip walks her to its stand spot and starts the game.
 *    The camera comes in (the close-up holds, the whole glass case on screen),
 *    → moves the claw right on the screen and ↑ up it, and Space drops it.
 *    The dice are loaded so every grab would slip if it could: the first is
 *    a **near miss** ("So close!", then the claw is hers again), and the
 *    second **wins anyway** — the never-two-in-a-row rule, seen working in
 *    the park. The prize rises on screen, and the **camera comes home**: the
 *    close-up idle, the zoom back, she let go on her stand spot, free to walk
 *    off. Then Esc and the ✕ each stop a game in progress.
 * 2. **An upright phone, 390×844, by touch alone.** From `/claw-machine` the
 *    Play chip is tapped; a tap on the picture sends the claw to the spot
 *    under the finger (twice, to two spots); the Drop chip is tapped, and
 *    with the dice loaded to win she wins on that one drop; the camera comes
 *    home. The ✕ and both chips are thumb-sized, on
 *    screen and clear of each other and of the words.
 *
 * `CHECK_CLAW_MACHINE_URL` is the server (`with-dev-server` sets it) — the dev
 * server, because the check reads the dev-only `window.game`.
 * `CHECK_CLAW_MACHINE_ONLY=desktop|phone` runs one half;
 * `CHECK_CLAW_MACHINE_THROTTLE=4` plays the rounds under the phone stand-in's
 * CPU throttle. Screenshots go to
 * `CHECK_CLAW_MACHINE_SHOTS` (default `/tmp/check-claw-machine`).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { steady } from './lib/drawing.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { ARCADE_CLAW_STAND, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z } from '../src/world/arcade/layout.ts';
import { CLAW_GLASS_TOP_Y } from '../src/world/arcade/clawMachineDimensions.ts';
import { FRAME_BUDGET_MS } from '../src/core/perfTools.ts';
import { GL_WAITING_CALLS } from '../src/core/perfAttribution.ts';
import { randomUUID } from 'node:crypto';

const BASE = (process.env.CHECK_CLAW_MACHINE_URL ?? 'http://127.0.0.1:5951').replace(/\/$/, '');
const SHOTS = process.env.CHECK_CLAW_MACHINE_SHOTS ?? '/tmp/check-claw-machine';
const ONLY = process.env.CHECK_CLAW_MACHINE_ONLY ?? '';
/**
 * A CPU throttle for the round, from Play to home — `4` is the repo's phone
 * stand-in (`docs/perf`). Off (1) in the gate: what a busy runner does to the
 * frame limit is its margin's to absorb, not a multiplier's.
 */
const THROTTLE = Number(process.env.CHECK_CLAW_MACHINE_THROTTLE ?? 1);
const SEED = CANONICAL_PARK_SEED;
/** A cold dev server builds the park on first visit; the other served checks allow the same. */
const BOOT_TIMEOUT_MS = 240_000;
/** Wall-clock allowance for one round, drop to reveal, on a software renderer. */
const ROUND_TIMEOUT_MS = 90_000;
/** Wall-clock allowance for the close-up to solve and come in. */
const CLOSE_UP_TIMEOUT_MS = 30_000;
/** Smallest thumb target, CSS pixels, either side — `check:keeb-kerb-browser`'s figure. */
const MIN_BUTTON_PX = 44;
/** The zones' ids (`world/arcade/clawMachine.ts`). */
const PLAY_ZONE = 'arcade:claw-machine';
const STAND = { x: ARCADE_ORIGIN_X + ARCADE_CLAW_STAND.x, z: ARCADE_ORIGIN_Z + ARCADE_CLAW_STAND.z };

mkdirSync(SHOTS, { recursive: true });
const failures: string[] = [];
const fail = (line: string): void => {
  failures.push(line);
  console.error(`  FAIL ${line}`);
};
const ok = (line: string): void => console.log(`  ok   ${line}`);
const say = (cond: boolean, line: string): boolean => {
  if (cond) ok(line);
  else fail(line);
  return cond;
};

interface ClawState {
  phase: string;
  playing: boolean;
  saying: string;
  camState: string;
  riding: boolean;
  x: number;
  z: number;
  zoom: number;
  selected: string | null;
  outlined: boolean;
  wins: number;
  slips: number;
  drops: number;
  clawX: number;
  clawZ: number;
  /** The claw head on screen, NDC. */
  clawNdc: [number, number];
  /** The prize picture, when shown: on screen, NDC. */
  prize: [number, number] | null;
  /** The glass case's eight corners, NDC: the largest |x| and |y| among them. */
  caseReach: [number, number];
  /** The glass case's box on screen, NDC: min x, max x, min y, max y. */
  caseBox: [number, number, number, number];
  /**
   * Her drawn box on screen, NDC (min x, max x, min y, max y) — every mesh of
   * hers that is drawn, hat and hair and anything she holds — or null when
   * none of her is. Any of her behind the eye counts as the whole screen.
   */
  herBox: [number, number, number, number] | null;
  /** The eye's height in the machine's own frame (its floor is 0). */
  eyeY: number;
  /** The way the camera looks, its upward part: below 0 looks down. */
  lookY: number;
}

/**
 * Shader programs the renderer holds. Counted at Play and again once the round
 * is home: a program linked on a frame she can see blocks it
 * (`core/viewWarmup.ts`), and the close-up's dissolve is made of new ones —
 * her materials' dithered clones (`art/style/modelFade.ts`) — which the cover
 * into the room must have linked already (`game/render/warmPasses.ts`). Unwarmed, the
 * first fade linked three, measured at 29 ms (M4 Pro) to 72 ms (the phone
 * stand-in, 4x CPU throttle) in one frame.
 */
async function programs(page: Page): Promise<number> {
  return page.evaluate(() => (globalThis as { game?: any }).game.engine.renderer.info.programs.length as number);
}

/**
 * **The longest frame she may see from Play to home**: three of the game's
 * 8.3 ms frames (`FRAME_BUDGET_MS`, 120 fps), counted as the main thread's
 * own work on it plus its waits on the GPU process. What it is for is a frame
 * that stops dead: the close-up's first solve landing in one (161 ms on an M4
 * Pro, 612 under the phone stand-in's 4x throttle, when it cast every ray at
 * the machine's 25,000 baked triangles in one go), or a program linked on a
 * frame she can see.
 *
 * **Not the wall clock.** A frame was once `?perf=1`'s `cpu`, the wall time
 * of its tick and render calls, and a shared runner neither keeps the main
 * thread on the CPU nor its software GL keeping up. On #801's a4bcabae (CI
 * run 47563738642, shard 11) the phone's worst frame read 25.7 ms, over, and
 * its p99 21.4 against 10.4 on 7801d68a for the same code, while the
 * machine's own share of those frames read 3.3 ms against 2.7: the runner had
 * doubled the frames' wall time with the game doing no more work. So a frame
 * is now two numbers off the trace ({@link threadTimes}):
 *
 * - **its own work**: the thread clock (`tts`) across its tick, her put-down
 *   (the engine's) taken off. A runner taking the CPU away does not move it,
 *   and nor does the thread waiting between draws for a slow GPU to catch up.
 * - **its waits on the GPU process**: its time off the CPU inside the context
 *   calls that block until that process answers (`GL_WAITING_CALLS`, the
 *   list `core/perfAttribution.ts` times): a program's first use, which waits
 *   out its link, a status query, a read-back. Each such call's wall time
 *   less its thread time, so its own work is not counted twice. A round
 *   makes none of these calls at all ({@link GPU_WAITS_IN_PLAY}); this is
 *   what a link that gets into one anyway costs.
 *
 * The thread clock alone cannot see a link at all, so the waits are added,
 * not dropped. Three frames still: the margin for what the thread clock does
 * count that a runner can slow, its CPU, a collection, and at 4x the
 * throttle's spin.
 *
 * Proved on the dev server, M4 Pro, seed 5, 6 Dec 2026, at a498e8c7:
 * - **Noise**: the page's renderer SIGSTOPped for 6–14 ms about every 30 ms,
 *   by a script that SIGCONTs it after (about 1,280 stops and 12.8 s taken a
 *   run). Main's wall-clock guard went red in 2 of 12 runs (phone 25.1 and
 *   25.3 ms; worst 14.3–25.3 across them), this one in 0 of 12 (4.0–6.5).
 * - **A 30 ms busy-wait** in one frame's render, outside the machine's own
 *   work: 31.1 ms desktop, 30.7 phone, 1 over each; the share guard green.
 * - **A program linked on a frame she can see** (a heavy fragment shader on
 *   a copy of one of the machine's meshes): 96.4 ms desktop (its own 3.6,
 *   waiting 92.8 in 47 calls), 89.0 phone (3.6 and 85.4). With the waits
 *   left out, green at 4.7 and 5.1 while that frame took 101.2 and 102.5 ms
 *   by the wall clock: the thread clock alone is blind to a link.
 * - **Her dissolve unwarmed** (the cover's warm pass and `ModelFade.prime`
 *   both off): three programs on the frame the fade begins, 21.9 ms desktop
 *   (its own 7.2, waiting 14.6) and 19.5 phone, under the limit with
 *   `programs()` red; at `CHECK_CLAW_MACHINE_THROTTLE=4`, 45.2 and 43.2 ms,
 *   1 over each (the wall clock 45.0 and 43.3).
 * - Unperturbed: worst 5.7 ms desktop, 5.6 phone (its own 5.1, waiting 0.5).
 */
const FRAME_LIMIT_MS = 3 * FRAME_BUDGET_MS;

/**
 * **How many calls that wait on the GPU process the round may make, Play to
 * home: none** (#861). Each is a synchronous round trip, and a round trip
 * waits for everything the GPU process has queued before it, so its cost is
 * however far behind the GPU is: the first use of a program (three reading
 * its uniforms back), 0.4 ms on the M4 Pro, was 18.1 ms on a CI runner (#854,
 * 59c0f6fc: desktop's worst frame 33.1 ms, 18.1 of it this wait, in the 22
 * calls of the tap marker's first use) and 111–189 ms under SwiftShader,
 * where a `getError` put just before it took the whole wait and the
 * program's own query 0.3–0.5 ms. A count, so no runner's speed moves it:
 * every program the round draws has had its first use behind the cover into
 * the room (`ViewWarmup.step`), and nothing else in it asks.
 *
 * Proved on the dev server, M4 Pro, seed 5, 6 Dec 2026, at 1f310538 (the
 * fix) with this guard:
 * - With the fix: 0 calls, desktop and phone; under SwiftShader
 *   (`--use-angle=swiftshader`), 0 and 0, the worst frame 8.9 and 8.3 ms; at
 *   `CHECK_CLAW_MACHINE_THROTTLE=4`, 0 and 0; under the SIGSTOP noise (6–14
 *   ms about every 30 ms), 0 and 0 in 2 of 2 runs.
 * - With `ViewWarmup`'s first uses left to play: red, 58 calls in 2 frames
 *   desktop (the tap marker's 22 as she is walked to the stand, then the
 *   prize's) and 90 in 3 phone (the highlight's rings, her name label, the
 *   prize), 0.4–0.5 ms a frame on Metal, under the frame limit there. Under
 *   SwiftShader the same calls waited 189.0 ms desktop and 303.1 phone, and
 *   the frame guard went red at 198.5 and 313.9 ms.
 *
 * **A 0 is only believed once the instrument has been seen to count** (review
 * on #869: with the wrap list emptied, this passed a broken tree with the
 * very line a real pass prints). So, once the round is home and in no frame,
 * the page links a program of its own through three and gives it its first
 * use, each in a share of its own, then releases it (`__clawControl`); both
 * must be seen to wait, and every name in `GL_WAITING_CALLS` must be on the
 * context to be wrapped. Through three's own path, so a bound reference or a
 * changed way to the context fails it too. If not, its own line fails, and
 * this and the frame guard fail with it, saying the instrument is not live.
 * Proved at b0d39ecf, same machine:
 * - Unperturbed: the control's link 3 calls, its first use 30, both halves;
 *   the round 0 and 0.
 * - First uses left to play and the wrap list emptied (the review's broken
 *   tree): red, the control 0 and 0, and all three lines fail, both halves.
 * - The wrapper's `gl b`/`gl e` marks removed: red, the control 0 and 0.
 * - One entry renamed (`getActiveUnifrom`): red, "the context has no
 *   getActiveUnifrom to wrap" (the control's first use still 21).
 * - First uses left to play, the instrument intact: the control seen, and
 *   this red at 58 and 90 as above.
 */
const GPU_WAITS_IN_PLAY = 0;

/**
 * **The machine's own share of any one frame from Play to home** — its
 * `update` and its camera (`applyCamera`: the close-up's solve, a slice a
 * frame, and its flight): at most one frame's budget. The solve may take
 * its slice of a frame (`FINE_SOLVE_BUDGET_MS`, 2 ms, for this stepwise
 * shot) and then finishes the step it is on, which is a few rays once the
 * room is cut into pieces ahead of time (`ClawCamera.warm`, under the cover
 * into the room) and was a sample's six rays at the whole of the machine
 * without that. With the warm-up's eye remembered and judged against the
 * room as it still stands (`judgedReading`), a press casts no ray at all: it
 * takes the shot. The press itself (`start`, in the click or the tap, between
 * frames) is held to the same limit, as an entry of its own. This is the
 * number that sees the warm-up go. Her put-down when she is let go is timed
 * apart: it is the engine's, every ride's (`Player.endRide`).
 *
 * **Counted by the main thread's own clock, not the wall's** (#847). Each
 * share was once one `performance.now()` sample, and a shared runner's main
 * thread is not always on the CPU: the press read 9.1 ms on one CI run
 * (47554554279, phone) and a release frame 8.5 ms on another (47557132561,
 * desktop), on paths those runs otherwise measured at 1–6 ms. Whichever
 * share the runner stalled in failed the build. Now each share's edges and
 * spans are marked for a user-timing trace, whose thread clock (`tts`,
 * {@link threadTimes}) stands still while the thread is not running, so
 * time taken by the runner is never the machine's. A collection on the
 * thread is still counted, and so is the 4x throttle, which Chromium makes
 * by spinning in a signal handler on that very thread. A share with no
 * thread time in the trace fails the check rather than counting as 0, and so
 * does a run whose press was not measured. Only the thread's own work is
 * counted: a wait on the GPU process (a shader link, a read-back) would not
 * be. Seeing that is the whole frame's job ({@link FRAME_LIMIT_MS}), which
 * adds a frame's waits on the GPU process to its thread time.
 *
 * Proved with a noisy neighbour on demand, on the dev server, M4 Pro, seed 5,
 * 5 Dec 2026: the page's renderer was SIGSTOPped for 6–14 ms, about every
 * 30 ms, by a script that SIGCONTs it after. Under that noise the wall-clock
 * guard (main, 5bbe78e5) went red in 3 of 5 runs (worst 9.9, 12.5, 12.2 and
 * 11.6 ms, every one on a share that measures under 3.2 ms unperturbed).
 * This one stayed green in 3 of 3 (worst 3.1 ms, while the wall clock read
 * 13.6 ms for a share whose own time was 0.1). At 1a95f149, unperturbed:
 * 2.9 ms desktop, 1.0 phone (the press). Still red with the warm-up removed
 * (`warmCamera` never called): 16.3 and 12.6 ms, 4 and 3 over; at
 * `CHECK_CLAW_MACHINE_THROTTLE=4`, 55.9 and 55.0, 34 over each. Still red
 * with a 20 ms wait put into the press: 20.9 and 21.0 ms, "the press
 * itself, between frames", 1 over each; at 4x, 23.3 and 24.9.
 *
 * By the wall clock, at 4b754b78 with the press's entry, dev server, M4 Pro, seed 5, 4 Dec
 * 2026: the machine's own worst 2.3 ms desktop and 0.9 phone (the press);
 * at `CHECK_CLAW_MACHINE_THROTTLE=4`, 5.2 and 4.4 (the press). Proved red
 * there with the warm-up removed (`warmCamera` never called): 15.1 and
 * 13.2 ms, 4 and 3 over; and with a 20 ms wait put into the press: 21.0 and
 * 21.1 ms, "the press itself, between frames", 1 over each, which no frame's
 * own record had counted.
 *
 * Earlier, with the warm-up removed (`warmCamera` never called), dev
 * server, M4 Pro, seed 5, 4 Dec 2026, at f3805180 (2 ms slice, remembered
 * eye judged first): the machine's own worst frame 14.2 ms desktop and
 * 15.5 ms phone, 3 and 4 frames over (the whole frame's worst 15.1 and
 * 16.8, under {@link FRAME_LIMIT_MS}), against 2.4 and 2.7 with it (whole
 * frames 4.1 and 5.0); without it the phone's reveal fails too (she hid
 * 30.5% of the case). Earlier, at ce5c0d8d (4 ms slice): 14.9 and 13.0
 * without, 4.8 and 4.2 with; and under the 4x throttle
 * (`CHECK_CLAW_MACHINE_THROTTLE=4`) without it, the whole frame's worst was
 * 57.2 and 67.2 ms, 6 and 7 over; with it, 20.7 and 20.9 — her put-down,
 * 15.5 ms of it, then still counted.
 */
const CLAW_SHARE_LIMIT_MS = FRAME_BUDGET_MS;
/** The press's share's label ({@link watchFrames}): exactly one per run, or the press went unmeasured. */
const PRESS_AT = 'the press itself, between frames';

/** A mark the page made (`performance.mark`) as the trace recorded it: its name, and when, by both clocks (µs). */
interface Mark {
  name: string;
  /** Wall clock. */
  ts: number;
  /** The page's main thread's own CPU time: it stands still while the thread is not running. */
  tts: number | undefined;
  /** The thread that made it, `pid:tid`: every one of a watch's marks must come from one. */
  thread: string;
}

/** A share's time by the main thread's own clock ({@link threadTimes}), ms: NaN when its marks cannot say. */
interface ShareTime {
  /** The machine's own spans in it, less the engine's spans inside them. */
  own: number;
  /** All of it, edge to edge, less every span of the engine's in it. */
  whole: number;
  /**
   * Its time off the CPU inside the context's calls that wait on the GPU process: each such call's
   * wall time less its thread time, so a call's own work is never counted twice.
   */
  waited: number;
  /** How many of those calls it made. */
  waits: number;
}

/** How long the trace may take to hand everything over once it is ended, before that is a failure rather than a hung job. */
const TRACE_END_TIMEOUT_MS = 30_000;

/**
 * Each page's DevTools session while its frames are watched ({@link watchFrames}): the watch's
 * nonce, the marks its trace has given up so far that carry it, and how many named like the
 * watch's own (`claw …`) did not.
 */
const sessions = new Map<Page, { cdp: CDPSession; nonce: string; marks: Mark[]; foreign: number }>();

/**
 * **Each share in the main thread's own time**: its marks' (`claw <nonce> <n> …`, {@link watchFrames})
 * thread clock (`tts`), which a runner taking the CPU away does not move. The machine's own spans
 * less the engine's spans inside them, held to {@link CLAW_SHARE_LIMIT_MS}; the share edge to edge
 * less every engine span in it — for a tick, the whole frame's own work; and its waits on the GPU
 * process, the one time off the CPU that is the frame's (`gl b|e`, by both clocks). The last two
 * together are held to {@link FRAME_LIMIT_MS}. A share whose marks are missing, unbalanced or carry
 * no thread clock is NaN throughout, never 0: it is counted as unmeasured, not as cheap.
 */
function threadTimes(marks: Mark[]): Map<number, ShareTime> {
  const byShare = new Map<number, Mark[]>();
  for (const mark of marks) {
    const n = Number(mark.name.split(' ')[2]);
    byShare.set(n, [...(byShare.get(n) ?? []), mark]);
  }
  const times = new Map<number, ShareTime>();
  for (const [n, own] of byShare) {
    own.sort((a, b) => a.ts - b.ts);
    let ms = 0;
    let depth = 0;
    let engineDepth = 0;
    let from = NaN;
    let engineFrom = NaN;
    // Every engine span, inside the machine's or not: the whole share's to take off.
    let engine = 0;
    let anyEngineDepth = 0;
    let anyEngineFrom = NaN;
    // The calls that wait on the GPU process: never nested, as only the outermost wrapper marks.
    let waited = 0;
    let waits = 0;
    let glDepth = 0;
    let glFrom: Mark | null = null;
    let begun = NaN;
    let ended = NaN;
    for (const mark of own) {
      const at = (mark.tts ?? NaN) / 1000;
      const what = mark.name.split(' ').slice(3).join(' ');
      if (what === 'share b') begun = at;
      else if (what === 'share e') ended = at;
      else if (what === 'own b') {
        if (depth++ === 0) from = at;
      } else if (what === 'own e') {
        if (--depth === 0) ms += at - from;
      } else if (what === 'engine b') {
        if (anyEngineDepth++ === 0) anyEngineFrom = at;
        if (depth > 0 && engineDepth++ === 0) engineFrom = at;
      } else if (what === 'engine e') {
        if (anyEngineDepth > 0 && --anyEngineDepth === 0) engine += at - anyEngineFrom;
        if (engineDepth > 0 && --engineDepth === 0) ms -= at - engineFrom;
      } else if (what === 'gl b') {
        if (glDepth++ === 0) glFrom = mark;
      } else if (what === 'gl e') {
        if (glDepth > 0 && --glDepth === 0 && glFrom) {
          // Off the CPU: its wall time less its thread time (both µs). Never below 0 for the clocks' grain.
          waited += Math.max(0, mark.ts - glFrom.ts - ((mark.tts ?? NaN) - (glFrom.tts ?? NaN))) / 1000;
          waits += 1;
        }
      }
    }
    const whole = Number.isFinite(begun) && Number.isFinite(ended) && Number.isFinite(waited) && depth === 0 && engineDepth === 0 && anyEngineDepth === 0 && glDepth === 0;
    times.set(n, whole ? { own: ms, whole: ended - begun - engine, waited, waits } : { own: NaN, whole: NaN, waited: NaN, waits });
  }
  return times;
}

/**
 * Starts recording every frame from now: `?perf=1`'s records (copied out of
 * its ring every second, so a long round loses none) and, per tick, the time
 * spent in the machine's own `update` and `applyCamera` — and the press
 * itself (`start`), which runs between frames, as an entry of its own. Each
 * of those shares is timed twice: by the wall clock in the page, and by the
 * main thread's own clock in a trace of the page's marks ({@link threadTimes}),
 * which is the one held to the limit. Each tick also sums its time blocked in
 * the context's calls that wait on the GPU process (`GL_WAITING_CALLS`), which
 * that clock cannot see. Every mark carries a nonce made for this watch, so
 * only this page's marks are ever counted, whatever else marks in the trace
 * and whichever of it arrives first. A full collection
 * first, so that the old generation a boot leaves behind is not swept on a
 * frame of the round — the round's own garbage is young and cheap, and is
 * counted.
 */
async function watchFrames(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  // Held open until home: a session's emulation goes with it.
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  // The page's marks, with the main thread's own clock on each (`tts`): only the user-timing
  // category, so the trace records next to nothing but them. Replied to once every process traces.
  const nonce = randomUUID().slice(0, 8);
  const ours = `claw ${nonce} `;
  const session = { cdp, nonce, marks: [] as Mark[], foreign: 0 };
  cdp.on('Tracing.dataCollected', (event) => {
    for (const item of event.value as { name?: unknown; ts?: unknown; tts?: unknown; pid?: unknown; tid?: unknown }[]) {
      if (typeof item.name !== 'string' || !item.name.startsWith('claw ') || typeof item.ts !== 'number') continue;
      if (!item.name.startsWith(ours)) session.foreign += 1;
      else session.marks.push({ name: item.name, ts: item.ts, tts: typeof item.tts === 'number' ? item.tts : undefined, thread: `${String(item.pid)}:${String(item.tid)}` });
    }
  });
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['blink.user_timing'], excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
  sessions.set(page, session);
  const waiting: readonly string[] = Object.values(GL_WAITING_CALLS).flat();
  await page.evaluate(({ pressAt, nonce, waiting }) => {
    const w = globalThis as any;
    const game = w.game;
    const claw = game.world.arcade.clawMachine;
    if (!w.__clawShareWrapped) {
      w.__clawShareWrapped = true;
      let spent = 0;
      let engine = 0;
      // Every share (a tick's, or the press's) is numbered, and its edges and the spans inside it are
      // marked for the trace: `claw <nonce> <n> share b|e`, `own b|e` round the machine's work,
      // `engine b|e` round her put-down. 0 between shares: a call outside one is in none, as `spent`
      // drops it. The nonce is the current watch's.
      let numbered = 0;
      let current = 0;
      const mark = (what: string): void => {
        if (current !== 0) performance.mark(`claw ${w.__clawWatch.nonce} ${current} ${what}`);
      };
      // The calls that wait on the GPU process — a program's link, a read-back — marked round
      // (`gl b|e`): the thread is off the CPU while it waits, so its own clock never sees that, and
      // the wall clock across just these calls is what does. Wrapped on the context instance, over
      // `?perf=1`'s own wrappers.
      const gl = game.engine.renderer.getContext();
      for (const name of waiting) {
        const call = gl[name];
        if (typeof call !== 'function') continue;
        gl[name] = function (...args: unknown[]) {
          mark('gl b');
          try {
            return call.apply(gl, args);
          } finally {
            mark('gl e');
          }
        };
      }
      // A name in the list the context does not have is wrapped as nothing: held against the run
      // (framesHeld), never skipped in silence.
      w.__clawUnwrapped = waiting.filter((name) => typeof gl[name] !== 'function');
      // The instrument's control (see GPU_WAITS_IN_PLAY), made once the round is home: a program
      // linked and given its first use through three's own path, each in a share of its own and in
      // no tick, then released. Both must be seen to wait, or nothing in the round could have been.
      w.__clawControl = (): { link: number; firstUse: number } => {
        const renderer = game.engine.renderer;
        let like: any = null;
        claw.placed.model.root.traverse((object: any) => {
          if (!like && object.isMesh && !object.isInstancedMesh && !object.isSkinnedMesh && object.material && !Array.isArray(object.material)) like = object;
        });
        if (!like) return { link: 0, firstUse: 0 };
        const material = like.material.clone();
        material.name = 'claw: the instrument\'s control';
        // A program of its own, never one already linked and used.
        material.customProgramCacheKey = () => `claw control ${w.__clawWatch.nonce}`;
        const mesh = new like.constructor(like.geometry, material);
        const share = (work: () => void): number => {
          const outer = current;
          const n = ++numbered;
          current = n;
          mark('share b');
          try {
            work();
          } finally {
            mark('share e');
            current = outer;
          }
          return n;
        };
        try {
          const link = share(() => renderer.compile(mesh, game.camera.camera));
          const program = renderer.properties.get(material).currentProgram;
          const firstUse = share(() => {
            program?.getUniforms();
            program?.getAttributes();
          });
          return { link, firstUse };
        } finally {
          // Its program goes with it, so the count of programs linked is as the round left it.
          material.dispose();
        }
      };
      // Her put-down when she is let go is the engine's, every ride's (`Player.endRide` →
      // `putDownSpot`): 2.4–3.2 ms on an M4 Pro at the stand. Timed, and not counted as the machine's.
      const player = game.player;
      const endRide = player.endRide;
      player.endRide = function (this: unknown, ...args: unknown[]) {
        mark('engine b');
        const from = performance.now();
        try {
          return endRide.apply(this, args);
        } finally {
          engine += performance.now() - from;
          mark('engine e');
        }
      };
      for (const key of ['update', 'applyCamera']) {
        const own = claw[key];
        claw[key] = function (this: unknown, ...args: unknown[]) {
          mark('own b');
          const from = performance.now();
          try {
            return own.apply(this, args);
          } finally {
            spent += performance.now() - from;
            mark('own e');
          }
        };
      }
      // The press itself (`start`) runs in the click or the tap, between two frames and in no
      // tick, yet whatever it does holds the next frame back all the same: its own entry, held to
      // the same limit. A solve begun there, or a judgement read, would otherwise be in no frame.
      const press = claw.start;
      claw.start = function (this: unknown, ...args: unknown[]) {
        const outer = current;
        const n = w.__clawWatch?.on ? ++numbered : 0;
        current = n;
        mark('share b');
        mark('own b');
        const t = performance.now();
        try {
          return press.apply(this, args);
        } finally {
          const ms = performance.now() - t;
          mark('own e');
          mark('share e');
          current = outer;
          const watch = w.__clawWatch;
          if (watch?.on && n !== 0) watch.shares.push({ n, t, ms, engine: 0, at: pressAt });
        }
      };
      const tick = game.tick;
      game.tick = function (this: unknown, ...args: unknown[]) {
        spent = 0;
        engine = 0;
        const n = w.__clawWatch?.on ? ++numbered : 0;
        current = n;
        mark('share b');
        const t = performance.now();
        try {
          return tick.apply(this, args);
        } finally {
          mark('share e');
          current = 0;
          const watch = w.__clawWatch;
          if (watch?.on && n !== 0) watch.shares.push({ n, t, ms: spent - engine, engine, at: `${claw.game.phase}, close-up ${claw.camera.state}` });
        }
      };
    }
    const watch = { on: true, nonce, from: performance.now(), frames: new Map<number, { t: number; cpu: number }>(), shares: [] as unknown[], timer: 0 };
    const copy = (): void => {
      for (const frame of w.__perf.frames()) if (frame.t >= watch.from && !frame.held) watch.frames.set(frame.t, { t: frame.t, cpu: frame.cpu });
    };
    watch.timer = setInterval(copy, 1000);
    (watch as any).copy = copy;
    w.__clawWatch = watch;
  }, { pressAt: PRESS_AT, nonce, waiting });
}

/** A share as the page timed it ({@link watchFrames}): a tick, or the press. `ms` is the machine's own work in it and `engine` her put-down, both by the wall clock. */
interface Share {
  n: number;
  t: number;
  ms: number;
  engine: number;
  at: string;
}

/** Stops the recording and holds the frames from Play to home to {@link FRAME_LIMIT_MS} and {@link CLAW_SHARE_LIMIT_MS}. */
async function framesHeld(page: Page, label: string): Promise<void> {
  if (THROTTLE > 1) label = `${label} at ${THROTTLE}x`;
  // The page stops recording first and the trace after, so every share it kept was made while the trace ran.
  const { frames, shares, control, unwrapped } = await page.evaluate(() => {
    const w = globalThis as any;
    const watch = w.__clawWatch;
    watch.copy();
    clearInterval(watch.timer);
    // Home, every frame copied, and the next tick not yet run: off the round, in no frame.
    const control = w.__clawControl() as { link: number; firstUse: number };
    watch.on = false;
    performance.clearMarks();
    return {
      frames: [...watch.frames.values()] as { t: number; cpu: number }[],
      shares: watch.shares as Share[],
      control,
      unwrapped: w.__clawUnwrapped as string[],
    };
  });
  const watching = sessions.get(page);
  // This watch's own marks: its nonce is in every one (watchFrames). Another page's or thread's are
  // numbered from 1 as well, and are only counted, as left out.
  const marks: Mark[] = [];
  let foreign = 0;
  if (watching) {
    const traced = new Promise<void>((resolve) => watching.cdp.once('Tracing.tracingComplete', () => resolve()));
    await watching.cdp.send('Tracing.end');
    // Bounded: a trace that never completes is a failure here, not a job left to its runner's timeout,
    // which GitHub reports as cancelled rather than red.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ended = await Promise.race([traced.then(() => true), new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), TRACE_END_TIMEOUT_MS)))]);
    clearTimeout(timer);
    if (!ended) fail(`${label}: the trace had not completed ${TRACE_END_TIMEOUT_MS / 1000} s after it was ended (${watching.marks.length} marks so far)`);
    marks.push(...watching.marks);
    foreign = watching.foreign;
    if (THROTTLE > 1) await watching.cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await watching.cdp.detach();
    sessions.delete(page);
  }
  const ownTime = threadTimes(marks);
  // Faults of the clock itself, which either guard would otherwise pass over. The press does about a
  // millisecond of real work: a thread clock that does not move over it is frozen, and would read
  // every share and every frame as 0. And one page's marks all come from its one main thread.
  const press = shares.find((share) => share.at === PRESS_AT);
  const pressTime = press ? (ownTime.get(press.n)?.own ?? NaN) : NaN;
  const clockMoved = pressTime > 0;
  const threads = new Set(marks.map((mark) => mark.thread)).size;
  const clockSound = clockMoved && threads === 1;
  const clockNotes =
    `${press && !clockMoved ? `; the press took ${pressTime} ms by the thread clock, so it is not moving` : ''}` +
    `${threads !== 1 ? `; this watch's marks came from ${threads} threads` : ''}` +
    `${foreign > 0 ? `; ${foreign} marks from another page or thread left out` : ''}`;
  // The instrument's control (GPU_WAITS_IN_PLAY): without it, an instrument that sees nothing reads
  // as a round that asks nothing. Both guards that count waits are held to it.
  const linkTime = ownTime.get(control.link);
  const useTime = ownTime.get(control.firstUse);
  const seen = (time: ShareTime | undefined): number => (time && Number.isFinite(time.waited) ? time.waits : 0);
  const instrumentLive = seen(linkTime) > 0 && seen(useTime) > 0 && unwrapped.length === 0;
  const instrumentNotes = instrumentLive
    ? ''
    : `; THE INSTRUMENT IS NOT LIVE, so no wait could have been seen: its control's link made ${seen(linkTime)} calls that must wait, its first use ${seen(useTime)}` +
      `${unwrapped.length > 0 ? `, and the context has no ${unwrapped.join(', ')} to wrap` : ''}`;
  say(
    instrumentLive,
    `${label}: the instrument sees the calls that wait on the GPU process: a program of its own, off the round, linked through three in ${seen(linkTime)} of them ` +
      `(${(linkTime?.waited ?? NaN).toFixed(1)} ms) and given its first use in ${seen(useTime)} (${(useTime?.waited ?? NaN).toFixed(1)} ms), ` +
      `every name in GL_WAITING_CALLS wrapped${unwrapped.length > 0 ? ` but ${unwrapped.join(', ')}` : ''}` +
      instrumentNotes,
  );

  // Each frame's tick: the first begun at or after the frame's start, and inside it — the probe
  // stamps the frame just before it calls the tick (`Game`'s loop under `?perf=1`).
  shares.sort((a, b) => a.t - b.t);
  const tickOf = (frame: { t: number; cpu: number }): Share | null => {
    let low = 0;
    let high = shares.length - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if ((shares[mid]?.t ?? -Infinity) >= frame.t) {
        found = mid;
        high = mid - 1;
      } else low = mid + 1;
    }
    const tick = shares[found];
    return tick && tick.t <= frame.t + frame.cpu ? tick : null;
  };
  // A frame is its tick's own work by the thread clock, her put-down taken off (the engine's, above),
  // plus its time blocked on the GPU process: see FRAME_LIMIT_MS. The wall clock's reading is kept to
  // be printed, never held.
  const counted = frames.map((frame) => {
    const tick = tickOf(frame);
    const time = tick ? ownTime.get(tick.n) : undefined;
    const thread = time?.whole ?? NaN;
    const gpu = time?.waited ?? NaN;
    return { tick, thread, gpu, waits: time?.waits ?? 0, ms: thread + gpu, wall: frame.cpu - (tick?.engine ?? 0) };
  });
  type Counted = (typeof counted)[number];
  const top = (by: (entry: Counted) => number): Counted | null =>
    counted.reduce<Counted | null>((most, entry) => (Number.isFinite(by(entry)) && (most === null || by(entry) > by(most)) ? entry : most), null);
  const worst = top((entry) => entry.ms);
  const byWall = top((entry) => entry.wall);
  const longestWait = top((entry) => entry.gpu);
  const sorted = counted
    .map((entry) => entry.ms)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const p99 = sorted[Math.floor(sorted.length * 0.99)] ?? NaN;
  const over = counted.filter((entry) => entry.ms > FRAME_LIMIT_MS).length;
  const unmatched = counted.filter((entry) => entry.tick === null).length;
  const unclocked = counted.filter((entry) => entry.tick !== null && !Number.isFinite(entry.ms)).length;
  const parts = (entry: Counted): string => `its own ${entry.thread.toFixed(1)}, waiting ${entry.gpu.toFixed(1)} in ${entry.waits} calls`;
  say(
    frames.length > 100 && worst !== null && over === 0 && unmatched === 0 && unclocked === 0 && clockSound && instrumentLive,
    `${label}: no frame from Play to home over ${FRAME_LIMIT_MS.toFixed(1)} ms (3 × the ${FRAME_BUDGET_MS.toFixed(2)} ms frame) of the main thread's own work and its waits on the GPU process: ` +
      `worst ${worst ? `${worst.ms.toFixed(1)} ms (${worst.tick?.at}; ${parts(worst)})` : 'none'}, ` +
      `p99 ${p99.toFixed(1)} ms, ${over} over, of ${frames.length} frames` +
      `${unmatched > 0 ? `; ${unmatched} with no tick recorded` : ''}` +
      `${unclocked > 0 ? `; ${unclocked} with no thread time in the trace (${marks.length} marks)` : ''}` +
      clockNotes +
      instrumentNotes +
      `${longestWait && longestWait.gpu > 0 ? `; the longest wait ${longestWait.gpu.toFixed(1)} ms in ${longestWait.waits} calls (${longestWait.tick?.at})` : '; no wait on the GPU process'}` +
      `${byWall ? `; the wall clock's worst ${byWall.wall.toFixed(1)} ms (${byWall.tick?.at}; ${parts(byWall)})` : ''}`,
  );
  // Held by the main thread's own clock, not the wall's: see CLAW_SHARE_LIMIT_MS.
  const timed = shares.map((share) => ({ ...share, cpu: ownTime.get(share.n)?.own ?? NaN }));
  const unmeasured = timed.filter((share) => !Number.isFinite(share.cpu)).length;
  const presses = timed.filter((share) => share.at === PRESS_AT).length;
  const most = timed.reduce<(typeof timed)[number] | null>((top, share) => (top === null || share.cpu > top.cpu ? share : top), null);
  const byWallShare = timed.reduce<(typeof timed)[number] | null>((top, share) => (top === null || share.ms > top.ms ? share : top), null);
  const shareOver = timed.filter((share) => share.cpu > CLAW_SHARE_LIMIT_MS).length;
  const putDown = Math.max(0, ...shares.map((share) => share.engine));
  say(
    timed.length > 100 && most !== null && unmeasured === 0 && presses === 1 && clockSound && shareOver === 0,
    `${label}: the machine's own work stays inside one ${CLAW_SHARE_LIMIT_MS.toFixed(2)} ms frame on every frame from Play to home and in the press, ` +
      `by the main thread's own clock: worst ${most ? `${most.cpu.toFixed(1)} ms (${most.at}; ${most.ms.toFixed(1)} by the wall clock)` : 'none'}, ` +
      `${shareOver} over, of ${timed.length - presses} frames and ${presses} press${presses === 1 ? '' : 'es'}` +
      `${unmeasured > 0 ? `; ${unmeasured} with no thread time in the trace (${marks.length} marks)` : ''}` +
      clockNotes +
      `${byWallShare ? `; the wall clock's worst ${byWallShare.ms.toFixed(1)} ms (${byWallShare.at}; the thread's own ${byWallShare.cpu.toFixed(1)})` : ''} ` +
      `(her put-down when let go, the engine's, ${putDown.toFixed(1)} ms, not counted)`,
  );
  // Nothing in play asks the GPU process anything it must wait for: see GPU_WAITS_IN_PLAY.
  const asking = timed.filter((share) => (ownTime.get(share.n)?.waits ?? 0) > 0);
  const asks = asking.reduce((sum, share) => sum + (ownTime.get(share.n)?.waits ?? 0), 0);
  say(
    timed.length > 100 && unmeasured === 0 && clockSound && instrumentLive && asks <= GPU_WAITS_IN_PLAY,
    `${label}: nothing from Play to home waits on the GPU process, on any frame or in the press: ` +
      `${asks} calls that must (GL_WAITING_CALLS) in ${asking.length} of ${timed.length}` +
      `${asking[0] ? `, the first at ${asking[0].at} (${ownTime.get(asking[0].n)?.waits} calls, ${(ownTime.get(asking[0].n)?.waited ?? NaN).toFixed(1)} ms)` : ''}` +
      `${unmeasured > 0 ? `; ${unmeasured} with no thread time in the trace` : ''}` +
      clockNotes +
      instrumentNotes,
  );
}

async function state(page: Page): Promise<ClawState> {
  return page.evaluate(() => {
    const g = (globalThis as { game?: any }).game;
    const c = g?.world?.arcade?.clawMachine;
    if (!c) throw new Error('no game.world.arcade.clawMachine');
    const camera = g.camera.camera;
    const V = g.player.position.constructor;
    const root = c.placed.model.root;
    root.updateWorldMatrix(true, true);
    const ndc = (local: any): [number, number] => {
      const v = root.localToWorld(local).project(camera);
      return [v.x, v.y];
    };
    const head = c.placed.model.claw.getWorldPosition(new V()).project(camera);
    let reachX = 0;
    let reachY = 0;
    const caseBox: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < 8; i += 1) {
      const [x, y] = ndc(new V(i & 1 ? 0.72 : -0.72, i & 2 ? 2.12 : 0.975, i & 4 ? 0.5 : -0.72));
      reachX = Math.max(reachX, Math.abs(x));
      reachY = Math.max(reachY, Math.abs(y));
      caseBox[0] = Math.min(caseBox[0], x);
      caseBox[1] = Math.max(caseBox[1], x);
      caseBox[2] = Math.min(caseBox[2], y);
      caseBox[3] = Math.max(caseBox[3], y);
    }
    // Her, as drawn: a mesh counts only if it and every one of its parents is visible.
    const drawn = (object: any): boolean => {
      for (let at = object; at; at = at.parent) if (!at.visible) return false;
      return true;
    };
    camera.updateMatrixWorld();
    let herBox: [number, number, number, number] | null = null;
    if (drawn(g.player.group)) {
      const box: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
      let behind = false;
      g.player.group.updateWorldMatrix(true, true);
      g.player.group.traverse((mesh: any) => {
        if (!mesh.isMesh || !drawn(mesh)) return;
        const geometry = mesh.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const b = geometry.boundingBox;
        for (let i = 0; i < 8; i += 1) {
          const v = new V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(mesh.matrixWorld); // flat-ok: the mesh's own local box, every corner carried through its world matrix and projected — no world height is read off it
          if (v.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) {
            behind = true;
            continue;
          }
          v.project(camera);
          box[0] = Math.min(box[0], v.x);
          box[1] = Math.max(box[1], v.x);
          box[2] = Math.min(box[2], v.y);
          box[3] = Math.max(box[3], v.y);
        }
      });
      if (behind) herBox = [-1, 1, -1, 1];
      else if (box[0] <= box[1]) herBox = box;
    }
    const sprite = root.getObjectByName('claw-prize');
    const prize = sprite?.visible ? (sprite.getWorldPosition(new V()).project(camera) as { x: number; y: number }) : null;
    return {
      phase: c.game.phase,
      playing: c.isPlaying,
      saying: c.saying,
      camState: c.camera.state,
      riding: g.player.riding,
      x: g.player.position.x,
      z: g.player.position.z,
      zoom: g.camera.zoom,
      selected: g.selection?.selected?.id ?? null,
      outlined: !!g.highlights.lit,
      wins: c.game.wins,
      slips: c.game.slips,
      drops: c.game.drops,
      clawX: c.game.clawX,
      clawZ: c.game.clawZ,
      clawNdc: [head.x, head.y],
      prize: prize ? [prize.x, prize.y] : null,
      caseReach: [reachX, reachY],
      caseBox,
      herBox,
      eyeY: root.worldToLocal(camera.getWorldPosition(new V())).y,
      lookY: camera.getWorldDirection(new V()).y,
    };
  });
}

async function until(page: Page, predicate: (s: ClawState) => boolean, timeoutMs: number, every = 100): Promise<ClawState> {
  const started = Date.now();
  let s = await state(page);
  while (!predicate(s) && Date.now() - started < timeoutMs) {
    await page.waitForTimeout(every);
    s = await state(page);
  }
  return s;
}

/** A machine-local point, on the page, in CSS pixels. */
async function onPage(page: Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([lx, ly, lz]) => {
      const g = (globalThis as { game?: any }).game;
      const root = g.world.arcade.clawMachine.placed.model.root;
      root.updateWorldMatrix(true, true);
      const v = root.localToWorld(new g.player.position.constructor(lx, ly, lz)).project(g.camera.camera);
      return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
    },
    [x, y, z] as const,
  );
}

async function boot(page: Page, path: string): Promise<void> {
  // `?perf=1`: the game's own frame records ({@link watchFrames}).
  await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}&perf=1`);
  await page.waitForFunction(
    () => {
      const g = (globalThis as { game?: any }).game;
      const arcade = g?.world?.arcade;
      return !!arcade?.clawMachine && arcade.playerIsInside && !arcade.isChanging;
    },
    undefined,
    { timeout: BOOT_TIMEOUT_MS, polling: 250 },
  );
  // The arcade's wild pet out of the room, as it is once it is hers: it roams,
  // and near her its chip comes before a cabinet's, on purpose (`WildPets`).
  // Where it had walked to decided whether this passed (26 Dec 2026).
  await page.evaluate(() => {
    const wild = (globalThis as { game?: any }).game.world.arcadeWildlife;
    wild.habitat.population = () => 0;
    while (wild.live.length > 0) wild.remove(wild.live.length - 1);
  });
  // The door's iris and a few frames.
  await page.waitForTimeout(1500);
  await steady(page);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inView = (box: Box, width: number, height: number): boolean => box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;

/** How much of the case she may hide, as a share of its box on screen (the coordinator's figure, #825). */
const HER_OVER_CASE_MAX = 0.05;
/** How far across the frame the case reaches, on the screen's narrower way for it, as a share: "fills the shot". */
const CASE_FILLS = 0.75;

/** An NDC box cut to the screen. */
const onScreen = ([x0, x1, y0, y1]: readonly number[]): [number, number, number, number] => [
  Math.max(-1, x0 ?? 0),
  Math.min(1, x1 ?? 0),
  Math.max(-1, y0 ?? 0),
  Math.min(1, y1 ?? 0),
];
const area = ([x0, x1, y0, y1]: readonly number[]): number => Math.max(0, (x1 ?? 0) - (x0 ?? 0)) * Math.max(0, (y1 ?? 0) - (y0 ?? 0));

/** The share of the case's box on screen that her drawn box covers: 0 when none of her is drawn. */
function herOverCase(s: ClawState): number {
  if (!s.herBox) return 0;
  const glass = onScreen(s.caseBox);
  const her = onScreen(s.herBox);
  const both = [Math.max(glass[0], her[0]), Math.min(glass[1], her[1]), Math.max(glass[2], her[2]), Math.min(glass[3], her[3])];
  const whole = area(glass);
  return whole > 0 ? area(both) / whole : 1;
}

/** The case's reach across the frame, each way, as a share of the whole frame: (across, up). */
function caseFill(s: ClawState): [number, number] {
  const glass = onScreen(s.caseBox);
  return [(glass[1] - glass[0]) / 2, (glass[3] - glass[2]) / 2];
}

/**
 * **She hides none of the game, and the game fills the picture** — Jim asked
 * for the camera to *"zoom in on the game"*, and the first close-up put her hat
 * and hair over a third of the frame and half the glass. `fillAcross` asks the
 * case to fill the frame's width (an upright phone); otherwise its width or its
 * height, whichever the frame is narrower for.
 */
function gameInView(s: ClawState, label: string, fillAcross: boolean): void {
  const covered = herOverCase(s);
  const her = s.herBox ? `her box ${s.herBox.map((n) => n.toFixed(2)).join(', ')}` : 'she is not drawn';
  say(covered < HER_OVER_CASE_MAX, `${label}: she hides ${(covered * 100).toFixed(1)}% of the case on screen (under ${HER_OVER_CASE_MAX * 100}%; case box ${s.caseBox.map((n) => n.toFixed(2)).join(', ')}, ${her})`);
  const [across, up] = caseFill(s);
  const fills = fillAcross ? across : Math.max(across, up);
  say(fills >= CASE_FILLS, `${label}: the case fills the shot (${(across * 100).toFixed(0)}% of the width, ${(up * 100).toFixed(0)}% of the height; at least ${CASE_FILLS * 100}% ${fillAcross ? 'across' : 'one way'})`);
}

/** The visible action chip whose words include `text`, if one is showing. */
async function chip(page: Page, text: string): Promise<Box | null> {
  const chips = page.locator('.action-chip', { hasText: text });
  const count = await chips.count();
  for (let i = 0; i < count; i += 1) {
    const box = await chips.nth(i).boundingBox();
    if (box && box.width > 0 && box.height > 0 && (await chips.nth(i).isVisible())) return box;
  }
  return null;
}

async function waitChip(page: Page, text: string, timeoutMs: number): Promise<Box | null> {
  const started = Date.now();
  let box = await chip(page, text);
  while (!box && Date.now() - started < timeoutMs) {
    await page.waitForTimeout(100);
    box = await chip(page, text);
  }
  return box;
}

/** The close-up has come in and holds, with the whole case on screen. */
async function closeUpHolds(page: Page, label: string): Promise<ClawState> {
  // Wall-clock, generously: the shot is solved a candidate eye a frame and
  // eased in on the game's clock, and a software renderer on a loaded runner
  // draws a few frames a second. On a real screen it is well under 2 s.
  const started = Date.now();
  const s = await until(page, (now) => now.camState === 'hold', CLOSE_UP_TIMEOUT_MS);
  const took = ((Date.now() - started) / 1000).toFixed(1);
  say(s.camState === 'hold', `${label}: the close-up came in and holds (camera ${s.camState} after ${took} s, zoom ${s.zoom.toFixed(2)})`);
  say(s.caseReach[0] <= 1 && s.caseReach[1] <= 1, `${label}: the whole glass case is on screen (its corners reach ${s.caseReach[0].toFixed(2)}, ${s.caseReach[1].toFixed(2)} of the half-frame)`);
  gameInView(s, `${label} close-up`, label === 'phone');
  // The case has no ceiling (the Artist deleted it, hidden from above): an eye
  // below its top, or one looking up, would see up through the roof.
  say(
    s.eyeY > CLAW_GLASS_TOP_Y && s.lookY < 0,
    `${label}: the eye is above the case's top and looks down into it (eye ${s.eyeY.toFixed(2)} m up, the case's top ${CLAW_GLASS_TOP_Y} m; looking ${s.lookY.toFixed(2)} up)`,
  );
  return s;
}

/**
 * Drops until she has won — `press` is how this player drops — with the dice
 * loaded to `dice` (`ClawMachine.dice`), and checks the rounds went as the
 * dice say they must: `slipFirst` (dice that would slip every grab) is one
 * near miss then a win, the never-two-in-a-row rule; otherwise a win on the
 * first drop. Every drop takes hold of a capsule (she aimed at the pile), the
 * prize rises on screen, and the camera then comes home and lets her go.
 *
 * Each round is waited for against the state **before that drop**, never the
 * state before the first: after a near miss the slip count has already moved,
 * so measuring the second round against the first one's start finds it over
 * before it has begun (the first cut of this did, and counted three drops).
 */
async function playToWin(page: Page, label: string, press: () => Promise<void>, shot: string, slipFirst: boolean): Promise<void> {
  await page.evaluate((value) => {
    (globalThis as { game?: any }).game.world.arcade.clawMachine.dice = () => value;
  }, slipFirst ? 0.999 : 0);
  const before = await state(page);
  let drops = 0;
  let s = before;
  let sawPrize: [number, number] | null = null;
  const started = Date.now();
  while (s.wins === before.wins && drops < 3 && Date.now() - started < ROUND_TIMEOUT_MS) {
    const round = await state(page);
    await press();
    drops += 1;
    // This drop has gone: the claw left its aim.
    await until(page, (now) => now.phase !== 'aim' || now.drops > round.drops, ROUND_TIMEOUT_MS, 50);
    // And its round has ended: the reveal, or aiming again after a near miss.
    s = await until(page, (now) => now.wins > round.wins || now.saying.startsWith('You won') || now.phase === 'reveal' || (now.phase === 'aim' && now.slips > round.slips), ROUND_TIMEOUT_MS);
    say(s.slips + s.wins > round.slips + round.wins || s.phase === 'reveal' || s.saying.startsWith('You won'), `${label}: drop ${drops} took hold of a capsule and finished (slips ${round.slips} → ${s.slips}, wins ${round.wins} → ${s.wins}, phase ${s.phase})`);
    if (s.saying.startsWith('You won') || s.phase === 'reveal') {
      // Every wait on the game is bounded by the round's own timeout, never a
      // few seconds of wall clock: the capsule's trip down the chute and out of
      // the door is game time, and on CI's software renderer it took longer
      // than the 4 s this once allowed (reveal at 12:49:10.6, clause read at
      // :15.3, "never shown", Checks shard 12 on eee2fe8e) — the prize, which
      // stays up until the camera is home, simply had not opened yet. A round
      // that ends without one still fails at once: she is let go.
      s = await until(page, (now) => now.prize !== null || !now.playing, ROUND_TIMEOUT_MS, 50);
      // Let it finish rising.
      await page.waitForTimeout(500);
      s = await state(page);
      sawPrize = s.prize;
      gameInView(s, `${label} reveal`, label === 'phone');
      await page.screenshot({ path: `${SHOTS}/${shot}-reveal.png` });
      s = await until(page, (now) => now.wins > before.wins, ROUND_TIMEOUT_MS);
    } else if (s.phase === 'aim') {
      s = await until(page, (now) => now.saying === 'Have another go!', ROUND_TIMEOUT_MS, 50);
      say(s.saying === 'Have another go!' && s.phase === 'aim', `${label}: a near miss says so ("${s.saying}") and the claw is hers again (${s.phase})`);
    }
  }
  const expected = slipFirst ? 2 : 1;
  say(s.wins === before.wins + 1, `${label}: she won, in ${drops} drop${drops === 1 ? '' : 's'}`);
  say(
    drops === expected && s.slips === before.slips + expected - 1,
    slipFirst
      ? `${label}: dice that would slip every grab gave one near miss, then a win — never two misses in a row (${drops} drops, ${s.slips - before.slips} near miss)`
      : `${label}: dice that never slip won on the first drop (${drops} drops, ${s.slips - before.slips} near misses)`,
  );
  say(
    sawPrize !== null && Math.abs(sawPrize[0]) < 0.95 && Math.abs(sawPrize[1]) < 0.95,
    `${label}: the prize rose on screen (${sawPrize ? `at ${sawPrize[0].toFixed(2)}, ${sawPrize[1].toFixed(2)}` : 'never shown'})`,
  );
  const home = await until(page, (now) => !now.playing && !now.riding && now.camState === 'idle', ROUND_TIMEOUT_MS);
  say(home.camState === 'idle', `${label}: the camera came home after the reveal (close-up ${home.camState})`);
  say(!home.riding && !home.playing, `${label}: she was let go (riding ${home.riding}, playing ${home.playing})`);
  say(home.herBox !== null, `${label}: she is drawn again once the camera is home`);
  await page.waitForTimeout(800);
  const settled = await state(page);
  say(settled.zoom < 1.6, `${label}: the zoom is back to the park's (${settled.zoom.toFixed(2)})`);
  const off = Math.hypot(settled.x - STAND.x, settled.z - STAND.z);
  say(off < 0.25, `${label}: she is on the machine's stand spot (${off.toFixed(2)} m off it)`);
}

async function desktopRun(context: BrowserContext): Promise<void> {
  console.log('desktop, 1280×800: walked up, played on the keyboard');
  const page = await context.newPage();
  page.on('pageerror', (error) => fail(`page error: ${error.message}`));
  try {
    await boot(page, '/arcade');
    let s = await state(page);
    const startDistance = Math.hypot(s.x - STAND.x, s.z - STAND.z);
    say(startDistance > 3, `she starts across the room from the machine (${startDistance.toFixed(1)} m from its stand)`);

    // Walk up: the mouse over the machine (selects it: outline and chip), then the chip (walks there and plays).
    // Not a click on the machine: with the mouse over it for a frame first, that is the whole of it (27 Dec
    // 2026), and she was off and playing before the chip was looked for, or not, by how long a frame took.
    const machine = await onPage(page, 0, 1.4, 0);
    await page.mouse.move(machine.x, machine.y);
    s = await until(page, (now) => now.selected === PLAY_ZONE, 3000);
    say(s.selected === PLAY_ZONE, `the mouse over the machine selects it (selected: ${s.selected})`);
    say(s.outlined, 'the rainbow outline is drawn round it');
    const play = await waitChip(page, 'Play', 3000);
    say(play !== null, 'its "Play" chip shows');
    await page.screenshot({ path: `${SHOTS}/desktop-1-selected.png` });
    if (!play) return;
    const linkedBefore = await programs(page);
    await watchFrames(page);
    await page.mouse.click(play.x + play.width / 2, play.y + play.height / 2);
    s = await until(page, (now) => now.playing, 30_000);
    say(s.playing, 'the chip walked her to the machine and started the game');
    say(Math.hypot(s.x - STAND.x, s.z - STAND.z) < 0.25, `she is held on its stand spot (${Math.hypot(s.x - STAND.x, s.z - STAND.z).toFixed(2)} m off)`);
    say(s.riding, 'she is held at the controls');

    s = await closeUpHolds(page, 'desktop');
    await page.screenshot({ path: `${SHOTS}/desktop-2-close-up.png` });
    const hud = await page.locator('.claw-hud[data-show="true"]').count();
    say(hud === 1, 'the words and the ✕ are showing');

    // Screen-relative steering.
    for (const [key, axis, sign] of [
      ['ArrowRight', 0, 1],
      ['ArrowUp', 1, 1],
      ['ArrowLeft', 0, -1],
      ['KeyS', 1, -1],
    ] as const) {
      const a = await state(page);
      await page.keyboard.down(key);
      await page.waitForTimeout(300);
      await page.keyboard.up(key);
      await page.waitForTimeout(150);
      const b = await state(page);
      const along = (b.clawNdc[axis] - a.clawNdc[axis]) * sign;
      const across = Math.abs(b.clawNdc[1 - axis] - a.clawNdc[1 - axis]);
      say(along > 0.01 && across < along, `${key} moves the claw ${['right', 'up', 'left', 'down'][axis + (sign < 0 ? 2 : 0)]} on the screen (${along.toFixed(3)} that way, ${across.toFixed(3)} across)`);
    }

    await playToWin(
      page,
      'desktop',
      async () => {
        await until(page, (now) => now.phase === 'aim', ROUND_TIMEOUT_MS);
        await page.keyboard.press('Space');
      },
      'desktop-3',
      true,
    );
    await framesHeld(page, 'desktop');
    await page.screenshot({ path: `${SHOTS}/desktop-4-home.png` });
    const linkedAfter = await programs(page);
    say(linkedAfter === linkedBefore, `no shader program is linked between Play and home, her dissolve included (${linkedBefore} before, ${linkedAfter} after)`);

    // Free to walk off.
    const still = await state(page);
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(700);
    await page.keyboard.up('ArrowDown');
    const walked = await state(page);
    say(Math.hypot(walked.x - still.x, walked.z - still.z) > 0.3, `she can walk away afterwards (${Math.hypot(walked.x - still.x, walked.z - still.z).toFixed(2)} m)`);

    // Esc, then the ✕, each stop a game in progress.
    for (const how of ['Esc', '✕'] as const) {
      await boot(page, '/claw-machine');
      const start = await waitChip(page, 'Play', 3000);
      if (!start) {
        fail(`${how}: no Play chip at /claw-machine`);
        continue;
      }
      await page.keyboard.press('KeyE');
      s = await until(page, (now) => now.camState === 'hold', CLOSE_UP_TIMEOUT_MS);
      if (how === 'Esc') await page.keyboard.press('Escape');
      else await page.locator('.claw-close button').click();
      s = await until(page, (now) => !now.playing && !now.riding && now.camState === 'idle', ROUND_TIMEOUT_MS);
      say(!s.playing && !s.riding && s.camState === 'idle', `${how} stops the game and the camera comes home (playing ${s.playing}, riding ${s.riding}, close-up ${s.camState})`);
    }
  } finally {
    await page.close();
  }
}

async function boxOf(page: Page, selector: string): Promise<Box | null> {
  const box = await page.locator(selector).first().boundingBox();
  return box && box.width > 0 ? box : null;
}

async function phoneRun(context: BrowserContext): Promise<void> {
  console.log('phone, 390×844 upright: by touch alone');
  const page = await context.newPage();
  page.on('pageerror', (error) => fail(`page error: ${error.message}`));
  try {
    await boot(page, '/claw-machine');
    let s = await state(page);
    say(s.selected === PLAY_ZONE && s.outlined, `/claw-machine stands her at the machine, selected and outlined (selected: ${s.selected})`);
    const play = await waitChip(page, 'Play', 3000);
    say(play !== null && play.height >= MIN_BUTTON_PX, `the Play chip is thumb-sized (${play ? `${play.width.toFixed(0)}×${play.height.toFixed(0)}` : 'missing'} px)`);
    await page.screenshot({ path: `${SHOTS}/phone-1-at-the-machine.png` });
    if (!play) return;
    const linkedBefore = await programs(page);
    await watchFrames(page);
    await page.touchscreen.tap(play.x + play.width / 2, play.y + play.height / 2);
    s = await until(page, (now) => now.playing, 5000);
    say(s.playing, 'a tap on Play starts the game');
    await closeUpHolds(page, 'phone');

    // The screen's furniture: on it, thumb-sized, clear of each other.
    const close = await boxOf(page, '.claw-close button');
    const words = await boxOf(page, '.claw-say');
    const drop = await waitChip(page, 'Drop', 3000);
    say(close !== null && close.width >= MIN_BUTTON_PX && close.height >= MIN_BUTTON_PX && inView(close, 390, 844), `the ✕ is on screen and thumb-sized (${close ? `${close.width.toFixed(0)}×${close.height.toFixed(0)}` : 'missing'})`);
    say(drop !== null && drop.height >= MIN_BUTTON_PX && inView(drop, 390, 844), `the Drop chip is on screen and thumb-sized (${drop ? `${drop.width.toFixed(0)}×${drop.height.toFixed(0)}` : 'missing'})`);
    say(words !== null && inView(words, 390, 844), 'the words are on screen');
    if (close && words) say(!overlaps(close, words), 'the words keep clear of the ✕');
    if (drop && words) say(!overlaps(drop, words), 'the words keep clear of the Drop chip');
    if (drop && close) say(!overlaps(drop, close), 'the Drop chip keeps clear of the ✕');
    await page.screenshot({ path: `${SHOTS}/phone-2-close-up.png` });

    // Point with a finger: the claw goes to the spot under it, on the capsules' level.
    for (const [tx, tz] of [
      [0.3, 0.1],
      [-0.3, -0.3],
    ] as const) {
      const at = await onPage(page, tx, 1.29, tz);
      await page.touchscreen.tap(at.x, at.y);
      s = await until(page, (now) => Math.hypot(now.clawX - tx, now.clawZ - tz) < 0.06, ROUND_TIMEOUT_MS);
      say(Math.hypot(s.clawX - tx, s.clawZ - tz) < 0.06, `a tap on the picture sends the claw there (aimed at ${tx}, ${tz}; it went to ${s.clawX.toFixed(2)}, ${s.clawZ.toFixed(2)})`);
    }
    await page.screenshot({ path: `${SHOTS}/phone-3-aimed.png` });

    await playToWin(
      page,
      'phone',
      async () => {
        const button = await waitChip(page, 'Drop', 10_000);
        if (!button) {
          fail('phone: no Drop chip to tap');
          return;
        }
        await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
      },
      'phone-4',
      false,
    );
    await framesHeld(page, 'phone');
    await page.screenshot({ path: `${SHOTS}/phone-5-home.png` });
    const linkedAfter = await programs(page);
    say(linkedAfter === linkedBefore, `no shader program is linked between Play and home, her dissolve included (${linkedBefore} before, ${linkedAfter} after)`);
  } finally {
    await page.close();
  }
}

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true });
try {
  if (ONLY !== 'phone') {
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await desktopRun(desktop);
    await desktop.close();
  }
  if (ONLY !== 'desktop') {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await phoneRun(phone);
    await phone.close();
  }
} finally {
  await browser.close();
}

console.log(`screenshots: ${SHOTS}`);
if (failures.length > 0) {
  console.error(`check:claw-machine-browser: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log('check:claw-machine-browser: the claw machine walks up, plays, wins and comes home, on a desktop and a phone');
