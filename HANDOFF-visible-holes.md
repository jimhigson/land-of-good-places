# HANDOFF: visible holes and flicker (audit follow-up)

Branch `fix/visible-holes-flicker`, worktree `.claude/worktrees/visible-holes`, from origin/main 0ef33c53.
Overseer asked for one PR fixing the 7 visible defects from the shell audit (seed 5). Do NOT touch
`src/world/train/bridges.ts` (bridge is being rebuilt in Blender elsewhere). Do not merge: visible, waits for Jim.

Audit data/scripts (never commit): `/private/tmp/claude-501/-Users-jim-dev-landOfGoodPlaces/63860b08-4a9b-4597-b7cf-7b1677887a9f/scratchpad/audit-shells/`
(`see.py`, `see_verify.py`, `scripts-copy/diag-tmp-audit-export.mts` + `diag-tmp-audit-glbhook.mjs`).

## Status
- [ ] 1 fountain basin inner wall (`src/world/Fountain.ts`)
- [ ] 2 dodgems rink rim inner band (`src/minigames/dodgems/plot.ts`)
- [ ] 3 reptile house window quads (`reptileHouse.glb`, Blender script)
- [ ] 4 castle banners single-sided
- [ ] 5 hotel suite TV see-through
- [ ] 6 hotel room wall corners coplanar (`src/world/hotel/interior.ts`)
- [ ] 7 castle deck x porch, deck x lift-car floor, window stones flush (`Shell.ts`, `castleFabric.ts`)
- [ ] before/after screenshots, measurements, control
- [ ] check, test:procgen, build; PR; CI green; report to Overseer

## Findings
