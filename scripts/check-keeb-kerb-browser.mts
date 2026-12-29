/**
 * **`check:keeb-kerb-browser` — The Adventures of Keeb-Kerb, played in a real
 * browser through its real controls** (issue #791).
 *
 * `check:keeb-kerb` proves the levels in Node. This proves the game the park
 * actually opens, at `/keeb-kerb`, through the same `MiniGameHost` curtain a
 * cabinet will use:
 *
 * 1. **Every level is finished by a scripted run on the keyboard** — real key
 *    events, read by the game's own `controls.ts`: hold → and tap Space (jump,
 *    then float). Along the way it sucks Bubbo in with X, presses Down to
 *    swallow it and reads Bubble off the power badge, blows a bubble, drops it
 *    with Q; inhales a Mumble and spits it; and walks into a pit on purpose so
 *    the bubble home is drawn too. The badge and the keyboard hint never
 *    overlap, at 1280×800 or 1024×700.
 * 2. **The completion event fires exactly once, and only for the last level.**
 *    Counted from the deep link's own `onProgress` / `onComplete` callbacks
 *    (the `console.info` lines `main.ts` writes): after level N of the first
 *    three, `onProgress` has said 1..N and `onComplete` nothing; after the last,
 *    `onComplete` once — and still once three seconds into the celebration.
 *    Then leaving reports `outcome: 'finished'` to the host.
 * 3. **No GL program is created once play has started**: the renderer's
 *    program count when the curtain has opened equals its count after all four
 *    levels, every move and the finale (`check:no-midwalk-links`' rule, for
 *    this game). Everything is built at init and warmed behind the curtain.
 * 4. **The thumb buttons work on an upright iPhone-sized screen (390×844)**,
 *    with real touch events: the pad walks right and left, Jump jumps, Inhale
 *    swallows and spits, a level is finished by thumb alone, the card is tapped
 *    on, and ✕ leaves. The buttons are on screen, big enough for a thumb, and
 *    do not overlap — in portrait and in landscape (844×390), and on a 320×640
 *    phone with the longest level name, where ✕ must keep its round size. The copy-ability
 *    badge counts as one of them: it drops the ability on a tap, and it sits
 *    bottom left, over the walking pad. The pad's ▼ key swallows what she is
 *    holding and gives its ability, and the tip it says names a button to tap,
 *    never a key. Every power's touch tip, said on the phone, wraps inside
 *    the screen.
 *
 * `CHECK_KEEB_KERB_URL` is the server (`with-dev-server` sets it); the dev
 * server, because the check reads the game's dev-only `__keebKerb` handle.
 * Screenshots go to `CHECK_KEEB_KERB_SHOTS` (default `/tmp/check-keeb-kerb`).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { withoutInk } from './lib/withoutInk.mts';
import { ABILITIES, ABILITY } from '../src/minigames/keebKerb/abilities.ts';
import { TUNING } from '../src/minigames/keebKerb/tuning.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_KEEB_KERB_URL ?? 'http://127.0.0.1:5841').replace(/\/$/, '');
const SHOTS = process.env.CHECK_KEEB_KERB_SHOTS ?? '/tmp/check-keeb-kerb';
const SEED = CANONICAL_PARK_SEED;
/** A cold dev server builds the park on first visit; the other served checks allow the same. */
const BOOT_TIMEOUT_MS = 240_000;
/**
 * Wall-clock a scripted run gets per level (each takes ~25 s of game time). Only
 * there to end a run that will never finish: 150 s was too near the 98-108 s a
 * level took on CI with the outlines on (26 Dec 2026).
 */
const LEVEL_TIMEOUT_MS = 300_000;
/** Smallest thumb button, CSS pixels, either side. */
const MIN_BUTTON_PX = 56;

mkdirSync(SHOTS, { recursive: true });
const failures: string[] = [];
const fail = (line: string): void => {
  failures.push(line);
  console.error(`  FAIL ${line}`);
};
const ok = (line: string): void => console.log(`  ok   ${line}`);

interface GameState {
  phase: string;
  /** Seconds into the phase, by the game's clock. */
  t: number;
  level: number;
  x: number;
  y: number;
  /** Her speed across, m/s: 0 when she is standing. */
  vx: number;
  facing: number;
  full: boolean;
  bubble: number;
  won: boolean;
  progressCalls: number[];
  completeCalls: number;
  firstWalkerX: number | null;
  /** The first Bubbo (a walker carrying Bubble), alive. */
  bubboX: number | null;
  ability: string | null;
  /** The ability of whatever is in her cheeks. */
  mouthful: string | null;
  dropped: boolean;
  bubbleShots: number;
  /** What the badge bottom left says: its data-ability and its name. */
  badge: string;
  badgeName: string;
}

async function state(page: Page): Promise<GameState> {
  return page.evaluate(() => {
    const k = (globalThis as { __keebKerb?: any }).__keebKerb;
    if (!k?.sim) throw new Error('no __keebKerb.sim');
    const hero = k.sim.hero;
    // A plain Mumble: one carrying a copy ability gives the ability, not a mouthful.
    const walker = k.sim.level.enemies.find((enemy: any) => enemy.kind === 'walker' && enemy.ability === null && enemy.state === 'alive');
    const bubbo = k.sim.level.enemies.find((enemy: any) => enemy.ability === 'bubble' && enemy.state === 'alive');
    const badge = document.querySelector<HTMLElement>('.kk-power');
    return {
      phase: k.phase,
      t: k.phaseTime,
      level: k.levelIndex,
      x: hero.x,
      y: hero.y,
      vx: hero.vx,
      facing: hero.facing,
      full: hero.full,
      bubble: hero.bubble,
      won: k.sim.won,
      progressCalls: [...k.progressCalls],
      completeCalls: k.completeCalls,
      firstWalkerX: walker ? walker.x : null,
      bubboX: bubbo ? bubbo.x : null,
      ability: hero.ability,
      mouthful: hero.mouthful,
      dropped: k.sim.dropped.active,
      bubbleShots: k.sim.shots.filter((shot: any) => shot.active && shot.kind === 'bubble').length,
      badge: badge?.dataset.ability ?? '(no badge)',
      badgeName: badge?.querySelector('.kk-power-name')?.textContent ?? '',
    };
  });
}

async function programs(page: Page): Promise<number> {
  return page.evaluate(() => (globalThis as { game?: any }).game.engine.renderer.info.programs.length as number);
}

