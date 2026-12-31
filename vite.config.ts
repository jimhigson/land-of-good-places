import { execSync } from 'child_process';
import { writeFileSync } from 'fs';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { VERSION_FILE_NAME } from './src/version-file';
import { PRECACHE_FILE_LIMIT_BYTES } from './src/boot/precacheLimit';
import { lazyChunkMapFile } from './src/world/lazyChunks';
import { SUPPORTED_PARK_SEEDS, parkFileName } from './src/world/prebuilt/parkFileName';
import { parkSourceHash } from './scripts/lib/park-source-hash.mjs';
import { servedParkText } from './scripts/lib/checked-in-parks.mjs';
import { earlyGamePlugin } from './scripts/lib/earlyGamePlugin.mjs';
import { modelFilesPlugin } from './scripts/lib/modelFilesPlugin.mjs';
import { workerFirstPlugin } from './scripts/lib/workerFirstPlugin.mjs';
import { startPage } from './src/boot/startPage';
import { OTHER_BUILD, TAKE_THIS_PAGE } from './src/worker/messages';
import { precacheIntegrity } from './scripts/lib/precacheIntegrity.mjs';
import { devParksMiddleware } from './scripts/lib/dev-parks.mjs';

// No `@types/node` in this project (a browser game has no business seeing
// `process`, `Buffer`, `require`, etc as ambient globals in `src/`) — the
// `child_process`/`fs` typings this file needs are hand-declared in
// `vite-config-env.d.ts` instead (a `.d.ts` file, not a module with its own
// imports, is what lets an ambient `declare module` for an external module
// actually take).
declare const process: { readonly env: Readonly<Record<string, string | undefined>>; cwd(): string };

/**
 * The running build's own identity — the current commit, or a timestamp if
 * this somehow isn't a git checkout. Baked into the bundle as `__APP_VERSION__`
 * (below) and written verbatim to `dist/version.txt` by {@link versionFilePlugin},
 * so a client polling that file (`src/version-check.ts`) is comparing exactly
 * what it already knows about itself against exactly what the server would
 * hand a brand-new visitor right now.
 */
const APP_VERSION = (() => {
  // `APP_VERSION=<something>` overrides the commit. Only one thing sets it:
  // `scripts/check-update-adoption.mts`, which has to mint **two** builds that
  // differ from a single working tree — the same source built twice carries the
  // same version, so without this there would be no second version to update
  // *to*, and the check would be testing the current commit against itself.
  // Because the version is inlined into the bundle (`__APP_VERSION__` below),
  // giving it a different value is enough to change every hashed filename,
  // which is exactly what that check measures. (The build time,
  // {@link BUILT_AT}, differs between any two builds too, but it is not a
  // version: `version.txt` does not carry it, so it cannot stand in for this.)
  const override = process.env.APP_VERSION;
  if (override) return override;
  try {
    return execSync('git rev-parse HEAD').toString().trim();
  } catch {
    return `unknown-${Date.now()}`;
  }
})();

/**
 * When this bundle was built — baked in as `__APP_BUILT_AT__` for the `?perf=1`
 * box and its report (`src/build-identity.ts`), so a phone says *when* the
 * build it is running was made as well as which commit it is. Display only:
 * nothing compares it, and `version.txt` stays the commit alone. It does mean
 * two builds of one commit are no longer byte identical (the chunk that reads
 * it differs) — harmless: nothing compares two bundles, and the most a rebuild
 * of the same commit can do is offer one more update, as any new commit does.
 */
const BUILT_AT = new Date().toISOString();

/**
 * Writes `version.txt` straight into the build output, not `public/` — it is
 * generated fresh every build, not hand-authored, so it has no business being
 * a tracked source file that could go stale between commits.
 *
 * The name comes from `src/version-file.ts`, which is also what
 * `src/version-check.ts` polls and what `scripts/check-live-version.mts`
 * fetches off the live site: one owner, so the writer and the readers cannot
 * drift apart.
 */
function versionFilePlugin(version: string): Plugin {
  return {
    name: 'land-of-good-places-version-file',
    apply: 'build',
    writeBundle(options) {
      writeFileSync(`${options.dir ?? 'dist'}/${VERSION_FILE_NAME}`, version);
    },
  };
}

