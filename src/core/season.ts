/**
 * **Is it Christmas in the park?** The one owner of the question; the snow, the
 * Santa hats and the white grass all ask {@link isChristmas}.
 *
 * Jim, 25 December 2026: *"if loaded in December 1st - 25th, it should be
 * snowing, and a santa hat should be available, and also the NPCs should all be
 * wearing santa hats, and also the pets by default"*.
 *
 * Decided once, when the page loads, from the device's own local date, so
 * nothing changes under a child who plays past midnight. `?season=christmas`
 * and `?season=none` say it outright, on any date.
 *
 * **Never on by date in a check.** What a check measures may not depend on the
 * day it runs, so under Node, and in a browser that is being driven by one
 * (`navigator.webdriver`, which Playwright sets), only the URL can turn it on.
 */
export type Season = 'christmas' | 'none';

/** 1 to 25 December, inclusive, on the clock `date` was read from. */
export function seasonOn(date: Date): Season {
  return date.getMonth() === 11 && date.getDate() <= 25 ? 'christmas' : 'none';
}

/** The `?season=` in `search`, or `null` where there is none that means anything. */
export function seasonAsked(search: string): Season | null {
  const asked = new URLSearchParams(search).get('season');
  return asked === 'christmas' || asked === 'none' ? asked : null;
}

/** True where a check is running the game rather than somebody playing it. */
export function underTest(): boolean {
  const runtime = globalThis as { process?: { versions?: { node?: string } } };
  if (runtime.process?.versions?.node !== undefined) return true;
  return typeof navigator !== 'undefined' && navigator.webdriver === true;
}

const season: Season =
  seasonAsked(typeof location === 'undefined' ? '' : (location.search ?? '')) ?? (underTest() ? 'none' : seasonOn(new Date()));

export function isChristmas(): boolean {
  return season === 'christmas';
}
