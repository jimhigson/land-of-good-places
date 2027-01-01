import { ONE_PLAYER, readSetup, type PlaySetup } from './playSetup';

/**
 * **The setup this page is playing with**: chosen on the start and device
 * screens (`askPlaySetup.ts`), read by the game.
 *
 * One player with everything until somebody chooses otherwise, which is also
 * what a developer's link and every check get. Kept in the tab as well, so
 * that a page that opens itself again to play another saved game (a different
 * park: `reloadIntoSlot`) comes back with the two players it left with, and
 * does not ask again.
 */
let chosen: PlaySetup = ONE_PLAYER;

const KEY = 'lgp:play-setup';

function store(): Storage | null {
  try {
    return (globalThis as { window?: { sessionStorage?: Storage } }).window?.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Who is playing, and with what. */
export function playSetup(): PlaySetup {
  return chosen;
}

export function choosePlaySetup(setup: PlaySetup): void {
  chosen = setup;
  try {
    store()?.setItem(KEY, JSON.stringify(setup));
  } catch {
    // Then the next page asks again.
  }
}

/** Takes up the setup the page before this one left; one player if it left none that can start. */
export function resumePlaySetup(): PlaySetup {
  try {
    const raw = store()?.getItem(KEY);
    chosen = (raw ? readSetup(JSON.parse(raw)) : null) ?? ONE_PLAYER;
  } catch {
    chosen = ONE_PLAYER;
  }
  return chosen;
}

/** Nobody has chosen on this page yet: one player, and nothing kept. */
export function forgetPlaySetup(): void {
  chosen = ONE_PLAYER;
  try {
    store()?.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