/**
 * **Where every lazy chunk ended up** — `lazy-chunks-<version>.json`, each
 * dynamically imported module's source path to its hashed file. Read only by
 * `src/world/lazyChunks.ts`'s `refetchChunk`, to import a chunk again under a
 * fresh URL after the browser has failed (and remembered failing) the first
 * one. Named by version so a page only ever reads its own build's map; not
 * precached, because it is only wanted once the network is back.
 */
function lazyChunksPlugin(version: string): Plugin {
  return {
    name: 'land-of-good-places-lazy-chunks',
    apply: 'build',
    generateBundle(_options, bundle) {
      const map: Record<string, string> = {};
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk' || !output.isDynamicEntry || !output.facadeModuleId) continue;
        const source = output.facadeModuleId.slice(process.cwd().length + 1).split('\\').join('/');
        map[source] = output.fileName;
      }
      this.emitFile({ type: 'asset', fileName: lazyChunkMapFile(version), source: JSON.stringify(map) });
    },
  };
}

/**
 * **Ships the checked-in parks** — `parks/<seed>.json` into `dist/parks/`,
 * each stamped with this bundle's version and its park stamp
 * (`docs/design/PREBUILT-PARKS.md`, "Checked in"; `src/boot/prebuiltPark.ts`;
 * `scripts/lib/checked-in-parks.mjs`, the one owner of what a served park is).
 *
 * Emitted from `generateBundle`, so they are part of the bundle by the time
 * the PWA plugin globs `dist/` for its precache: the parks and the code that
 * reads them are one precache, swapped together by `UpdateGate`, and a stale
 * park against a new bundle cannot be served.
 *
 * **A build with a park missing fails.** The game has no solver, so a bundle
 * without all sixteen cannot open a park; and since the parks are tracked,
 * there is no honest way for one to be absent — a missing manifest, a missing
 * seed, a wrong format or a file that is not the one its manifest line records
 * is a broken tree, and the error says how to restore it. Nothing is solved
 * here, ever, and nothing asks whether the source changed since the parks were
 * solved: whether this source still *accepts* them is `validate:parks`'
 * question, which CI answers before anything is deployed.
 */
/**
 * **Scripts with no character past `ÿ` in them.** A browser holds a script's
 * text for as long as the page lives, at one byte a character, or at two for
 * the whole file if a single character needs it. One dash in a message did that
 * to 8.4 of the 14.5 MB the park ships (its models were packed in its scripts then).
 * Each is written as its escape instead, which is the same string: after
 * minifying, only strings, templates and patterns hold any.
 */
function narrowScriptsPlugin(): Plugin {
  return {
    name: 'narrow-scripts',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue;
        if (/String\.raw`[^`]*[^\0-\xff]/.test(file.code)) this.error(`${file.fileName}: a String.raw with a character past ÿ would change if it were escaped`);
        file.code = file.code.replace(/[^\0-\xff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
      }
    },
  };
}

/**
 * **A shader or a style sheet travels without its comments and its indentation.**
 * The bundler makes our own code small but leaves what is inside a string alone,
 * so every note in one was downloaded to a phone. Only a template marked `glsl`
 * or `css`, and only what each ignores: a line stays a line, as `#include` needs.
 */
function smallStringsPlugin(): Plugin {
  return {
    name: 'small-strings',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      if (!id.includes('/src/') || !/\/\* (glsl|css) \*\//.test(code)) return null;
      return {
        code: code.replace(/(\/\* css \*\/\s*`)([^`]*)`/g, (_, open: string, sheet: string) =>
          `${open}${sheet.replace(/\/\*[^]*?\*\//g, '').replace(/\n\s+/g, '\n')}\``,
        ).replace(/(\/\* glsl \*\/\s*`)([^`]*)`/g, (_, open: string, shader: string) =>
          `${open}${shader
            .replace(/[ \t]*\/\/[^\n]*/g, '')
            .replace(/\n\s+/g, '\n')
            .split('\n')
            // A `#` line keeps its spaces, and so do plus and minus: `a - -b` is not `a--b`.
            .map((line) => (line.startsWith('#') || line.includes('${') ? line : line.replace(/ *([=,;{}()*?:<>&|]) */g, '$1')))
            .join('\n')}\``),
        map: null,
      };
    },
  };
}

