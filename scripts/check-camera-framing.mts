/**
 * **Does the camera keep her comfortably framed while she walks?** (#790)
 *
 * ```
 * pnpm run check:served-camera-framing          # desktop, starts its own dev server (CI shard 15)
 * pnpm run check:served-camera-framing-iphone   # iPhone, likewise (CI shard 16)
 * CHECK_CAMERA_FRAMING_URL=http://127.0.0.1:5821 pnpm run check:camera-framing   # both, your server
 * ```
 *
 * Jim, 2 December 2026: *"it is much to easy while walking around for the
 * player to end up on the bottom edge of the screen."*
 *
 * Walks the real character, in a real park, in a real Chromium, and reads
 * where she lands on the rendered frame — her feet and the top of her head
 * (hat and all, `Player.topHeight`) projected through the camera that drew it —
 * on **every frame**, while she:
 *
 * - walks and sprints in **all eight directions** by key, and stops dead;
 * - is **tapped** to walk in all eight directions (the phone's only way to
 *   walk), including the long dashes a far tap starts;
 * - walks at the **closest zoom the player can pinch to** (the keyboard's `+`,
 *   the same `nudgeZoom` a pinch and the wheel drive);
 * - crosses a **humpback railway bridge** both ways (`/bridge`) — the climb
 *   and the drop;
 *
 * on a **desktop** window and an **iPhone held upright** (390x844 at 3x, touch).
 * Every frame must have her inside {@link BAND}. Two more clauses ride on the
 * same frames: **no snap** (the camera never moves further in a frame than she
 * could) and **no shake** (it never reverses on itself from one frame to the
 * next).
 *
 * Then, separately, **drag to look around** (#419): a drag half the screen in
 * each of four directions, then a tap to walk while the view is still out.
 * Looking around is *meant* to move the view off her, so it is held to the
 * looser {@link LOOK_BAND} — all of her stays in shot — not to {@link BAND}.
 *
 * ## The bands, and why these numbers (fractions of the frame from its top-left)
 *
 * {@link BAND} is this check's own statement of "comfortably framed", written
 * here rather than read from the game — a check that took its band from
 * `CAMERA_FOLLOW_BAND` would pass whatever that constant was loosened to. The
 * game's bands are then *compared* to these ({@link checkGameBands}): the game
 * may hold her tighter than this check asks, never looser.
 *
 * - **feet 0.82** — the bottom fifth of a phone is not park you can see her in.
 *   On a 390x844 iPhone the hop button and the home-indicator inset take the
 *   bottom 15%, and Safari's toolbar sits over the same strip; and walking
 *   towards the camera is walking down the screen, so the bottom of the frame
 *   is where she is going. The game holds 0.80; the 0.02 between is a few
 *   pixels for the lens's own rounding, not a tolerance on the idea.
 * - **head 0.10** — the HUD's top row (0.75rem + the inset).
 * - **side 0.85** of the half-width — never pressed against either edge.
 *
 * Measured on `main` before #790's fix (a38f4e7d, seed 5, 120 fps): at zoom 1
 * the follow kept her feet at 0.53-0.61 in every direction, by key and by tap,
 * on both screens — so this band is not tuned to scrape past. What crossed it
 * was the closest zoom (feet **1.045** walking towards the camera, desktop) and
 * the look-around (feet **1.17-1.18** after a half-screen drag).
 *
 * ## Smoothness, in numbers that do not depend on the frame rate
 *
 * A headless park on a CI runner draws a few frames a second and a Mac's draws
 * 120, and `Loop` clamps the step at 1/12 s — so nothing here is "per frame" in
 * a way that would encode the machine.
 *
 * - **No snap.** A fixed point of the park (where she started) is projected
 *   every frame too. The camera may never move it further in one frame than
 *   {@link SNAP_SLACK} times the furthest *she* could have moved in that frame
 *   at her fastest over the last second, plus {@link SNAP_FLOOR_M}. A follow
 *   cannot outrun the thing it follows; a camera that jumps does.
 * - **No shake.** That same point's motion on screen may not zig-zag — there,
 *   back and there again on three frames running, every step over
 *   {@link SHAKE_FLOOR} of the frame. A smooth follow turns a corner over many
 *   frames, and one bump in the ground is one reversal; a dithering camera
 *   flips every frame.
 *
 * Both are taken with the camera's breath held still (`IsoCamera.breath`, the
 * test hook it exists for), so the motion measured is the follow's alone.
 *
 * ## Proving it red
 *
 * - Against `main` before the fix (a38f4e7d, park seed 5): **17 fouls** —
 *   every closest-zoom walk on the desktop (feet to 1.061, the top of her hat
 *   to -0.126, i.e. off the top), the iPhone's (0.853), and every drag on both
 *   (feet to 1.197 after dragging down; 1.007 of the half-width sideways).
 *   Every zoom-1 key and tap case passed there too, as measured before the fix.
 * - `CHECK_CAMERA_FRAMING_MUTATE=no-band` switches the band off in the page
 *   (`IsoCamera.holdInBand` answers "nothing to do"); the zoom and drag cases
 *   must go red.
 * - `CHECK_CAMERA_FRAMING_MUTATE=snap` jumps the lens 0.6 m every sixty frames
 *   and `=shake` rocks it 0.15 m either way every frame; the snap and shake
 *   clauses must go red on the plainest walk.
 *
 * PR #793 carries the transcripts.
 *
 * Needs a Chromium install (`channel: 'chromium'`) and the **dev** server —
 * it reads `window.game`, which `main.ts` publishes only under
 * `import.meta.env.DEV`. Same shape as `check-walking.mts`.
 */
import { writeSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';
import { CAMERA_FOLLOW_BAND, CAMERA_LOOK_BAND, PLAYER_MAX_SPEED, PLAYER_SPRINT_MULTIPLIER } from '../src/core/constants.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_CAMERA_FRAMING_URL ?? process.env.CHECK_WALKING_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_CAMERA_FRAMING_SEED ?? CANONICAL_PARK_SEED);
const MUTATE = process.env.CHECK_CAMERA_FRAMING_MUTATE ?? '';
const MUTATIONS = ['no-band', 'snap', 'shake'];
if (MUTATE !== '' && !MUTATIONS.includes(MUTATE)) throw new Error(`CHECK_CAMERA_FRAMING_MUTATE=${MUTATE} is not one of this check's mutations: ${MUTATIONS.join(', ')}`);
/** `CHECK_CAMERA_FRAMING_ONLY=desktop` or `=iphone` runs one screen; anything else both. */
const ONLY = process.env.CHECK_CAMERA_FRAMING_ONLY ?? '';
/**
 * **Frames are simulated, not drawn**, unless `CHECK_CAMERA_FRAMING_DRAW=1`.
 * Nothing here reads a pixel: every number is her position projected through
 * the camera the frame would have been drawn with. Skipping the draw keeps
 * everything else real — input, her walking, the camera's follow and band,
 * the scene's world matrices (updated exactly as `WebGLRenderer.render`
 * updates them before it draws) — and it is what lets this run inside CI's
 * budget at all: on a software-rendered runner the park draws about 0.7
 * frames a second (measured, first CI run of this check, killed by its
 * watchdog with 18 of 34 desktop cases done). The control: drawn and undrawn
 * runs on the same machine give the same numbers (PR #793).
 */
const DRAW = process.env.CHECK_CAMERA_FRAMING_DRAW === '1';
/** `CHECK_CAMERA_FRAMING_CPU_THROTTLE=n` slows the page n times (CDP) — to reproduce a slow runner locally. */
const THROTTLE = Number(process.env.CHECK_CAMERA_FRAMING_CPU_THROTTLE ?? 1);
/** `CHECK_CAMERA_FRAMING_PARTS=taps,zoom` runs only those parts — for working on the check, never CI. */
const ALL_PARTS = ['keys', 'taps', 'zoom', 'drag', 'bridge'] as const;
const PARTS = new Set((process.env.CHECK_CAMERA_FRAMING_PARTS ?? ALL_PARTS.join(',')).split(','));
const part = (name: (typeof ALL_PARTS)[number]): boolean => PARTS.has(name);

interface Band {
  readonly feet: number;
  readonly head: number;
  readonly side: number;
}
/** Comfortably framed — see "The bands" in this file's header. */
const BAND: Band = { feet: 0.82, head: 0.1, side: 0.85 };
/** Looking around: all of her still in shot. */
const LOOK_BAND: Band = { feet: 0.92, head: 0.04, side: 0.92 };
/** The camera may move the park at most this many times her own fastest step. */
const SNAP_SLACK = 1.3;
/** ...plus this, in metres at the focus: a couple of pixels at any zoom she can reach. */
const SNAP_FLOOR_M = 0.02;
/** Steps smaller than this share of the frame are under a pixel and never count as shake. */
const SHAKE_FLOOR = 0.002;
/** How long each key walk is held, in game seconds, and how long she is watched stopping. */
const HOLD_SECONDS = 2.5;
const STOP_SECONDS = 1.2;
/** How long a tapped walk is watched: long enough for a dash to arrive and settle. */
const TAP_SECONDS = 4.5;
/** At most this many of a screen's eight taps may land on something that is not ground. */
const TAPS_ALLOWED_IDLE = 2;

interface Screen {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly touch: boolean;
}
const SCREENS: readonly Screen[] = [
  { name: 'desktop', width: 1280, height: 800, dpr: 1, touch: false },
  { name: 'iphone', width: 390, height: 844, dpr: 3, touch: true },
];

/** Screen directions, as keys: `x` right, `y` up the screen. */
const DIRECTIONS: readonly { name: string; x: number; y: number }[] = [
  { name: 'up', x: 0, y: 1 },
  { name: 'up-right', x: 1, y: 1 },
  { name: 'right', x: 1, y: 0 },
  { name: 'down-right', x: 1, y: -1 },
  { name: 'down', x: 0, y: -1 },
  { name: 'down-left', x: -1, y: -1 },
  { name: 'left', x: -1, y: 0 },
  { name: 'up-left', x: -1, y: 1 },
];

const keysFor = (x: number, y: number): string[] => [
  ...(y > 0 ? ['KeyW'] : y < 0 ? ['KeyS'] : []),
  ...(x > 0 ? ['KeyD'] : x < 0 ? ['KeyA'] : []),
];

/** One drawn frame, as the recorder in the page saw it. */
interface Frame {
  t: number;
  dt: number;
  /** Fractions of the frame from its top-left. */
  feetX: number;
  feetY: number;
  headX: number;
  headY: number;
  /** The fixed park point, in metres at the focus along the screen's axes... */
  anchorX: number;
  anchorY: number;
  /** ...and as fractions of the frame (half-widths and half-heights, -1..1). */
  anchorNdcX: number;
  anchorNdcY: number;
  speed: number;
  zoom: number;
  look: number;
  /** A ride, a composed shot or a panel owns the camera: not the follow's frame. */
  excused: boolean;
  x: number;
  z: number;
}

interface CaseResult {
  label: string;
  frames: number;
  feet: number;
  head: number;
  side: number;
  walked: number;
  fouls: string[];
}

const fouls: string[] = [];
const say = (line: string): void => void writeSync(1, `${line}\n`);
/** Coverage notes go to stderr: they must be heard on a passing run too. */
const note = (line: string): void => void writeSync(2, `${line}\n`);

/** The game may hold her tighter than this check asks, never looser. */
function checkGameBands(): void {
  const looser = (game: Band, mine: Band, name: string): void => {
    if (game.feet > mine.feet || game.head < mine.head || game.side > mine.side) {
      fouls.push(
        `${name} is { feet ${game.feet}, head ${game.head}, side ${game.side} }, looser than this check's ` +
          `{ feet ${mine.feet}, head ${mine.head}, side ${mine.side} } — the game would let her nearer an edge than "comfortably framed"`,
      );
    }
  };
  looser(CAMERA_FOLLOW_BAND, BAND, 'CAMERA_FOLLOW_BAND');
  looser(CAMERA_LOOK_BAND, LOOK_BAND, 'CAMERA_LOOK_BAND');
  say(`game bands: follow ${JSON.stringify(CAMERA_FOLLOW_BAND)}, look ${JSON.stringify(CAMERA_LOOK_BAND)}`);
}

/**
 * Wraps the camera's `update` so that every frame it draws is recorded, and
 * holds its breath still. Installed once per page; `record` switches it on.
 */
async function install(page: Page): Promise<void> {
  await page.evaluate(({ mutate, draw }) => {
    const w = window as unknown as { game: any; __frames: unknown[]; __recording: boolean; __anchor: any };
    const g = w.game;
    const camera = g.camera;
    if (!draw) {
      const renderer = g.engine.renderer;
      renderer.render = (scene: any, lens: any) => {
        if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
        if (lens.parent === null && lens.matrixWorldAutoUpdate) lens.updateMatrixWorld();
      };
      renderer.clear = () => undefined;
      renderer.clearDepth = () => undefined;
    }
    camera.breath = (_seconds: number, out: { yawDegrees: number; pitchDegrees: number; reach: number }) => {
      out.yawDegrees = 0;
      out.pitchDegrees = 0;
      out.reach = 0;
      return out;
    };
    if (mutate === 'no-band') camera.holdInBand = () => false;
    // Where each tap went, so a tap that walks nowhere can say why: onto a
    // parade pet, onto something selectable, or to the navigator.
    //
    // **A tap the selection eats is walked anyway**, and said so. This check
    // is about the camera on a tapped walk, not about what a tap selects —
    // and on 2 December 2026 every tap in the middle of park 5 selected the
    // face-paint stall from up to 50 m away, because its pick box is cached
    // from a group that also holds the painted-face decals worn by children
    // wandering the park (`FacePaintStall.addNpcDecalPoolInto`). That is a
    // real bug, reported separately; here it would have left the tapped walks
    // unmeasured, so the tap is handed on to the navigator and a note names
    // what it would have selected.
    const w2 = window as any;
    w2.__taps = [];
    w2.__walkThroughSelection = false;
    const parade = g.parade.handleTap;
    g.parade.handleTap = function (this: unknown, ...args: unknown[]) {
      const result = parade.apply(this, args);
      if (result) w2.__taps.push('a parade pet');
      return result;
    };
    const select = g.selection.handleTap;
    g.selection.handleTap = function (this: any, ...args: unknown[]) {
      const result = select.apply(this, args);
      if (!result) return false;
      const id = this.sticky?.id ?? '?';
      if (!w2.__walkThroughSelection) {
        w2.__taps.push(`something selectable (${id})`);
        return true;
      }
      w2.__taps.push(`something selectable (${id}), walked anyway`);
      w2.__selectedInstead = id;
      return false;
    };
    const navigate = g.tapNavigator.handleTap;
    g.tapNavigator.handleTap = function (this: unknown, ...args: unknown[]) {
      w2.__taps.push('the navigator');
      return navigate.apply(this, args);
    };
    w.__frames = [];
    w.__recording = false;
    w.__anchor = g.player.position.clone();
    const point = g.player.position.clone();
    const update = camera.update;
    let mutated = 0;
    camera.update = function (this: any, ...args: unknown[]) {
      update.apply(this, args);
      if (!w.__recording) return;
      const lens = this.camera;
      // The smoothness clauses' own red proofs: a camera that jumps 0.6 m
      // every sixty frames, and one that rocks 0.15 m either way every frame.
      if (mutate === 'snap' || mutate === 'shake') {
        mutated += 1;
        const by = mutate === 'snap' ? 0.6 * Math.floor(mutated / 60) : mutated % 2 ? 0.15 : -0.15;
        lens.position.addScaledVector(this.right, by);
        lens.updateMatrixWorld();
      }
      const feet = point.copy(g.player.position).project(lens);
      const feetX = (feet.x + 1) / 2;
      const feetY = (1 - feet.y) / 2;
      const head = point.copy(g.player.position).addScaledVector(this.frameUp, g.player.topHeight).project(lens);
      const headX = (head.x + 1) / 2;
      const headY = (1 - head.y) / 2;
      const anchor = point.copy(w.__anchor).project(lens);
      w.__frames.push({
        t: args[0] && (args[0] as { elapsed: number }).elapsed,
        dt: (args[0] as { dt: number }).dt,
        feetX,
        feetY,
        headX,
        headY,
        anchorX: anchor.x * this.viewHalfWidth,
        anchorY: anchor.y * this.viewHalfHeight,
        anchorNdcX: anchor.x,
        anchorNdcY: anchor.y,
        speed: Math.hypot(g.player.velocity.x, g.player.velocity.z),
        zoom: this.zoom,
        look: this.lookDistance,
        excused: !!g.cameraOverride || g.player.riding || this.focusOverrideActive,
        x: g.player.position.x,
        z: g.player.position.z,
      });
    };
  }, { mutate: MUTATE, draw: DRAW });
}

const gameTime = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { game: { frameContext: { elapsed: number } } }).game.frameContext.elapsed);

