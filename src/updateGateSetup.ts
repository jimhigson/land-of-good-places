import { registerSW } from 'virtual:pwa-register';
import { UpdateGate } from './ui/UpdateGate';
import {
  ASK_SERVER_FOR_A_LINK_WITHIN_MS,
  ASK_SERVER_WITHIN_MS,
  FETCH_NEW_BUILD_AT_MOST_MS,
  FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS,
  FETCH_NEW_BUILD_WITHIN_MS,
  canAdoptWithoutAsking,
  noteAdopting,
  watchForFirstTouch,
} from './update-adoption';
import { startIsHere } from './startIsHere';
import { isUpdateProgress } from './updateProgress';
import { startVersionCheck } from './version-check';
import { writeBeforeUpdateReload } from './updateReload';

/** How the page was opened, as far as updates care. */
export interface UpdateGateOptions {
  /**
   * The page was opened on a link this build does not answer
   * (`deepLinkPaths.ts`): a newer build is waited for far longer
   * (`FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS`), because this one has nothing to
   * give her for it.
   */
  readonly linkUnanswered?: boolean;
}

/** A first visit whose start never says it is all here (a park that would not open) is stored after this long all the same. */
const FIRST_STORED_AFTER_AT_MOST_MS = 120_000;

/** What `bootstrap.ts` waits on before it starts a park. */
export interface UpdateGateSetup {
  /**
   * Resolves once this build may go on booting: the server says it is current,
   * or did not answer within `ASK_SERVER_WITHIN_MS`, or a newer build stopped
   * arriving for `FETCH_NEW_BUILD_WITHIN_MS`. **Never resolves while a newer
   * build is being taken** — that ends in a reload into it.
   */
  readonly readyToBoot: Promise<void>;
}

/**
 * **The one owner of "a newer build has finished downloading"**: calls
 * `arrived` when a worker newer than the registration's active one reaches
 * `installed` — the browser's "waiting", where `prompt` mode leaves it until
 * `SKIP_WAITING`.
 *
 * It follows every worker the registration can show it: one already waiting
 * when the page registers, one still **installing** when the page registers,
 * and every later `updatefound`. The middle one is why this exists. The
 * plugin's `onNeedRefresh` comes from workbox-window's `waiting` event, and
 * workbox-window (7.4.1) looks at a registration once, as `register()`
 * resolves: a worker already waiting is reported, a later `updatefound` is
 * followed, but **a worker that is mid-install at that moment is never
 * followed at all**. Its `updatefound` fired for the page before — the one that
 * started the download — and the page that reloaded into the middle of it is
 * told nothing when it finishes. So the gate sat at "Getting it…" for the whole
 * `FETCH_NEW_BUILD_WITHIN_MS`, gave up, and booted the old park on top of a
 * build that had been waiting since the download finished: CI's WebKit, 13 Dec
 * 2026 (`check:update-adoption` phase 4, run 49142810539, and only that run).
 * What kept it rare: a `register()` made mid-download normally queues behind
 * the install and resolves after it, with the worker already waiting — it did
 * in every one of 288 instrumented local runs. The CI run's last reading
 * (installed and waiting, gate stood down) is what one that resolved early
 * leaves behind, and forcing that order in the check fails it the same way, in
 * WebKit and Chromium alike.
 *
 * "Newer than the active one" because the very first worker a device ever
 * installs also passes through `installed`, on its way straight to
 * `activating` with nothing active yet: that is the game being installed, not a
 * new build arriving. Not `navigator.serviceWorker.controller`: a page from a
 * first visit is never controlled (`clientsClaim: false`), and a deploy that
 * lands while that first session is still open must still reach the gate.
 */
function watchForArrival(registration: ServiceWorkerRegistration, arrived: () => void): void {
  const follow = (worker: ServiceWorker | null): void => {
    if (!worker) return;
    const check = (): void => {
      if (worker.state === 'installed' && registration.active) arrived();
    };
    worker.addEventListener('statechange', check);
    check();
  };
  follow(registration.waiting);
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration.installing));
}

/** `true` if `promise` settles within `ms`; `false` if it rejects or the time runs out first. */
function within(promise: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(false), ms);
    promise.then(
      () => {
        window.clearTimeout(timer);
        resolve(true);
      },
      () => {
        window.clearTimeout(timer);
        resolve(false);
      },
    );
  });
}

