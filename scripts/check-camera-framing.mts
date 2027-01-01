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
 *   the same `nudgeZoom` a pinch and the wheel drive) — and asserts that zoom
 *   *was* reached, so a `+` that stopped zooming cannot quietly turn these into
 *   zoom-1 walks;
 * - is pinched in and **then** has the frame change under her: a tall hat put
 *   on, and the screen turned on its side (`reframe`) — the closest zoom
 *   depends on both, so a zoom pinched before either must give way after;
 * - crosses a **humpback railway bridge** both ways (`/bridge`) — the climb
 *   and the drop;
 *
 * on a **desktop** window and an **iPhone held upright** (390x844 at 3x, touch).
 * Every frame must have her inside {@link BAND}. Two more clauses ride on the
 * same frames: **no snap** (the camera never moves further in a frame than she
 * could) and **no shake** (the park never oscillates on screen).
 *
 * And she goes **through the door of each of the four buildings**
 * ({@link throughTheDoors}): the view must open where it will stay, not open
 * low and rise up her for a second after.
 *
 * And one part needs no browser at all: the band's own solve, on the real
 * `IsoCamera` in node, under a shot that turns the camera's yaw up to 180
 * degrees off its own ({@link bandUnderATurnedShot}).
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
 * - **No shake.** That same point, in **CSS pixels** on screen, is measured
 *   each frame against the straight line through where it was a little before
 *   and where it is a little after (interpolated in time, so a ragged frame
 *   rate is not motion) — "a little" being the next frame either side, ±25 ms
 *   and ±50 ms at once ({@link SHAKE_SPANS_S}), whichever shows the frame
 *   furthest off. It may not swing from one side of that line to the other
 *   {@link SHAKE_REVERSALS} times inside {@link SHAKE_WINDOW_S} (or inside
 *   four frames, where a slow runner's four frames are longer), counting only
 *   deviations over {@link SHAKE_FLOOR_PX}. That holds **whether or not the
 *   park is moving**: a steady or easing follow sits on the line, and a
 *   corner, a start or a bump is one deviation. Only the part of a swing
 *   beyond her own counts (her feet against that point, through the same
 *   lens): a camera following a child whose walk stutters — as it does on the
 *   bridge's slope at twelve frames a second — is following, not shaking.
 *
 *   **What it can see, in numbers.** Against the ±50 ms chord a sine of
 *   amplitude A sits A·(1 − cos 2πf·50 ms) off its path: 0.19 A at 4 Hz,
 *   0.69 A at 8 Hz, the whole of A from 10 Hz, where the shorter spans take
 *   over. So with the 1 px floor a sway is caught from about ±5 px at 4 Hz
 *   and ±1.5 px at 8 Hz, at any frame rate fast enough to have frames 50 ms
 *   apart; below 4 Hz two swings no longer fit in the window, and that is a
 *   drift, which the band owns. Measured at 120 fps, desktop, closest zoom
 *   (±3 cm is ±6.5 px there), `MUTATE=sine` on all four walks: 4 Hz caught
 *   with 4 to 5 reversals, but only just — its swings sit 1.0 to 2.0 px off
 *   the path, over a 1 px floor — 8 Hz with 7, 15 Hz with 13 to 14.
 *
 *   It took three tries. The first version only saw motion reversing on
 *   *every* frame, and a ±3 cm wobble four frames long — 13 px a step at the
 *   closest zoom — walked straight past it (PR #793 review); a rule on the
 *   direction of motion alone still missed that wobble walking sideways, where
 *   it rides on 13 px a frame of follow and only ever stutters. The third
 *   drew the line from the frame before to the frame after only, and against
 *   so short a chord a smooth sway's deviation shrinks as (2πf·dt)²: at 120 fps
 *   an 8 Hz ±6.5 px sine stayed under the floor and passed (PR #793
 *   re-review) — a rule that got blinder as the frame rate rose.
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
 * - `=wobble` is the shake that hid from the first version: ±3 cm sideways in
 *   a square wave four frames long, only while she walks faster than 6 m/s —
 *   the closest-zoom walks must go red on the shake clause.
 * - `=sine` is the sway that hid from the third: ±3 cm sideways in a smooth
 *   8 Hz sine (`CHECK_CAMERA_FRAMING_SINE_HZ=n` for another), the same while
 *   she walks fast — the closest-zoom walks must go red on the shake clause.
 * - `=door-chest` puts #793 back: a door's snap aims 1.25 m up her body in
 *   world `y` rather than where the follow aims. All four doors must go red
 *   on the opening clause — the two walked ones under their close shot too.
 * - The doors part is proved against the camera before PR #793's re-review
 *   (`git show 4a532e7e:src/core/IsoCamera.ts`): all four doors go red,
 *   the view rising 3.5 to 3.7 m up her after the snap.
 * - `=no-recap` switches off the per-frame zoom cap (`IsoCamera.capPlayerZoom`);
 *   the `reframe` cases must go red, her feet in the bottom strip.
 *
 * PR #793 carries the transcripts.
 *
 * Needs a Chromium install (`channel: 'chromium'`) and the **dev** server —
 * it reads `window.game`, which `main.ts` publishes only under
 * `import.meta.env.DEV`. Same shape as `check-walking.mts`.
 */
import { mkdirSync, writeFileSync, writeSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';
import { Vector3 } from 'three';
import {
  CAMERA_DISTANCE,
  CAMERA_FOLLOW_BAND,
  CAMERA_LOOK_BAND,
  CAMERA_PITCH_DEGREES,
  CAMERA_YAW_DEGREES,
  CAMERA_ZOOM_MAX,
  PLAYER_MAX_SPEED,
  PLAYER_SPRINT_MULTIPLIER,
} from '../src/core/constants.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { launchServedBrowser } from './lib/devServerSocket.mts';

const BASE = (process.env.CHECK_CAMERA_FRAMING_URL ?? process.env.CHECK_WALKING_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_CAMERA_FRAMING_SEED ?? CANONICAL_PARK_SEED);
const MUTATE = process.env.CHECK_CAMERA_FRAMING_MUTATE ?? '';
const MUTATIONS = ['no-band', 'snap', 'shake', 'wobble', 'sine', 'no-recap', 'door-chest'];
if (MUTATE !== '' && !MUTATIONS.includes(MUTATE)) throw new Error(`CHECK_CAMERA_FRAMING_MUTATE=${MUTATE} is not one of this check's mutations: ${MUTATIONS.join(', ')}`);
/** `MUTATE=sine`'s frequency, Hz: 8 unless `CHECK_CAMERA_FRAMING_SINE_HZ` says otherwise — to find where the shake clause stops seeing. */
const SINE_HZ = Number(process.env.CHECK_CAMERA_FRAMING_SINE_HZ ?? 8);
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
const ALL_PARTS = ['keys', 'taps', 'zoom', 'drag', 'reframe', 'bridge', 'doors', 'turned-shot'] as const;
const PARTS = new Set((process.env.CHECK_CAMERA_FRAMING_PARTS ?? ALL_PARTS.join(',')).split(','));
/** `CHECK_CAMERA_FRAMING_DUMP=dir` writes every case's frames there as JSON — for working on the check, never CI. */
const DUMP = process.env.CHECK_CAMERA_FRAMING_DUMP ?? '';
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
/**
 * The park sitting at most this many **CSS pixels** off its own path never
 * counts towards shake: 1 px is 3 device pixels on the iPhone. (The first
 * version's floor, 0.2% of the frame, was described as "under a pixel" and was
 * 1.6 px down a desktop and 2.6 px across it.)
 */
const SHAKE_FLOOR_PX = 1;
/** This many swings across the park's own path inside {@link SHAKE_WINDOW_S} is shake. */
const SHAKE_REVERSALS = 3;
const SHAKE_WINDOW_S = 0.4;
/**
 * How far either side the park's own path is drawn from, at once: the next
 * frame, and these fixed times (see the shake clause in {@link judge}). `0`
 * means the neighbouring frames.
 */
const SHAKE_SPANS_S = [0, 0.025, 0.05];
/** ...or inside this many frames, where a slow runner's frames span longer than the window. */
const SHAKE_WINDOW_FRAMES = 4;
/** Game seconds a zoom is given to ease back into the band after the frame changes under it. */
const REFRAME_SETTLE_S = 1;
/** On the bridge she must stand at least this far above the ground at the top, or she never climbed it. */
const BRIDGE_CLIMB_M = 0.5;
/** After a door, the focus may move at most this far up or down her: a centimetre-scale ease, not a rise. */
const DOOR_RISE_M = 0.1;
/** How long she stands in the room after the door, and at its doormat before walking in. */
const DOOR_SETTLE_S = 1.5;
/** The longest a walk (or an iris) to the inside may take before the door counts as never reached. */
const DOOR_WALK_S = 5;
/** How long each key walk is held, in game seconds, and how long she is watched stopping. */
const HOLD_SECONDS = 2.5;
const STOP_SECONDS = 1.2;
/** How long a tapped walk is watched: long enough for a dash to arrive and settle. */
const TAP_SECONDS = 4.5;
/** At most this many of a screen's eight taps may land on something that is not ground. */
const TAPS_ALLOWED_IDLE = 2;
/**
 * How far round a tap, CSS pixels each way, must be the park and nothing
 * drawn over it ({@link tapAt}). Chrome retargets a touch's click onto a
 * button within a box of at most 32 dip round it (touch adjustment), so half
 * that would do; 24 is that with room, and still a small finger.
 */
const FINGER_PX = 24;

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
  /** Her clearance above the ground under her (`altitudeAt`) — the bridge's climb. */
  above: number;
  /** The viewport, CSS pixels — the shake clause's unit. */
  vw: number;
  vh: number;
  /** How far the focus sits above her feet, metres (her altitude indoors, `altitudeAt` out). */
  lift: number;
  /** How far above her feet the follow is aiming this frame (`desiredFocus`), in the same measure as {@link lift}. */
  aim: number;
  /** A door's close shot (`Game.throughDoor`) is moving the camera, by design. */
  doorShot: boolean;
  /** She is in a building, not the park. */
  indoors: boolean;
  /** How many times `snapToPlayer` had been called by this frame. */
  snaps: number;
}

interface CaseResult {
  label: string;
  frames: number;
  feet: number;
  head: number;
  side: number;
  walked: number;
  fouls: string[];
  /** What the case covered, for its coverage note. */
  excused: number;
  seconds: number;
  zoomLow: number;
  zoomHigh: number;
  /** Frame steps the snap and shake clauses judged (zoom steady), and the most reversals any window held. */
  smoothSteps: number;
  mostReversals: number;
}

const fouls: string[] = [];
const say = (line: string): void => void writeSync(1, `${line}\n`);
/** Coverage notes go to stderr: they must be heard on a passing run too. */
const note = (line: string): void => void writeSync(2, `${line}\n`);

/**
 * What the pages did lately, newest last — every navigation, its reason as the
 * browser gives it, the dev server's socket, and the console — so a run that
 * throws says what happened to the page rather than only that its context
 * went away (#852).
 */
const pageTrail: string[] = [];
const trail = (line: string): void => {
  pageTrail.push(`${new Date().toISOString().slice(11, 23)} ${line}`);
  if (pageTrail.length > 80) pageTrail.shift();
};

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
  await page.evaluate(async ({ mutate, draw, sineHz }) => {
    const w = window as unknown as { game: any; __frames: unknown[]; __recording: boolean; __anchor: any };
    // The game's own module, from the dev server that is serving it — the same
    // instance the park imported, so `altitudeAt` is the park's ground.
    const { altitudeAt } = await import('/src/world/terrain.ts' as string);
    const { isOutdoors } = await import('/src/world/up.ts' as string);
    const g = w.game;
    const camera = g.camera;
    let snaps = 0;
    const snapToPlayer = camera.snapToPlayer;
    camera.snapToPlayer = function (this: any, ...args: unknown[]) {
      snaps += 1;
      const result = snapToPlayer.apply(this, args);
      // #793 put back: a door's snap aims 1.25 m up her body in world `y`,
      // not through the follow's own `altitudeAt`/`yAtAltitude`.
      // flat-ok: the bug being reproduced is exactly a +y lift indoors
      if (mutate === 'door-chest' && !isOutdoors(g.player.position.x, g.player.position.z)) this.focus.y = g.player.position.y + 1.25;
      return result;
    };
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
    if (mutate === 'no-recap') camera.capPlayerZoom = () => undefined;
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
    // The mouse's click, which does the thing it is on where a tap only chooses it (27 Dec 2026): walked
    // through, it must not be begun at all, or she walks to the ride it landed on and gets on.
    const click = g.selection.handleClick;
    g.selection.handleClick = function (this: any, x: number, y: number) {
      this.ndc.set(x, y);
      const id = this.pointedAt(this.deps.zones())?.id;
      if (id === undefined || !w2.__walkThroughSelection) {
        const did = click.call(this, x, y);
        if (did) w2.__taps.push(`something a click does (${id})`);
        return did;
      }
      w2.__taps.push(`something a click does (${id}), walked anyway`);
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
      // every sixty frames, one that rocks 0.15 m either way every frame, and
      // one that wobbles ±3 cm in a square wave four frames long while she
      // walks fast — the band-against-follow fight the review asked about —
      // and one that sways ±3 cm in a smooth sine (8 Hz), the same while she
      // walks fast: the wobble a one-frame chord missed at 120 fps (PR #793
      // re-review).
      const speed = Math.hypot(g.player.velocity.x, g.player.velocity.z);
      const elapsed = (args[0] as { elapsed: number }).elapsed;
      if (mutate === 'snap' || mutate === 'shake' || ((mutate === 'wobble' || mutate === 'sine') && speed > 6)) {
        mutated += 1;
        const by =
          mutate === 'snap' ? 0.6 * Math.floor(mutated / 60)
          : mutate === 'shake' ? (mutated % 2 ? 0.15 : -0.15)
          : mutate === 'sine' ? 0.03 * Math.sin(2 * Math.PI * sineHz * elapsed)
          : Math.floor(mutated / 2) % 2 ? 0.03 : -0.03;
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
        speed,
        zoom: this.zoom,
        look: this.lookDistance,
        excused: !!g.cameraOverride || g.player.riding || this.focusOverrideActive,
        x: g.player.position.x,
        z: g.player.position.z,
        above: altitudeAt(g.player.position.x, g.player.position.y, g.player.position.z),
        vw: window.innerWidth,
        vh: window.innerHeight,
        ...(() => {
          const p = g.player.position;
          const f = this.focusPoint;
          const indoors = !isOutdoors(p.x, p.z);
          const a = this.desiredFocus;
          return {
            // flat-ok: indoors only, where up is +Y (`upFor` off the sphere) and y is the height QA measured the door rise in
            lift: indoors ? f.y - p.y : altitudeAt(f.x, f.y, f.z) - altitudeAt(p.x, p.y, p.z),
            // flat-ok: the same measure as `lift`, of where the follow is aiming
            aim: indoors ? a.y - p.y : altitudeAt(a.x, a.y, a.z) - altitudeAt(p.x, p.y, p.z),
            indoors,
            snaps,
            doorShot: g.doorShot != null,
          };
        })(),
      });
    };
  }, { mutate: MUTATE, draw: DRAW, sineHz: SINE_HZ });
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
  const result: CaseResult = {
    label,
    frames: live.length,
    feet: 0,
    head: 1,
    side: 0,
    walked: 0,
    fouls: [],
    excused: frames.length - live.length,
    seconds: live.length ? live.at(-1)!.t - live[0]!.t : 0,
    zoomLow: live.length ? Math.min(...live.map((f) => f.zoom)) : 0,
    zoomHigh: live.length ? Math.max(...live.map((f) => f.zoom)) : 0,
    smoothSteps: 0,
    mostReversals: 0,
  };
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

  // No snap, and no shake — see the header. Frames where the zoom or the
  // viewport is changing are skipped: either moves the park on screen by design.
  const steady = (a: Frame, b: Frame): boolean => Math.abs(b.zoom - a.zoom) <= 1e-4 && b.dt > 0 && b.vw === a.vw && b.vh === a.vh;
  let worstSnap = { ratio: 0, detail: '' };
  for (let i = 1; i < live.length; i += 1) {
    const f = live[i]!;
    const before = live[i - 1]!;
    if (!steady(before, f)) continue;
    result.smoothSteps += 1;
    const recent = live.filter((g) => g.t <= f.t && g.t >= f.t - 1);
    const fastest = Math.max(...recent.map((g) => g.speed));
    const moved = Math.hypot(f.anchorX - before.anchorX, f.anchorY - before.anchorY);
    const allowed = SNAP_SLACK * fastest * f.dt + SNAP_FLOOR_M;
    if (moved / allowed > worstSnap.ratio) {
      worstSnap = { ratio: moved / allowed, detail: `${moved.toFixed(3)} m in a ${(f.dt * 1000).toFixed(1)} ms frame, against ${allowed.toFixed(3)} m allowed (${at(f)})` };
    }
  }
  // Shake: the fixed point's position each frame, in CSS pixels, against the
  // straight line through where it was a little before and where it is a
  // little after — interpolated in time, so a ragged frame rate is not motion.
  // A follow moving steadily, or easing, sits on that line; a corner or a start
  // is one deviation; an oscillation, whether the park is moving or still,
  // swings from one side of the line to the other.
  //
  // **"A little" is three spans at once — the next frame either side, ±25 ms
  // and ±50 ms — and the frame takes whichever shows it furthest off.** One
  // span cannot see every frequency. Against the neighbouring frames a smooth
  // wobble's deviation shrinks as (2πf·dt)², so at 120 fps an 8 Hz ±6.5 px
  // sine sat under the 1 px floor and passed (PR #793 re-review); and a chord
  // a fixed time wide is blind wherever that time is a whole period — ±33 ms
  // alone would miss the four-frame wobble at 120 fps exactly. Every span sees
  // an oscillation with the same sign, so taking the largest keeps the sides
  // honest. On a slow runner every span is the neighbouring frames.
  //
  // **Less whatever she swung by herself.** A follow that follows a stutter
  // is following, not shaking: at twelve frames a second her own walk on the
  // bridge's slope stutters (7.4, 2.4, 6.1, 0.0, 3.8 m/s on consecutive
  // frames, measured at a 20x CPU throttle) and the camera rightly goes with
  // her. Her own path is her feet against the fixed point — both projected
  // through the same lens, so any move of the camera cancels out of it — and
  // only the part of the park's swing beyond hers counts.
  let worstShake = { count: 0, detail: '' };
  const park = (f: Frame, axis: 'x' | 'y'): number => (axis === 'x' ? (f.anchorNdcX * f.vw) / 2 : (f.anchorNdcY * f.vh) / 2);
  const her = (f: Frame, axis: 'x' | 'y'): number =>
    (axis === 'x' ? ((f.feetX * 2 - 1) * f.vw) / 2 : ((1 - 2 * f.feetY) * f.vh) / 2) - park(f, axis);
  // Runs of frames with nothing moving the park by design between them.
  const run: number[] = [0];
  for (let i = 1; i < live.length; i += 1) run.push(steady(live[i - 1]!, live[i]!) ? run[i - 1]! : run[i - 1]! + 1);
  /** The frames either side of `i` at least `span` seconds away, in its run — or null. */
  const ends = (i: number, span: number): [number, number] | null => {
    let b = i - 1;
    while (b >= 0 && run[b] === run[i] && live[i]!.t - live[b]!.t < span) b -= 1;
    let a = i + 1;
    while (a < live.length && run[a] === run[i] && live[a]!.t - live[i]!.t < span) a += 1;
    if (b < 0 || a >= live.length || run[b] !== run[i] || run[a] !== run[i]) return null;
    return [b, a];
  };
  for (const axis of ['x', 'y'] as const) {
    const reversals: { t: number; i: number; off: number }[] = [];
    let lastSide = 0;
    for (let i = 1; i + 1 < live.length; i += 1) {
      const f = live[i]!;
      let best: { off: number; beyond: number } | null = null;
      for (const span of SHAKE_SPANS_S) {
        const around = ends(i, span);
        if (!around) continue;
        const before = live[around[0]]!;
        const after = live[around[1]]!;
        const along = (f.t - before.t) / Math.max(1e-9, after.t - before.t);
        const offPath = (of: (g: Frame, a: 'x' | 'y') => number): number => of(f, axis) - (of(before, axis) + (of(after, axis) - of(before, axis)) * along);
        const off = offPath(park);
        const beyond = Math.abs(off) - Math.abs(offPath(her));
        if (!best || beyond > best.beyond) best = { off, beyond };
      }
      if (!best) {
        lastSide = 0;
        continue;
      }
      if (best.beyond <= SHAKE_FLOOR_PX) continue;
      const side = Math.sign(best.off);
      if (lastSide !== 0 && side !== lastSide) {
        reversals.push({ t: f.t, i, off: best.off });
        // How many reversals end here inside the window — SHAKE_WINDOW_S, or
        // SHAKE_WINDOW_FRAMES where those span longer.
        let count = 0;
        for (let k = reversals.length - 1; k >= 0; k -= 1) {
          const r = reversals[k]!;
          if (f.t - r.t > SHAKE_WINDOW_S && i - r.i > SHAKE_WINDOW_FRAMES) break;
          count += 1;
        }
        result.mostReversals = Math.max(result.mostReversals, count);
        if (count >= SHAKE_REVERSALS && count > worstShake.count) {
          const swings = reversals.slice(-count);
          worstShake = {
            count,
            detail:
              `${count} times in ${(f.t - swings[0]!.t).toFixed(3)} s on screen-${axis}, ` +
              `${swings.map((r) => r.off.toFixed(1)).join(', ')} px off its own path (${at(f)})`,
          };
        }
      }
      lastSide = side;
    }
  }
  if (worstSnap.ratio > 1) result.fouls.push(`${label}: the camera snapped — the park moved ${worstSnap.detail}`);
  if (worstShake.count > 0) result.fouls.push(`${label}: the camera shook — the park swung across its own path on screen ${worstShake.detail}`);
  return result;
}

