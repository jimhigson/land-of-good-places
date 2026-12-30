/**
 * **`check:boot-chunk` — the park starts on what the park needs, and nothing
 * else.**
 *
 * On 12 Nov 2026 main went red: #739 (the den, the dragon, the cat) and #745
 * (super-speed) landed together and the one `Game` chunk, which carried every
 * interior and every mini-game, grew to 4.2 MB — past the service worker's
 * precache limit, so workbox refused the build and the deploy with it. Jim's
 * ruling: *"all interiors should be loaded on-demand on entering that room,
 * same for all sub-games etc such as the space ferris wheel"* — and **not** a
 * bigger limit (`src/boot/precacheLimit.ts`).
 *
 * This builds the real bundle (the project's own `vite.config.ts`, every
 * plugin, into a temporary directory) and asserts, on what was emitted:
 *
 * 1. **No listed lazy module is in the boot set** ({@link LAZY_MODULES}). The
 *    boot set is every chunk the page loads before the park is playable: the
 *    HTML entry, the chunks it imports statically, and the chunks of the
 *    dynamic imports the boot always makes ({@link BOOT_DYNAMIC}), closed over
 *    their static imports — and the model files those modules read as they
 *    start, which are downloaded before she can play as the code is. A static import added anywhere on that path that
 *    reaches an interior pulls it back in, and this names the module.
 * 2. **The boot set is within budget** — every boot chunk under
 *    {@link BOOT_CHUNK_BUDGET} and the whole set under {@link BOOT_SET_BUDGET},
 *    both comfortably below the precache limit, so growth is caught as a red
 *    check on the PR that causes it rather than as a refused deploy later.
 * 3. **Every emitted chunk is precached** — under the limit and named in the
 *    generated `sw.js` — so a room loaded on demand still opens offline after
 *    the first visit, and no lazy chunk can 404 after an update (the old
 *    worker keeps serving its own precache until `UpdateGate` swaps it).
 *
 * **Controls, every run:** every {@link BOOT_DYNAMIC} facade must be found
 * (else the boot set is being measured from the wrong place), and every
 * {@link LAZY_MODULES} entry must be found in *some* emitted chunk (else the
 * list names a file that moved, and its clause asserts nothing — that is
 * printed, and fails).
 *
 * `--report` prints the twenty-five biggest modules in the boot set, which is
 * where to look next when the budget bites.
 */
import { globSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { build, type Plugin } from 'vite';
import { PRECACHE_FILE_LIMIT_BYTES } from '../src/boot/precacheLimit.ts';
import { overBudget, MODEL_BUDGET_KB, MODEL_DIR } from './lib/modelBudgets.mts';
import { modelsReachedBy } from './lib/modelClosure.mjs';
import { BOOT_DYNAMIC, BOOT_ENTRY } from './lib/modelFilesPlugin.mjs';
import { START_PARTS } from '../src/startParts.ts';
import { LATER_PARTS } from '../src/world/laterParts.ts';
import { LAZY_INTERIORS } from '../src/world/interiors.ts';

const root = process.cwd();

/**
 * Modules that belong to an interior, a reader or a mini-game, and must load
 * only when she goes in. Each one is the root of something entered: the place
 * its dynamic `import()` points, or the heavy kit behind it.
 */
const LAZY_MODULES = [
  // The mall's stalls, with the castle's interior: their goods and keepers are in the boot.
  'src/art/models/mallStalls.ts',
  // Asking a pet to join her — fetched a few seconds into play (`petInvite/invites.ts`' `PET_INVITE`).
  'src/world/petInvite/scene.ts',
  'src/world/petInvite/shot.ts',
  // Her selfie camera — the first time she takes one (`Game.takeSelfie`).
  'src/selfie/Selfie.ts',
  // Drawing her own T-shirt — the first time she does (`openDrawShirt`).
  'src/drawShirt/DrawShirt.ts',
  // The pets' clothes — the first time a pet has something on (`petClothes.ts`' `PET_CLOTHES`).
  'src/art/models/petClothesKit.ts',
  // Everything anybody eats, bite by bite — with the rooms that have it (the castle, the hotel, the Reptile House).
  'src/art/models/foods.ts',
  // The book reader and its pictures — on opening a book (`LazyBookReader`).
  'src/world/library/reader/BookReader.ts',
  'src/world/library/reader/owlBook.ts',
  'src/world/library/reader/pagePictures.ts',
  'src/world/library/reader/storyProps.ts',
  // The dragon's long book: its words, its drawings and its pages, on opening it (`longBookFiles.ts`).
  'src/world/library/reader/longBookFiles.ts',
  'src/world/library/longBooks/doNotFeedTheTroll/story.txt?raw',
  'src/world/library/longBooks/doNotFeedTheTroll/drawings/cover.webp?inline',
  // The Reptile House's hall floor and the kits it alone is drawn from (`world/interiors.ts`).
  'src/world/reptileHouse/hall.ts',
  'src/world/reptileHouse/exhibits.ts',
  'src/world/reptileHouse/planting.ts',
  'src/world/reptileHouse/stall.ts',
  'src/world/reptileHouse/tortoiseRide.ts',
  // The Library's reading room and secret den — the room's piece of the Library
  // kit, the den's kit, the furniture, the owl, the dragon and the cat
  // (`world/interiors.ts`'s `LIBRARY_ROOM`). The building stays in the boot.
  'src/world/library/room.ts',
  'src/world/library/roomShell.ts',
  'src/world/library/furnish.ts',
  'src/world/library/LibraryOwl.ts',
  'src/world/library/LibraryDen.ts',
  'src/world/library/LibraryCat.ts',
  'src/world/library/secretShelf.ts',
  'src/art/models/libraryRoomAssets.ts',
  'src/art/models/libraryRoomKit.ts',
  'src/art/models/libraryCreatures.ts',
  'src/art/models/libraryFaces.ts',
  'src/art/models/libraryDenAssets.ts',
  'src/art/models/libraryDenKit.ts',
  'src/world/library/DragonsBook.ts',
  'src/art/models/dragonsBook.ts',
  // The Adventures of Keeb-Kerb (#791): its game, fetched behind the curtain by
  // `keebKerb/api.ts`'s `loadKeebKerb`. Only `api.ts` and `look.ts` may load at boot.
  'src/minigames/keebKerb/KeebKerb.ts',
  'src/minigames/keebKerb/sim.ts',
  'src/minigames/keebKerb/levels.ts',
  'src/minigames/keebKerb/view.ts',
  'src/minigames/keebKerb/hero.ts',
  'src/minigames/keebKerb/props.ts',
  'src/minigames/keebKerb/hud.ts',
  'src/minigames/keebKerb/controls.ts',
  'src/minigames/keebKerb/tuning.ts',
  'src/minigames/keebKerb/abilities.ts',
  'src/minigames/keebKerb/trinkets.ts',
  'src/minigames/keebKerb/outfits.ts',
  'src/minigames/keebKerb/build.ts',
  'src/minigames/keebKerb/personas.ts',
  // The Artist's figure: its reader, its builder, its runtime tables, and the
  // packed files themselves (1.4 MB and 305 KB), which load with the game (the
  // hero) or once she owns it (the pet), never at boot.
  'src/minigames/keebKerb/glbAsset.ts',
  'src/minigames/keebKerb/glbFigure.ts',
  'src/minigames/keebKerb/figureKit.ts',
  'src/minigames/keebKerb/gameKit.ts',
  'src/art/assets/keebKerbPersonas.json',
  // The Space Ferris Wheel's sky show, built on boarding (`world/ferrisWheel/show.ts`).
  'src/world/ferrisWheel/show.ts',
  'src/minigames/ferrisWheel/space.ts',
  'src/minigames/ferrisWheel/sparks.ts',
  'src/world/ferrisWheel/clouds.ts',
  // The fireworks show, fetched as she nears the picnic area (`world/fireworks/show.ts`).
  'src/world/fireworks/show.ts',
  'src/world/fireworks/programme.ts',
  'src/world/fireworks/pictures.ts',
  'src/world/fireworks/shots.ts',
  'src/world/fireworks/sounds.ts',
  'src/world/fireworks/sparks.ts',
  'src/world/fireworks/WatchingCrowd.ts',
  // The parachute jump and its pack, fetched as she nears the balloon (`world/balloon/parachutePart.ts`).
  'src/world/balloon/parachuteKit.ts',
  'src/world/balloon/ParachuteJump.ts',
  'src/world/balloon/herPack.ts',
  'src/art/models/parachutePack.ts',
  // The Land Hotel's inside, and the inside half of its kit (`world/interiors.ts`).
  'src/world/hotel/interior.ts',
  'src/world/hotel/dressing.ts',
  'src/world/hotel/cinematic.ts',
  'src/art/models/hotelInsideKit.ts',
  // The castle's interior and the kit it alone is drawn from (`world/interiors.ts`'s `CASTLE_INTERIOR`).
  'src/world/building/castleInterior.ts',
  'src/world/building/castleFurniture.ts',
  'src/world/building/castleDecor.ts',
  'src/world/building/castleLighting.ts',
  'src/world/building/greatHallBanquet.ts',
  'src/art/models/castleAssets.ts',
  // The arcade's room, its cabinets and the kit they are drawn from
  // (`world/interiors.ts`'s `ARCADE_ROOM`). The building stays in the boot,
  // but for its `.glb`, fetched with the game (`world/arcade/exteriorModel.ts`).
  'src/world/arcade/room.ts',
  'src/art/models/arcadeRoomAssets.ts',
  // The arcade's claw machine (#825): its model, its game, its close-up and its screen, built with the room.
  'src/world/arcade/clawMachine.ts',
  'src/world/arcade/clawGame.ts',
  'src/world/arcade/clawCamera.ts',
  'src/world/arcade/clawHud.ts',
  'src/world/arcade/clawPrize.ts',
  'src/art/models/clawMachineAssets.ts',
  'src/art/models/clawMachineStyles.ts',
  // The planetarium's room, its show, and the stars themselves.
  'src/world/planetarium/room.ts',
  'src/world/planetarium/show.ts',
  'src/world/planetarium/figures.ts',
  'src/world/stars/starData.ts',
  // The Sky Cruiser's car model: fetched with the game, not in the boot set
  // (`world/coaster/cruiserCarModel.ts`).
  'src/art/models/cruiserCar.ts',
  // Its station's model, the same way (`world/coaster/cruiserStationModel.ts`).
  'src/art/models/cruiserStation.ts',
  // The ferris wheel's ticket kiosk model: fetched with the game, not in the boot
  // set (`minigames/ferrisWheel/kioskModel.ts`).
  'src/art/models/ferrisKiosk.ts',
  // The ticket booths' (`world/ticketBooth/model.ts`).
  'src/art/models/ticketBooth.ts',
  // The spooky house's outside and the welcome sign, the same way
  // (`world/spookyHouse/model.ts`, `world/entrance/welcomeSignModel.ts`).
  'src/art/models/spookyHouse.ts',
  'src/art/models/keebHouse.ts',
  'src/art/models/chipStall.ts',
  'src/art/models/sauceBottles.ts',
  'src/art/models/welcomeSign.ts',
  // Mini-games behind a stall's curtain (`MiniGameHost`).
  'src/minigames/dodgems/Dodgems.ts',
  'src/minigames/waterFight/WaterFight.ts',
  'src/minigames/spookyHouse/SpookyHouse.ts',
  'src/minigames/keebStories/KeebStories.ts',
  // The Cute-o-dex's 3D shelf, fetched the first time the book opens
  // (`CuteODex.ensureShelf`): its scene, its layout, its painting and its
  // scrolling. The book itself — the pill, the count, the reveal — stays.
  'src/ui/DexShelfView.ts',
  'src/ui/dexShelfLayout.ts',
  'src/ui/dexShelfPaint.ts',
  'src/ui/dexShelfScroll.ts',
];

/**
 * Models that must not be in the starting download: what only a room, a ride
 * or a mini-game draws, and what is fetched beside the game as a part of its
 * own (`src/startParts.ts`), or after it (`src/world/laterParts.ts`).
 */
const LAZY_MODELS = [
  'arcade.glb',
  'arcadeRoom.glb',
  'castle.glb',
  'clawMachine.glb',
  'cruiserCar.glb',
  'cruiserStation.glb',
  'doorframes.glb',
  'ferrisCarParts.glb',
  'ferrisKiosk.glb',
  'glasses.glb',
  'hotelInside.glb',
  'keebDinner.glb',
  'keebHouse.glb',
  'keebStories.glb',
  'chipStall.glb',
  'sauceBottles.glb',
  'keebKerb.glb',
  'keebKerbLow.glb',
  'libraryDen.glb',
  'libraryRoom.glb',
  'parachutePack.glb',
  'petClothes.glb',
  'petHats.glb',
  'planetarium.glb',
  'reptileCases.glb',
  'reptileCreatures.glb',
  'reptileHouse.glb',
  'reptileNoodle.glb',
  'reptilePlants.glb',
  'reptileStall.glb',
  'slideSteps.glb',
  'spookyHouse.glb',
  'storyProps.glb',
  'ticketBooth.glb',
  'toyBalloons.glb',
  'wardrobe.glb',
  'welcomeSign.glb',
  'wheelchair.glb',
];

const MiB = 1024 * 1024;
/** No single boot chunk above this: three-fifths of the precache limit. */
const BOOT_CHUNK_BUDGET = Math.round(PRECACHE_FILE_LIMIT_BYTES * 0.6);
/** The whole boot set: every chunk, and every model file they read as they start. */
const BOOT_SET_BUDGET = Math.round(5 * MiB);

/**
 * **Lazy kits**: what two lazy chunks both need, as one chunk of its own that
 * each reaches only with `await import()` of the kit's entry (through a
 * `chunkPart`), so it is fetched, and retried, like any lazy chunk. Every
 * module a kit holds must be in the chunk of its entry (or in the boot, which
 * is loaded before anything lazy: the keychain puts Keeb-Kerb's primitive
 * figure and ears there), and that chunk must be a dynamic entry named after
 * it. A static import of one of them from either
 * side splits it into a third chunk the two share: clause 4 fails on that, and
 * this names which kit module escaped.
 */
const LAZY_KITS = [
  {
    // Keeb-Kerb's reader, builder, tables and ear tuning: the game (#791, through
    // `gameKit.ts`) and the pet (#801).
    entry: 'src/minigames/keebKerb/figureKit.ts',
    holds: [
      'src/minigames/keebKerb/glbAsset.ts',
      'src/minigames/keebKerb/glbFigure.ts',
      'src/minigames/keebKerb/tuning.ts',
      'src/minigames/keebKerb/earChain.ts',
      'src/minigames/keebKerb/figure.ts',
      'src/minigames/keebKerb/look.ts',
      'src/art/assets/keebKerbPersonas.json',
    ],
  },
];

interface ChunkFacts {
  readonly fileName: string;
  readonly bytes: number;
  readonly imports: readonly string[];
  readonly dynamicImports: readonly string[];
  readonly isEntry: boolean;
  readonly isDynamicEntry: boolean;
  readonly modules: ReadonlyMap<string, number>;
}

/** Model file (`pets.glb`) → what the build wrote for it. */
const modelFiles = new Map<string, { readonly fileName: string; readonly bytes: number }>();

function capture(into: Map<string, ChunkFacts>): Plugin {
  return {
    name: 'check-boot-chunk-capture',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'chunk') {
          const source = output.originalFileNames.find((name) => name.endsWith('.glb'));
          if (source) modelFiles.set(basename(source), { fileName, bytes: output.source.length });
          continue;
        }
        into.set(fileName, {
          fileName,
          bytes: Buffer.byteLength(output.code),
          imports: output.imports,
          dynamicImports: output.dynamicImports,
          isEntry: output.isEntry,
          isDynamicEntry: output.isDynamicEntry,
          modules: new Map(
            Object.entries(output.modules).map(([id, info]) => [relative(root, id), info.renderedLength]),
          ),
        });
      }
    },
  };
}

