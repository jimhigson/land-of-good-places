# HANDOFF — #814 (vault resolve chain)

Branch `fix/vault-resolve-chain`, worktree `.claude/worktrees/vault-resolve`, off main 97853385.
#820 (#813, the bridge plinth) is HELD until this lands: its plinth makes this reachable by real jumps.

## Root cause (measured, seed 5)
1. `contactWith` read a banded solid's underside at the mover's **centre**. Outdoors an underside is a planet
   radius, so read up to 0.62 m off the solid it is extrapolated along the sphere (48 m out the slope is 0.22),
   up to 9 cm low. Each 0.2 m push out of a vault slice moved her outward and read the next slice low in its
   turn: 26 pushes, out through the abutment face, 5.300 m in one resolve.
2. `riseUnder` capped her head at the underside over her centre only, so her shoulders rose into the lower
   slices beside it; the lateral resolver can't fix a head in a ceiling.
3. Even with 1 and 2, a step sideways at the cap height moves her meet points along the slices, so several
   undersides read 1–3 cm below her head at once, and the chain runs (traced: 0.2 m a slice, 5.38 m).

## Fix (committed)
- A `08b39aae`: read the underside where she meets the solid (`meetDisc`/`meetBox` -> `contactWith`).
- B `ddfa9b93`: `CollisionWorld.ceilingOver(x, z, radius, fromY)`; `riseUnder(..., bodyHeight, radius)` caps at
  the lowest underside over all of her. Player.rise and playerSim both pass PLAYER_RADIUS / this.radius.
- C `e4cb0542`: carry guard in `resolveMovement`, beside the pinch guard: a sub-step's resolve may not carry
  her further than stepLength + √2·depthBefore (+ boundary shortfall); refused as a pinch, and if standing
  still also carries, she stays put.

## Instrument
`test/procgen/bridgeCarry.ts` + invariant `aStepUnderABridgeNeverCarriesHerFurtherThanAStep` (8b652207).
Rising sweep + SimPlayer marches + lab control (unguarded resolve must chain >1 step) + masonry control.
Seed 5 on branch: 0 carried, worst 0.850 m, lab chain 3.62 m. Scratch tracers in scratchpad/vault-resolve/.
Red-on-main run: worktree `.claude/worktrees/vault-main` (97853385 + the three test files), log
scratchpad/vault-resolve/inv-main-all.log.

## check:park, seed 6 (fixed be34df69)
Fix A made `rail.walkable` red on seed 6 at (-42.6, 27.0), the deck's edge over the line: isStandable's
zero-height probe slid under the parapet (its underside, read where she meets it, is 1 cm over the sloped
deck under her middle). Main passed only on a 1.25 cm push read at her centre. isStandable now probes at
KID_HEIGHT; check:park exit 0 on all 16 seeds (scratch park/b-*.log).

## Main red (all 16 seeds; scratch inv-main-all.log)
Carried > a step on 12 seeds (worst 6.12 m, seed 9); into masonry on 11; every seed: head risen into stone,
and the lab's riseUnder clause (2.880 vs 2.760). Branch seed 5: 0 / worst 0.850 m.

## Still to do
- Quote main red numbers; run full test:procgen, check (Node 26: PATH=/opt/homebrew/opt/node@26/bin:$PATH),
  build; PR with preview + /spawn link at a vault.
- Look at check:solids clause 12 (jump caps vs soffitYAt at centre) and other `ceilingAt` users.
- #820 notes: flat-primitives red there (bridges.ts:1100 `new Vector3(0, 1, 0)`, parkFacts.ts:2011
  `q.y - ground(...)`); plinth box slices chain pushes along the slot, rework as walls.
