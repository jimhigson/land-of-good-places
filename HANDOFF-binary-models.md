# Binary models

Models are files, fetched as bytes. `src/core/modelFile.ts` owns loading.
`scripts/lib/modelFilesPlugin.mjs` fetches what an `import()` reaches before it
runs. `scripts/lib/modelReader.mjs` reads them in Node. `pnpm run models`
replaces every `pack:*`.

- Late models import as `?later&url` and are fetched by their plain name, or
  the worker does not find them offline (it did not, at first).
- Compressed, the old text cost about what the raw files do not: the host must
  compress `.glb`. Check `content-encoding` on a preview after any host change.

## State, 26 Dec 14:40

- Compression proven on the preview: all 43 models arrive brotli-compressed, 3.0 MB in all (8.0 raw), because `public/_headers` names a type Cloudflare compresses.
- Red in CI and red the same on main: check:pow-operator, check:ground-claims, check:update-keeps-place, check:hotel, check:library, check:reptile-house, check:rail-race.
- `test/modelFile.test.ts` had to be listed in `test/procgenShards.ts`.