const kb = (bytes: number): string => `${(bytes / 1024).toFixed(0)} KB`;

const outDir = mkdtempSync(join(tmpdir(), 'check-boot-chunk-'));
const chunks = new Map<string, ChunkFacts>();
const failures: string[] = [];
try {
  await build({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir, emptyOutDir: true },
    plugins: [capture(chunks)],
  });

  // ---------------------------------------------------------- the boot set
  // By the chunk that *holds* the module, not the chunk it is the facade of:
  // the bundler merges a dynamic entry into a shared chunk freely, and a chunk
  // that holds one has no facade.
  const byModule = new Map<string, ChunkFacts>();
  for (const chunk of chunks.values()) for (const id of chunk.modules.keys()) byModule.set(id, chunk);
  const boot = new Set<string>();
  const queue: string[] = [];
  for (const chunk of chunks.values()) if (chunk.isEntry) queue.push(chunk.fileName);
  for (const facade of BOOT_DYNAMIC) {
    const chunk = byModule.get(facade);
    if (!chunk) failures.push(`control: no chunk holds ${facade} — the boot set is measured from the wrong place`);
    else queue.push(chunk.fileName);
  }
  if (queue.length === 0) failures.push('control: no entry chunk at all');
  while (queue.length > 0) {
    const name = queue.pop() as string;
    if (boot.has(name)) continue;
    boot.add(name);
    for (const next of chunks.get(name)?.imports ?? []) queue.push(next);
  }

  const bootModules = new Map<string, { bytes: number; chunk: string }>();
  let bootBytes = 0;
  for (const name of boot) {
    const chunk = chunks.get(name) as ChunkFacts;
    bootBytes += chunk.bytes;
    for (const [id, bytes] of chunk.modules) bootModules.set(id, { bytes, chunk: name });
  }

  // The models those modules read as they start: downloaded before she can
  // play exactly as the code is, so they are the boot set's as much as it is.
  const bootModels: { readonly name: string; readonly bytes: number }[] = [];
  for (const path of modelsReachedBy([BOOT_ENTRY, ...BOOT_DYNAMIC].map((entry) => join(root, entry)))) {
    const name = basename(path);
    const file = modelFiles.get(name);
    if (!file) {
      failures.push(`control: the boot reads ${name}, and the build wrote no file for it`);
      continue;
    }
    bootModels.push({ name, bytes: file.bytes });
    bootBytes += file.bytes;
  }
  if (bootModels.length === 0) failures.push('control: found no model in the boot set — this counts none of them');

  // ------------------------------------------------- 1. nothing lazy at boot
  for (const lazy of LAZY_MODELS) {
    if (!modelFiles.has(lazy)) failures.push(`control: the build wrote no ${lazy} — the list names a model that moved`);
    if (bootModels.some((model) => model.name === lazy)) failures.push(`${lazy} is in the starting download — something on the boot path reads it as it starts`);
  }
  const everyModule = new Set<string>();
  for (const chunk of chunks.values()) for (const id of chunk.modules.keys()) everyModule.add(id);
  for (const lazy of LAZY_MODULES) {
    if (!everyModule.has(lazy)) {
      failures.push(`control: ${lazy} is in no chunk at all — the list names a file that moved, and this clause asserts nothing for it`);
      continue;
    }
    const where = bootModules.get(lazy);
    if (where) {
      failures.push(
        `${lazy} is in the boot set (chunk ${where.chunk}) — something on the boot path imports it statically; ` +
          'it must load only on entry, through its dynamic import()',
      );
    }
  }

  // ------------------------------------------------------------ 2. budgets
  const bootList = [...boot].map((name) => chunks.get(name) as ChunkFacts).sort((a, b) => b.bytes - a.bytes);
  for (const chunk of bootList) {
    if (chunk.bytes > BOOT_CHUNK_BUDGET) {
      failures.push(`boot chunk ${chunk.fileName} is ${kb(chunk.bytes)}, over the ${kb(BOOT_CHUNK_BUDGET)} budget`);
    }
  }
  if (bootBytes > BOOT_SET_BUDGET) {
    failures.push(`the boot set is ${kb(bootBytes)}, over the ${kb(BOOT_SET_BUDGET)} budget`);
  }

  // ------------------------- the page asks for the boot, and only by `preload`
  // A dropped `modulepreload` fails its module for the life of the page (`lib/earlyGamePlugin.mjs`).
  const links = readFileSync(join(outDir, 'index.html'), 'utf8').match(/<(?:link|script)\b[^>]*>/g) ?? [];
  const modulePreloads = links.filter((link) => /rel="modulepreload"/.test(link)).length;
  if (modulePreloads > 0) failures.push(`the page has ${modulePreloads} modulepreload links: one the browser drops is a module that can never load, and the park does not open`);
  // What opens the page again when its own first script is dropped, and before that script.
  const written = readFileSync(join(outDir, 'index.html'), 'utf8');
  const again = written.indexOf("'lgp-opened-again'");
  if (again < 0 || again > written.indexOf('<script type="module"')) failures.push('nothing in the page, before its first script, opens it again when that script is dropped');
  for (const name of boot) {
    const asked = links.some((link) => link.includes(`"/${name}"`) && (link.startsWith('<script') || /rel="preload"[^>]*as="script"[^>]*crossorigin/.test(link)));
    if (!asked) failures.push(`the page does not ask for the boot chunk ${name} at once`);
  }

  // --------------------------- 4. every lazy chunk can be fetched again
  // A lazy chunk is retried under a fresh URL after a failed fetch
  // (`src/world/lazyChunks.ts`), which only recovers it if nothing it imports
  // can have failed too: so it may import only boot chunks, which are loaded
  // before anything is entered. A chunk shared by two lazy ones breaks that.
  for (const chunk of chunks.values()) {
    if (boot.has(chunk.fileName) || !chunk.isDynamicEntry) continue;
    for (const dep of chunk.imports) {
      if (!boot.has(dep)) {
        failures.push(
          `lazy chunk ${chunk.fileName} imports ${dep}, which is not in the boot — if ${dep} ever fails to fetch, ` +
            `${chunk.fileName} can never be loaded again that session (put what ${dep} holds in the boot)`,
        );
      }
    }
  }
  // ------------------------------------------- 5. each lazy kit is one chunk
  for (const kit of LAZY_KITS) {
    const home = byModule.get(kit.entry);
    const stem = kit.entry.replace(/^.*\//, '').replace(/\.ts$/, '');
    if (!home) {
      failures.push(`control: no chunk holds the kit ${kit.entry} — this clause asserts nothing for it`);
      continue;
    }
    if (!home.isDynamicEntry || !home.fileName.includes(stem)) {
      failures.push(`the kit ${kit.entry} is in ${home.fileName}, which is not its own dynamic chunk — something imports it statically`);
    }
    for (const held of kit.holds) {
      const where = byModule.get(held);
      if (where !== home && !(where && boot.has(where.fileName))) {
        failures.push(
          `${held} is in ${where?.fileName ?? 'no chunk'}, not the kit's ${home.fileName} — something reaches it with a static import ` +
            `instead of through ${kit.entry}`,
        );
      }
    }
  }

  // Every `chunkPart(name, source, () => import(spec))` names, as `source`, the
  // module it imports, and the build wrote a chunk for it into the map a retry
  // reads (`lazy-chunks-<version>.json`).
  const mapFile = readdirSync(outDir).find((name) => /^lazy-chunks-.*\.json$/.test(name));
  const lazyMap: Record<string, string> = mapFile ? JSON.parse(readFileSync(join(outDir, mapFile), 'utf8')) : {};
  if (!mapFile) failures.push('control: the build wrote no lazy-chunks-<version>.json — a retry would find no chunk');
  const CALL = /chunkPart<[^>]*>\(\s*'[^']*',\s*'([^']+)',\s*\(\)\s*=>\s*import\('([^']+)'\)/g;
  let calls = 0;
  for (const file of globSync('src/**/*.ts', { cwd: root })) {
    for (const match of readFileSync(join(root, file), 'utf8').matchAll(CALL)) {
      calls += 1;
      const [, source, spec] = match as unknown as [string, string, string];
      const imported = relative(root, resolve(dirname(join(root, file)), spec)) + '.ts';
      if (imported !== source) failures.push(`${file}: chunkPart names ${source} but imports ${imported}`);
      if (!lazyMap[source]) failures.push(`${file}: chunkPart ${source} has no chunk in the build's lazy chunk map`);
    }
  }
  if (calls === 0) failures.push('control: found no chunkPart call in src/ — the clause above asserts nothing');

  // ---------------------------------------------------- 3. all precached
  const sw = readFileSync(join(outDir, 'sw.js'), 'utf8');
  let lazyBytes = 0;
  for (const chunk of chunks.values()) {
    if (!boot.has(chunk.fileName)) lazyBytes += chunk.bytes;
    if (chunk.bytes > PRECACHE_FILE_LIMIT_BYTES) {
      failures.push(`${chunk.fileName} is ${kb(chunk.bytes)}, over the precache limit — it would not work offline`);
    }
    if (!sw.includes(`"${chunk.fileName}"`)) {
      failures.push(`${chunk.fileName} is not in sw.js's precache manifest — loaded on demand, it would 404 offline`);
    }
  }

  const page = readFileSync(join(outDir, 'index.html'), 'utf8');
  // The page names every chunk of the boot, and the physics engine, so none waits to be heard of by the one before it (`lib/earlyGamePlugin.mjs`).
  for (const fileName of boot) if (!page.includes(fileName)) failures.push(`${fileName} is in the boot set and the page does not ask for it: on a slow connection it is fetched only when the boot comes to it`);
  if (!/rapier_wasm3d_bg[^"]*\.wasm/.test(page)) failures.push('the page does not ask for the physics engine');
  let lazyModelBytes = 0;
  for (const [name, file] of modelFiles) {
    const inBoot = bootModels.some((model) => model.name === name);
    if (!inBoot) lazyModelBytes += file.bytes;
    if (!sw.includes(`"${file.fileName}"`)) failures.push(`${file.fileName} is not in sw.js's precache manifest — it would not open offline`);
    if (page.includes(file.fileName) !== inBoot) failures.push(`${name} is ${inBoot ? 'not ' : ''}preloaded by the page, and is ${inBoot ? '' : 'not '}in the boot set`);
    const wrong = overBudget(name, statSync(join(root, MODEL_DIR, name)).size);
    if (wrong) failures.push(wrong);
  }
  for (const name of Object.keys(MODEL_BUDGET_KB)) if (!modelFiles.has(name)) failures.push(`control: ${name} is listed, and the build wrote no file for it`);

  // -------------------------- 6. everything the start waits for, weighed whole
  // The boot set is the code and models the page reads as it starts. She waits
  // for more than that: the parts the park is built with, the physics engine,
  // the far shapes and her park's own file.
  const start = new Set(['index.html', ...boot, ...bootModels.map((model) => modelFiles.get(model.name)!.fileName)]);
  /** The built files a part's own files (`LazyPart.files`) mean: a chunk, all it imports and the models it reads, or a model. */
  const builtFor = (sources: readonly string[]): string[] => {
    const found: string[] = [];
    for (const source of sources) {
      if (/\.glb$/.test(source)) {
        const model = modelFiles.get(basename(source));
        if (model) found.push(model.fileName);
        else failures.push(`control: the build wrote no file for ${source}`);
        continue;
      }
      const chunk = byModule.get(source);
      if (!chunk) {
        failures.push(`control: no chunk holds ${source}`);
        continue;
      }
      const wanted = [chunk.fileName];
      for (const name of wanted) for (const next of chunks.get(name)?.imports ?? []) if (!wanted.includes(next)) wanted.push(next);
      found.push(...wanted);
      for (const path of modelsReachedBy([join(root, source)])) found.push(modelFiles.get(basename(path))!.fileName);
    }
    return found;
  };
  for (const part of [...START_PARTS, ...LATER_PARTS, ...LAZY_INTERIORS]) if (part.files.length === 0) failures.push(`control: ${part.name} does not say what it is fetched from, so it is not weighed`);
  const pageItself = new Set(start);
  for (const file of START_PARTS.flatMap((part) => builtFor(part.files))) start.add(file);
  const assets = readdirSync(join(outDir, 'assets')).map((name) => `assets/${name}`);
  const parks = readdirSync(join(outDir, 'parks')).map((name) => `parks/${name}`);
  const park = parks.toSorted((a, b) => statSync(join(outDir, b)).size - statSync(join(outDir, a)).size)[0];
  for (const [what, file] of [
    ['the physics engine', assets.find((name) => /rapier_wasm3d_bg.*\.wasm$/.test(name))],
    ["the physics engine's own code", [...chunks.values()].find((chunk) => [...chunk.modules.keys()].some((id) => id.includes('@dimforge/rapier3d-compat')))?.fileName],
    ['the far shapes', assets.find((name) => /farShapes.*\.json$/.test(name))],
    ['the biggest park', park],
  ] as const) {
    if (file) start.add(file);
    else failures.push(`control: the build has no file for ${what}`);
  }
  const weigh = (names: Iterable<string>): { raw: number; sent: number } => {
    let raw = 0;
    let sent = 0;
    for (const name of names) {
      const bytes = readFileSync(join(outDir, name));
      raw += bytes.length;
      // As the host sends it, near enough.
      sent += brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length;
    }
    return { raw, sent };
  };
  const later = [...chunks.keys(), ...[...modelFiles.values()].map((file) => file.fileName)].filter((name) => !start.has(name));
  const [startWeight, laterWeight] = [weigh(start), weigh(later)];
  for (const part of [...LATER_PARTS, ...LAZY_INTERIORS]) {
    const slipped = builtFor(part.files).filter((file) => start.has(file) && !pageItself.has(file));
    if (slipped.length > 0) failures.push(`${part.name} comes after the start, and the start waits for ${slipped.join(', ')}`);
  }
  const words = ({ raw, sent }: { raw: number; sent: number }): string => `${kb(raw)}, ${kb(sent)} as sent`;
  process.stderr.write(
    `check:boot-chunk: all she waits for: ${start.size} files, ${words(startWeight)}; fetched after that: ${later.length} files, ${words(laterWeight)}\n`,
  );

  process.stderr.write(
    `check:boot-chunk: boot set ${boot.size} chunks and ${bootModels.length} models, ${kb(bootBytes)} (budget ${kb(BOOT_SET_BUDGET)}); ` +
      `largest ${bootList[0]?.fileName} ${kb(bootList[0]?.bytes ?? 0)} (budget ${kb(BOOT_CHUNK_BUDGET)}); ` +
      `${chunks.size - boot.size} lazy chunks, ${kb(lazyBytes)}, and the ${modelFiles.size - bootModels.length} models not in it, ${kb(lazyModelBytes)}; ${LAZY_MODULES.length} lazy modules asserted; ` +
      `${calls} chunkPart sources matched to the build's map; ${LAZY_KITS.length} lazy kit(s) each one chunk\n`,
  );
  for (const chunk of bootList) process.stderr.write(`  boot  ${kb(chunk.bytes).padStart(8)}  ${chunk.fileName}\n`);
  for (const model of [...bootModels].sort((a, b) => b.bytes - a.bytes)) process.stderr.write(`  boot  ${kb(model.bytes).padStart(8)}  ${model.name}\n`);
  if (process.argv.includes('--report')) {
    const lazyList = [...chunks.values()].filter((c) => !boot.has(c.fileName)).sort((a, b) => b.bytes - a.bytes);
    for (const chunk of lazyList) process.stderr.write(`  lazy  ${kb(chunk.bytes).padStart(8)}  ${chunk.fileName}\n`);
    process.stderr.write('biggest modules in the boot set (rendered, before minification):\n');
    for (const [id, { bytes }] of [...bootModules].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 40)) {
      process.stderr.write(`  ${kb(bytes).padStart(8)}  ${id}\n`);
    }
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log('check:boot-chunk: ok');