/** Opens a URL and waits for the game to be on screen with the curtain open. */
async function openGame(page: Page, path: string, outlines: 'outlines' | 'no outlines' = 'no outlines'): Promise<void> {
  await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}`);
  await page.waitForFunction(
    () => {
      const g = (globalThis as { game?: any }).game;
      const k = (globalThis as { __keebKerb?: any }).__keebKerb;
      return !!k?.sim && !!g?.miniGames?.hidesPark && !g.miniGames.curtainShut;
    },
    undefined,
    { timeout: BOOT_TIMEOUT_MS, polling: 100 },
  );
  if (outlines === 'no outlines') await withoutInk(page);
  // Let the curtain finish opening and a few frames draw.
  await page.waitForTimeout(1200);
}

/** How long after a card appears it may first be answered, in seconds of the game's clock (`tuning.ts`). */
const CARD_HOLD = TUNING.cardLockout;
const FINALE_HOLD = TUNING.finaleLockout;
/**
 * A child's mash: how often a thumb or a finger comes down on Jump, and how
 * long she keeps it up once the card has appeared (re-QA on #795: a tap every
 * 0.2 s, still going a second after "Hooray!" came up). Facts about children,
 * not the game: a card's hold has to outlast them, never the other way round.
 */
const MASH_EVERY_MS = 200;
const MASH_PAST_ARRIVAL = 1;

/**
 * The tip she was just given (on touch, for Spark) names something to tap,
 * not a key; then every power's touch tip, put in that same toast, stays
 * inside the screen (QA on #795: "Press X to blow bubbles!" on a phone, one
 * line wider than it).
 */
async function tipsFitThePhone(page: Page, label: string): Promise<void> {
  const said = await page.evaluate(() => document.querySelector('.kk-toast')?.textContent ?? null);
  if (said === null) fail(`${label}: gaining Spark by touch said nothing`);
  else if (/\bPress\b|\bSpace\b|\bX\b/.test(said) || !/\bTap\b/.test(said)) fail(`${label}: gaining Spark by touch said '${said}', which names a key, not a button to tap`);
  const tips = [...ABILITIES.map((ability) => ABILITY[ability].touchTip), 'Tap Jump in the air to float!'];
  const out = await page.evaluate((texts) => {
    const toast = document.querySelector<HTMLElement>('.kk-toast');
    if (!toast) return ['(no toast on screen to measure in)'];
    const was = toast.textContent;
    const problems: string[] = [];
    for (const text of texts) {
      toast.textContent = text;
      // The box, and the words themselves: a box held inside the screen can
      // still have its words spill out of it.
      const box = toast.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(toast);
      const words = range.getBoundingClientRect();
      const left = Math.min(box.left, words.left);
      const right = Math.max(box.right, words.right);
      if (left < 0 || right > innerWidth || box.width === 0 || toast.scrollWidth > toast.clientWidth + 1) {
        problems.push(`'${text}' spans ${left.toFixed(0)}..${right.toFixed(0)} px of ${innerWidth} (its box ${box.left.toFixed(0)}..${box.right.toFixed(0)})`);
      }
    }
    toast.textContent = was;
    return problems;
  }, tips);
  for (const problem of out) fail(`${label}: a tip runs off the screen: ${problem}`);
  if (said !== null && out.length === 0 && /\bTap\b/.test(said)) ok(`${label}: the power's tip says '${said}'; all ${tips.length} touch tips wrap inside ${await page.evaluate(() => innerWidth)} px`);
}

interface CardClock {
  phase: string;
  t: number;
  /** When the card came up, by the game's clock; null before it has. */
  shownAt: number | null;
  ignored: number;
  level: number;
  /** A card is on the screen. */
  card: boolean;
}

const cardClock = (page: Page): Promise<CardClock> =>
  page.evaluate(() => {
    const k = (globalThis as { __keebKerb?: any }).__keebKerb;
    const card = document.querySelector('.kk-card') !== null;
    // Gone: the card was answered and she left the game.
    if (!k?.sim || (globalThis as { game?: any }).game.miniGames.phase === 'idle') return { phase: 'left the game', t: NaN, shownAt: null, ignored: NaN, level: NaN, card };
    return { phase: k.phase as string, t: k.phaseTime as number, shownAt: k.cardShownAt as number | null, ignored: k.cardPressesIgnored as number, level: k.levelIndex as number, card };
  });

/** Waits, by the game's clock, until the card on screen may be answered: a press before then is rightly thrown away. */
async function untilCardOpens(page: Page, hold: number): Promise<void> {
  const started = Date.now();
  let now = await cardClock(page);
  while (Date.now() - started < 20_000 && now.t < (now.shownAt ?? TUNING.clearPause) + hold + 0.15) {
    await page.waitForTimeout(50);
    now = await cardClock(page);
  }
}

interface Mash {
  /** How it ended: 'mashed' once the child's second was up, else what took the card away. */
  ended: string;
  /** Presses sent, and how many of them after the card came up. */
  presses: number;
  afterArrival: number;
  /** When the card came up on the screen, by the game's clock; and the clock when the mash stopped. */
  arrivedAt: number | null;
  stoppedAt: number;
  level: number;
}

/**
 * **A card is not skipped by a child mashing Jump** (QA, 2 December: a press
 * during the lockout used to be kept, and closed "You did it!" after 0.9 s;
 * re-QA on #795, 3 December: a thumb tapping every 0.2 s ran straight past
 * "Hooray!"'s 0.5 s lockout, and the card was gone 0.6 s after it came).
 *
 * Presses Jump as a child would, by key or by thumb, every
 * {@link MASH_EVERY_MS} from reaching the goal, through the card's arrival
 * (the frame `.kk-card` is on the screen) and on for
 * {@link MASH_PAST_ARRIVAL} s after it; then asserts the card is still up and
 * every press was thrown away; then waits past the card's hold and asserts it
 * is still up, so no press was kept for the moment the hold ended. How long
 * the mash lasts is the child's, never the tuning's: a hold too short for it
 * fails here.
 *
 * The presses are made in the page, each frame, by the game's own clock, into
 * the same listeners the keys and the Jump button feed (the real input path is
 * played through elsewhere in this check, by keyboard and by CDP touches).
 * Sent from here instead, a loaded machine could hold a press back past the
 * hold and the card would rightly close: a red that was the harness's.
 */
async function mashLikeAChild(page: Page, label: string, phase: 'clear' | 'finale', hold: number, by: 'key' | 'thumb'): Promise<void> {
  const before = (await cardClock(page)).ignored;
  const mash = await page.evaluate(
    ({ phase, every, past, by }) =>
      new Promise<Mash>((resolve) => {
        const k = (globalThis as { __keebKerb?: any }).__keebKerb;
        const host = (globalThis as { game?: any }).game.miniGames;
        const level = k.levelIndex as number;
        const jump = document.querySelector<HTMLElement>('.kk-jump');
        let pointer = 9000;
        const press = (): void => {
          if (by === 'key') {
            for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
          } else {
            pointer += 1;
            for (const type of ['pointerdown', 'pointerup']) jump?.dispatchEvent(new PointerEvent(type, { pointerId: pointer, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true }));
          }
        };
        let presses = 0;
        let afterArrival = 0;
        let arrivedAt: number | null = null;
        let next = -Infinity;
        // The clock on the last frame the card's phase was still running: once it has gone on, the
        // game's clock is the next phase's.
        let seen = NaN;
        const done = (ended: string): void => resolve({ ended, presses, afterArrival, arrivedAt, stoppedAt: seen, level });
        const frame = (): void => {
          if (!k?.sim || host.phase === 'idle') return done('she left the game');
          if (k.phase !== phase || k.levelIndex !== level) return done(`it went on to '${k.phase}', level ${(k.levelIndex as number) + 1}`);
          const t = k.phaseTime as number;
          seen = t;
          const card = document.querySelector('.kk-card') !== null;
          if (arrivedAt === null && card) arrivedAt = t;
          else if (arrivedAt !== null && !card) return done('the card went away');
          if (arrivedAt !== null && t >= arrivedAt + past) return done('mashed');
          if (t >= next) {
            press();
            presses += 1;
            if (arrivedAt !== null) afterArrival += 1;
            next = t + every;
          }
          requestAnimationFrame(frame);
        };
        if (!jump && by === 'thumb') return done('no Jump button to tap');
        requestAnimationFrame(frame);
      }),
    { phase, every: MASH_EVERY_MS / 1000, past: MASH_PAST_ARRIVAL, by },
  );
  const how = by === 'key' ? 'Space presses' : 'thumb taps on Jump';
  const sent = `${mash.presses} ${how}, ${mash.afterArrival} of them after the card came up`;
  const since = (t: number): string => (mash.arrivedAt === null || Number.isNaN(t) ? '' : `, ${(t - mash.arrivedAt).toFixed(2)} s after it appeared`);
  if (mash.ended !== 'mashed') {
    fail(`${label}: ${sent}: ${mash.ended} while she was still mashing (last seen up${since(mash.stoppedAt)}); its hold is ${hold.toFixed(1)} s, and a press inside it must be thrown away`);
    return;
  }
  // Past the hold, by the game's clock: nothing was kept for the moment it ended.
  let now = await cardClock(page);
  const settled = Date.now();
  while (now.phase === phase && now.level === mash.level && now.card && now.t < mash.arrivedAt! + hold + 0.6 && Date.now() - settled < 20_000) {
    await page.waitForTimeout(100);
    now = await cardClock(page);
  }
  const ignored = now.ignored - before;
  if (now.phase !== phase || now.level !== mash.level || !now.card) {
    fail(`${label}: ${sent}: the card went away after the mash had stopped, with no press since ('${now.phase}'${since(now.t)}); a press inside the hold was kept`);
  } else if (mash.afterArrival < 4 || ignored < mash.presses) {
    fail(`${label}: the mash measured nothing (${sent}, ${ignored} thrown away)`);
  } else {
    ok(`${label}: ${sent} (one every ${MASH_EVERY_MS / 1000} s, to ${(mash.stoppedAt - mash.arrivedAt!).toFixed(2)} s past its arrival), all thrown away; still up ${(now.t - mash.arrivedAt!).toFixed(2)} s after it came (hold ${hold.toFixed(1)} s)`);
  }
}