/** Waits `seconds` of *game* time — frames, not the wall clock (see the header). */
async function waitGame(page: Page, seconds: number): Promise<void> {
  const start = await gameTime(page);
  const deadline = Date.now() + 240_000;
  while ((await gameTime(page)) - start < seconds) {
    if (Date.now() > deadline) throw new Error(`the park advanced less than ${seconds} s of game time in four minutes`);
    await page.waitForTimeout(40);
  }
}

/** Waits for `count` more frames to be drawn. */
async function nextFrames(page: Page, count: number): Promise<void> {
  const frame = (): Promise<number> => page.evaluate(() => (window as any).game.frameContext.frame as number);
  const start = await frame();
  while ((await frame()) < start + count) await page.waitForTimeout(10);
}

async function record(page: Page, run: () => Promise<void>): Promise<Frame[]> {
  await page.evaluate(() => {
    const w = window as unknown as { game: any; __frames: unknown[]; __recording: boolean; __anchor: any };
    w.__frames = [];
    w.__anchor.copy(w.game.player.position);
    w.__recording = true;
  });
  try {
    await run();
  } finally {
    await page.evaluate(() => void ((window as unknown as { __recording: boolean }).__recording = false));
  }
  return page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);
}

/**
 * Judges one case's frames against a band, and the smoothness clauses. Returns
 * its extremes for the table, and pushes a foul per broken clause (the worst
 * frame's numbers, not a count).
 */