function report(screen: Screen, result: CaseResult, frames?: Frame[]): void {
  trail(`${screen.name}: case done: ${result.label}`);
  if (DUMP && frames) {
    mkdirSync(DUMP, { recursive: true });
    writeFileSync(`${DUMP}/${screen.name}-${result.label.replace(/[^\w.-]+/g, '_')}.json`, JSON.stringify(frames));
  }
  note(
    `check:camera-framing: ${screen.name}: ${result.label} covered ${result.frames} follow frames over ${result.seconds.toFixed(1)} s` +
      `${result.excused ? ` (${result.excused} excused: a ride, a shot or a panel)` : ''}, walked ${result.walked.toFixed(1)} m, ` +
      `zoom ${result.zoomLow.toFixed(2)}-${result.zoomHigh.toFixed(2)}; ` +
      (result.smoothSteps
        ? `snap and shake judged on ${result.smoothSteps} steps, at most ${result.mostReversals} reversal(s) in any window (shake at ${SHAKE_REVERSALS})`
        : 'snap and shake NOT judged (a look-around case, or the zoom never held still)'),
  );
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
 * What has the screen over the park right now, by name — and, if nothing
 * does, whether the park is paused anyway: a pause with nothing over it is
 * still a park in which she cannot move, and nothing on screen says so.
 */
async function openOverThePark(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const g = (window as any).game;
    const { gameStore } = await import('/src/state/store.ts' as string);
    const open = [
      g.shopping.uiOpen && 'a shop',
      g.world.facePaintStall.uiOpen && 'the face-paint stall',
      g.cuteODex.isOpen && 'the Cute-o-dex',
      g.bookReader.isOpen && 'a book',
      g.whatsNew.isOpen && "what's new",
      g.miniGames.frozen && 'a mini-game',
      g.player.riding && 'a ride',
      g.parkMap.isOpen && 'the map',
    ].filter(Boolean) as string[];
    if (open.length === 0 && gameStore.get().paused) open.push('the park paused');
    return open;
  });
}