/**
 * **Rapier's engine as a file of its own**, in the built game.
 *
 * `@dimforge/rapier3d-compat` carries its WebAssembly as one 4.1 MB base64
 * string inside its JavaScript, which made a 4.33 MB chunk: over
 * `PRECACHE_FILE_LIMIT_BYTES`, so the build refused it (and the limit is not
 * to be raised — `src/boot/precacheLimit.ts`). The string is byte for byte
 * the `rapier_wasm3d_bg.wasm` the same package ships beside it (3.08 MB,
 * sha256 17cfa80e… in 0.21.0), so the built game loads that file instead:
 * the package's own `init` takes a URL as readily as bytes, fetches it, and
 * compiles it as it streams in. The chunk is then 0.23 MB of JavaScript,
 * and the engine is precached as its own file.
 *
 * Build only: the dev server and the headless scripts keep the package as
 * it is. Fails the build if the string is not found exactly once — a
 * Rapier upgrade that moved it must not ship the 4 MB string unnoticed.
 */
function rapierWasmAsFilePlugin(): Plugin {
  // `<base64>.toByteArray("…").buffer`, the bytes the package hands its init.
  const embedded = /[A-Za-z_$][\w$]*\.toByteArray\("[A-Za-z0-9+/=]+"\)(?:\.buffer)?/g;
  return {
    name: 'rapier-wasm-as-file',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!/@dimforge[\\/]rapier3d-compat[\\/]dist[\\/]rapier\.mjs$/.test(id.split('?')[0] ?? '')) return null;
      const found = code.match(embedded)?.length ?? 0;
      if (found !== 1) this.error(`rapier-wasm-as-file: expected Rapier's engine embedded once in ${id}, found ${found}`);
      return { code: code.replace(embedded, 'new Request(new URL("./rapier_wasm3d_bg.wasm", import.meta.url), { mode: "no-cors", credentials: "include" })'), map: null };
    },
  };
}

function prebuiltParksPlugin(version: string): Plugin {
  return {
    name: 'land-of-good-places-prebuilt-parks',
    apply: 'build',
    generateBundle() {
      const root = process.cwd();
      const source = parkSourceHash(root);
      for (const seed of SUPPORTED_PARK_SEEDS) {
        let text: string;
        try {
          text = servedParkText(root, seed, version, source);
        } catch (error) {
          return this.error(`prebuilt parks: ${error instanceof Error ? error.message : String(error)}`);
        }
        this.emitFile({ type: 'asset', fileName: parkFileName(seed), source: text });
      }
    },
  };
}

/**
 * **Park files on the dev server** — the checked-in parks, served stamped
 * exactly as a build ships them, so the dev client fetches and hydrates as the
 * shipped game does (`scripts/lib/dev-parks.mjs`). Nothing is solved: a fresh
 * worktree opens the game straight after `pnpm install`.
 */
function devParksPlugin(version: string): Plugin {
  return {
    name: 'land-of-good-places-dev-parks',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(devParksMiddleware(process.cwd(), version, SUPPORTED_PARK_SEEDS));
    },
  };
}

const integrity = precacheIntegrity();

/**
 * Vite config.
 *
 * The PWA half exists so the family can play full-screen on a phone: added to
 * the home screen the game loses the browser chrome (which on a small screen is
 * about a fifth of the park), and the service worker precaches the whole build,
 * so it opens instantly and keeps working somewhere with no signal.
 *
 * The game deploys at the root of a workers.dev domain, so `start_url` and
 * `scope` are both `/` and there is no `base` to set. If it ever moves under a
 * path, all three have to change together.
 *
 * **`registerType: 'prompt'`, not `autoUpdate`.** `autoUpdate` swaps the
 * service worker and reloads the page the moment a new build is noticed —
 * silently, mid-session. That is fine for most of the day, but the family
 * plays with the game open on a phone for hours while features land, and an
 * unannounced reload can land mid-ride (the slide, the ferris wheel, a
 * mini-game) and lose a moment nobody asked to lose. `prompt` instead leaves
 * the new worker "waiting" until something calls `updateSW()`, which is what
 * lets `src/main.ts` raise the full-screen "A brand new park!" gate
 * (`src/ui/UpdateGate.ts`) rather than reloading out of nowhere.
 * `injectRegister: false` because that gate needs the registration itself
 * (`onRegisteredSW`, followed by `watchForArrival` in `src/updateGateSetup.ts`
 * to know when a new build has arrived), which means registering the service
 * worker ourselves from `virtual:pwa-register` instead of letting the plugin
 * inject its own registration script — doing both would register twice.
 *
 * **Who calls `updateSW()` is decided in the page, not here** — see
 * `src/update-adoption.ts`. On a page nobody has touched yet (a returning
 * player who has just reloaded, which is the only way most people ever see an
 * update) the gate presses its own button, because a reload on its own
 * **cannot** promote a waiting worker and that left real players on a
 * months-old bundle for ever, issue #341. Once somebody is playing, it waits
 * to be asked. That is the whole reason the two flags below stay false: the
 * *timing* of the swap is a decision only the page has the facts for, and the
 * worker skipping waiting by itself takes it away.
 */