function judge(label: string, frames: Frame[], band: Band, smooth: boolean): CaseResult {
  const live = frames.filter((f) => !f.excused);
  const result: CaseResult = { label, frames: live.length, feet: 0, head: 1, side: 0, walked: 0, fouls: [] };
  if (live.length < 10) {
    result.fouls.push(`${label}: only ${live.length} follow frames were drawn, so nothing was measured`);
    return result;
  }
  let worstFeet = live[0]!;
  let worstHead = live[0]!;
  let worstSide = live[0]!;
  const sideOf = (f: Frame): number => Math.max(Math.abs(f.feetX * 2 - 1), Math.abs(f.headX * 2 - 1));
  for (const f of live) {
    if (f.feetY > worstFeet.feetY) worstFeet = f;
    if (f.headY < worstHead.headY) worstHead = f;
    if (sideOf(f) > sideOf(worstSide)) worstSide = f;
  }
  result.feet = worstFeet.feetY;
  result.head = worstHead.headY;
  result.side = sideOf(worstSide);
  result.walked = Math.hypot(live.at(-1)!.x - live[0]!.x, live.at(-1)!.z - live[0]!.z);
  const at = (f: Frame): string => `t=${(f.t - live[0]!.t).toFixed(2)} s, zoom ${f.zoom.toFixed(2)}, ${f.speed.toFixed(1)} m/s, look ${f.look.toFixed(1)} m`;
  if (worstFeet.feetY > band.feet) {
    result.fouls.push(`${label}: her feet reached ${worstFeet.feetY.toFixed(3)} of the way down the screen, past ${band.feet} (${at(worstFeet)})`);
  }
  if (worstHead.headY < band.head) {
    result.fouls.push(`${label}: the top of her head reached ${worstHead.headY.toFixed(3)} from the top, past ${band.head} (${at(worstHead)})`);
  }
  if (sideOf(worstSide) > band.side) {
    result.fouls.push(`${label}: she reached ${sideOf(worstSide).toFixed(3)} of the half-width from the middle, past ${band.side} (${at(worstSide)})`);
  }
  if (!smooth) return result;

  // No snap, and no shake — see the header. Frames where the zoom is still
  // moving are skipped: a zoom moves the park on screen by design.
  let worstSnap = { ratio: 0, detail: '' };
  let shakes = 0;
  let shakeDetail = '';
  let previous: { x: number; y: number } | null = null;
  let earlier: { x: number; y: number } | null = null;
  for (let i = 1; i < live.length; i += 1) {
    const f = live[i]!;
    const before = live[i - 1]!;
    if (Math.abs(f.zoom - before.zoom) > 1e-4 || f.dt <= 0) {
      previous = null;
      earlier = null;
      continue;
    }
    const recent = live.filter((g) => g.t <= f.t && g.t >= f.t - 1);
    const fastest = Math.max(...recent.map((g) => g.speed));
    const moved = Math.hypot(f.anchorX - before.anchorX, f.anchorY - before.anchorY);
    const allowed = SNAP_SLACK * fastest * f.dt + SNAP_FLOOR_M;
    if (moved / allowed > worstSnap.ratio) {
      worstSnap = { ratio: moved / allowed, detail: `${moved.toFixed(3)} m in a ${(f.dt * 1000).toFixed(1)} ms frame, against ${allowed.toFixed(3)} m allowed (${at(f)})` };
    }
    // As shares of the frame: half a unit of NDC is a quarter of it, so /2.
    const step = { x: (f.anchorNdcX - before.anchorNdcX) / 2, y: (f.anchorNdcY - before.anchorNdcY) / 2 };
    // A zig-zag: there, back, there again, every step over the floor. One
    // reversal is not shake — she crossed a bump, and the camera went up and
    // came down with her; at twelve frames a second that is two big steps
    // (measured: 0.23% then -0.33% on a 20x-throttled run, the slow runner's
    // rate). Shake is the motion that keeps changing its mind.
    if (previous && earlier) {
      for (const axis of ['x', 'y'] as const) {
        const a = earlier[axis];
        const b = previous[axis];
        const c = step[axis];
        const big = (v: number): boolean => Math.abs(v) > SHAKE_FLOOR;
        if (Math.sign(a) !== Math.sign(b) && Math.sign(b) !== Math.sign(c) && big(a) && big(b) && big(c)) {
          shakes += 1;
          shakeDetail ||= `${axis} ${(a * 100).toFixed(2)}%, ${(b * 100).toFixed(2)}%, ${(c * 100).toFixed(2)}% of the frame (${at(f)})`;
        }
      }
    }
    earlier = previous;
    previous = step;
  }
  if (worstSnap.ratio > 1) result.fouls.push(`${label}: the camera snapped — the park moved ${worstSnap.detail}`);
  if (shakes > 0) result.fouls.push(`${label}: the camera shook ${shakes} time(s) — reversed on itself frame to frame, first ${shakeDetail}`);
  return result;
}

