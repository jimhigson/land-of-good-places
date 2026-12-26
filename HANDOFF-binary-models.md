# Binary models

Models are files, fetched as bytes. `src/core/modelFile.ts` owns loading.
`scripts/lib/modelFilesPlugin.mjs` fetches what an `import()` reaches before it
runs. `scripts/lib/modelReader.mjs` reads them in Node. `pnpm run models`
replaces every `pack:*`.

- Late models import as `?later&url` and are fetched by their plain name, or
  the worker does not find them offline (it did not, at first).
- Compressed, the old text cost about what the raw files do not: the host must
  compress `.glb`. Check `content-encoding` on a preview after any host change.
