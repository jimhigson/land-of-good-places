/**
 * **Models arrive before the code that reads them** (`src/core/modelFile.ts`).
 *
 * A module reads its models as it evaluates, so every `import('./x')` in the
 * game becomes `loadModels([…]).then(() => import('./x'))`, over the models
 * `./x` reaches ({@link modelsReachedBy}) — the ones already read cost nothing.
 * On the dev server and in the build alike, so neither can work alone.
 *
 * And the built page preloads the models of the boot ({@link BOOT_MODULES}),
 * so they download beside the code rather than after it.
 */
import { relative } from 'node:path';
import { parseSync } from 'vite';
import { modelsReachedBy, sourceFileOf } from './modelClosure.mjs';

/**
 * What always loads before she can play: the page's entry, the game itself and
 * the park's plan and paths (`boot/parkGeneration.ts`). `check:boot-chunk`
 * measures the starting download from these.
 */
export const BOOT_DYNAMIC = ['src/main.ts', 'src/Game.ts', 'src/world/parkPlan.ts', 'src/world/pathGraph.ts'];
export const BOOT_ENTRY = 'src/bootstrap.ts';

/** @returns {import('vite').Plugin} */
export function modelFilesPlugin() {
  let root = '';
  const inRoot = (/** @type {string} */ path) => relative(root, path).split('\\').join('/');
  return {
    name: 'land-of-good-places-model-files',
    configResolved(config) {
      root = config.root;
    },
    transform(code, id) {
      const file = id.split('?')[0] ?? '';
      if (!file.startsWith(`${root}/src/`) || !/\.ts$/.test(file) || !code.includes('import(')) return null;
      /** @type {string[]} */
      const urls = [];
      let out = code;
      // From the end, so the earlier positions stay true.
      const imports = parseSync(file, code).module.dynamicImports.toSorted((a, b) => b.start - a.start);
      for (const { start, end, moduleRequest } of imports) {
        const literal = /^['"]([^'"]+)['"]$/.exec(code.slice(moduleRequest.start, moduleRequest.end));
        const target = literal && sourceFileOf(file, literal[1] ?? '');
        if (!target) continue;
        const models = modelsReachedBy([target]).map(inRoot);
        if (models.length === 0) continue;
        const names = models.map((model) => {
          if (!urls.includes(model)) urls.push(model);
          return `__model${urls.indexOf(model)}`;
        });
        out = `${out.slice(0, start)}__loadModels([${names.join(', ')}]).then(() => ${code.slice(start, end)})${out.slice(end)}`;
      }
      if (urls.length === 0) return null;
      // At the end: imports are hoisted, and no line above them moves.
      const added = urls.map((model, i) => `import __model${i} from ${JSON.stringify(`/${model}?url`)};`);
      return { code: `${out}\nimport { loadModels as __loadModels } from '/src/core/modelFile.ts';\n${added.join('\n')}\n`, map: null };
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        if (!bundle) return [];
        const boot = new Set(modelsReachedBy([BOOT_ENTRY, ...BOOT_DYNAMIC].map((entry) => `${root}/${entry}`)).map(inRoot));
        const tags = [];
        for (const file of Object.values(bundle)) {
          const source = file.type === 'asset' ? file.originalFileNames.find((name) => boot.delete(name)) : undefined;
          if (!source) continue;
          tags.push({ tag: 'link', attrs: { rel: 'preload', as: 'fetch', crossorigin: true, href: `/${file.fileName}` }, injectTo: /** @type {const} */ ('head') });
        }
        if (boot.size > 0) throw new Error(`models of the boot with no file in the build: ${[...boot].join(', ')}`);
        return tags;
      },
    },
  };
}