function report(screen: Screen, result: CaseResult): void {
  say(
    `  [${screen.name}] ${result.label.padEnd(26)} feet ${result.feet.toFixed(3)}  head ${result.head.toFixed(3)}  ` +
      `side ${result.side.toFixed(3)}  walked ${result.walked.toFixed(1)} m  (${result.frames} frames)` +
      (result.fouls.length ? '  FOUL' : ''),
  );
  // Said now as well as at the end: a run killed by CI's watchdog never
  // reaches the end, and a FOUL with no reason is no use to anybody.
  for (const foul of result.fouls) {
    say(`    FOUL: ${foul}`);
    fouls.push(`${screen.name}: ${foul}`);
  }
}

/**
 * Puts her on `spot`, at rest, with the camera on her and home — and first
 * says what, if anything, the last case left over the park. A walk that ends
 * in a shop's doorway opens the shop, and every tap after that lands on the
 * panel instead of the ground: measured, that silently turned all eight tap
 * cases into "walked 0 m".
 */
async function standAt(page: Page, spot: { x: number; z: number }): Promise<string> {
  const busy = await page.evaluate(() => {
    const g = (window as any).game;
    const open = [
      g.shopping.uiOpen && 'a shop',
      g.world.facePaintStall.uiOpen && 'the face-paint stall',
      g.cuteODex.isOpen && 'the Cute-o-dex',
      g.bookReader.isOpen && 'a book',
      g.whatsNew.isOpen && "what's new",
      g.miniGames.frozen && 'a mini-game',
      g.player.riding && 'a ride',
      g.parkMap.isOpen && 'the map',
    ].filter(Boolean);
    return open.join(', ');
  });
  if (busy) {
    note(`check:camera-framing: the last case left ${busy} open at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})'s predecessor — closing it`);
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Escape');
    await waitGame(page, 0.5);
  }
  await page.evaluate((s) => {
    const g = (window as any).game;
    g.player.teleport(s.x, s.z);
    g.camera.snapTo(g.player.position);
  }, spot);
  await waitGame(page, 1);
  return busy;
}

