import { VERSION_FILE_PATH } from './version-file';

/**
 * How often an open, visible tab asks the server which build is current.
 *
 * Jim, 15 Dec 2026 (issue #923): a new deploy must reach a tab that is already
 * open *"after a couple seconds at most"*. The request is a few dozen bytes of
 * text and the server answers it from the edge, so asking this often costs a
 * phone next to nothing, and it is what puts a deploy in front of her within
 * seconds of landing rather than minutes.
 */
const CHECK_INTERVAL_MS = 2_000;

/** What the server would hand a brand-new visitor right now, against this bundle. */
export type ServerBuild = 'this build' | 'another build' | 'unknown';

interface Answer {
  readonly build: ServerBuild;
  /** The version the server names, when it named one. */
  readonly latest: string;
}

/**
 * Asks the server once, uncached. Never rejects: offline, a 404 between
 * deploys, or an empty file are all `unknown`, which every caller treats as
 * "carry on with the build you have".
 */
async function askServer(): Promise<Answer> {
  try {
    const response = await fetch(VERSION_FILE_PATH, { cache: 'no-store' });
    if (!response.ok) return { build: 'unknown', latest: '' };
    const latest = (await response.text()).trim();
    if (!latest) return { build: 'unknown', latest: '' };
    return { build: latest === __APP_VERSION__ ? 'this build' : 'another build', latest };
  } catch {
    return { build: 'unknown', latest: '' };
  }
}

/**
 * Asks `/version.txt` — written fresh by every build, see `vite.config.ts` —
 * whether this bundle's own baked-in `__APP_VERSION__` is still the one being
 * served, **at boot, every {@link CHECK_INTERVAL_MS}, and the moment the tab is
 * shown or focused**; and the moment it is not, nudges the service worker to
 * fetch the new build and tells `onAnotherBuild`.
 *
 * Why not just rely on the service worker's own update check? A browser only
 * runs that on navigation, and the family leaves the game open on a phone for
 * hours mid-session while a deploy lands — so it could sit undetected the
 * whole time. And even on a navigation the worker's check says nothing to the
 * *page* until the whole new build has downloaded, which on a phone is
 * seconds: long enough to start playing the old one (see `updateGateSetup.ts`).
 * The answer here comes back in one small request, which is what lets the boot
 * know, before the park starts, that a newer one is on its way.
 *
 * This is not a second update mechanism competing with
 * `watchForArrival`/`UpdateGate`; it is a second way to *trigger* that exact
 * same flow sooner, with nothing more than a plain HTTP GET of a text file.
 *
 * Skipped while the tab is hidden — no point spending battery or data polling
 * a page nobody is looking at — and caught up at once when it is shown again.
 *
 * @returns the boot's own answer, for `setupUpdateGate` to wait on (bounded).
 */
export function startVersionCheck(onAnotherBuild: () => void): Promise<ServerBuild> {
  if (!('serviceWorker' in navigator)) return Promise.resolve('unknown');

  /** The question in flight, if one is: a slow answer is waited for, never asked over. */
  let asking: Promise<ServerBuild> | null = null;
  /** The `registration.update()` in flight, if one is. */
  let updating: Promise<unknown> | null = null;
  /** The newest version the service worker has been asked to fetch. */
  let fetchAskedFor = '';

  /**
   * `update()` is what makes the service worker actually re-check the network
   * for a new build; everything downstream — a new worker installing, going
   * "waiting", and `watchForArrival` seeing it — is the exact same machinery
   * `setupUpdateGate` already wires up.
   *
   * Asked **once per new version**, not on every tick: each `update()` is a
   * fetch of `sw.js`, and once a newer build is installing or waiting there is
   * nothing more for it to find. Asked again only if the server names a version
   * newer still, or if that download came to nothing (an install that failed
   * leaves no worker installing or waiting) — so a failed download is retried
   * on the next tick rather than never.
   */
  const fetchNewBuild = async (latest: string): Promise<void> => {
    if (updating) return;
    const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
    if (!registration) return;
    if (latest === fetchAskedFor && (registration.installing || registration.waiting)) return;
    fetchAskedFor = latest;
    updating = registration
      .update()
      .catch(() => undefined)
      .finally(() => {
        updating = null;
      });
  };

  const ask = async (): Promise<ServerBuild> => {
    const { build, latest } = await askServer();
    if (build !== 'another build') return build;
    // Not awaited: the answer is already in, and the download it starts takes
    // as long as it takes.
    void fetchNewBuild(latest);
    onAnotherBuild();
    return build;
  };

  const check = (): Promise<ServerBuild> => {
    if (document.visibilityState !== 'visible') return Promise.resolve('unknown');
    asking ??= ask().finally(() => {
      asking = null;
    });
    return asking;
  };

  window.setInterval(() => void check(), CHECK_INTERVAL_MS);
  // "Simply opening the game" on a phone is often not a navigation at all:
  // the tab or the home-screen app was only in the background, and comes back
  // exactly as it was. Ask the moment she can see it, not on the next tick.
  document.addEventListener('visibilitychange', () => void check());
  window.addEventListener('focus', () => void check());
  return check();
}