/**
 * Waits `timeoutMs` **of the game's clock**. By the wall's, a slow machine gave
 * her a second or two of an 8 s walk to the pit and called it a pit that never
 * took her (26 Dec 2026). The wall only ends a wait on a game that is not running.
 */
async function until(page: Page, predicate: (s: GameState) => boolean, timeoutMs: number, every = 50): Promise<GameState> {
  const started = Date.now();
  let s = await state(page);
  let played = 0;
  while (!predicate(s) && played * 1000 < timeoutMs && Date.now() - started < timeoutMs * 15) {
    await page.waitForTimeout(every);
    const was = s;
    s = await state(page);
    // A new phase starts its clock again.
    played += s.phase === was.phase && s.t >= was.t ? s.t - was.t : s.t;
  }
  return s;
}

/** How far in front of her `x` is, in metres: positive on the side she is facing, negative behind her. */
function aheadOf(now: GameState, x: number | null): number | null {
  return x === null ? null : now.facing * (x - now.x);
}

/**
 * Near enough to inhale: in front of her and under 2.6 m away, well inside the
 * reach, and at least half a metre clear of her.
 */
function inhaleRange(ahead: number | null): ahead is number {
  return ahead !== null && ahead > 0.5 && ahead < 2.6;
}

/** Where she is and what she faces, and where the creature is, for a failure message. */
function standing(now: GameState, x: number | null, what: string): string {
  return `she is at x=${now.x.toFixed(2)} facing ${now.facing > 0 ? 'right' : 'left'}, the ${what} at ${x === null ? 'none' : `x=${x.toFixed(2)}`}`;
}

/**
 * Walks her up to a creature until it is in {@link inhaleRange} and she has
 * stopped: towards it on whichever side it is, and round again if it gets
 * behind her. She stops before it counts because the press lands a poll or so
 * after the look, and at a walk that is far enough to carry her past it (a slow
 * runner's polls are about 75 ms apart: "holding ▶ walked her 2.48 m right" for
 * a 2 m mark); standing, only the creature moves in that time, at a walker's
 * 1.5 m/s.
 *
 * Where a creature is when this starts is not fixed. Level 1's creatures walk
 * their beats whatever she does, so where they are depends on how long the
 * level has been running, and that is the runner's speed: the Mumble reaches her
 * starting ground about 11 s in, and can walk through her while she blinks after
 * a bump. This used to walk right until the Mumble was "less than 2.6 m to her
 * right", which a Mumble behind her is too: on a slow runner she stopped with it
 * a metre or more behind her, held Inhale facing away from it, and CI failed
 * "holding Inhale near a Mumble did not swallow it" (run 47604680713) with the
 * game doing exactly what it should. Facing it is part of the answer as well:
 * a thumb on ▶ that is lifted before a frame has read it never turns her round.
 */
async function walkUpTo(
  page: Page,
  where: (now: GameState) => number | null,
  walk: { hold(direction: 1 | -1): Promise<void>; release(direction: 1 | -1): Promise<void> },
  timeoutMs = 10_000,
): Promise<GameState> {
  const started = Date.now();
  let held: 1 | -1 | 0 = 0;
  let s = await state(page);
  while (Date.now() - started < timeoutMs) {
    const x = where(s);
    if (inhaleRange(aheadOf(s, x))) {
      if (held !== 0) {
        await walk.release(held);
        held = 0;
      }
      if (s.vx === 0) break;
    } else {
      const towards: 1 | -1 = x === null || x >= s.x ? 1 : -1;
      if (towards !== held) {
        if (held !== 0) await walk.release(held);
        await walk.hold(towards);
        held = towards;
      }
    }
    await page.waitForTimeout(20);
    s = await state(page);
  }
  if (held !== 0) await walk.release(held);
  return s;
}

function watchConsole(page: Page): { errors: string[]; progress: string[]; complete: string[] } {
  const record = { errors: [] as string[], progress: [] as string[], complete: [] as string[] };
  page.on('pageerror', (error) => record.errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error') record.errors.push(`console.error: ${text}`);
    if (text.startsWith('/keeb-kerb: onProgress(')) record.progress.push(text);
    if (text.startsWith('/keeb-kerb: onComplete()')) record.complete.push(text);
  });
  return record;
}

// ------------------------------------------------------------ keyboard

