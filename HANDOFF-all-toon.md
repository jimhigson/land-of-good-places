# Everything cartoon-shaded (feat/all-toon)

- One owner: `src/art/style/materials.ts` (`toonMaterial`, `groundMaterial`, option `glow`). `src/art/style/notToon.ts` holds the reasons for what is left out.
- `glow` is a `TOON_GLOW` define added to three's `emissivemap_fragment` chunk: `emissive` becomes the share of the surface's own colour it gives out. `GlowMaterial` is a class so `clone()` keeps the define.
- `scripts/check-all-toon.mts` lists every file that leaves something out.
- The outlines branch (#1117) makes `ShaderMaterial`s of its own: wrap them in `notToon('ink', …)` and add the file to that list.
- The telly's glass still passes its finished picture straight through (`picture`).
- Pictures and scripts: `/private/tmp/claude-501/s/721454580087/scratchpad/all-toon/` (`shoot.mjs <port> <dir>` against a dev server).
