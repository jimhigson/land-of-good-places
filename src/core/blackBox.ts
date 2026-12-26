/**
 * **What the game was doing, kept where a dead page cannot take it.**
 *
 * Jim, 25 Dec 2026, on his iPhone: *"random crashes … they go to the character
 * selection screen for no reason, particularly when finding a new item"*. When
 * iOS kills a page (nearly always for memory) it loads it again from the top,
 * no error is thrown, and nothing says it happened. So while a park is up and
 * on screen this keeps a small note in `sessionStorage`, which outlives the
 * page in its own tab, and takes it away on every ordinary way out. A page
 * that starts and finds the note ({@link takeCrash}) is one whose last life
 * ended without leaving: `ui/ProblemScreen.ts` says so.
 *
 * Going to the background counts as leaving: iOS throws away hidden pages as a
 * matter of course, and that is not a crash.
 *
 * The same record is the technical report the screen copies ({@link report}).
 * Nothing of hers goes in it: no name, no save.
 */

const KEY = 'lgp:running';
const BEAT_MS = 2000;
const MAX_NOTES = 24;
const MAX_ERRORS = 6;

interface Life {
  readonly version: string;
  /** Path and query: which link was open. */
  readonly page: string;
  readonly started: number;
  /** The last sign of life. */
  beat: number;
  /** `[ms since started, what]`, oldest first. */
  notes: [number, string][];
  errors: [number, string][];
  /** Whatever {@link setProbe} was last told. */
  probe: unknown;
}

const life: Life = {
  version: __APP_VERSION__,
  page: location.pathname + location.search,
  started: Date.now(),
  beat: Date.now(),
  notes: [],
  errors: [],
  probe: null,
};

let running = false;
let probe: (() => unknown) | null = null;

const put = <T>(list: T[], entry: T, max: number): void => {
  list.push(entry);
  if (list.length > max) list.shift();
};

function write(): void {
  if (!running || document.visibilityState === 'hidden') return;
  life.beat = Date.now();
  try {
    life.probe = probe?.() ?? null;
  } catch (error) {
    life.probe = String(error);
  }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(life));
  } catch {
    // No storage here: a crash goes unexplained, as before.
  }
}

function clear(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* as above */
  }
}

/** Something worth knowing afterwards happened: kept at once, not at the next beat. */
export function note(what: string): void {
  put(life.notes, [Date.now() - life.started, what], MAX_NOTES);
  write();
}

function noteError(error: unknown): void {
  const text = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
  put(life.errors, [Date.now() - life.started, text.slice(0, 1200)], MAX_ERRORS);
  write();
}

/** Live numbers to keep with every beat: what is drawn, how much of it. */
export function setProbe(read: () => unknown): void {
  probe = read;
}

/** A park is on its way up: from here a page that vanishes has crashed. */
export function startRecording(): void {
  if (running) return;
  running = true;
  window.addEventListener('error', (event) => noteError(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => noteError(event.reason));
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', write);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') clear();
    else note('back on screen');
  });
  window.setInterval(write, BEAT_MS);
  note('loading the park');
}

/** The trouble has been told: an ordinary reload from here is not another crash. */
export function stopRecording(): void {
  running = false;
  clear();
}

/** The last page's record, if it ended without leaving. Once: it is taken away as it is read. */
export function takeCrash(): Life | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return null;
    clear();
    const found = JSON.parse(raw) as Life;
    return Array.isArray(found.notes) ? found : null;
  } catch {
    return null;
  }
}

/** The technical report, as text to paste. `of` is a page that died; this one otherwise. */
export function report(why: string, error?: unknown, of: Life = life): string {
  const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;
  const lines = [
    'Land of Good Places: problem report',
    `what: ${why}`,
    `build: ${of.version}${of.version === __APP_VERSION__ ? '' : ` (now ${__APP_VERSION__})`}`,
    `page: ${of.page}`,
    `started: ${new Date(of.started).toISOString()}, last sign of life after ${seconds(of.beat - of.started)}, ` +
      `reported ${seconds(Date.now() - of.beat)} later`,
    `device: ${navigator.userAgent}`,
    `screen: ${innerWidth}x${innerHeight} @${devicePixelRatio}, home screen app: ${matchMedia('(display-mode: standalone)').matches}`,
    `state: ${JSON.stringify(of.probe)}`,
    'did:',
    ...of.notes.map(([at, what]) => `  ${seconds(at)} ${what}`),
    'errors:',
    ...(of.errors.length ? of.errors.map(([at, what]) => `  ${seconds(at)} ${what}`) : ['  none']),
  ];
  if (error !== undefined) lines.push(`cause: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  return lines.join('\n');
}