/**
 * Puts her on `spot`, at rest, with the camera on her and home — and first
 * says what, if anything, the last case left over the park. A walk that ends
 * in a shop's doorway opens the shop, and every tap after that lands on the
 * panel instead of the ground: measured, that silently turned all eight tap
 * cases into "walked 0 m".
 */
async function standAt(page: Page, spot: { x: number; z: number }): Promise<string> {
  const left = await openOverThePark(page);
  const busy = left.join(', ');
  if (busy) {
    note(`check:camera-framing: the last case left ${busy} open at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})'s predecessor — closing it`);
    // One Escape at a time, each read in a frame of its own, until nothing is
    // left. It used to be three at once, blind: on 19 December 2026 the first
    // closed the map and the next two reached `Game.tick`'s Escape-with-nothing-
    // open, which toggles the park's pause — and whether two presses landed in
    // one frame (one toggle) or two (two) was down to timing. It came out
    // paused, so every case after it was walked in a frozen park: taps that
    // reached the navigator and walked 0.0 m, a pinch that stayed at 1.00,
    // drags that never moved the view.
    let still = left;
    for (let press = 0; press < 6 && still.length > 0; press += 1) {
      await page.keyboard.press('Escape');
      await nextFrames(page, 3);
      still = await openOverThePark(page);
    }
    if (still.length > 0) {
      throw new Error(`six Escapes, one a frame, did not close ${still.join(', ')} — every case after this would be measured over it`);
    }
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
 * park's own physics world (`Physics.groundClear`: a column of a child's height, 1.2 m round, standing on the ground). Null if there is none, which is a foul by the caller:
 * a direction never walked is a direction never measured.
 */
/** How far a runway keeps from every building's way out, metres: past its walk-in trigger, with a body's width to spare. */
const DOOR_CLEARANCE = 8;

function runway(page: Page, sx: number, sy: number, length: number): Promise<{ x: number; z: number } | null> {
  return page.evaluate(
    ({ sx, sy, length, height, doorClearance }) => {
      const g = (window as any).game;
      const f = g.camera.forward;
      const r = g.camera.right;
      const n = Math.hypot(sx, sy);
      const dx = (r.x * sx + f.x * sy) / n;
      const dz = (r.z * sx + f.z * sy) / n;
      // A door is something she meets: walk into one and she is taken indoors,
      // a change of space, not a walk. Doors are not solid (she walks through
      // them), so the solids do not keep a runway off one — the building's
      // own way out does, from its own owner.
      const doors = g.world.leavableBuildings
        .map((each: { building: { wayOut(): { x: number; z: number } | null } }) => each.building.wayOut())
        .filter((out: { x: number; z: number } | null) => out !== null) as { x: number; z: number }[];
      const clear = (x: number, z: number): boolean => {
        for (let s = 0; s <= length; s += 0.5) {
          const px = x + dx * s;
          const pz = z + dz * s;
          if (!g.world.physics.groundClear(px, pz, 1.2, height)) return false;
          if (doors.some((door) => Math.hypot(door.x - px, door.z - pz) < doorClearance)) return false;
        }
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
    { sx, sy, length, height: KID_HEIGHT, doorClearance: DOOR_CLEARANCE },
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

/**
 * Holds a gamepad's left stick fully over towards `(x, y)` — `x` to the
 * camera's right, `y` away from it, as {@link keysFor} takes them — for
 * `seconds` of game time: a pad the page's `navigator.getGamepads` reports,
 * read by the game exactly as a real one, and gone again after.
 */
async function holdStick(page: Page, x: number, y: number, seconds: number): Promise<void> {
  await page.evaluate(([sx, sy]) => {
    const w = window as any;
    w.__realGetGamepads ??= navigator.getGamepads.bind(navigator);
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    // Browsers report the stick pushed away as -1 on its Y axis.
    const pad = { index: 0, id: 'check:camera-framing stick', connected: true, mapping: 'standard', timestamp: 0, axes: [sx, -sy, 0, 0], buttons };
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  }, [x, y] as const);
  try {
    await waitGame(page, seconds);
  } finally {
    await page.evaluate(() => {
      navigator.getGamepads = (window as any).__realGetGamepads;
    });
  }
}

/**
 * Taps the **park** at `(ndcX, ndcY)` — not whatever button is drawn over it.
 *
 * The top row of the HUD is on screen all the time since #951 (the purse, the
 * Cute-o-dex, the map and the selfie button as icons, with no menu to fold
 * them away),
 * and on the upright iPhone it reaches over the "tap up" point, (0, 0.8). On
 * 19 December 2026 that tap opened the map instead of walking her, which this
 * check then read as "the tap went nowhere the game heard" — a HUD button, not
 * the camera.
 *
 * So the page is asked what a finger at that point would land on, and if it
 * is not the park's own canvas — the one `PointerControls` takes taps from —
 * the tap slides in towards the middle along the **same line**, a twentieth at
 * a time, to the first point that is. Same direction, as far out as the park
 * can be reached, and said each time it happens. Asked of the DOM rather than
 * kept as a list of rects here, so the next button added to the row is
 * stepped round without anyone remembering this check. If nothing out to a
 * quarter of the way is the park, it taps where it was asked, and the tap's
 * own accounting ("walked her nowhere") says so.
 *
 * **A finger, not a point** ({@link FINGER_PX}). The point itself was the
 * canvas — measured, `elementFromPoint` at (195, 84) on the iPhone said so —
 * and the tap opened the map all the same: a touch's click is retargeted onto
 * a button within reach of it (Chrome's touch adjustment, the browser being
 * kind to fingers), and (195, 84) is a few pixels under the row. So every
 * point of a square a finger wide round the tap must be the park.
 */
async function tapAt(page: Page, screen: Screen, ndcX: number, ndcY: number): Promise<void> {
  const reach = await page.evaluate(
    ({ ndcX, ndcY, width, height, finger }) => {
      const canvas = (window as any).game.engine.canvas as HTMLCanvasElement;
      const at = (scale: number) => ({ x: ((ndcX * scale + 1) / 2) * width, y: ((1 - ndcY * scale) / 2) * height });
      const named = (element: Element | null): string => {
        if (!element) return 'nothing';
        const label = element.closest('[aria-label]')?.getAttribute('aria-label');
        const classes = (element.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).join('.');
        return `<${element.tagName.toLowerCase()}${classes ? `.${classes}` : ''}>${label ? ` "${label}"` : ''}`;
      };
      // The first thing under a finger at (x, y) that is not the park, or null.
      const notThePark = (x: number, y: number): Element | null => {
        for (let dy = -finger; dy <= finger; dy += finger / 2) {
          for (let dx = -finger; dx <= finger; dx += finger / 2) {
            const element = document.elementFromPoint(x + dx, y + dy);
            if (element !== canvas) return element;
          }
        }
        return null;
      };
      const first = at(1);
      const over = notThePark(first.x, first.y);
      if (over === null) return { ...first, scale: 1, over: null };
      for (let step = 1; step <= 15; step += 1) {
        const scale = 1 - step * 0.05;
        const point = at(scale);
        if (notThePark(point.x, point.y) === null) return { ...point, scale, over: named(over) };
      }
      return { ...first, scale: 1, over: named(over) };
    },
    { ndcX, ndcY, width: screen.width, height: screen.height, finger: FINGER_PX },
  );
  if (reach.over) {
    note(
      `check:camera-framing: ${screen.name}: a tap at (${ndcX.toFixed(2)}, ${ndcY.toFixed(2)}) would be within a finger of ${reach.over}, not only the park — ` +
        (reach.scale < 1
          ? `tapped at ${reach.scale.toFixed(2)} of the way out along the same line instead`
          : 'nothing on that line out to a quarter of the way is the park, so it was tapped there anyway'),
    );
  }
  if (screen.touch) await page.touchscreen.tap(reach.x, reach.y);
  else await page.mouse.click(reach.x, reach.y);
}

async function boot(browser: Browser, screen: Screen, path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    deviceScaleFactor: screen.dpr,
    isMobile: screen.touch,
    hasTouch: screen.touch,
  });
  // The browser is `launchServedBrowser`'s, so this page's vite socket is
  // held: it can never see it close, or hear a reload, mid-walk (#852).
  const page = await context.newPage();
  if (THROTTLE > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  }
  page.on('pageerror', (error) => fouls.push(`${screen.name} ${path}: page error — ${String(error).split('\n')[0]}`));
  page.on('console', (message) => {
    trail(`${path} console.${message.type()}: ${message.text().slice(0, 240)}`);
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) trail(`${path} main frame now at ${frame.url()}`);
  });
  page.on('crash', () => trail(`${path} the page crashed`));
  const watch = await context.newCDPSession(page);
  watch.on('Page.frameRequestedNavigation', (e) => trail(`${path} navigation requested: ${e.reason}, ${e.disposition}, to ${e.url}`));
  watch.on('Page.frameStartedNavigating', (e) => trail(`${path} navigation started: ${e.navigationType} to ${e.url}`));
  watch.on('Network.webSocketCreated', (e) => trail(`${path} websocket ${e.requestId} opened: ${e.url}`));
  watch.on('Network.webSocketClosed', (e) => trail(`${path} websocket ${e.requestId} closed`));
  watch.on('Network.webSocketFrameError', (e) => trail(`${path} websocket ${e.requestId} error: ${e.errorMessage}`));
  await watch.send('Page.enable');
  await watch.send('Network.enable');
  await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).game?.player, undefined, { timeout: 300_000 });
  await waitGame(page, 2);
  await install(page);
  return page;
}