/**
 * A spot near the park's middle from which a body can walk `length` metres
 * along screen direction (sx, sy) without meeting anything, asked of the built
 * park's own collision. Null if there is none, which is a foul by the caller:
 * a direction never walked is a direction never measured.
 */
function runway(page: Page, sx: number, sy: number, length: number): Promise<{ x: number; z: number } | null> {
  return page.evaluate(
    ({ sx, sy, length }) => {
      const g = (window as any).game;
      const f = g.camera.forward;
      const r = g.camera.right;
      const n = Math.hypot(sx, sy);
      const dx = (r.x * sx + f.x * sy) / n;
      const dz = (r.z * sx + f.z * sy) / n;
      const clear = (x: number, z: number): boolean => {
        for (let s = 0; s <= length; s += 0.5) if (!g.world.collision.isClearCircle(x + dx * s, z + dz * s, 1.2)) return false;
        return true;
      };
      for (let ring = 0; ring <= 80; ring += 2) {
        const around = Math.max(1, Math.round(ring * 1.5));
        for (let k = 0; k < around; k += 1) {
          const a = (k / around) * Math.PI * 2;
          if (clear(Math.cos(a) * ring, Math.sin(a) * ring)) return { x: Math.cos(a) * ring, z: Math.sin(a) * ring };
        }
      }
      return null;
    },
    { sx, sy, length },
  );
}

async function hold(page: Page, keys: string[], seconds: number): Promise<void> {
  for (const key of keys) await page.keyboard.down(key);
  try {
    await waitGame(page, seconds);
  } finally {
    for (const key of [...keys].reverse()) await page.keyboard.up(key);
  }
}

async function tapAt(page: Page, screen: Screen, ndcX: number, ndcY: number): Promise<void> {
  const x = ((ndcX + 1) / 2) * screen.width;
  const y = ((1 - ndcY) / 2) * screen.height;
  if (screen.touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function boot(browser: Browser, screen: Screen, path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    deviceScaleFactor: screen.dpr,
    isMobile: screen.touch,
    hasTouch: screen.touch,
  });
  const page = await context.newPage();
  if (THROTTLE > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  }
  page.on('pageerror', (error) => fouls.push(`${screen.name} ${path}: page error — ${String(error).split('\n')[0]}`));
  await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).game?.player, undefined, { timeout: 300_000 });
  await waitGame(page, 2);
  await install(page);
  return page;
}