/**
 * Registers the service worker ourselves (rather than the PWA plugin's own
 * injected script — see `vite.config.ts`'s `injectRegister: false`) to get at
 * the registration, which {@link watchForArrival} follows to say when a new
 * deploy has finished downloading in the background and is sat waiting.
 *
 * `startVersionCheck` (`version-check.ts`), in production only, is the other
 * trigger: a small `version.txt` request at boot, every two minutes, and
 * whenever the tab comes back to the front, which says a newer build *exists*
 * long before the registration can say it has *arrived*. Both triggers make the
 * same one decision ({@link decide}) and go through the same one door, the
 * gate's button ({@link takeIt}).
 *
 * ## Why the boot waits for the answer — 15 Nov 2026
 *
 * Jim, on his iPhone, a deploy just landed: *"refreshed the page a few times and
 * eventually we have it"*. Measured, in Chromium and WebKit: a reload after a
 * deploy is answered by the old worker, so the old build boots — fully
 * playable — while the new one downloads behind it, which on a phone is
 * seconds. The arrival was reported only when that download was done, and adopted
 * only if nobody has touched the page in the meantime. So the first tap (she
 * starts playing) turned the adoption into a question, and a reload during the
 * download just booted the old build again. Several reloads, then, until one
 * happened to land after a download had finished.
 *
 * Now the first answer is waited for before the park starts, briefly and in
 * parallel with the park file. If it says another build is current and nobody
 * is playing — nobody can be, the park has not started — the gate goes up at
 * once, "Getting it…", and the boot waits for the download and the swap. She
 * can no more start on the old build than she can get behind the gate. Both
 * waits are bounded, because a phone on one bar of signal must still get a
 * park: past them, she plays the build she has, and the gate says so.
 *
 * Kept out of `Game` and `main.ts` entirely, and called by `bootstrap.ts`
 * before the park is even loaded: a new version of the *code*, not of the park, so it must
 * keep working even on the day `Game`'s constructor throws and the splash
 * turns into an apology — that is exactly the day the family most needs to be
 * able to refresh their way to a fix. `UpdateGate` touches nothing but the
 * DOM for the same reason.
 */