async function keyboardRun(context: BrowserContext): Promise<void> {
  console.log('keyboard, 1280×800: every level, the completion event, the programs');
  const page = await context.newPage();
  const log = watchConsole(page);
  // With its outlines: their programs are counted here with everything else's.
  await openGame(page, '/keeb-kerb', 'outlines');
  const before = await programs(page);
  let s = await state(page);
  if (s.phase !== 'title') fail(`/keeb-kerb opened on '${s.phase}', not the title card`);
  await page.screenshot({ path: `${SHOTS}/title.png` });
  await page.keyboard.press('Space');
  s = await until(page, (now) => now.phase === 'play', 3000);
  if (s.phase !== 'play') fail(`Space on the title card left it at '${s.phase}'`);
  // The power badge bottom left and the keyboard hint must not cover each other.
  for (const [width, height] of [
    [1280, 800],
    [1024, 700],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const badge = await page.locator('.kk-power').boundingBox();
    const hint = await page.locator('.kk-hint').boundingBox();
    if (!badge || !hint) fail(`${width}×${height}: the power badge or the keyboard hint is missing`);
    else if (badge.x < hint.x + hint.width && hint.x < badge.x + badge.width && badge.y < hint.y + hint.height && hint.y < badge.y + badge.height) {
      fail(`${width}×${height}: the power badge (${badge.x.toFixed(0)}–${(badge.x + badge.width).toFixed(0)} px) and the keyboard hint (${hint.x.toFixed(0)}–${(hint.x + hint.width).toFixed(0)} px) overlap`);
    } else ok(`${width}×${height}: the power badge and the keyboard hint are clear of each other`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  const tapJump = async (): Promise<void> => {
    await page.keyboard.down('Space');
    await page.waitForTimeout(70);
    await page.keyboard.up('Space');
    await page.waitForTimeout(90);
  };

  for (let level = 0; level < 4; level++) {
    if (level === 0) {
      // A copy ability: suck Bubbo in (held in her cheeks, no power yet), press
      // Down to swallow it and see the badge say Bubble, blow a bubble, drop it
      // (Q) and see the badge empty and the star pop out.
      const arrows = {
        hold: (direction: 1 | -1) => page.keyboard.down(direction > 0 ? 'ArrowRight' : 'ArrowLeft'),
        release: (direction: 1 | -1) => page.keyboard.up(direction > 0 ? 'ArrowRight' : 'ArrowLeft'),
      };
      s = await state(page);
      if (s.badge !== 'none') fail(`level 1: the power badge says '${s.badge}' before any power`);
      if (s.bubboX === null) {
        fail('level 1: no Bubbo to inhale');
      } else {
        s = await walkUpTo(page, (now) => now.bubboX, arrows);
        const atBubbo = s;
        if (!inhaleRange(aheadOf(s, s.bubboX))) fail(`level 1: could not walk up to Bubbo with the arrow keys: ${standing(s, s.bubboX, 'Bubbo')}`);
        await page.keyboard.down('KeyX');
        s = await until(page, (now) => now.full, 3000, 20);
        await page.keyboard.up('KeyX');
        if (!s.full || s.mouthful !== 'bubble') fail(`level 1: holding X near Bubbo left her full=${s.full} holding '${s.mouthful}', not Bubbo (at the press ${standing(atBubbo, atBubbo.bubboX, 'Bubbo')})`);
        else if (s.ability !== null) fail(`level 1: sucking Bubbo in gave '${s.ability}' before she pressed Down`);
        else ok('level 1: X held near Bubbo sucked it into her cheeks, and gave nothing yet');
        await page.waitForTimeout(150);
        await page.keyboard.press('ArrowDown');
        s = await until(page, (now) => now.badge === 'bubble', 600, 20);
        if (s.ability !== 'bubble' || s.full) fail(`level 1: Down while holding Bubbo gave '${s.ability}' (still full: ${s.full}), not Bubble`);
        else if (s.badge !== 'bubble' || s.badgeName !== 'Bubble') fail(`level 1: she has Bubble but the badge says '${s.badge}' / '${s.badgeName}'`);
        else ok('level 1: Down swallowed Bubbo and gave Bubble, and the badge bottom left says so');
        await page.waitForTimeout(250);
        await page.keyboard.press('KeyX');
        s = await until(page, (now) => now.bubbleShots > 0, 600, 10);
        if (s.bubbleShots === 0) fail('level 1: X with Bubble blew no bubble');
        else ok('level 1: X with Bubble blew a bubble');
        await page.screenshot({ path: `${SHOTS}/level-1-bubble.png` });
        await page.keyboard.press('KeyQ');
        s = await until(page, (now) => now.ability === null && now.badge === 'none', 600, 10);
        if (s.ability !== null || !s.dropped || s.badge !== 'none') {
          fail(`level 1: Q did not drop Bubble (ability ${s.ability}, star out ${s.dropped}, badge '${s.badge}')`);
        } else ok('level 1: Q dropped Bubble: a star popped out and the badge emptied');
      }
      // Inhale the first Mumble and spit it.
      s = await state(page);
      const target = s.firstWalkerX;
      if (target === null) {
        fail('level 1: no Mumble to inhale');
      } else {
        s = await walkUpTo(page, (now) => now.firstWalkerX, arrows);
        const atMumble = s;
        const ahead = aheadOf(s, s.firstWalkerX);
        if (!inhaleRange(ahead)) fail(`level 1: could not walk up to a Mumble with the arrow keys: ${standing(s, s.firstWalkerX, 'Mumble')}`);
        await page.keyboard.down('KeyX');
        s = await until(page, (now) => now.full, 3000, 20);
        await page.keyboard.up('KeyX');
        await page.screenshot({ path: `${SHOTS}/level-1-full.png` });
        if (!s.full) {
          fail(`level 1: holding X ${ahead?.toFixed(2) ?? '?'} m in front of a Mumble did not swallow it (at the press ${standing(atMumble, atMumble.firstWalkerX, 'Mumble')})`);
          // Spitting needs something in her cheeks: say so, rather than pass a spit of nothing.
          fail('level 1: X to spit was not tested, because she was never full');
        } else {
          ok('level 1: X held near a Mumble swallowed it');
          await page.waitForTimeout(150);
          await page.keyboard.press('KeyX');
          s = await until(page, (now) => !now.full, 1000, 20);
          if (s.full) fail('level 1: pressing X while full did not spit');
          else ok('level 1: X spat a star');
          await page.waitForTimeout(120);
          await page.screenshot({ path: `${SHOTS}/level-1-spit.png` });
        }
      }
    }
    if (level === 1) {
      // Walk off the cloud on purpose: the bubble home is drawn.
      await page.keyboard.down('ArrowRight');
      s = await until(page, (now) => now.bubble > 0, 8000, 20);
      await page.keyboard.up('ArrowRight');
      if (s.bubble <= 0) fail(`level 2: walking off the first cloud never fell into the pit (x=${s.x.toFixed(2)}, y=${s.y.toFixed(2)})`);
      else ok('level 2: walked into a pit and bubbled home');
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${SHOTS}/level-2-bubble.png` });
      s = await until(page, (now) => now.bubble === 0, 3000);
    }

    await page.keyboard.down('ArrowRight');
    const started = Date.now();
    let shot = false;
    while (Date.now() - started < LEVEL_TIMEOUT_MS) {
      await tapJump();
      s = await state(page);
      if (!shot && Date.now() - started > 6000) {
        shot = true;
        await page.screenshot({ path: `${SHOTS}/level-${level + 1}-play.png` });
      }
      if (s.phase !== 'play') break;
    }
    await page.keyboard.up('ArrowRight');
    const last = level === 3;
    const expected = last ? 'finale' : 'clear';
    if (s.phase !== expected) {
      fail(`level ${level + 1}: the scripted run ended at '${s.phase}' (x=${s.x.toFixed(2)}, y=${s.y.toFixed(2)}) after ${((Date.now() - started) / 1000).toFixed(1)} s, not '${expected}'`);
      break;
    }
    ok(`level ${level + 1}: finished by keyboard in ${((Date.now() - started) / 1000).toFixed(1)} s`);

    // The contract: progress after each of the first three, completion only after the last.
    const wantProgress = Array.from({ length: Math.min(level + 1, 3) }, (_, i) => i + 1);
    const gotProgress = JSON.stringify(s.progressCalls);
    if (gotProgress !== JSON.stringify(wantProgress)) fail(`after level ${level + 1}: onProgress calls ${gotProgress}, expected ${JSON.stringify(wantProgress)}`);
    if (log.progress.length !== wantProgress.length) fail(`after level ${level + 1}: the deep link's onProgress ran ${log.progress.length} time(s), expected ${wantProgress.length}`);
    const wantComplete = last ? 1 : 0;
    if (s.completeCalls !== wantComplete || log.complete.length !== wantComplete) {
      fail(`after level ${level + 1}: onComplete fired ${s.completeCalls} time(s) (deep link saw ${log.complete.length}), expected ${wantComplete}`);
    }

    const hold = last ? FINALE_HOLD : CARD_HOLD;
    if (level === 0 || last) await mashLikeAChild(page, last ? 'the finale' : "level 1's card", last ? 'finale' : 'clear', hold, 'key');
    await untilCardOpens(page, hold);
    await page.screenshot({ path: `${SHOTS}/level-${level + 1}-${last ? 'finale' : 'clear'}.png` });
    if (!last) {
      await page.keyboard.press('Space');
      s = await until(page, (now) => now.phase === 'play' && now.level === level + 1, 4000);
      if (s.level !== level + 1 || s.phase !== 'play') {
        fail(`after level ${level + 1}: Space on the card did not start level ${level + 2} (at level ${s.level + 1}, '${s.phase}')`);
        break;
      }
    }
  }

  // (If the finale was closed early, the game has gone: that has failed above.)
  const gone = await page.evaluate(() => !(globalThis as { __keebKerb?: any }).__keebKerb?.sim || (globalThis as { game?: any }).game.miniGames.phase === 'idle');
  if (!gone) s = await state(page);
  if (!gone && s.phase === 'finale') {
    await page.waitForTimeout(3000);
    s = await state(page);
    if (s.completeCalls !== 1 || log.complete.length !== 1) fail(`three seconds into the celebration onComplete has fired ${s.completeCalls} time(s) (deep link saw ${log.complete.length}), expected exactly 1`);
    else ok('onComplete fired exactly once, on the last level only; onProgress said 1, 2, 3');
  }

  const after = await programs(page);
  if (after !== before) fail(`GL programs: ${before} when the curtain opened, ${after} after playing every level — ${after - before} created mid-play`);
  else ok(`GL programs: ${before} when the curtain opened, ${after} after every level, move and the finale — none created mid-play`);

  if (s.phase === 'finale') {
    await page.keyboard.press('Space');
    const result = await page
      .waitForFunction(() => (globalThis as { game?: any }).game.miniGames.lastResult, undefined, { timeout: 15_000 })
      .then((handle) => handle.jsonValue() as Promise<{ id: string; outcome: string }>)
      .catch(() => null);
    if (!result || result.id !== 'keebKerb' || result.outcome !== 'finished') fail(`leaving after the finale: the host's result was ${JSON.stringify(result)}, expected keebKerb / finished`);
    else ok(`leaving after the finale reported ${result.id} / ${result.outcome}`);
  }

  if (log.errors.length > 0) fail(`console errors: ${log.errors.join(' | ')}`);
  await page.close();
}

// ------------------------------------------------------------ gamepad

/**
 * A standard-mapping gamepad, stubbed under `navigator.getGamepads` before the
 * page loads (headless Chromium has no gamepad of its own). `__pad` is the
 * handle: `connected`, `axes`, and `press(index, down)`.
 */
function stubGamepad(): void {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  const pad = {
    id: 'check-keeb-kerb stub (STANDARD GAMEPAD)',
    index: 0,
    connected: false,
    mapping: 'standard',
    timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons,
    press(index: number, down: boolean): void {
      const button = buttons[index]!;
      button.pressed = down;
      button.touched = down;
      button.value = down ? 1 : 0;
    },
  };
  (globalThis as { __pad?: unknown }).__pad = pad;
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad.connected ? pad : null] });
}

const pad = (page: Page, script: string): Promise<unknown> => page.evaluate(script);

/**
 * **A gamepad plays Keeb-Kerb, and the screen makes way for it** (Jim, 4
 * December: "the joypad should work if plugged in ... the notice saying
 * there's a joypad attached should only last a moment, and on-screen buttons
 * should be hidden in the arcade game while one is plugged in"). On a phone,
 * so the thumb buttons are up to begin with: plugging a pad in hides them and
 * the key hint, flashes the park's controller pill for a moment only, and A
 * answers the title card, the stick walks, A jumps, X uses a power (which she
 * keeps, held or not); unplugging it brings the thumb buttons back.
 */
async function gamepadRun(context: BrowserContext): Promise<void> {
  console.log('gamepad, 390×844 phone: plug in, play, unplug');
  await context.addInitScript(stubGamepad);
  const page = await context.newPage();
  const log = watchConsole(page);
  await openGame(page, '/keeb-kerb');
  const looks = (): Promise<{ thumbs: string; hint: string; padAttr: string | null; pill: string | null; go: string | null }> =>
    page.evaluate(() => ({
      thumbs: getComputedStyle(document.querySelector('.kk-thumbs')!).display,
      hint: getComputedStyle(document.querySelector('.kk-hint')!).display,
      padAttr: document.querySelector<HTMLElement>('.kk-hud')!.dataset.pad ?? null,
      pill: document.querySelector<HTMLElement>('.pill--pad')?.dataset.connected ?? null,
      go: document.querySelector('.kk-card .kk-go')?.textContent ?? null,
    }));
  const before = await looks();
  if (before.thumbs === 'none') fail(`gamepad: the thumb buttons were not up on a phone before the pad (display ${before.thumbs}) — the clause measures nothing`);

  await pad(page, '__pad.connected = true');
  await page.waitForTimeout(400);
  const plugged = await looks();
  if (plugged.thumbs !== 'none' || plugged.hint !== 'none' || plugged.padAttr !== 'true') {
    fail(`gamepad: with a pad plugged in the thumb buttons show '${plugged.thumbs}', the key hint '${plugged.hint}' (data-pad ${plugged.padAttr}); both must step aside`);
  } else ok('gamepad: plugged in, the thumb buttons and the key hint stepped aside');
  if (plugged.pill !== 'true') fail(`gamepad: the controller pill did not come up when the pad was plugged in (data-connected ${plugged.pill})`);
  await page.waitForTimeout(2400);
  const later = await looks();
  if (later.pill !== 'false') fail(`gamepad: the controller pill is still up 2.8 s after the pad was plugged in (data-connected ${later.pill}); it should only flash`);
  else if (plugged.pill === 'true') ok('gamepad: the controller pill came up, and was gone 2.8 s later');

  // A answers the title card.
  await pad(page, '__pad.press(0, true)');
  await page.waitForTimeout(120);
  await pad(page, '__pad.press(0, false)');
  let s = await until(page, (now) => now.phase === 'play', 4000);
  if (s.phase !== 'play') fail(`gamepad: A on the title card left it at '${s.phase}'`);
  else ok(`gamepad: A answered the title card (it said '${later.go ?? plugged.go}')`);
  await page.waitForTimeout(600);

  // The stick walks her.
  s = await state(page);
  const x0 = s.x;
  await pad(page, '__pad.axes[0] = 1');
  await page.waitForTimeout(900);
  await pad(page, '__pad.axes[0] = 0');
  s = await state(page);
  if (s.x - x0 < 1) fail(`gamepad: a second of stick to the right walked her ${(s.x - x0).toFixed(2)} m`);
  else ok(`gamepad: the stick walked her ${(s.x - x0).toFixed(2)} m`);

  // A jumps.
  await page.waitForTimeout(500);
  s = await state(page);
  const ground = s.y;
  await pad(page, '__pad.press(0, true)');
  const high = await until(page, (now) => now.y > ground + 0.8, 1500);
  await pad(page, '__pad.press(0, false)');
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  if (high.y <= ground + 0.8) fail(`gamepad: A lifted her ${(high.y - ground).toFixed(2)} m`);
  else ok('gamepad: A jumped');
  await page.waitForTimeout(1200);

  // X uses a power, and holding it on keeps it.
  await page.evaluate(() => {
    (globalThis as { __keebKerb?: any }).__keebKerb.sim.hero.ability = 'bubble';
  });
  const shotsBefore = (await state(page)).bubbleShots;
  await pad(page, '__pad.press(2, true)');
  await page.waitForTimeout(150);
  const blown = (await state(page)).bubbleShots;
  await page.waitForTimeout(1050);
  await pad(page, '__pad.press(2, false)');
  await page.waitForTimeout(200);
  s = await state(page);
  if (blown <= shotsBefore) fail(`gamepad: X with Bubble blew no bubble (${shotsBefore} -> ${blown})`);
  if (s.ability !== 'bubble' || s.dropped || s.full) fail(`gamepad: holding X with Bubble left '${s.ability}' (star out ${s.dropped}, full ${s.full}); a power is never lost by using it`);
  if (blown > shotsBefore && s.ability === 'bubble' && !s.dropped && !s.full) ok('gamepad: X blew a bubble, and held on she kept Bubble (no star, nothing inhaled)');

  // B in play leaves her in the game (it used to quit it: Jim, 5 December).
  const open = (): Promise<boolean> => page.evaluate(() => (globalThis as { game?: any }).game.miniGames.phase !== 'idle' && !!(globalThis as { __keebKerb?: any }).__keebKerb?.sim);
  const tap = async (index: number): Promise<void> => {
    await pad(page, `__pad.press(${index}, true)`);
    await page.waitForTimeout(120);
    await pad(page, `__pad.press(${index}, false)`);
  };
  await tap(1);
  await page.waitForTimeout(600);
  if (!(await open())) {
    fail('gamepad: B during play left the game; it must only quit from the pause menu');
    await page.close();
    return;
  }
  ok('gamepad: B during play left her in the game');

  // Start pauses: the menu is up, with its glyphs, and nothing moves.
  await tap(9);
  await page.waitForTimeout(300);
  const menu = (): Promise<{ up: boolean; paused: boolean; words: string; t: number }> =>
    page.evaluate(() => {
      const k = (globalThis as { __keebKerb?: any }).__keebKerb;
      const el = document.querySelector<HTMLElement>('.kk-pause');
      return { up: !!el && el.getBoundingClientRect().width > 0, paused: k.paused as boolean, words: el?.textContent ?? '', t: k.phaseTime as number };
    });
  const paused = await menu();
  if (!paused.up || !paused.paused || !/A.*Resume/.test(paused.words) || !/B.*Quit/.test(paused.words)) {
    fail(`gamepad: Start did not bring up the pause menu (up ${paused.up}, paused ${paused.paused}, it says '${paused.words}')`);
  }
  s = await state(page);
  const xHeld = s.x;
  await pad(page, '__pad.axes[0] = 1');
  await page.waitForTimeout(700);
  await pad(page, '__pad.axes[0] = 0');
  const still = await menu();
  s = await state(page);
  if (Math.abs(s.x - xHeld) > 0.01 || still.t !== paused.t) fail(`gamepad: paused, the stick still moved her ${(s.x - xHeld).toFixed(2)} m and the clock ${(still.t - paused.t).toFixed(2)} s`);
  else if (paused.up && paused.paused) ok(`gamepad: Start paused under a menu ('${paused.words}'); 0.7 s of stick moved nothing`);
  await page.screenshot({ path: `${SHOTS}/gamepad-paused.png` });

  // A resumes, and she plays on.
  await tap(0);
  await page.waitForTimeout(300);
  const resumed = await menu();
  s = await state(page);
  const xResumed = s.x;
  await pad(page, '__pad.axes[0] = 1');
  await page.waitForTimeout(600);
  await pad(page, '__pad.axes[0] = 0');
  s = await state(page);
  if (resumed.up || resumed.paused || s.x - xResumed < 0.5) fail(`gamepad: A in the pause menu left it up ${resumed.up} (paused ${resumed.paused}); then the stick walked her ${(s.x - xResumed).toFixed(2)} m`);
  else ok(`gamepad: A resumed, and the stick walked her ${(s.x - xResumed).toFixed(2)} m`);

  // Unplugged: the thumb buttons come back.
  await pad(page, '__pad.connected = false');
  await page.waitForTimeout(400);
  const unplugged = await looks();
  if (unplugged.thumbs === 'none' || unplugged.padAttr !== 'false') fail(`gamepad: unplugged, the thumb buttons show '${unplugged.thumbs}' (data-pad ${unplugged.padAttr}); they must come back`);
  else ok('gamepad: unplugged, the thumb buttons came back');

  // Plugged back in: Start, then B, quits.
  await pad(page, '__pad.connected = true');
  await page.waitForTimeout(400);
  await tap(9);
  await page.waitForTimeout(300);
  await tap(1);
  const result = await page
    .waitForFunction(() => (globalThis as { game?: any }).game.miniGames.lastResult, undefined, { timeout: 15_000 })
    .then((handle) => handle.jsonValue() as Promise<{ id: string; outcome: string }>)
    .catch(() => null);
  if (!result || result.id !== 'keebKerb' || result.outcome !== 'quit') fail(`gamepad: Start then B left with ${JSON.stringify(result)}, expected keebKerb / quit`);
  else ok('gamepad: Start, then B, quit the game (keebKerb / quit)');

  if (log.errors.length > 0) fail(`gamepad: console errors: ${log.errors.join(' | ')}`);
  await page.close();
}

// ------------------------------------------------------------ visits

/**
 * **A visit leaves nothing behind on the GPU.** Every visit builds her again
 * from the Artist's file (its skeletons, whose bones live in textures the
 * renderer makes the first time each draws, her ink, the face's atlas) and
 * must free all of it on leaving. Three visits in one page. Once she has
 * played, every geometry, material and texture in the game's world (each
 * skeleton's bone texture included) is listened to for its `dispose`; after
 * she leaves, anything visit 3 made that visit 2 did not also hold (what the
 * page keeps for every visit, a shared ramp or the file's own read, is held
 * by both) and that was never disposed is a leak.
 *
 * Not the renderer's texture count, which this once compared: that counts
 * the park too, and the park lives on between visits (a face redrawn, a
 * speech bubble), so the count moved by one on some runs with no leak at all
 * (measured, 2 December: the +1 was a park `bakedFace` map). The count is
 * still printed, for the record. The GL program count above cannot see a
 * leak here: it is textures and geometries, not programs.
 */
async function visits(context: BrowserContext): Promise<void> {
  console.log('visits, 1280×800: open and leave three times; nothing left on the GPU');
  const page = await context.newPage();
  const log = watchConsole(page);
  const memory = (): Promise<{ textures: number; geometries: number }> =>
    page.evaluate(() => {
      const m = (globalThis as { game?: any }).game.engine.renderer.info.memory;
      return { textures: m.textures as number, geometries: m.geometries as number };
    });
  const play = async (): Promise<void> => {
    // Walk and jump, so every part of her that a visit shows has drawn.
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(500);
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(300);
  };
  const leave = async (): Promise<boolean> => {
    await page.click('.kk-leave');
    const closed = await page
      .waitForFunction(() => { const h = (globalThis as { game?: any }).game.miniGames; return h.phase === 'idle' && !h.hidesPark && !h.curtainShut; }, undefined, { timeout: 30_000, polling: 100 })
      .then(() => true)
      .catch(() => false);
    // A few park frames, so whatever freeing waits on a frame has happened.
    await page.waitForTimeout(1500);
    return closed;
  };
  const reopen = async (): Promise<boolean> => {
    const opened = await page.evaluate(async () => {
      // The same module the deep link opened the game with (the dev server's URL for it).
      const spec = '/src/minigames/keebKerb/api.ts';
      const api = await import(/* @vite-ignore */ spec);
      return (globalThis as { game?: any }).game.miniGames.openGame({
        id: api.KEEB_KERB_ID,
        accent: api.KEEB_KERB_ACCENT,
        create: () => api.loadKeebKerb({ reachedLevel: 0, finished: false, startLevel: 0 }),
      }) as boolean;
    });
    if (!opened) return false;
    return page
      .waitForFunction(() => { const g = (globalThis as { game?: any }).game; const k = (globalThis as { __keebKerb?: any }).__keebKerb; return !!k?.sim && k.phase === 'play' && g.miniGames.hidesPark && !g.miniGames.curtainShut; }, undefined, { timeout: 60_000, polling: 100 })
      .then(() => true)
      .catch(() => false);
  };

  /** Listens for the dispose of everything in the game's world now, under `visit`; returns how many it holds. */
  const listen = (visit: number): Promise<number> =>
    page.evaluate((visit) => {
      const all = ((globalThis as { __kkHeld?: Map<number, Map<string, { what: string; disposed: boolean }>> }).__kkHeld ??= new Map());
      const held = new Map<string, { what: string; disposed: boolean }>();
      all.set(visit, held);
      const hold = (thing: any, what: string): void => {
        if (!thing || typeof thing.addEventListener !== 'function' || held.has(thing.uuid)) return;
        const entry = { what: `${what} ${thing.name || (thing.isTexture ? `${thing.image?.width ?? '?'}x${thing.image?.height ?? '?'} texture` : thing.type)}`, disposed: false };
        held.set(thing.uuid, entry);
        thing.addEventListener('dispose', () => {
          entry.disposed = true;
        });
      };
      const scene = (globalThis as { __keebKerb?: any }).__keebKerb.view.scene;
      scene.traverse((object: any) => {
        if (object.geometry) hold(object.geometry, `geometry of ${object.name || object.type}:`);
        for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) {
          hold(material, `material of ${object.name || object.type}:`);
          for (const [key, value] of Object.entries(material)) if ((value as any)?.isTexture) hold(value, `${key} of ${object.name || object.type}:`);
          for (const [key, uniform] of Object.entries((material as any).uniforms ?? {})) if ((uniform as any)?.value?.isTexture) hold((uniform as any).value, `uniform ${key} of ${object.name || object.type}:`);
        }
        if (object.skeleton?.boneTexture) hold(object.skeleton.boneTexture, `bone texture of ${object.name}:`);
      });
      return held.size;
    }, visit);
  /** What `visit` held that `before` did not, and that was never disposed. */
  const kept = (visit: number, before: number): Promise<string[]> =>
    page.evaluate(
      ([visit, before]) => {
        const all = (globalThis as { __kkHeld?: Map<number, Map<string, { what: string; disposed: boolean }>> }).__kkHeld!;
        const earlier = all.get(before)!;
        return [...all.get(visit)!].filter(([uuid, entry]) => !entry.disposed && !earlier.has(uuid)).map(([, entry]) => entry.what);
      },
      [visit, before] as const,
    );

  await openGame(page, '/keeb-kerb?level=1');
  const after: { textures: number; geometries: number }[] = [];
  const held: number[] = [];
  for (let visit = 1; visit <= 3; visit++) {
    if (visit > 1 && !(await reopen())) {
      fail(`visits: the game did not open again for visit ${visit}`);
      break;
    }
    await play();
    held.push(await listen(visit));
    if (!(await leave())) {
      fail(`visits: leaving visit ${visit} did not put the park back`);
      break;
    }
    after.push(await memory());
  }
  if (after.length === 3) {
    const line = after.map((m, i) => `after visit ${i + 1}: ${m.textures} textures, ${m.geometries} geometries`).join('; ');
    const leaks = await kept(3, 2);
    const boneTextures = await page.evaluate(() => [...(globalThis as { __kkHeld?: Map<number, Map<string, { what: string }>> }).__kkHeld!.get(3)!.values()].filter((entry) => entry.what.startsWith('bone texture')).length);
    if (boneTextures === 0) fail('visits: visit 3 held no bone texture to listen to: the measure cannot see a skeleton leak');
    if (leaks.length > 0) {
      fail(`visits: visit 3 left ${leaks.length} of the ${held[2]} things in its world undisposed: ${leaks.slice(0, 6).join('; ')}${leaks.length > 6 ? '; …' : ''} (renderer, park included: ${line})`);
    } else if (boneTextures > 0) {
      ok(`visits: visit 3's world held ${held[2]} geometries, materials and textures (${boneTextures} bone textures); every one it made was disposed on leaving (renderer, park included: ${line})`);
    }
  }
  if (log.errors.length > 0) fail(`visits: console errors: ${log.errors.join(' | ')}`);
  await page.close();
}