/**
 * Pinches all the way in — through the real `+` key, the same `nudgeZoom` a
 * pinch and the wheel drive, so any cap it has applies — and lets the zoom
 * arrive. One press a frame: the key is read as "just pressed" once per
 * frame, so forty presses inside one frame are one notch (measured: 1.16).
 * Returns the zoom reached, and the game's own closest for the frame she is
 * in, `min(CAMERA_ZOOM_MAX, closestFramingZoom())`, to hold it to.
 */
async function pinchAllTheWayIn(page: Page): Promise<{ zoom: number; cap: number; height: number }> {
  let stuck = 0;
  for (let i = 0; i < 80 && stuck < 4; i += 1) {
    const before = await page.evaluate(() => (window as any).game.camera.targetZoom as number);
    await page.keyboard.press('Equal');
    await nextFrames(page, 2);
    const after = await page.evaluate(() => (window as any).game.camera.targetZoom as number);
    stuck = after > before + 1e-6 ? 0 : stuck + 1;
  }
  await waitGame(page, 1.5);
  return zoomNow(page);
}

/** The zoom now, the game's closest for the frame she is in, and her height. */
function zoomNow(page: Page): Promise<{ zoom: number; target: number; cap: number; height: number; aspect: number }> {
  return page.evaluate((max) => {
    const g = (window as any).game;
    return {
      zoom: g.camera.zoom as number,
      target: g.camera.targetZoom as number,
      cap: Math.min(max, g.camera.closestFramingZoom() as number),
      height: g.player.topHeight as number,
      aspect: g.camera.aspect as number,
    };
  }, CAMERA_ZOOM_MAX);
}

