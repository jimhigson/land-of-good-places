/**
 * **The Node end of `src/core/modelFile.ts`**: a `.glb` imported by URL is read
 * from the disk, there and then. `ts-extension-resolver-register.mjs` installs
 * both halves for every script; `test/setupDeterministicMath.ts` the reader for
 * the test suite, where Vite itself answers the `?url` import.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** `x.glb?url`, `x.glb?later&url`: the import a model is asked for by. */
const MODEL = /\.glb\?(?:later&)?url$/;

/** A Node loader hook: such an import's default export is the file's own URL. */
export function loadModelUrl(url, context, next) {
  if (!MODEL.test(url)) return next(url, context);
  return { format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(url.replace(/\?.*$/, ''))};` };
}

export function installModelReader() {
  globalThis.__LGP_READ_MODEL__ = (url) => {
    // Vite's own URL for a source file is its path from the project's root.
    const path = url.startsWith('file:') ? fileURLToPath(url) : `${process.cwd()}${url.replace(/\?.*$/, '')}`;
    // Its own buffer: a small file's `Buffer` is a slice of a shared pool.
    return new Uint8Array(readFileSync(path)).buffer;
  };
}