// ------------------------------------------------------------ touch

async function touchPoint(cdp: CDPSession, type: 'touchStart' | 'touchEnd' | 'touchMove', id: number, x: number, y: number): Promise<void> {
  // CDP's touchPoints: for touchStart/Move the points that are down or moved;
  // for touchEnd, the points that lifted.
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y, id }] });
}

async function boxes(page: Page): Promise<Record<string, { x: number; y: number; width: number; height: number } | null>> {
  const out: Record<string, { x: number; y: number; width: number; height: number } | null> = {};
  for (const [name, selector] of Object.entries({ pad: '.kk-pad', jump: '.kk-jump', action: '.kk-action', power: '.kk-power', leave: '.kk-leave' })) {
    out[name] = await page.locator(selector).boundingBox();
  }
  return out;
}

function checkLayout(label: string, found: Awaited<ReturnType<typeof boxes>>, width: number, height: number): void {
  const named = Object.entries(found);
  for (const [name, box] of named) {
    if (!box) {
      fail(`${label}: the ${name} button is not on screen`);
      continue;
    }
    if (box.x < 0 || box.y < 0 || box.x + box.width > width + 0.5 || box.y + box.height > height + 0.5) {
      fail(`${label}: the ${name} button runs off the ${width}×${height} screen (${JSON.stringify(box)})`);
    }
    if (name !== 'leave' && Math.min(box.width, box.height) < MIN_BUTTON_PX) {
      fail(`${label}: the ${name} button is ${box.width.toFixed(0)}×${box.height.toFixed(0)} px, under ${MIN_BUTTON_PX}`);
    }
    // ✕ is round: squeezed narrower than it is tall, the row it sits in has overflowed (CI's wider font did it at 390).
    if (name === 'leave' && box.width < box.height * 0.9) {
      fail(`${label}: the leave button is squeezed to ${box.width.toFixed(0)}×${box.height.toFixed(0)} px by the row beside it`);
    }
  }
  const thumbs = named.filter(([name]) => name !== 'leave');
  for (let i = 0; i < thumbs.length; i++) {
    for (let j = i + 1; j < thumbs.length; j++) {
      const [an, a] = thumbs[i]!;
      const [bn, b] = thumbs[j]!;
      if (!a || !b) continue;
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      if (overlap) fail(`${label}: the ${an} and ${bn} buttons overlap`);
    }
  }
}

