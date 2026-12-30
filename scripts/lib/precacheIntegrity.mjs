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

/** @returns {{ plugin: import('vite').Plugin, transform: (entries: any[]) => { manifest: any[], warnings: string[] } }} */
export function precacheIntegrity() {
  let outDir = '';
  return {
    plugin: {
      name: 'land-of-good-places-precache-integrity',
      configResolved(config) {
        outDir = resolve(config.root, config.build.outDir);
      },
    },
    transform: (entries) => ({
      manifest: entries.map((entry) => ({
        ...entry,
        ...(entry.url === 'index.html' ? { page: readFileSync(join(outDir, entry.url), 'utf8') } : {}),
        integrity: `sha256-${createHash('sha256').update(readFileSync(join(outDir, entry.url))).digest('base64')}`,
      })),
      warnings: [],
    }),
  };
}
