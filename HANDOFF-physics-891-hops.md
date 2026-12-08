# HANDOFF — #891 hops package (branch feat/physics-891-hops)

Stopped 8 Dec 2026 on the coordinator's call. Every listed check drives the real
`Player` via `scripts/realPlayer.mts`; none imports `playerSim.mts`.

## Done (committed, pushed)
- `check-walk-metric.mts` — converted, **green** (worst radial 0.0010; red without the rescale 0.2357).
- `check-radial-hop.mts` — converted, **green** (red with up = world +Y: apex 0.8997 at 157 m).
- `measure-hop-clearance.mts` — converted; **red on a real defect**: her body walks onto walls 0.645–0.805 m with no jump (step leak, planet up only; bare body with flat up holds 0.62). Also a mid-air step lets a jump get her over ~2.0 m walls (printed, not asserted). Deliberate red: JUMP_SPEED 3.0.
- `measure-deck-fallthrough.mts` — converted; fall-through clause **green** (deepest 0.0000 m; red with unswept fall: 4.0–4.6 m). **Red on two Player walk defects** (Player.ts ~1515–1533, body.velocity round trip): at the rim she veers off a deck's side; uphill speed falls with fps (0.512 deck: 5.4 m/s @12, 2.6 @60, 1.3 @120).
- `measure-wall-tunnelling.mts` — converted, **green** (0/4096 tunnel, fling 0.103 m, deepest 0.0099 m; red with the ground move unswept: 139 tunnels, fling 0.906 m).
- `check-npc-hop.mts` — doc only (no playerSim). Not re-run since.
- `test/entities/gravity.test.ts` — header says it is the crowd's; green (25/25).
- `test/collision/hopDownhill.test.ts` — converted; **red on a real defect**: `CharacterBody.move` does `const up = this.up`, which `sweep()` re-poses to the end of the move, so `along` reads high and her fall speed is reset to the frame mean → **she falls at ~half gravity while moving** (hop down a 0.3 ramp lands 1.417 s vs 1.033 s). Copying `up` at the start of `move` makes all 20 cases green (verified, then reverted).
- New helpers: `scripts/lib/plantedBox.mts`, `scripts/lib/radialRamp.mts` (deck-fallthrough + hopDownhill), `test/collision/hopBeside.ts`.

## Left
- `test/collision/radialFallBesideLean.test.ts`, `plumbBesideRadialHop.test.ts` — rewritten on `hopBeside.ts`, **WIP, red, undiagnosed**: lean box reads push 0.536 m with set-down 0.0001 m (probably the rig's push measure, check first); uphill-face hop only 0.37 s in the air; plumb uphill face sets down 0.158 m. Plumb downhill face is clean (0.0003 m).
- `test/collision/refusedDrop.test.ts`, `dropCarried.test.ts` — **not started**; still import standing.ts exports that are gone (typecheck:test fails on them). Plan: refusedDrop → walk her at a carriage across a 0.2 m gap and off a floor towards a too-close fence: never inside anything (contactCollider), ends grounded; dropCarried → same at 68 m out with a 1 m slot; or delete where they only tested old rescues.
- `scripts/measure-walk-reach.mts` — **not started**; still imports playerSim. Plan: keep the NavGrid-vs-radial-step section; replace the marches with RealPlayer on the headless park along each bridge/facade axis (assert gets across); drop the synthetic ramp section (deck-fallthrough covers middle + 45° rim).
- `scripts/measure-cart-off-rails.mts` — not run yet (uses `new Player` as a rider only; likely fine).
- `pnpm run typecheck:test` exits 2: my four unfinished tests plus **`test/procgen/standingCars.ts`** (not mine — imports playerSim and `wedgeDepth`).
- Traps: `tsc -p .` does not check `scripts/*.mts` — run each script to catch syntax errors. Placement creep: settle 3 s before measuring.