async function touchRun(context: BrowserContext): Promise<void> {
  console.log('touch, 390×844 portrait: the thumb buttons');
  const page = await context.newPage();
  const log = watchConsole(page);
  await openGame(page, '/keeb-kerb?level=1');
  const cdp = await context.newCDPSession(page);
  const found = await boxes(page);
  checkLayout('portrait 390×844', found, 390, 844);
  const pad = found.pad;
  const jump = found.jump;
  const action = found.action;
  const leave = found.leave;
  if (!pad || !jump || !action || !leave) {
    fail('portrait: a thumb button is missing; touch not tested');
    await page.close();
    return;
  }
  const right = { x: pad.x + pad.width * 0.75, y: pad.y + pad.height / 2 };
  const left = { x: pad.x + pad.width * 0.25, y: pad.y + pad.height / 2 };
  const jumpAt = { x: jump.x + jump.width / 2, y: jump.y + jump.height / 2 };
  const actionAt = { x: action.x + action.width / 2, y: action.y + action.height / 2 };
  await page.screenshot({ path: `${SHOTS}/touch-portrait.png` });

  let s = await state(page);
  if (s.phase !== 'play') fail(`/keeb-kerb?level=1 opened on '${s.phase}', not straight into play`);
  const startX = s.x;
  await touchPoint(cdp, 'touchStart', 1, right.x, right.y);
  s = await until(page, (now) => now.x > startX + 2, 3000, 30);
  await touchPoint(cdp, 'touchEnd', 1, right.x, right.y);
  if (s.x <= startX + 2) fail(`portrait: holding ▶ moved her ${(s.x - startX).toFixed(2)} m, expected over 2`);
  else ok(`portrait: holding ▶ walked her ${(s.x - startX).toFixed(2)} m right`);

  await page.waitForTimeout(300);
  s = await state(page);
  const leftFrom = s.x;
  await touchPoint(cdp, 'touchStart', 2, left.x, left.y);
  s = await until(page, (now) => now.x < leftFrom - 0.8, 2000, 30);
  await touchPoint(cdp, 'touchEnd', 2, left.x, left.y);
  if (s.x >= leftFrom - 0.8 || s.facing !== -1) fail(`portrait: holding ◀ moved her ${(s.x - leftFrom).toFixed(2)} m facing ${s.facing}`);
  else ok('portrait: holding ◀ walked her left, facing left');

  await page.waitForTimeout(300);
  s = await state(page);
  const groundY = s.y;
  await touchPoint(cdp, 'touchStart', 3, jumpAt.x, jumpAt.y);
  await page.waitForTimeout(60);
  await touchPoint(cdp, 'touchEnd', 3, jumpAt.x, jumpAt.y);
  s = await until(page, (now) => now.y > groundY + 0.8, 1000, 20);
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  if (s.y <= groundY + 0.8) fail(`portrait: a tap on Jump lifted her ${(s.y - groundY).toFixed(2)} m`);
  else ok('portrait: a tap on Jump jumped');
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  await until(page, (now) => Math.abs(now.y - groundY) < 0.01, 2000);

  // Walk up to the first Mumble by thumb, hold Inhale, then tap it to spit.
  const thumb = {
    hold: (direction: 1 | -1) => touchPoint(cdp, 'touchStart', 4, (direction > 0 ? right : left).x, (direction > 0 ? right : left).y),
    release: (direction: 1 | -1) => touchPoint(cdp, 'touchEnd', 4, (direction > 0 ? right : left).x, (direction > 0 ? right : left).y),
  };
  s = await walkUpTo(page, (now) => now.firstWalkerX, thumb);
  const atMumble = s;
  const ahead = aheadOf(s, s.firstWalkerX);
  if (!inhaleRange(ahead)) fail(`portrait: could not walk up to a Mumble by thumb: ${standing(s, s.firstWalkerX, 'Mumble')}`);
  await touchPoint(cdp, 'touchStart', 5, actionAt.x, actionAt.y);
  s = await until(page, (now) => now.full, 3000, 20);
  await touchPoint(cdp, 'touchEnd', 5, actionAt.x, actionAt.y);
  if (!s.full) {
    fail(`portrait: holding Inhale ${ahead?.toFixed(2) ?? '?'} m in front of a Mumble did not swallow it (at the press ${standing(atMumble, atMumble.firstWalkerX, 'Mumble')})`);
    // Spitting needs something in her cheeks: say so, rather than pass a spit of nothing.
    fail('portrait: Spit! was not tested, because she was never full');
  } else {
    await page.waitForTimeout(150);
    await touchPoint(cdp, 'touchStart', 6, actionAt.x, actionAt.y);
    await page.waitForTimeout(60);
    await touchPoint(cdp, 'touchEnd', 6, actionAt.x, actionAt.y);
    s = await until(page, (now) => !now.full, 1000, 20);
    if (s.full) fail('portrait: tapping Spit! while full did not spit');
    else ok('portrait: Inhale swallowed a Mumble and Spit! spat it');
  }

  // ▼ on the pad swallows what she holds: put Zippit in her cheeks, tap ▼.
  const downKey = await page.locator('.kk-arrow-down').boundingBox();
  if (!downKey) {
    fail('portrait: no ▼ key on the pad');
  } else {
    await page.evaluate(() => {
      const hero = (globalThis as { __keebKerb?: any }).__keebKerb.sim.hero;
      hero.full = true;
      hero.mouthful = 'spark';
    });
    const downAt = { x: downKey.x + downKey.width / 2, y: downKey.y + downKey.height / 2 };
    await touchPoint(cdp, 'touchStart', 8, downAt.x, downAt.y);
    await page.waitForTimeout(60);
    await touchPoint(cdp, 'touchEnd', 8, downAt.x, downAt.y);
    s = await until(page, (now) => now.ability === 'spark', 1000, 20);
    if (s.ability !== 'spark' || s.full) fail(`portrait: tapping ▼ while holding Zippit gave '${s.ability}' (still full: ${s.full})`);
    else if (s.badge !== 'spark') fail(`portrait: she has Spark but the badge says '${s.badge}'`);
    else ok('portrait: tapping ▼ on the pad swallowed Zippit and gave Spark');
    await tipsFitThePhone(page, 'portrait');
  }

  // The power badge is the drop button on a phone: give her Leaf, tap it.
  const power = found.power;
  if (!power) {
    fail('portrait: no power badge');
  } else {
    await page.evaluate(() => {
      (globalThis as { __keebKerb?: any }).__keebKerb.sim.hero.ability = 'leaf';
    });
    s = await until(page, (now) => now.badge === 'leaf', 1000, 20);
    if (s.badge !== 'leaf' || s.badgeName !== 'Leaf') fail(`portrait: she has Leaf but the badge says '${s.badge}' / '${s.badgeName}'`);
    const powerAt = { x: power.x + power.width / 2, y: power.y + power.height / 2 };
    await touchPoint(cdp, 'touchStart', 9, powerAt.x, powerAt.y);
    await page.waitForTimeout(60);
    await touchPoint(cdp, 'touchEnd', 9, powerAt.x, powerAt.y);
    s = await until(page, (now) => now.ability === null && now.badge === 'none', 1000, 20);
    if (s.ability !== null || !s.dropped) fail(`portrait: tapping the power badge did not drop Leaf (ability ${s.ability}, star out ${s.dropped})`);
    else ok('portrait: tapping the power badge dropped Leaf');
  }

  // The rest of the level by thumb: hold ▶, tap Jump with the other thumb.
  await touchPoint(cdp, 'touchStart', 7, right.x, right.y);
  const started = Date.now();
  let id = 100;
  while (Date.now() - started < LEVEL_TIMEOUT_MS) {
    id += 1;
    await touchPoint(cdp, 'touchStart', id, jumpAt.x, jumpAt.y);
    await page.waitForTimeout(60);
    await touchPoint(cdp, 'touchEnd', id, jumpAt.x, jumpAt.y);
    await page.waitForTimeout(90);
    s = await state(page);
    if (s.phase !== 'play') break;
  }
  await touchPoint(cdp, 'touchEnd', 7, right.x, right.y);
  if (s.phase !== 'clear') fail(`portrait: holding ▶ and tapping Jump ended at '${s.phase}' (x=${s.x.toFixed(2)}), not the level's end`);
  else ok(`portrait: finished level 1 by thumb in ${((Date.now() - started) / 1000).toFixed(1)} s`);

  // Her thumb is still on Jump as she lands: keep tapping it through "Hooray!".
  if (s.phase === 'clear') {
    await mashLikeAChild(page, "portrait: level 1's card", 'clear', CARD_HOLD, 'thumb');
  }

  // Tap the card to go on, once it may be.
  await untilCardOpens(page, CARD_HOLD);
  await page.screenshot({ path: `${SHOTS}/touch-portrait-clear.png` });
  const card = await page.locator('.kk-card').boundingBox();
  if (!card) {
    fail('portrait: no card after the level');
  } else {
    await touchPoint(cdp, 'touchStart', 200, card.x + card.width / 2, card.y + card.height / 2);
    await page.waitForTimeout(60);
    await touchPoint(cdp, 'touchEnd', 200, card.x + card.width / 2, card.y + card.height / 2);
    s = await until(page, (now) => now.level === 1 && now.phase === 'play', 3000);
    if (s.level !== 1 || s.phase !== 'play') fail(`portrait: tapping the card did not start level 2 (level ${s.level + 1}, '${s.phase}')`);
    else ok('portrait: tapping the card started level 2');
  }

  // ✕ leaves, as a quit.
  await touchPoint(cdp, 'touchStart', 201, leave.x + leave.width / 2, leave.y + leave.height / 2);
  await page.waitForTimeout(60);
  await touchPoint(cdp, 'touchEnd', 201, leave.x + leave.width / 2, leave.y + leave.height / 2);
  const result = await page
    .waitForFunction(() => (globalThis as { game?: any }).game.miniGames.lastResult, undefined, { timeout: 15_000 })
    .then((handle) => handle.jsonValue() as Promise<{ id: string; outcome: string }>)
    .catch(() => null);
  if (!result || result.id !== 'keebKerb' || result.outcome !== 'quit') fail(`portrait: ✕ left with ${JSON.stringify(result)}, expected keebKerb / quit`);
  else ok('portrait: ✕ left the game (keebKerb / quit)');
  if (log.complete.length !== 0) fail(`portrait: onComplete fired ${log.complete.length} time(s) without the last level being finished`);

  if (log.errors.length > 0) fail(`portrait: console errors: ${log.errors.join(' | ')}`);
  await page.close();
}

