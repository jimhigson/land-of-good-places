# The space alien waves (feat/space-alien)

- **Why it did not wave:** `arms[1]` was turned by `rotation.z = -1.5`, which laid it *inward*, inside its own body, and the pilot sat in the saucer up to its eyes. Its hand moved 10 px on a 390 px phone, never in sight.
- **Now:** `art/sculta/space_alien.sculta` -> `pnpm run sculpt:space-alien` -> `src/art/assets/spaceAlien.glb`, painted, boned and posed by `src/art/models/spaceAlien.ts`; `friends.ts`'s `createAlienSaucer` says when it waves (as it comes nearer than 28 m; both arms once tapped).
- **Link:** `/ferris?see=alien` (any friend's id) begins the ride just before it comes up.
- **Check:** `check:ferris-sights`.
- Do not touch the booth, exit or keeper's talk: another branch has them.
