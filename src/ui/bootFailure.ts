import { parkUnavailableIn } from '../world/prebuilt/parkUnavailable';
import { PARK_SEED_POOL } from '../world/parkSeedPool';
import { showParkUnavailable } from './ParkUnavailableScreen';
import { report } from '../core/blackBox';
import { sayStartIsHere } from '../startIsHere';
import { copyReportButton } from './ProblemScreen';
import { iconSvg } from '../core/icons';
import { screens } from '../core/input/Screens';
import { startScreenLoop } from '../core/input/screenLoop';

declare global {
  interface Window {
    /** `index.html`: opens the page again after a wait; false when a card should stand there meanwhile, or it cannot. */
    lgpOpenAgain?: () => boolean;
    /** `index.html`: puts up the card, with its button, and opens the page again when the internet is back. */
    lgpShowCard?: () => void;
    /** `index.html`: every file the park needs has come, so the next failure starts its count afresh. */
    lgpAllHere?: () => void;
  }
}

/** What each browser says when a script, a style sheet, a model or the physics engine did not come, or came as something else. */
const NEVER_CAME =
  /dynamically imported module|importing a module script failed|not a valid javascript mime type|unable to preload css|^model \S+(:| is not here yet)|^lazy chunk map: |failed to fetch|load failed|networkerror/i;

/** Whether the park did not open because one of its files never came, as against a fault in the game. */
export function neverCame(error: unknown): boolean {
  const park = parkUnavailableIn(error);
  if (park) return PARK_SEED_POOL.includes(park.seed);
  for (let e: unknown = error, depth = 0; e instanceof Error && depth < 8; e = e.cause, depth += 1) {
    if (e.name === 'CompileError' || NEVER_CAME.test(e.message)) return true;
  }
  return false;
}

/**
 * The apology card, for when the park cannot be opened at all.
 *
 * Its own function because there are now **two** ways to get here and they are
 * not both a `throw` past `boot()`. Generation that fails during the cat-bus
 * ride is caught inside `ParkGeneration` — a rejected promise, several frames
 * deep in a `requestAnimationFrame` loop, a long way from any `try` — and
 * before this existed that case simply hung: the bus would idle at the kerb
 * forever, waiting for a park that was never going to arrive. A loading screen
 * that lies is worse than one that waits, and one that waits for ever is worse
 * than either.
 *
 * **It is never a dead end.** Jim, 19 Dec 2026, underground on a dropped
 * connection: *"in case of failure to dynamically load a ride or view etc, it
 * should just exit that space, not crash"*. Every room, ride and book already
 * has its way out when its chunk will not load; the park itself has none to
 * exit to. Measured on a production build: one aborted model chunk at boot
 * (`main.ts`'s `loadGame` awaits five) put up this card with nothing to press
 * and no way back but knowing to reload. So it carries a **Try again**, and
 * takes it by itself the moment the browser says the connection is back: a
 * chunk that would not load is a lost connection far more often than not, and
 * a fresh load is then the whole cure. For a fault in the game it only ever
 * reloads on a press or a reconnect, so a real bug cannot set it looping.
 *
 * **A file that never came is tried again first, with no press**
 * ({@link neverCame}): the page's own `lgpOpenAgain` (`index.html`) opens it
 * again after a short wait, and she stays at the splash meanwhile. After a few
 * of those there is a card, and the page goes on trying behind it.
 */
export function showBootFailure(error: unknown): void {
  console.error(error);
  // Nothing more is coming on this page: the worker may store the game now, for the next.
  sayStartIsHere();
  const splash = document.getElementById('boot-splash');
  if (neverCame(error) && window.lgpOpenAgain?.()) {
    splash?.classList.remove('hidden');
    return;
  }
  screens.add({ name: 'bootFailure', root: splash ?? document.body, isOpen: () => true });
  startScreenLoop();
  // A park with no usable park file (`docs/design/PREBUILT-PARKS.md`): an
  // error with its own screen, naming the seed and why, and a retry.
  const unavailable = parkUnavailableIn(error);
  if (unavailable) {
    showParkUnavailable(unavailable, splash);
    return;
  }
  window.lgpShowCard?.();
  splash?.querySelector('.boot-again')?.insertAdjacentHTML('afterbegin', `<span class="emoji">${iconSvg('retry')}</span>`);
  splash?.firstElementChild?.append(copyReportButton(() => report('the park could not open', error)));
}
