/**
 * **The loading bar on the splash: from the first line of the page to the first
 * frame she can play** (Jim, 31 Dec 2026: *"whatever this is doing should be
 * included in the loading bar"*).
 *
 * All the work between the two is one of these steps, each with a share of the
 * bar as long as it takes. Within a step the bar moves by itself, and slower if
 * the step takes longer than it should: it nears the step's end and never gets
 * there, so it is full only when the park is on screen.
 *
 * It is moved by an animation of `transform`, which browsers draw away from the
 * page's own thread: it goes on moving while that is held by work that cannot be
 * stopped half way. The step must have been drawn starting for that, hence the
 * promise of {@link loadingStep}.
 *
 * Until the first step, the page's own styles move it (`boot-bar-first`).
 */

/** The steps in their order, and the milliseconds each takes: a returning visit on an M4 Pro, 31 Dec 2026. */
const STEPS = {
  /** The page, its worker, and whether there is a newer build. */
  page: 350,
  /** The game's code and the files the park is built with. */
  game: 200,
  /** The park, a part at a time (`Game.parkInSlices`), and her in it. */
  park: 2600,
  /** Shaders, textures and pictures, and the first frames (`Game.holdFirstFrames`). */
  frames: 1300,
} as const;

export type LoadingStep = keyof typeof STEPS;

const NAMES = Object.keys(STEPS) as LoadingStep[];
const TOTAL = NAMES.reduce((sum, name) => sum + STEPS[name], 0);

/** Where in the bar a step ends, 0 to 1. */
const endOf = (step: LoadingStep): number => NAMES.slice(0, NAMES.indexOf(step) + 1).reduce((sum, name) => sum + STEPS[name], 0) / TOTAL;

/** How much of what is left of its step the bar has covered once the step has taken as long as it should. */
const DUE = 0.85;
/** The bar goes on moving for this many times as long. */
const PATIENCE = 16;
/** Milliseconds for which the bar goes on as it was going, when it is told something new. */
const HANDS_OVER_MS = 250;
/** Milliseconds between two looks at what a step has counted. */
const COUNT_EVERY = 200;

let step: LoadingStep | null = null;
let began = 0;
let countedAt = 0;
let animation: Animation | null = null;
/** How full the bar is at a moment, 0 to 1, by what moves it now: null while the page's own styles do. */
let course: ((now: number) => number) | null = null;
/** What the steps so far took, and should have: how much slower this device is. */
let took = 0;
let expected = 0;

const splash = (): HTMLElement | null => document.getElementById('boot-splash');
const bar = (): HTMLElement | null => document.querySelector('#boot-splash .boot-bar-fill');

/**
 * How full the bar is now, 0 to 1. Worked out, not read off the page: while work holds the page, what it says of an
 * animation is from the last frame it drew, and a bar started again from there steps back.
 */
function filled(fill: HTMLElement): number {
  if (course) return course(performance.now());
  // The page's own style moves it until now: brought up to this moment first, which is later than the last frame's.
  const late = performance.now() - Number(document.timeline.currentTime ?? performance.now());
  for (const first of fill.getAnimations()) first.currentTime = Number(first.currentTime ?? 0) + Math.max(0, late);
  const width = fill.getBoundingClientRect().width;
  const track = fill.parentElement?.getBoundingClientRect();
  return width > 0 && track ? Math.max(0, Math.min(1, (fill.getBoundingClientRect().right - track.left) / width)) : 0;
}

/**
 * Where the bar lies with no animation on it. **Kept where the bar is**: a browser may draw a frame between one animation
 * and the next, and the style it was born with is an empty bar (Jim, 1 Jan 2027: *"the progress bar twitches back to
 * zero many times"*).
 */
function rest(fill: HTMLElement, full: number): void {
  fill.style.animation = 'none';
  fill.style.transform = placed(full);
}

const placed = (full: number): string => `translateX(${(100 * (full - 1)).toFixed(2)}%)`;

