/**
 * **When it is safe to take a new build without asking first.**
 *
 * Issue #341, and the reason this file exists at all: a returning player was
 * stuck on an old build *for ever*. The service worker (`worker/sw.ts`) neither
 * skips waiting nor claims open pages by itself, so a freshly
 * downloaded build installs and then sits in the browser's `waiting` state until
 * something sends it `SKIP_WAITING`. **A reload does not do that.** The tab
 * being reloaded stays a client of the old worker for the whole navigation, so
 * the old worker is never the last client to leave and the new one is never
 * promoted. Reload, hard-reload, wait two minutes, reload again: the same old
 * bundle every time. Only the update gate's button (or closing every tab on the
 * origin) could break the loop, and Jim's ruling on that is the standard here:
 *
 * > "a failure to reload is an unambiguous bug in the app"
 *
 * So the page now presses that button itself — but only when doing so cannot
 * take anything away from anyone. That "only when" is this module's whole job,
 * and it is one question with one owner:
 *
 * ## The rule: nobody has touched the park yet
 *
 * A swap means a reload, and a reload mid-ride loses the ride. But a page whose
 * park has not been touched *at all* since it started has nothing in flight to
 * lose — she has not started playing yet, she has walked nowhere, she is looking
 * at the splash or the bus. That is exactly the state a reload leaves a browser
 * in, and therefore exactly the state a returning player is in when this
 * matters.
 *
 * The moment she touches anything, we stop deciding for her and the gate goes
 * back to waiting for its button — which is also `GAME_DESIGN.md`'s "updates are
 * not optional" moment, unchanged: still full-screen, still unskippable, still
 * "A brand new park!". The gate did not become optional; it became the
 * *presentation* of an update that is going to happen anyway.
 *
 * ## And before the park has started, nothing counts
 *
 * Jim, 15 Nov 2026, on his iPhone: *"refreshed the page a few times and
 * eventually we have it"*. A reload after a deploy is answered by the old
 * worker, so the old park used to boot — playable — while the new build
 * downloaded behind it for the seconds a phone takes, and her first tap turned
 * "take it" into "ask". So the boot now asks `version.txt` first
 * (`updateGateSetup.ts`), and when a newer build is on its way the gate goes
 * up, "Getting it…", before the park ever starts. Until the park does start,
 * there is nothing of hers to lose however much she taps — the splash, or the
 * gate's own card — so the watch below is only switched on when the park
 * starts to load, and a tap on a loading screen is not a ride she is on. Both
 * waits are bounded ({@link ASK_SERVER_WITHIN_MS},
 * {@link FETCH_NEW_BUILD_WITHIN_MS}): past them she plays the build she has,
 * and the rule above takes over.
 *
 * ## Why not just `skipWaiting: true` in the worker
 *
 * Because that swaps the precache under a page that is **playing**, with no
 * reload at all: the new worker activates the instant it installs, sweeps the
 * old build's hashed chunks out of the precache, and the very next lazy
 * `import()` — the park generates itself through a dozen of them, spread over
 * the whole cat-bus ride (`boot/parkGeneration.ts`) — 404s into the apology
 * card and stays there. Deciding *in the page*, where we know whether anyone is
 * playing, is the difference between a swap that is followed by an immediate
 * reload and a swap that is not followed by anything.
 *
 * ## What a swap can actually break, measured
 *
 * Every dynamic `import()` in `src/` is a **boot-time** one: `main.ts`'s `Game`
 * chunk, and `boot/parkGeneration.ts`'s generation slices. Nothing lazy-loads
 * once the park is up. So a tab that has finished booting already holds all of
 * its code and cannot be hurt by the incoming worker sweeping the old build out
 * of the precache; the only vulnerable tab is one still booting — which, on the
 * path below, is the tab that is about to reload anyway. (And the gate sits at
 * `z-index: 200` over the boot splash's 10, so even a chunk that vanishes in
 * that gap is behind the card rather than in front of a child.) If a ride or a
 * mini-game is ever made to lazy-load, this paragraph stops being true and the
 * rule above has to be re-argued.
 */