/** Puts a hat on her (or takes it off, with `null`) through the game's store — what the Cute-o-dex's "Wear it!" does. */
async function wearHat(page: Page, uid: string | null): Promise<number> {
  await page.evaluate(async (hat) => {
    const { gameStore } = await import('/src/state/store.ts' as string);
    gameStore.setWornHat(hat);
  }, uid);
  await nextFrames(page, 3);
  return page.evaluate(() => (window as any).game.player.topHeight as number);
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
      report(screen, judge(label, frames, BAND, true), frames);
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
    report(screen, result, frames);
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

  // 3. The closest zoom she can pinch to (see `pinchAllTheWayIn`).
  if (part('zoom')) {
    const reached = await pinchAllTheWayIn(page);
    // **The zoom these cases are about was actually reached** — the game's
    // own closest, `min(CAMERA_ZOOM_MAX, closestFramingZoom())`. Without this
    // a `+` that stopped zooming would turn all four into zoom-1 walks, which
    // passed on `main` before the fix.
    if (Math.abs(reached.zoom - reached.cap) > 0.02 || reached.zoom < 1.5) {
      fouls.push(
        `${screen.name}: pinching in reached zoom ${reached.zoom.toFixed(2)}, but the closest the game allows her here is ` +
          `${reached.cap.toFixed(2)} — the closest-zoom walks would not be at the closest zoom`,
      );
    }
    note(`check:camera-framing: ${screen.name}: pinched in to zoom ${reached.zoom.toFixed(2)} (the game's closest here: ${reached.cap.toFixed(2)}, at her height ${reached.height.toFixed(2)} m)`);
  }
  const closest = await page.evaluate(() => (window as any).game.camera.zoom as number);
  for (const direction of part('zoom') ? DIRECTIONS.filter((d) => d.x === 0 || d.y === 0) : []) {
    const spot = await runway(page, direction.x, direction.y, PLAYER_MAX_SPEED * 2 + 4);
    if (!spot) {
      fouls.push(`${screen.name}: closest zoom ${direction.name}: no ${(PLAYER_MAX_SPEED * 2 + 4).toFixed(0)} m runway near the middle of park ${SEED}, so it was never walked`);
      continue;
    }
    await standAt(page, spot);
    const frames = await record(page, async () => {
      await hold(page, keysFor(direction.x, direction.y), 2);
      await waitGame(page, STOP_SECONDS);
    });
    report(screen, judge(`closest zoom ${closest.toFixed(2)} ${direction.name}`, frames, BAND, true), frames);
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
    trail(`${screen.name}: drag ${name}: looking for a runway`);
    const spot = await runway(page, 0, 1, 16);
    if (!spot) {
      fouls.push(`${screen.name}: drag ${name}: no 16 m runway near the middle of park ${SEED}, so it was never dragged`);
      continue;
    }
    await standAt(page, spot);
    await page.evaluate(() => void ((window as any).__walkThroughSelection = true));
    const frames = await record(page, async () => {
      trail(`${screen.name}: drag ${name}: dragging`);
      await drag(dx, dy);
      trail(`${screen.name}: drag ${name}: dragged`);
      await waitGame(page, 0.4);
      // Tap away from her: a tap on her is a tap on her, not a walk. Measured:
      // after the drag up her feet sat at 0.22 of the desktop frame, right
      // where a tap at 0.6 up lands, and the "then walk" walked 0.0 m.
      const feetY = await page.evaluate(() => ((window as any).__frames.at(-1)?.feetY as number | undefined) ?? 0.5);
      trail(`${screen.name}: drag ${name}: tapping at ${feetY < 0.5 ? -0.4 : 0.6} (feet at ${feetY.toFixed(2)})`);
      await tapAt(page, screen, 0, feetY < 0.5 ? -0.4 : 0.6);
      trail(`${screen.name}: drag ${name}: tapped`);
      await waitGame(page, 2.5);
    });
    await page.evaluate(() => void ((window as any).__walkThroughSelection = false));
    const furthest = Math.max(...frames.map((f) => f.look));
    if (furthest < 1) note(`check:camera-framing: ${screen.name}: the drag ${name} did not move the view (${furthest.toFixed(2)} m)`);
    lookedFurthest = Math.max(lookedFurthest, furthest);
    const result = judge(`drag ${name}, then walk`, frames, LOOK_BAND, false);
    if (result.walked < 1) {
      result.fouls.push(`drag ${name}: the tap after the drag walked her only ${result.walked.toFixed(1)} m, so walking while the view is out was not measured`);
    }
    report(screen, result, frames);
  }
  if (part('drag') && lookedFurthest < 1) {
    fouls.push(`${screen.name}: the drags never moved the view (furthest ${lookedFurthest.toFixed(2)} m), so the look-around was not measured`);
  }

  // 5. The frame changes under a zoom she pinched before it did (PR #793
  //    review): the closest zoom depends on her height, hat and all, and on
  //    the screen's shape, so a zoom that was the closest a moment ago must
  //    give way when either changes. Each change is given REFRAME_SETTLE_S to
  //    ease the zoom back, then she walks down the screen — towards the camera,
  //    the walk that puts her feet nearest the bottom.
  if (part('reframe')) await reframe(page, screen);
  await page.context().close();

  // 6. Into each building, the view opening where it will stay.
  if (part('doors')) await throughTheDoors(browser, screen);

  // 7. A humpback railway bridge, both ways: the climb and the drop.
  if (!part('bridge')) return;
  const bridge = await boot(browser, screen, '/bridge');
  const along = await bridge.evaluate(() => {
    const g = (window as any).game;
    const facing = g.player.facing as number;
    const dx = Math.sin(facing);
    const dz = Math.cos(facing);
    return { x: dx * g.camera.right.x + dz * g.camera.right.z, y: dx * g.camera.forward.x + dz * g.camera.forward.z };
  });
  // **Along the deck, on a stick — not the arrow key nearest it.** The
  // keyboard walks eight ways; a deck runs whichever way its crossing does.
  // Snapped to the nearest key, a deck 19.6 degrees off one had her pressing
  // into the parapet the whole way down and sliding along it, then walking
  // back beside the bridge and never up it (seed 5 on #946's combined layout:
  // she rose 0.14 m on the way back). The game reads a gamepad's stick as
  // camera-relative as the keys (`InputSystem.readGamepad`), so the walk holds
  // the stick along the deck and crosses it both ways on any park.
  const length = Math.hypot(along.x, along.y);
  const way = { x: along.x / length, y: along.y / length };
  for (const [name, sign] of [['bridge, along the deck', 1], ['bridge, back again', -1]] as const) {
    const frames = await record(bridge, async () => {
      await holdStick(bridge, way.x * sign, way.y * sign, 2.2);
      await waitGame(bridge, STOP_SECONDS);
    });
    // She actually climbed: a bridge walk that never left the ground measured
    // a flat walk, which the key cases already cover.
    const lowest = Math.min(...frames.map((f) => f.above));
    const highest = Math.max(...frames.map((f) => f.above));
    note(`check:camera-framing: ${screen.name}: ${name} rose from ${lowest.toFixed(2)} m to ${highest.toFixed(2)} m above the ground under her`);
    if (!(highest - lowest >= BRIDGE_CLIMB_M)) {
      fouls.push(`${screen.name}: ${name}: she rose only ${(highest - lowest).toFixed(2)} m (under ${BRIDGE_CLIMB_M} m), so the bridge's climb and drop were never walked`);
    }
    report(screen, judge(name, frames, BAND, true), frames);
  }
  await bridge.context().close();
}