/** Moves the bar from `from` to `to`, most of the way in `due` milliseconds, and then slower and slower. */
function drift(from: number, to: number, due: number): void {
  const fill = bar();
  if (!fill) return;
  const pace = Math.max(due, 50);
  const at = (times: number): number => from + (to - from) * (times <= 1 ? DUE * times : 1 - (1 - DUE) / times);
  const start = performance.now();
  const was = course;
  const wasAt = (ms: number): number => Math.min(to, Math.max(from, was?.(start + ms) ?? from));
  // It goes on as it was for a moment: a page that is busy draws this late, and the one before is drawn until then.
  const places = [{ ms: 0, full: from }, { ms: HANDS_OVER_MS, full: Math.max(wasAt(HANDS_OVER_MS), at(HANDS_OVER_MS / pace)) }];
  for (const times of [1, 1.5, 2, 3, 5, 8, PATIENCE]) {
    const last = places.at(-1)!;
    if (times * pace > last.ms) places.push({ ms: times * pace, full: Math.max(last.full, at(times)) });
  }
  const long = places.at(-1)!.ms;
  const before = animation;
  rest(fill, from);
  animation = fill.animate(
    places.map(({ ms, full }) => ({ offset: ms / long, transform: placed(full) })),
    { duration: long, fill: 'forwards' },
  );
  // By the clock, not from when it is first drawn.
  animation.startTime = start;
  before?.cancel();
  course = (now) => {
    const ms = Math.min(long, Math.max(0, now - start));
    const next = Math.max(1, places.findIndex((place) => place.ms >= ms));
    const [a, b] = [places[next - 1]!, places[next]!];
    return a.full + ((b.full - a.full) * (ms - a.ms)) / (b.ms - a.ms);
  };
}

/**
 * The next step begins. **Wait for this before work that holds the page**: it
 * resolves once the bar has been drawn moving. It also puts the splash up, at
 * once, if something else was on screen (the slot picker, the bus). `done`: how
 * much of the step was done behind that, 0 to 1.
 */
export function loadingStep(next: LoadingStep, done = 0): Promise<void> {
  const now = performance.now();
  const cover = splash();
  const fill = bar();
  const wasDown = cover?.classList.contains('hidden') ?? false;
  // While the splash was down she was choosing, not waiting.
  if (step && !wasDown) {
    took += now - began;
    expected += STEPS[step];
  }
  const from = !fill ? 0 : wasDown ? endOf(next) - ((1 - done) * STEPS[next]) / TOTAL : filled(fill);
  cover?.classList.remove('hidden');
  step = next;
  began = countedAt = now;
  // No faster than measured: a step that was quick says little about the next.
  drift(from, endOf(next), (1 - done) * STEPS[next] * Math.max(1, expected > 0 ? took / expected : 1));
  return drawn();
}

/** `part` of the step's work is done, 0 to 1, for a step that can count it: the rest will take as long as that says. */
export function loadingReached(part: number): void {
  const now = performance.now();
  const fill = bar();
  if (!step || !fill || part < 0.05 || part >= 1 || now - countedAt < COUNT_EVERY) return;
  countedAt = now;
  drift(filled(fill), endOf(step), ((now - began) * (1 - part)) / part);
}

/** The park is on screen: the bar is full, and the splash fades off it. */
export function loadingDone(): void {
  const fill = bar();
  if (fill && step) {
    const before = animation;
    const from = filled(fill);
    rest(fill, 1);
    animation = fill.animate([{ transform: placed(from) }, { transform: placed(1) }], { duration: 200, fill: 'forwards', easing: 'ease-out' });
    before?.cancel();
    course = () => 1;
  }
  step = null;
  splash()?.classList.add('hidden');
}

/** Resolves once what is on the page now has been drawn, or soon in a page nobody sees, which draws nothing. */
function drawn(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 100);
    // Not in the frame itself, which is before it is drawn.
    requestAnimationFrame(() => void nextTask().then(resolve));
  });
}

/** Resolves in the next frame, which draws what is on the page now. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Lets the page do what else is waiting, and goes on at once. */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
