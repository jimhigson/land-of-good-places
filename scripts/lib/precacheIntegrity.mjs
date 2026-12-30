/**
 * **The worker keeps a file only if it is that file.** The host answers a name
 * it does not have with the game's page and says 200, and for some minutes
 * after a release parts of it still have the old one (29 Dec 2026: a first
 * visit was given the page as `/assets/models-….js`). Kept, it would be served
 * offline and on for as long as that name is in the game. With each entry's
 * digest in the list, the browser refuses the wrong answer.
 *
 * The page itself is in the list whole: the worker answers every opening with
 * it, and so always with the page its own files belong to.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * What a first visit stores first, once the park is up: the page, then the
 * rooms, likeliest first, then the rest.
 */
const SOONEST = [/^index\.html/, /castleInterior|castle-/, /interior-|hotelInside/, /hall-|reptile/, /room-|library/, /arcade|claw/, /planetarium/];

/** @returns {{ plugin: import('vite').Plugin, transform: (entries: any[]) => { manifest: any[], warnings: string[] } }} */
export function precacheIntegrity() {
  const turn = (/** @type {string} */ url) => {
    const at = SOONEST.findIndex((name) => name.test(url));
    return at < 0 ? SOONEST.length : at;
  };
  let outDir = '';
  return {
    plugin: {
      name: 'land-of-good-places-precache-integrity',
      configResolved(config) {
        outDir = resolve(config.root, config.build.outDir);
      },
    },
    transform: (entries) => ({
      manifest: entries.toSorted((a, b) => turn(a.url) - turn(b.url)).map((entry) => ({
        ...entry,
        ...(entry.url === 'index.html' ? { page: readFileSync(join(outDir, entry.url), 'utf8') } : {}),
        integrity: `sha256-${createHash('sha256').update(readFileSync(join(outDir, entry.url))).digest('base64')}`,
      })),
      warnings: [],
    }),
  };
}
