/**
 * **Which models a module needs the moment it runs**: every `.glb?url` imported
 * anywhere in what it statically imports. One owner for the build's plugin
 * (`modelFilesPlugin.mjs`) and for `check:boot-chunk`.
 *
 * `import type` is not followed, nor an `import()`; a `?later&url` model is
 * fetched by its own part (`src/core/modelFile.ts`) and is not counted.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseSync } from 'vite';

/** @type {Map<string, { stamp: number, imports: string[], models: string[] }>} */
const known = new Map();

/** The `.ts` file a relative specifier means, or null for anything else. @param {string} from @param {string} spec */
export function sourceFileOf(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  for (const candidate of [base, `${base}.ts`, `${base}/index.ts`]) {
    if (/\.ts$/.test(candidate) && existsSync(candidate)) return candidate;
  }
  return null;
}

/** @param {string} file */
function facts(file) {
  const stamp = statSync(file).mtimeMs;
  const had = known.get(file);
  if (had?.stamp === stamp) return had;
  const imports = [];
  const models = [];
  for (const node of parseSync(file, readFileSync(file, 'utf8')).program.body) {
    if (node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration' && node.type !== 'ExportAllDeclaration') continue;
    if (!node.source || ('importKind' in node && node.importKind === 'type') || ('exportKind' in node && node.exportKind === 'type')) continue;
    const spec = String(node.source.value);
    if (/\.glb\?url$/.test(spec)) models.push(resolve(dirname(file), spec.replace(/\?.*$/, '')));
    else if (/\.glb\b/.test(spec) && !/\.glb\?later&url$/.test(spec)) throw new Error(`${file}: a model is imported as x.glb?url or x.glb?later&url, not ${spec}`);
    const target = sourceFileOf(file, spec);
    if (target) imports.push(target);
  }
  const found = { stamp, imports, models };
  known.set(file, found);
  return found;
}

/** Absolute paths, sorted. @param {readonly string[]} entries absolute paths of source modules @returns {string[]} */
export function modelsReachedBy(entries) {
  const seen = new Set(entries);
  const models = new Set();
  const queue = [...entries];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    const { imports, models: own } = facts(file);
    for (const model of own) models.add(model);
    for (const next of imports) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return [...models].sort();
}