async function walkTheScreen(browser: Browser, screen: Screen): Promise<void> {
  say(`--- ${screen.name} ${screen.width}x${screen.height} @${screen.dpr}x${screen.touch ? ', touch' : ''} ---`);
  const page = await boot(browser, screen, '/spawn?pos=0,0');

  // 1. Keys: walk and sprint, every direction, then stop dead.
  for (const direction of part('keys') ? DIRECTIONS : []) {
    for (const sprint of [false, true]) {
      const speed = PLAYER_MAX_SPEED * (sprint ? PLAYER_SPRINT_MULTIPLIER : 1);
      const spot = await runway(page, direction.x, direction.y, speed * HOLD_SECONDS + 4);
      const label = `key ${direction.name}${sprint ? ' sprint' : ''}`;
      if (!spot) {
        fouls.push(`${screen.name}: ${label}: no runway of ${(speed * HOLD_SECONDS + 4).toFixed(0)} m anywhere near the middle of park ${SEED}, so it was never walked`);
        continue;
      }
      await standAt(page, spot);
      const keys = [...(sprint ? ['ShiftLeft'] : []), ...keysFor(direction.x, direction.y)];
      const frames = await record(page, async () => {
        await hold(page, keys, HOLD_SECONDS);
        await waitGame(page, STOP_SECONDS);
      });
      report(screen, judge(label, frames, BAND, true));
    }
  }

  // 2. Taps: the phone's walking. Far enough out to start a dash.
  let idleTaps = 0;
  const selectedInsteadCount = new Map<string, number>();
  for (const direction of part('taps') ? DIRECTIONS : []) {
    const spot = await runway(page, direction.x, direction.y, 24);
    const label = `tap ${direction.name}`;
    if (!spot) {
      fouls.push(`${screen.name}: ${label}: no 24 m runway near the middle of park ${SEED}, so it was never tapped`);
      continue;
    }
    await standAt(page, spot);
    const n = Math.hypot(direction.x, direction.y);
    await page.evaluate(() => {
      const w = window as any;
      w.__taps.length = 0;
      w.__selectedInstead = null;
      w.__walkThroughSelection = true;
    });
    const frames = await record(page, async () => {
      await tapAt(page, screen, (direction.x / n) * 0.8, (direction.y / n) * 0.8);
      await waitGame(page, TAP_SECONDS);
    });
    const selectedInstead = await page.evaluate(() => {
      const w = window as any;
      w.__walkThroughSelection = false;
      return w.__selectedInstead as string | null;
    });
    if (selectedInstead) selectedInsteadCount.set(selectedInstead, (selectedInsteadCount.get(selectedInstead) ?? 0) + 1);
    const result = judge(label, frames, BAND, true);
    if (result.walked < 1) {
      idleTaps += 1;
      const went = await page.evaluate(() => ((window as any).__taps as string[]).join(' then ') || 'nowhere the game heard');
      note(`check:camera-framing: ${screen.name}: ${label} walked her nowhere — the tap went to ${went}`);
    }
    report(screen, result);
  }
  for (const [id, count] of selectedInsteadCount) {
    note(
      `check:camera-framing: ${screen.name}: ${count} of 8 taps on open ground would have SELECTED ${id} instead of walking her ` +
        `(walked anyway, so the camera was still measured) — a selection bug, not a camera one`,
    );
  }
  if (idleTaps > TAPS_ALLOWED_IDLE) {
    fouls.push(`${screen.name}: ${idleTaps} of 8 taps walked her nowhere — tapped walking was barely measured`);
  } else if (idleTaps > 0) {
    note(`check:camera-framing: ${screen.name}: ${idleTaps} of 8 taps landed on something that is not ground and did not walk — those directions are covered by keys only`);
  }

  // 3. The closest zoom she can pinch to — through the real `+` key, the same
  //    `nudgeZoom` a pinch and the wheel drive, so any cap it has applies.
  //    One press a frame: the key is read as "just pressed" once per frame,
  //    so forty presses inside one frame are one notch (measured: zoom 1.16).
  if (part('zoom')) {
    let stuck = 0;
    for (let i = 0; i < 80 && stuck < 4; i += 1) {
      const before = await page.evaluate(() => (window as any).game.camera.targetZoom as number);
      await page.keyboard.press('Equal');
      await nextFrames(page, 2);
      const after = await page.evaluate(() => (window as any).game.camera.targetZoom as number);
      stuck = after > before + 1e-6 ? 0 : stuck + 1;
    }
  }
  await waitGame(page, 1.5);
  const closest = await page.evaluate(() => (window as any).game.camera.zoom as number);
  for (const direction of part('zoom') ? DIRECTIONS.filter((d) => d.x === 0 || d.y === 0) : []) {
    const spot = await runway(page, direction.x, direction.y, PLAYER_MAX_SPEED * 2 + 4);
    if (!spot) continue;
    await standAt(page, spot);
    const frames = await record(page, async () => {
      await hold(page, keysFor(direction.x, direction.y), 2);
      await waitGame(page, STOP_SECONDS);
    });
    report(screen, judge(`closest zoom ${closest.toFixed(2)} ${direction.name}`, frames, BAND, true));
  }
  await page.evaluate(() => (window as any).game.camera.snapZoomTarget(1));

  // 4. Drag to look around, then walk with the view still out.
  const drag = async (dx: number, dy: number): Promise<void> => {
    const x0 = screen.width / 2 - (dx * screen.width) / 4;
    const y0 = screen.height / 2 - (dy * screen.height) / 4;
    const x1 = x0 + (dx * screen.width) / 2;
    const y1 = y0 + (dy * screen.height) / 2;
    if (screen.touch) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
      for (let k = 1; k <= 12; k += 1) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / 12, y: y0 + ((y1 - y0) * k) / 12 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let k = 1; k <= 12; k += 1) await page.mouse.move(x0 + ((x1 - x0) * k) / 12, y0 + ((y1 - y0) * k) / 12);
      await page.mouse.up();
    }
  };
  let lookedFurthest = 0;
  const drags = [['down', 0, 1], ['up', 0, -1], ['left', -1, 0], ['right', 1, 0]] as const;
  for (const [name, dx, dy] of part('drag') ? drags : []) {
    const spot = await runway(page, 0, 1, 16);
    if (!spot) continue;
    await standAt(page, spot);
    await page.evaluate(() => void ((window as any).__walkThroughSelection = true));
    const frames = await record(page, async () => {
      await drag(dx, dy);
      await waitGame(page, 0.4);
      await tapAt(page, screen, 0, 0.6);
      await waitGame(page, 2.5);
    });
    await page.evaluate(() => void ((window as any).__walkThroughSelection = false));
    const furthest = Math.max(...frames.map((f) => f.look));
    if (furthest < 1) note(`check:camera-framing: ${screen.name}: the drag ${name} did not move the view (${furthest.toFixed(2)} m)`);
    lookedFurthest = Math.max(lookedFurthest, furthest);
    report(screen, judge(`drag ${name}, then walk`, frames, LOOK_BAND, false));
  }
  if (part('drag') && lookedFurthest < 1) {
    fouls.push(`${screen.name}: the drags never moved the view (furthest ${lookedFurthest.toFixed(2)} m), so the look-around was not measured`);
  }
  await page.context().close();

  // 5. A humpback railway bridge, both ways: the climb and the drop.
  if (!part('bridge')) return;
  const bridge = await boot(browser, screen, '/bridge');
  const along = await bridge.evaluate(() => {
    const g = (window as any).game;
    const facing = g.player.facing as number;
    const dx = Math.sin(facing);
    const dz = Math.cos(facing);
    return { x: dx * g.camera.right.x + dz * g.camera.right.z, y: dx * g.camera.forward.x + dz * g.camera.forward.z };
  });
  const snapTo = (v: number): number => (Math.abs(v) < 0.38 ? 0 : Math.sign(v));
  const way = { x: snapTo(along.x), y: snapTo(along.y) };
  for (const [name, sign] of [['bridge, along the deck', 1], ['bridge, back again', -1]] as const) {
    const frames = await record(bridge, async () => {
      await hold(bridge, keysFor(way.x * sign, way.y * sign), 2.2);
      await waitGame(bridge, STOP_SECONDS);
    });
    report(screen, judge(name, frames, BAND, true));
  }
  await bridge.context().close();
}

