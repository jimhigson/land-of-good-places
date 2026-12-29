/**
 * **The page asks for the whole game at once.** The boot goes a step at a time
 * (`src/bootstrap.ts` waits for the park file, then imports `main.ts`, which
 * imports the game and the physics engine, which asks for its engine file), and
 * each step used to be the first the browser heard of the next one's files: on
 * a slow connection it sat idle between them. Every page needs all of them, so
 * the page itself names them. They are only fetched: each still runs when, and
 * only when, the boot comes to it.
 *
 * **As `preload`, never `modulepreload`**, and Vite's own links with them. The
 * browser drops some of the page's early loads as it reads the page (seen on
 * CI, under the service worker: a run of them cancelled 0.1 s in). A
 * `modulepreload` that is dropped is remembered as a module that failed, for as
 * long as the page lives: `import('./main')` then fails though every file is
 * there, and she gets "The park could not open". A `preload` that is dropped is
 * only fetched again. The first script's own files can be dropped too: the page
 * opens itself again for those (`index.html`). `check:boot-chunk` holds the built
 * page to both.
 */
import { BOOT_DYNAMIC } from './modelFilesPlugin.mjs';

/** Rapier's own module and its engine, which `src/physics/rapier.ts` imports. */
const PHYSICS = /@dimforge[\\/]rapier3d-compat[\\/]/;
const ENGINE = /rapier_wasm3d_bg.*\.wasm$/;

/** @returns {import('vite').Plugin} */
export function earlyGamePlugin() {
  let root = '';
  return {
    name: 'land-of-good-places-early-game',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html;
        /** @type {Set<string>} */
        const wanted = new Set();
        const reach = (/** @type {string} */ fileName) => {
          if (wanted.has(fileName)) return;
          wanted.add(fileName);
          const chunk = bundle[fileName];
          if (chunk?.type === 'chunk') chunk.imports.forEach(reach);
        };
        const facades = new Set(BOOT_DYNAMIC.map((entry) => `${root}/${entry}`));
        for (const file of Object.values(bundle)) {
          if (file.type === 'chunk' && file.facadeModuleId && (facades.has(file.facadeModuleId) || PHYSICS.test(file.facadeModuleId))) reach(file.fileName);
        }
        const engine = Object.keys(bundle).find((name) => ENGINE.test(name));
        if (!engine || wanted.size < facades.size) throw new Error('early-game: the game or its physics engine is not in the build under the name this looks for');
        const tags = [
          ...[...wanted]
            .filter((name) => !html.includes(name))
            .map((name) => ({ tag: 'link', attrs: { rel: 'preload', as: 'script', crossorigin: true, href: `/${name}` }, injectTo: /** @type {const} */ ('head') })),
          // Without `crossorigin`: see `src/core/modelFile.ts`'s AS_PRELOADED.
          { tag: 'link', attrs: { rel: 'preload', as: 'fetch', href: `/${engine}` }, injectTo: /** @type {const} */ ('head') },
        ];
        return { html: html.replaceAll('rel="modulepreload"', 'rel="preload" as="script"'), tags };
      },
    },
  };
}