export function setupUpdateGate(options: UpdateGateOptions = {}): UpdateGateSetup {
  const gate = new UpdateGate(document.body);
  const askWithin = options.linkUnanswered ? ASK_SERVER_FOR_A_LINK_WITHIN_MS : ASK_SERVER_WITHIN_MS;
  const stillFor = options.linkUnanswered ? FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS : FETCH_NEW_BUILD_WITHIN_MS;
  const atMost = options.linkUnanswered ? FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS : FETCH_NEW_BUILD_AT_MOST_MS;

  /** A newer build has finished downloading and is waiting to take over: {@link watchForArrival} has said so. */
  let downloaded = false;
  let markDownloaded = (): void => {};
  const whenDownloaded = new Promise<void>((resolve) => {
    markDownloaded = resolve;
  });

  /** When a file of the new build last arrived. */
  let movedAt = 0;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', ({ data }) => {
      if (!isUpdateProgress(data)) return;
      if (data.arrived > 0) movedAt = performance.now();
      gate.progress(data.arrived, data.of);
    });
    // A page's messages are otherwise kept back until it has finished loading.
    navigator.serviceWorker.startMessages();
  }

  /** `true` once the new build is here; `false` once nothing of it has come for `stillFor`, or after `atMost`. */
  const downloadedInTime = async (): Promise<boolean> => {
    const from = performance.now();
    for (;;) {
      const left = Math.min(from + atMost, Math.max(from, movedAt) + stillFor) - performance.now();
      if (left <= 0) return false;
      if (await within(whenDownloaded, left)) return true;
    }
  };

  /** The swap under way, if one is: `true` once it has been asked for, `false` if it gave up waiting. */
  let adopting: Promise<boolean> | null = null;

  /**
   * The one decision, whichever trigger asks for it.
   *
   * The whole of issue #341 is the first branch. A reload cannot promote a
   * waiting service worker, so on a page nobody has touched yet we take the
   * new build without asking — now even before it has finished downloading,
   * which is the 15 Nov half. Once she is playing, the gate waits for its
   * button as it always has, because a swap means a reload and a reload
   * mid-ride loses the ride — and it asks only once there is something to swap
   * to, so she is never held at a card for a download.
   */
  const decide = (): void => {
    if (gate.isUp || adopting) return;
    if (canAdoptWithoutAsking()) gate.showAndGo(takeIt);
    else if (downloaded) gate.show(takeIt);
  };

  /** The new build has arrived: say so to the swap waiting for it, and decide. */
  const arrived = (): void => {
    downloaded = true;
    markDownloaded();
    decide();
  };

  /**
   * The new worker has taken control of this page: reload into the build it
   * serves. Once — the plugin's own "controlling" listener ends up here too
   * (`onNeedReload`), and only the first of the two may navigate.
   */
  let reloading = false;
  const reloadIntoNewBuild = (): void => {
    if (reloading) return;
    reloading = true;
    // Her place, written down now — the new build reads nothing else to know
    // where she was (`updateReload.ts`).
    writeBeforeUpdateReload();
    window.location.reload();
  };

  /**
   * The gate's button, pressed by a finger or by the page itself: wait,
   * bounded ({@link downloadedInTime}), for the new build to finish downloading, then ask it to take over
   * (`updateSW(true)`, which posts `SKIP_WAITING`) and reload when it has. One
   * swap at a time — a second press, or a trigger arriving mid-swap, joins the
   * one under way.
   */
  const takeIt = (): Promise<boolean> => (adopting ??= adopt());

  const adopt = async (): Promise<boolean> => {
    register();
    if (await downloadedInTime()) {
      noteAdopting();
      // Ours, not only the plugin's: the plugin listens for the takeover only
      // once workbox itself has reported the waiting worker, and the build
      // `watchForArrival` finds when workbox did not is exactly the one this
      // has to reload into. Without it that swap would still happen, but the
      // page would sit on the old build until `UpdateGate`'s fallback reload.
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('controllerchange', reloadIntoNewBuild, { once: true });
      }
      // Before the new worker is asked to take over: past this point the
      // reload can come from the browser as well as from us (`onNeedReload`,
      // `UpdateGate`'s fallback), and her place must already be in the save.
      writeBeforeUpdateReload();
      await register()(true);
      return true;
    }
    console.warn(
      `Land of Good Places: a newer build is on the server but has not finished downloading ` +
        `(nothing arrived for ${stillFor / 1000}s, or ${atMost / 1000}s in all) — playing the build this device already has. ` +
        'It will be offered as soon as it arrives.',
    );
    await gate.standDown();
    adopting = null;
    // It may have arrived while the gate was saying it had not.
    if (downloaded) decide();
    return false;
  };

  const registerNow = (): ReturnType<typeof registerSW> => registerSW({
    // Register now rather than on the window `load` event (workbox's default).
    // "Am I even the right build?" is not a question to ask after every image
    // and font has finished arriving: the sooner the answer comes back, the
    // smaller the window in which this page pulls lazy chunks that the incoming
    // worker is about to sweep out of the precache — see `update-adoption.ts`.
    immediate: true,
    // Not `onNeedRefresh`: that is workbox-window's `waiting` event, which
    // misses a build that was mid-download when this page registered — see
    // `watchForArrival`, which sees every one and is the only thing that
    // reports an arrival.
    onRegisteredSW: (_scriptUrl, registration) => {
      if (registration) watchForArrival(registration, arrived);
    },
    onNeedReload: reloadIntoNewBuild,
    onRegisterError: (error: unknown) => {
      console.error('Land of Good Places: service worker registration failed.', error);
    },
  });
  let registered: ReturnType<typeof registerSW> | null = null;
  const register = (): ReturnType<typeof registerSW> => (registered ??= registerNow());
  // A first visit has no build stored to be behind, and its worker's first work
  // is to fetch the whole game: not while she waits for the start of it.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistration()
      .catch(() => undefined)
      .then((stored) => (stored ? undefined : within(startIsHere, FIRST_STORED_AFTER_AT_MOST_MS)))
      .then(register);
  } else register();
  // Exposed for the same reason `window.game` is: this is how the "new version
  // ready" gate gets exercised from the console without waiting for a real
  // deploy. Note that pressing its button really does reload the page.
  if (import.meta.env.DEV) {
    (window as unknown as { __triggerUpdateGate: () => void }).__triggerUpdateGate = () => {
      downloaded = true;
      markDownloaded();
      gate.show(takeIt);
    };
  }

  // `version.txt` only exists in a real build (`vite.config.ts`'s
  // `versionFilePlugin`), so asking for it in dev would just be a 404 for
  // nothing — dev already gets instant feedback from HMR.
  const readyToBoot = import.meta.env.PROD
    ? (async (): Promise<void> => {
        if (!(await within(startVersionCheck(decide), askWithin))) {
          console.info(
            `Land of Good Places: the server did not say which build is current within ` +
              `${askWithin / 1000}s — starting the build this device has, and asking again in the background.`,
          );
        }
        // Whichever trigger started a swap — that answer, or a build that had
        // already finished downloading — wait for it: it either ends in a
        // reload into the new build, or gives up (bounded) and hands the boot
        // back.
        while (adopting) {
          if (await adopting) await new Promise<never>(() => {});
        }
      })()
    : Promise.resolve();
  // From the moment the park starts to load, a touch means she is playing.
  // Before it there was nothing to lose, however much she tapped the splash or
  // the gate's own card ("before the park has started" in `update-adoption.ts`).
  // Registered here, before `bootstrap.ts` awaits the same promise, so the watch
  // is on before the game's first line runs.
  void readyToBoot.then(watchForFirstTouch);
  return { readyToBoot };
}
