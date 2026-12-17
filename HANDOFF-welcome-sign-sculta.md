# HANDOFF — welcome sign remodelled in Sculta (PR #931, branch fix/welcome-sign)

Jim, 17 Dec 2026: "why do the posts go through its face? Maybe model this in our
new software ... to look less weird and also more fun". He replied "new sign also
looking better" to the studio render, which is posted on #931.

## State

- **Done and pushed.**
  - `art/sculta/welcome_sign.sculta`, the source. Its header has the build command; always run `pnpm dlx sculta-3d@0.4.7`.
  - `src/art/assets/welcomeSign.glb` and `welcomeSignGlb.ts`, rebuilt with `pnpm run pack:welcome-sign`.
  - `src/art/models/welcomeSign.ts`: colours, the colliders per node, and the board's UVs.
  - `Entrance.buildWelcomeSign` loads the model. Its footprint sampler reads `WELCOME_SIGN_REACH_X/Z`.
  - ASSET_MANIFEST entry 50 (renumbered in the 17 Dec batch merge: the Sky Cruiser car took 49).
- Looked at in headless Chromium on the canonical seed, from the front and from behind. Both faces read correctly.
- Camera for a close front view on the default park:
  `/view?camPos=13.29,-6.15,63.36&camDir=-0.705,0.140,-0.696&timeOfDay=12:00`.
  The sign stands at (6.5, 56) there.

## Decisions

- Board 4.4 × 1.9 m, as in #931, so the lettering is unchanged. The posts stand 0.1 m clear of it, and the whole sign reaches ±2.80 m (it was ±2.25 m).
- The board is now solid (a box), which it never was before. Its underside is at 1.6 m, below `KID_HEIGHT`, so she walks round the sign rather than under it.
- No bevel on the board, because smoothed normals would shade a gradient across the words.

## Open

- Targeted checks: typecheck:test, check:collider-fit, check:coplanar and test:procgen. Results are in the PR comment once they have run. Let CI be the full gate.