export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    // **Under `with-dev-server`, nothing is watched** (#852). A check measures
    // the build it booted. Watching only lets an edit in the worktree restart
    // this server mid-check, and a lazy import in flight at that instant fails
    // (measured: touching this file mid `check:map-indoors` broke the castle's
    // interior chunk, "a room failed to load"). It can also swap modules under
    // a page that already booted. Set by `scripts/with-dev-server.mts` only.
    ...(process.env.SERVED_CHECKS_NO_WATCH ? { watch: null } : {}),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    // A model is always a file, never text inside a script, however small.
    assetsInlineLimit: (file: string) => (/\.glb$/.test(file) ? false : undefined),
    // `rolldownOptions`, not the `rollupOptions` alias Vite 8 deprecates.
    rolldownOptions: {
      output: {
        // **Modules run in the order the source imports them, whatever chunk
        // they land in.** `main.ts`'s first import installs the deterministic
        // Math (src/core/deterministicMath.ts) that every park is generated
        // with. Without this, the bundler evaluates the chunks an entry imports
        // before the entry's own modules, and `parkManifest.ts` sits in one of
        // them: the first production build after that change refused to boot
        // ("Math.sin ... are still the platform's own"). The dev server and Node
        // already follow source order, so this makes the build agree with them.
        strictExecutionOrder: true,
        // Every model's URL in one small chunk. Each is a module of one string,
        // imported by whoever reads the model and by whoever fetches it first,
        // so left alone each became a request of its own at the start.
        // The other groups are what the start needs and a room fetched later needs
        // as well, which left alone comes to a small chunk each: together they
        // are a kilobyte or two less.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'models', test: /\.glb\?/ },
            { name: 'water', test: /src\/world\/(parkWater\/|Footprints\.ts|thrillRide\/wind\.ts)/ },
            { name: 'keepers', test: /src\/art\/models\/(keeper|keeperLooks|balloonString)\.ts|src\/world\/KeeperFaces\.ts/ },
            // A few hundred bytes each, and all of them wanted by the start.
            { name: 'small', test: /src\/world\/([^/]+\/dimensions|cullSquares|lyingSnow|bareLawn|shotPose|paving|wallRuns|bowColour|highlight|interact|ceilings|train\/trainDimensions|railRace\/duckPose|building\/frontDoor|flume\/faceLight)\.ts/ },
            { name: 'little', test: /src\/(core\/(besideLine|season|Spring|cameraRig|screenBasis|drawn)|art\/models\/(saucePlan|chipsPlan|nameBoard|keeperSize)|entities\/(umbrellaPose|food|parade\/chew|npc\/laugh|npc\/activities\/crowdSnowballs))\.ts/ },
          ],
        },
      },
    },
  },
  // The bundle's own baked-in copy of `APP_VERSION`, read by
  // `src/version-check.ts` — see that file for why polling a flat text file
  // beats waiting on the service worker's own, much less frequent, update
  // checks — and of `BUILT_AT`, which only the `?perf=1` box reads
  // (`src/build-identity.ts`).
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILT_AT__: JSON.stringify(BUILT_AT),
  },
  plugins: [
    versionFilePlugin(APP_VERSION),
    modelFilesPlugin(),
    earlyGamePlugin(),
    lazyChunksPlugin(APP_VERSION),
    rapierWasmAsFilePlugin(),
    smallStringsPlugin(),
    narrowScriptsPlugin(),
    prebuiltParksPlugin(APP_VERSION),
    devParksPlugin(APP_VERSION),
    integrity.plugin,
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      strategies: 'injectManifest',
      srcDir: 'src/worker',
      filename: 'sw.ts',
      // The plugin already precaches the manifest and every icon listed in it,
      // so the glob below deliberately leaves PNGs alone — sweeping them up
      // there as well just duplicates entries. This one is not in the manifest.
      includeAssets: ['apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Land of Good Places',
        short_name: 'Good Places',
        description: 'A cute, cosy theme park. By Eleri age 6, and Jim age 44.',
        lang: 'en-GB',
        display: 'standalone',
        // Phones get held whichever way round; the camera copes with both.
        orientation: 'any',
        start_url: '/',
        scope: '/',
        // The theme colour matches the sky the boot splash fades in from, so the
        // launch screen is the same colour as the game behind it.
        theme_color: '#8fd3ff',
        background_color: '#7ec8f0',
        categories: ['games', 'kids'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        rollupFormat: 'iife',
        // The whole park is code — precaching it is precaching the game.
        // …and the prebuilt parks (`prebuiltParksPlugin` above): ~10 KB each
        // compressed, and precaching them is what lets a new game start
        // offline without solving.
        // …and Rapier's engine (`rapierWasmAsFilePlugin`), and every model
        // (`modelFilesPlugin`).
        globPatterns: ['**/*.{js,css,html,svg,ico,wasm,glb}', 'parks/*.json', 'assets/farShapes*.json'],
        // Raised from workbox's 2 MiB default so that a future asset cannot
        // silently drop out of the precache and break offline play. Owned by
        // `src/boot/precacheLimit.ts`, which says why it must not be raised
        // again; `check:boot-chunk` holds the boot chunks well under it.
        maximumFileSizeToCacheInBytes: PRECACHE_FILE_LIMIT_BYTES,
        manifestTransforms: [integrity.transform],
      },
      // **Off by default.** A dev-mode service worker outlives the code it
      // was built from: `registerType: 'prompt'` plus `skipWaiting: false`
      // above mean once a browser tab registers one against a given
      // origin+port, that origin keeps serving the old cached bundle through
      // every subsequent edit, `git checkout`, or restart, until someone
      // manually unregisters it — the exact trap CLAUDE.md's "a stale service
      // worker will waste your hour" section warns about, except it used to
      // fire on *every* dev server, not just after a real deploy. With a
      // dozen agents each picking a fresh port for `npm run dev` all day,
      // that was a service worker minted (and then gone stale) many times an
      // hour for no reason a plain Vite dev server should have.
      //
      // **`npm run preview` is where the worker gets tested** — not a dev
      // server with the flag below. `injectManifest.globPatterns` above precaches the
      // *built* output, and in dev there is no built output: Vite serves
      // unbundled ES modules straight out of `src/`. A dev worker therefore
      // caches a different set of files by a different mechanism than the one
      // that ships, so it can show the registration plumbing is wired up but
      // never that the thing which actually reaches a phone is right.
      // `vite preview` serves real `dist/` with the built `sw.js`, the
      // real precache manifest, and the real
      // waiting-worker behaviour the update toast leans on — subtle enough to
      // deserve a truthful test rather than an approximate one. Measured
      // 6 Aug 2026: `npm run dev` registers no worker and leaves `caches`
      // empty, while `npm run preview` registers one and precaches the nine
      // entries `dist/sw.js` lists.
      //
      // This flag is the **one owner** of that decision. `src/main.ts`'s
      // `registerSW(...)` is deliberately left unguarded: with `enabled`
      // false the plugin resolves `virtual:pwa-register` to a stub whose
      // `registerSW` ignores its options and returns a no-op, so nothing
      // reaches `onRegisterError` and nothing throws. Do not add a second
      // `import.meta.env` check there to match this one — that is two places
      // to keep in sync, and the config would stop being the answer.
      //
      // Kept for the rare case of exercising that registration plumbing
      // itself under HMR: `VITE_PWA_DEV=1 npm run dev`.
      devOptions: {
        enabled: !!process.env.VITE_PWA_DEV,
        type: 'module',
      },
    }),
    // Last: it takes every file the others have the page ask for.
    workerFirstPlugin(`(${startPage.toString()})(${JSON.stringify(TAKE_THIS_PAGE)}, ${JSON.stringify(OTHER_BUILD)})`),
  ],
});