/**
 * Into each of the park's four buildings, through the same iris and the same
 * `snapCamera` → `IsoCamera.snapToPlayer` a door uses, and then
 * {@link DOOR_SETTLE_S} standing in the room. The view must open where the
 * follow will rest: the focus may move at most {@link DOOR_RISE_M} up or down
 * her after the snap.
 *
 * It used not to. `snapToPlayer` aimed the lift up her body while the follow
 * sends it through `altitudeAt`/`yAtAltitude`, which indoors — far out from
 * the sphere's axis — lands 4.9 to 5.1 m above her feet; so every door into a
 * building opened at her chest and rose 3.6 to 3.8 m over a second, her feet
 * sliding from 0.57 to 0.75 down the screen (PR #793 re-review, measured on
 * the preview at all four doors).
 *
 * The library and the Reptile House are walked into for real, from the
 * doormat their own `requestEnterDoor` stands her on, in the direction she is
 * facing. The hotel's lobby and the castle's ground floor are entered by their
 * deep links' own methods, which take the same `SpaceManager` road — the
 * doormats of those two are fixed only on one seed's park, and this check
 * runs on any. Each is a fresh page: a park left mid-building is not a park
 * the next one can start from.
 *
 * The two walked doors open on a close shot of her that eases back out
 * (`Game.throughDoor`, Jim 19 Dec 2026); the deep-linked two take the plain
 * iris and no camera move. So the four cover both roads in.
 */
async function throughTheDoors(browser: Browser, screen: Screen): Promise<void> {
  const doors = [
    { name: 'library door, walked in', walk: true, enter: () => (window as any).game.world.library.requestEnterDoor() as boolean },
    { name: 'reptile house door, walked in', walk: true, enter: () => (window as any).game.world.reptileHouse.requestEnterDoor() as boolean },
    { name: 'hotel lobby', walk: false, enter: () => (window as any).game.world.hotel.requestEnterLobby() as boolean },
    { name: 'castle, ground floor', walk: false, enter: () => (window as any).game.world.building.enterCastleSpawn(0) as boolean },
  ];
  for (const door of doors) {
    const page = await boot(browser, screen, '/spawn?pos=0,0');
    try {
      const indoors = (): Promise<boolean> =>
        page.evaluate(async () => {
          const { isOutdoors } = await import('/src/world/up.ts' as string);
          const p = (window as any).game.player.position;
          return !isOutdoors(p.x, p.z);
        });
      const until = async (done: () => Promise<boolean>, seconds: number): Promise<boolean> => {
        const start = await gameTime(page);
        while (!(await done())) {
          if ((await gameTime(page)) - start > seconds) return false;
          await page.waitForTimeout(30);
        }
        return true;
      };
      let entered: boolean;
      let frames: Frame[];
      if (door.walk) {
        if (!(await page.evaluate(door.enter))) {
          fouls.push(`${screen.name}: ${door.name}: the building refused to stand her at its door, so the door was not measured`);
          continue;
        }
        await waitGame(page, DOOR_SETTLE_S);
        const way = await page.evaluate(() => {
          const g = (window as any).game;
          const dx = Math.sin(g.player.facing as number);
          const dz = Math.cos(g.player.facing as number);
          return { x: dx * g.camera.right.x + dz * g.camera.right.z, y: dx * g.camera.forward.x + dz * g.camera.forward.z };
        });
        const keys = keysFor(Math.abs(way.x) < 0.38 ? 0 : Math.sign(way.x), Math.abs(way.y) < 0.38 ? 0 : Math.sign(way.y));
        entered = false;
        frames = await record(page, async () => {
          for (const key of keys) await page.keyboard.down(key);
          try {
            entered = await until(indoors, DOOR_WALK_S);
          } finally {
            for (const key of [...keys].reverse()) await page.keyboard.up(key);
          }
          if (entered) {
            // A walked door's close shot runs on after the iris; the settle
            // is measured from when it has handed the camera back.
            await until(() => page.evaluate(() => (window as any).game.doorShot == null), DOOR_WALK_S);
            await waitGame(page, DOOR_SETTLE_S);
          }
        });
      } else {
        entered = false;
        frames = await record(page, async () => {
          if (!(await page.evaluate(door.enter))) return;
          entered = await until(indoors, DOOR_WALK_S);
          if (entered) await waitGame(page, DOOR_SETTLE_S);
        });
      }
      judgeDoor(screen, door.name, frames, entered);
    } finally {
      await page.context().close();
    }
  }
}

