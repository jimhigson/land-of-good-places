import type { OTHER_BUILD, TAKE_THIS_PAGE } from '../worker/messages';

/**
 * **The page's first lines: the worker, then the game.** The service worker is
 * the only thing that downloads the game (`worker/sw.ts`), so the page asks for
 * none of it until the worker has the page. What it would have asked for waits
 * in `<template id="game">`, put there by `workerFirstPlugin`
 * (`scripts/lib/workerFirstPlugin.mjs`), which also writes this function into the page as it
 * stands: **it may use nothing from outside itself**.
 *
 * A worker that will not start is a file that did not come, and goes the same
 * way: the page opens itself again, then puts up its card (`index.html`).
 *
 * A browser that offers no worker at all (a page over plain http, some apps'
 * own browsers) has the same page ask for the same files, and they come from
 * the host. That is not a second way of loading: only the worker is missing.
 * One that has them and refuses them to this page by its own settings (all
 * cookies blocked, say) is such a browser from here on, for everything that
 * looks after us too. It says so before a worker is asked for: looking for
 * the page's registration is refused, which no fault of ours or the host's
 * does. What `register()` rejects with does not tell the two apart (a wrong
 * answer for `sw.js` is a `SecurityError` as well).
 */
export function startPage(takeThisPage: typeof TAKE_THIS_PAGE, otherBuild: typeof OTHER_BUILD): void {
  /** Longer than the slowest line needs for the worker's one small file. */
  const AT_MOST_MS = 30_000;
  const OPENED_FOR_WORKER = 'lgp-opened-for-worker';
  const game = (document.getElementById('game') as HTMLTemplateElement).content;
  const entry = game.querySelector('script') as HTMLScriptElement;
  const offered = (): ServiceWorkerContainer | undefined => {
    try {
      return navigator.serviceWorker as ServiceWorkerContainer | undefined;
    } catch {
      refused();
      return undefined;
    }
  };
  const refused = (): void => {
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker');
  };
  const workers = offered();
  let done = false;

  const start = (): void => {
    if (done) return;
    done = true;
    try {
      sessionStorage.removeItem(OPENED_FOR_WORKER);
    } catch {
      /* it counts nothing there */
    }
    const first = document.importNode(entry, true);
    entry.remove();
    const all = document.importNode(game, true);
    // The game measures itself by its styles, so they are there before it runs.
    all.querySelector('link[rel="stylesheet"]')?.addEventListener('load', () => document.head.append(first));
    document.head.append(all);
  };
  const fail = (error: unknown): void => {
    if (done) return;
    done = true;
    console.error('Land of Good Places: its service worker did not start.', error);
    if (!window.lgpOpenAgain?.()) window.lgpShowCard?.();
  };
  /** This page is not the worker's: opened again, it comes from the worker. Once, or there is something else wrong. */
  const openFromWorker = (): boolean => {
    try {
      if (sessionStorage.getItem(OPENED_FOR_WORKER)) return false;
      sessionStorage.setItem(OPENED_FOR_WORKER, '1');
    } catch {
      return false;
    }
    done = true;
    location.reload();
    return true;
  };

  if (!workers || workers.controller) {
    start();
    return;
  }
  window.setTimeout(() => fail(`nothing in ${AT_MOST_MS} ms`), AT_MOST_MS);
  workers.addEventListener('controllerchange', start);
  workers.addEventListener('message', ({ data }) => {
    if ((data as { type?: unknown } | null)?.type === otherBuild && !done && !openFromWorker()) fail('it is of another build');
  });
  workers.startMessages();
  void (async (): Promise<void> => {
    let registration: ServiceWorkerRegistration | undefined;
    try {
      registration = await workers.getRegistration();
    } catch {
      refused();
      start();
      return;
    }
    // There is a worker, and this page passed it by: a reload with the shift key does.
    if (registration?.active && openFromWorker()) return;
    await workers.register('/sw.js', { scope: '/' });
    (await workers.ready).active?.postMessage({ type: takeThisPage, entry: entry.getAttribute('src') });
  })().catch(fail);
}