async function landscapeLayout(context: BrowserContext): Promise<void> {
  console.log('touch, 844×390 landscape: the thumb buttons fit');
  const page = await context.newPage();
  await openGame(page, '/keeb-kerb?level=1');
  checkLayout('landscape 844×390', await boxes(page), 844, 390);
  await page.screenshot({ path: `${SHOTS}/touch-landscape.png` });
  ok('landscape: checked the thumb buttons');
  await page.close();
}

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true });
try {
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await keyboardRun(desktop);
  await desktop.close();
  const visiting = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await visits(visiting);
  await visiting.close();
  const portrait = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await touchRun(portrait);
  await portrait.close();
  const padded = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await gamepadRun(padded);
  await padded.close();
  const landscape = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  // The smallest phone still about (320 wide), on the level with the longest name: the top row must still fit.
  {
    const small = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await small.newPage();
    await openGame(page, '/keeb-kerb?level=3');
    const before = failures.length;
    checkLayout('small phone 320×640', await boxes(page), 320, 640);
    if (failures.length === before) console.log('  ok   small phone 320×640: the top row and the thumb buttons fit');
    await small.close();
  }
  await landscapeLayout(landscape);
  await landscape.close();
} finally {
  await browser.close();
}

console.log(`(park seed ${SEED}; screenshots in ${SHOTS})`);
if (failures.length > 0) {
  console.error(`\ncheck:keeb-kerb-browser FAILED (${failures.length}):`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log('\ncheck:keeb-kerb-browser: every level finished by keyboard; onComplete once, last level only; no programs mid-play; a visit frees all it made on the GPU; thumb buttons work at 390×844; a gamepad plays it, the thumb buttons step aside for one, and its Start pauses (B quits only from there).');
