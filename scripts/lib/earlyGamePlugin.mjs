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
 * only fetched again. `check:boot-chunk` holds the built page to it.
 */
import { BOOT_DYNAMIC } from './modelFilesPlugin.mjs';

/** Rapier's own module and its engine, which `src/physics/rapier.ts` imports. */
const PHYSICS = /@dimforge[\\/]rapier3d-compat[\\/]/;
const ENGINE = /rapier_wasm3d_bg.*\.wasm$/;

/**
 * **A page whose first script never ran loads again, once.** The entry and what
 * it imports can be dropped the same way, and then nothing of the game's is
 * running to say so: she would sit at the splash for ever (4 to 11 boots in a
 * thousand on CI). The script's own error is the only sign, so it is heard here,
 * in the page. Once a minute at most, and not with no connection and no worker
 * to load it from.
 */
const LOAD_AGAIN =
  "addEventListener('error',function(e){var s=e.target;if(!s||s.tagName!=='SCRIPT'||s.type!=='module')return;" +
  "if(!navigator.onLine&&!(navigator.serviceWorker&&navigator.serviceWorker.controller))return;" +
  "try{var k='lgp:loaded-again';if(Date.now()-Number(sessionStorage.getItem(k))<60000)return;sessionStorage.setItem(k,String(Date.now()))}catch(x){return}" +
  'location.reload()},true)';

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
          { tag: 'script', children: process.env.PROBE_OLD ? '' : LOAD_AGAIN, injectTo: /** @type {const} */ ('head-prepend') },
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