/**
 * One door's frames. The view must open where the follow aims, within
 * {@link DOOR_RISE_M}. Then, on a door with no close shot, it must stay put up
 * her; on a walked door, whose close shot eases out by design, it must have
 * come to rest on the follow's aim by the end.
 */
function judgeDoor(screen: Screen, label: string, frames: Frame[], entered: boolean): void {
  const before = frames[0]?.snaps ?? 0;
  const first = frames.findIndex((f) => f.indoors && f.snaps > before && !f.excused);
  if (!entered || first < 0) {
    fouls.push(
      `${screen.name}: ${label}: ${entered ? 'she came in but the camera was never snapped to her' : 'she never came inside'}, ` +
        `so the door was not measured (${frames.length} frames)`,
    );
    return;
  }
  const after = frames.slice(first).filter((f) => f.indoors && !f.excused);
  const opened = after[0]!;
  const settled = after.at(-1)!;
  const seconds = settled.t - opened.t;
  // **Against where the follow is aiming on each frame** (`desiredFocus`), in
  // the same measure as the lift. A walked door's close shot (`Game.throughDoor`,
  // Jim 19 Dec 2026) opens close on her and eases back out, and the height the
  // follow aims at changes with the zoom by design (`cameraFocusLift`) — so a
  // view travelling up her is no longer, by itself, a fault on such a door.
  // What this clause exists for is #793: a snap that opened 3.6 m away from
  // where the follow wanted it, and then travelled. That is a gap between the
  // view and the aim on the frame the door opens, and it is asked directly.
  const gap = (f: Frame): number => f.lift - f.aim;
  const closeShot = after.some((f) => f.doorShot);
  let furthest = opened;
  for (const f of after) if (Math.abs(f.lift - opened.lift) > Math.abs(furthest.lift - opened.lift)) furthest = f;
  const moved = furthest.lift - opened.lift;
  note(
    `check:camera-framing: ${screen.name}: ${label} at zoom ${opened.zoom.toFixed(2)}${closeShot ? ' (a close shot, easing out)' : ''}: ` +
      `the view opened ${opened.lift.toFixed(2)} m above her feet, ${gap(opened) >= 0 ? '+' : ''}${gap(opened).toFixed(2)} m off the follow's aim, ` +
      `and was ${settled.lift.toFixed(2)} m ${seconds.toFixed(2)} s later, ${gap(settled) >= 0 ? '+' : ''}${gap(settled).toFixed(2)} m off it ` +
      `(${after.length} frames, furthest ${moved >= 0 ? '+' : ''}${moved.toFixed(2)} m); her feet ${opened.feetY.toFixed(3)} -> ${settled.feetY.toFixed(3)} down the screen`,
  );
  say(
    `  [${screen.name}] ${label.padEnd(26)} lift ${opened.lift.toFixed(2)} -> ${settled.lift.toFixed(2)} m  ` +
      `off aim ${gap(opened).toFixed(2)} -> ${gap(settled).toFixed(2)} m  feet ${opened.feetY.toFixed(3)} -> ${settled.feetY.toFixed(3)}  (${after.length} frames)`,
  );
  const calm = after.filter((f) => !f.doorShot);
  if (calm.length === 0 || calm.at(-1)!.t - (calm[0]?.t ?? 0) < DOOR_SETTLE_S * 0.9) {
    fouls.push(`${screen.name}: ${label}: only ${seconds.toFixed(2)} s were seen after the door, ${calm.length} frames of them its own, so the settle was not measured`);
  }
  if (Math.abs(gap(opened)) > DOOR_RISE_M) {
    fouls.push(
      `${screen.name}: ${label}: the view opened ${Math.abs(gap(opened)).toFixed(2)} m ${gap(opened) < 0 ? 'below' : 'above'} where the follow aims — ` +
        `${opened.lift.toFixed(2)} m above her feet against ${opened.aim.toFixed(2)} m, at zoom ${opened.zoom.toFixed(2)}`,
    );
  }
  if (!closeShot && Math.abs(moved) > DOOR_RISE_M) {
    fouls.push(
      `${screen.name}: ${label}: the view ${moved > 0 ? 'rose' : 'fell'} ${Math.abs(moved).toFixed(2)} m up her after the door — ` +
        `it opened ${opened.lift.toFixed(2)} m above her feet and reached ${furthest.lift.toFixed(2)} m ${(furthest.t - opened.t).toFixed(2)} s later, ` +
        `her feet going from ${opened.feetY.toFixed(3)} to ${furthest.feetY.toFixed(3)} down the screen`,
    );
  }
  if (closeShot && Math.abs(gap(settled)) > DOOR_RISE_M) {
    fouls.push(
      `${screen.name}: ${label}: ${(settled.t - opened.t).toFixed(2)} s after the door, its close shot long handed back, the view was still ` +
        `${Math.abs(gap(settled)).toFixed(2)} m off where the follow aims (${settled.lift.toFixed(2)} m above her feet against ${settled.aim.toFixed(2)} m)`,
    );
  }
}

/**
 * The two changes of frame, each under a zoom pinched as close as it went
 * before the change. A change that did not lower the zoom measured nothing
 * new — said on every run — and a screen where neither did is a foul.
 */
async function reframe(page: Page, screen: Screen): Promise<void> {
  const wornHat = await page.evaluate(async () => {
    const { gameStore } = await import('/src/state/store.ts' as string);
    return gameStore.get().wornHatUid as string | null;
  });
  let bound = 0;
  const walkDown = async (label: string): Promise<void> => {
    const frames = await record(page, async () => {
      await waitGame(page, 0.4);
      await hold(page, keysFor(0, -1), 2);
      await waitGame(page, STOP_SECONDS);
    });
    report(screen, judge(label, frames, BAND, true), frames);
  };
  const settled = async (what: string, before: number): Promise<void> => {
    await waitGame(page, REFRAME_SETTLE_S);
    const after = await zoomNow(page);
    if (after.target < before - 1e-3) bound += 1;
    else note(`check:camera-framing: ${screen.name}: ${what} did not lower the zoom (${before.toFixed(2)}; the closest now ${after.cap.toFixed(2)}) — nothing new measured`);
    if (after.zoom > after.cap * 1.02) {
      fouls.push(`${screen.name}: ${REFRAME_SETTLE_S} s after ${what} the zoom was still ${after.zoom.toFixed(2)}, past the closest the frame now allows, ${after.cap.toFixed(2)}`);
    }
  };
  const spot = await runway(page, 0, -1, PLAYER_MAX_SPEED * 2 + 4);
  if (!spot) {
    fouls.push(`${screen.name}: reframe: no runway down the screen near the middle of park ${SEED}, so a change of frame was never measured`);
    return;
  }

  // A tall hat goes on. Pinched in bareheaded first — the closest zoom for
  // a bare head is nearer than for the hat.
  if (!wornHat) {
    fouls.push(`${screen.name}: reframe: she wears no hat on /spawn, so putting a hat on under a pinched zoom was never measured`);
  } else {
    const hatted = await page.evaluate(() => (window as any).game.player.topHeight as number);
    const bare = await wearHat(page, null);
    if (!(bare < hatted - 0.1)) {
      fouls.push(`${screen.name}: reframe: taking her hat off left her ${bare.toFixed(2)} m tall (from ${hatted.toFixed(2)} m) — the store this check reached is not the game's`);
    } else {
      await standAt(page, spot);
      const pinched = await pinchAllTheWayIn(page);
      const height = await wearHat(page, wornHat);
      await settled(`the hat went on (${bare.toFixed(2)} m to ${height.toFixed(2)} m)`, pinched.target);
      const now = await zoomNow(page);
      await walkDown(`hat on at ${pinched.zoom.toFixed(2)}, now ${now.zoom.toFixed(2)}`);
    }
  }

  // The screen turns from upright to on its side: the phone, and a desktop
  // window dragged from tall to wide. Pinched in first, upright — an upright
  // frame has room for a nearer zoom than a wide one (past an aspect of about
  // 1.6 the wide frame's closest no longer changes: measured, 1280x557 allows
  // 4.12 exactly as 1280x800 does, so a desktop made wider binds nothing).
  const upright = screen.touch ? { width: screen.width, height: screen.height } : { width: screen.height, height: screen.width };
  const turned = { width: upright.height, height: upright.width };
  await page.setViewportSize(upright);
  await waitGame(page, 0.5);
  await standAt(page, spot);
  const pinched = await pinchAllTheWayIn(page);
  await page.setViewportSize(turned);
  await settled(`the screen turned from ${upright.width}x${upright.height} to ${turned.width}x${turned.height}`, pinched.target);
  const now = await zoomNow(page);
  if (Math.abs(now.aspect - turned.width / turned.height) > 0.01) {
    fouls.push(`${screen.name}: reframe: the screen turned to ${turned.width}x${turned.height} but the camera's aspect is ${now.aspect.toFixed(3)} — the resize never reached it`);
  }
  await standAt(page, spot);
  await walkDown(`turned ${turned.width}x${turned.height} at ${pinched.zoom.toFixed(2)}, now ${now.zoom.toFixed(2)}`);
  await page.setViewportSize({ width: screen.width, height: screen.height });
  await waitGame(page, 0.5);
  if (bound === 0) fouls.push(`${screen.name}: reframe: neither the hat nor the turn lowered the zoom, so the cap's re-asking was never measured`);
}

