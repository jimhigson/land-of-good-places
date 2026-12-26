import { parkUnavailableIn } from '../world/prebuilt/parkUnavailable';
import { showParkUnavailable } from './ParkUnavailableScreen';
import { report } from '../core/blackBox';
import { copyReportButton } from './ProblemScreen';
import { iconSvg } from '../core/icons';
import { screens } from '../core/input/Screens';
import { startScreenLoop } from '../core/input/screenLoop';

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
 * a fresh load is then the whole cure. It only ever reloads on a press or a
 * reconnect, so a real bug cannot set it looping.
 */
export function showBootFailure(error: unknown): void {
  console.error(error);
  const splash = document.getElementById('boot-splash');
  screens.add({ name: 'bootFailure', root: splash ?? document.body, isOpen: () => true });
  startScreenLoop();
  // A park with no usable park file (`docs/design/PREBUILT-PARKS.md`): an
  // error with its own screen, naming the seed and why, and a retry.
  const unavailable = parkUnavailableIn(error);
  if (unavailable) {
    showParkUnavailable(unavailable, splash);
    return;
  }
  if (splash) {
    splash.classList.remove('hidden');
    splash.innerHTML =
      '<div class="boot-card" role="alert"><h1>Oh no!</h1>' +
      '<p class="boot-sub">The park could not open.</p>' +
      '<button type="button" class="shop-buy park-unavailable-go boot-again">' +
      `<span class="emoji">${iconSvg('retry')}</span><span>Try again</span></button>` +
      '<p class="boot-hint">It tries again by itself when the internet is back.</p></div>';
    splash.querySelector('.boot-again')?.addEventListener('click', () => location.reload());
    splash.firstElementChild?.append(copyReportButton(() => report('the park could not open', error)));
  }
  window.addEventListener('online', () => location.reload(), { once: true });
}