/**
 * How long the boot waits for `version.txt` before it gives up asking and
 * starts the build it has. Only a slow network ever pays it: a phone at home
 * answers in a fraction of a second, an offline one fails at once.
 */
export const ASK_SERVER_WITHIN_MS = 2_000;

/**
 * How long the gate waits, "Getting it…", with **no file of the newer build
 * arriving**, before it stands down and lets her play the build she has: the
 * network has stopped. It used to be the time for the whole download, and a
 * phone whose files were all coming, slowly, got the old game (29 Dec 2026).
 */
export const FETCH_NEW_BUILD_WITHIN_MS = 20_000;

/**
 * And the longest it waits while files do keep arriving. A release is about a
 * megabyte, so only a network under some 150 kbit/s meets this; she then plays
 * the build she has and is asked when the new one is here.
 */
export const FETCH_NEW_BUILD_AT_MOST_MS = 60_000;

/**
 * **The same two waits, when this build cannot answer the link it was opened
 * on** (`deepLinkPaths.ts`'s `pathThisBuildAnswers`) — `/balloon` on a build
 * from before the balloon. Started, that build has nothing to give her but
 * "which game?", so the boot waits far longer for the build that can.
 *
 * Jim, 21 Dec 2026, Mac Safari, an older build cached: `/balloon` put the
 * character creator in front of him. Reproduced in WebKit with the new
 * build's download held: the pre-balloon build waited its 20 s, stood down,
 * reloaded itself (a remembered seed with no game in slot 1) and waited 20 s
 * more, then opened the creator. Still bounded, so a server that never
 * answers cannot hold her for ever — past these she gets her game, where she
 * was, from the build she has (`main.ts`'s `unanswered` link).
 */
export const ASK_SERVER_FOR_A_LINK_WITHIN_MS = 10_000;
export const FETCH_NEW_BUILD_FOR_A_LINK_WITHIN_MS = 120_000;

/**
 * Remembers the version we last swapped away from, so a swap that does not take
 * cannot become a reload loop. Per tab, cleared when the tab closes —
 * `sessionStorage`, not `localStorage`, because a stuck tab must not be able to
 * poison a fresh one.
 */
const ADOPTED_FROM_KEY = 'lgp.updateAdoptedFrom';

/** True until the first touch/click/keypress since the park started to load. */
let untouched = true;

const markTouched = (): void => {
  untouched = false;
};

/**
 * Starts watching for the first sign of a person — called as the park starts
 * to load, not as the page does (see "before the park has started" above).
 * Capture phase so nothing can swallow it first (`UpdateGate` swallows the
 * whole keyboard while it is up, and `InputSystem` stops plenty else), and
 * `once` so this costs one dispatch and then nothing at all.
 */
export function watchForFirstTouch(): void {
  for (const type of ['pointerdown', 'touchstart', 'keydown', 'lgp-pad-press'] as const) {
    window.addEventListener(type, markTouched, { capture: true, passive: true, once: true });
  }
}

function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    // Storage can be disabled outright. A missing note only costs us the loop
    // guard, which is a backstop, not the mechanism.
    return null;
  }
}

function writeSession(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* see above */
  }
}

/**
 * Should the waiting build be adopted right now, with nobody asked?
 *
 * Two ways to get a `false`, and they are different failures:
 *
 * - **Someone is playing.** Ask, don't grab — that is the gate's button.
 * - **We already tried, from this exact version, in this tab.** The reload that
 *   followed should have landed us on a *different* `__APP_VERSION__`; if it did
 *   not, the swap is not working and repeating it would be an infinite reload
 *   loop in a six-year-old's hands. Fall back to the button, which at least
 *   tells her something is happening, and leave a console line saying why.
 */
export function canAdoptWithoutAsking(): boolean {
  if (!untouched) return false;
  if (readSession(ADOPTED_FROM_KEY) === __APP_VERSION__) {
    console.warn(
      'Land of Good Places: a new build was adopted from this version already and we are ' +
        'still running it — not reloading again. Showing the update gate instead.',
    );
    return false;
  }
  return true;
}

/** Called as the swap is asked for, so the guard above can see it next load. */
export function noteAdopting(): void {
  writeSession(ADOPTED_FROM_KEY, __APP_VERSION__);
}