/**
 * **The band's solve under a turned shot** — node, the real `IsoCamera`, no
 * browser (PR #793 review, item 4). The arrival's walking-in beat runs the band
 * while its yaw swings home from up to 145 degrees off the rig's, and the
 * first solve moved the view along the rig's own `forward` and `right` one
 * screen axis each: measured, it converged with metre-a-frame jumps at 60
 * degrees, threw the focus to 1e89 m at 85, and from 90 gave up and let her
 * feet reach 1.03. Here: every 15 degrees from 0 to 180, a 2.9 m step puts her
 * outside the band at zoom 3, and the next two seconds must bring her inside
 * it without the focus leaving the park.
 */
function bandUnderATurnedShot(): void {
  const home = new Vector3(0, 0, 0);
  const still = new Vector3();
  let worst = { feet: 0, head: 1, jump: 0, offset: 0 };
  const frameAt = (camera: IsoCamera): Parameters<IsoCamera['update']>[0] =>
    ({ dt: 1 / 120, elapsed: 0, frame: 0, playerPosition: home, cameraForward: camera.forward, input: { justPressed: () => false } }) as unknown as Parameters<IsoCamera['update']>[0];
  for (let offset = 0; offset <= 180; offset += 15) {
    const camera = new IsoCamera();
    // `frameUp` is private (the up the frame is drawn with), and `breath` is the
    // test hook the page holds still too.
    const lens = camera as unknown as { frameUp: Vector3; breath: unknown };
    lens.breath = (_seconds: number, out: { yawDegrees: number; pitchDegrees: number; reach: number }) => Object.assign(out, { yawDegrees: 0, pitchDegrees: 0, reach: 0 });
    camera.resize(1280, 800);
    camera.snapZoomTarget(3);
    camera.snapToPlayer(home);
    const frame = frameAt(camera);
    for (let i = 0; i < 240; i += 1) camera.update(frame, home, still, undefined, KID_HEIGHT);
    camera.snapShotOverride(CAMERA_YAW_DEGREES + offset, CAMERA_PITCH_DEGREES, CAMERA_DISTANCE);
    for (let i = 0; i < 60; i += 1) camera.update(frame, home, still, undefined, KID_HEIGHT);
    const down = camera.screenUpAxis;
    const her = new Vector3(-down.x, 0, -down.z).normalize().multiplyScalar(2.9);
    let previous = camera.focusPoint.clone();
    let feet = 0;
    let head = 1;
    for (let i = 0; i < 240; i += 1) {
      camera.update(frame, her, still, undefined, KID_HEIGHT);
      const focus = camera.focusPoint;
      const jump = focus.distanceTo(previous);
      previous = focus.clone();
      if (!(focus.length() < 1e4)) {
        fouls.push(`turned shot +${offset} degrees: the band's solve diverged — the focus reached ${focus.length().toExponential(2)} m from her`);
        break;
      }
      if (i > 0 && jump > worst.jump) worst = { ...worst, jump, offset };
      feet = Math.max(feet, (1 - her.clone().project(camera.camera).y) / 2);
      head = Math.min(head, (1 - her.clone().addScaledVector(lens.frameUp, KID_HEIGHT).project(camera.camera).y) / 2);
    }
    if (feet > BAND.feet || head < BAND.head) {
      fouls.push(`turned shot +${offset} degrees: she was held at feet ${feet.toFixed(3)}, head ${head.toFixed(3)} — outside ${BAND.feet} / ${BAND.head}`);
    }
    if (feet > worst.feet) worst = { ...worst, feet };
    if (head < worst.head) worst = { ...worst, head };
  }
  note(
    `check:camera-framing: turned shot, 0-180 degrees off the rig's yaw every 15: worst feet ${worst.feet.toFixed(3)}, head ${worst.head.toFixed(3)}, ` +
      `largest focus move after the first frame ${worst.jump.toFixed(3)} m (at +${worst.offset})`,
  );
}

checkGameBands();
if (part('turned-shot')) bandUnderATurnedShot();
if (!DRAW) note('check:camera-framing: frames are simulated, not drawn (CHECK_CAMERA_FRAMING_DRAW=1 to draw them) — every number is the camera\'s own projection, no pixel is read');
if (THROTTLE > 1) note(`check:camera-framing: CPU throttled ${THROTTLE}x`);
for (const name of ALL_PARTS) {
  if (!part(name)) note(`check:camera-framing: CHECK_CAMERA_FRAMING_PARTS leaves out "${name}" — it was NOT measured this run`);
}
say(`park seed ${SEED} (CHECK_CAMERA_FRAMING_SEED=n for another)${MUTATE ? `; MUTATED: ${MUTATE}${MUTATE === 'sine' ? ` at ${SINE_HZ} Hz` : ''}` : ''}`);
say(`band: feet <= ${BAND.feet}, head >= ${BAND.head}, side <= ${BAND.side}; looking around: feet <= ${LOOK_BAND.feet}, head >= ${LOOK_BAND.head}, side <= ${LOOK_BAND.side}`);
for (const screen of SCREENS) {
  if (ONLY && ONLY !== screen.name) {
    note(
      `check:camera-framing: CHECK_CAMERA_FRAMING_ONLY=${ONLY} — the ${screen.name} screen was NOT walked this run ` +
        `(in CI it has its own shard: check:served-camera-framing${screen.name === 'desktop' ? '' : `-${screen.name}`})`,
    );
    continue;
  }
  const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true });
  const started = Date.now();
  try {
    await walkTheScreen(browser, screen);
    say(`  (${screen.name} took ${((Date.now() - started) / 1000).toFixed(0)} s of wall clock)`);
  } catch (error) {
    fouls.push(`${screen.name}: threw — ${String(error).slice(0, 400)}`);
    note(`check:camera-framing: ${screen.name} threw; what the page did last, oldest first:\n${pageTrail.map((l) => `    ${l}`).join('\n')}`);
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