checkGameBands();
if (!DRAW) note('check:camera-framing: frames are simulated, not drawn (CHECK_CAMERA_FRAMING_DRAW=1 to draw them) — every number is the camera\'s own projection, no pixel is read');
if (THROTTLE > 1) note(`check:camera-framing: CPU throttled ${THROTTLE}x`);
for (const name of ALL_PARTS) {
  if (!part(name)) note(`check:camera-framing: CHECK_CAMERA_FRAMING_PARTS leaves out "${name}" — it was NOT measured this run`);
}
say(`park seed ${SEED} (CHECK_CAMERA_FRAMING_SEED=n for another)${MUTATE ? `; MUTATED: ${MUTATE}` : ''}`);
say(`band: feet <= ${BAND.feet}, head >= ${BAND.head}, side <= ${BAND.side}; looking around: feet <= ${LOOK_BAND.feet}, head >= ${LOOK_BAND.head}, side <= ${LOOK_BAND.side}`);
for (const screen of SCREENS) {
  if (ONLY && ONLY !== screen.name) {
    note(
      `check:camera-framing: CHECK_CAMERA_FRAMING_ONLY=${ONLY} — the ${screen.name} screen was NOT walked this run ` +
        `(in CI it has its own shard: check:served-camera-framing${screen.name === 'desktop' ? '' : `-${screen.name}`})`,
    );
    continue;
  }
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  const started = Date.now();
  try {
    await walkTheScreen(browser, screen);
    say(`  (${screen.name} took ${((Date.now() - started) / 1000).toFixed(0)} s of wall clock)`);
  } catch (error) {
    fouls.push(`${screen.name}: threw — ${String(error).slice(0, 400)}`);
  } finally {
    await browser.close();
  }
}

if (fouls.length > 0) {
  console.error(`\ncheck:camera-framing FAILED (${fouls.length})`);
  for (const foul of fouls) console.error(`  - ${foul}`);
  process.exit(1);
}
console.log(`\ncheck:camera-framing passed on park seed ${SEED}: every frame of every walk inside the band, no snap, no shake`);
