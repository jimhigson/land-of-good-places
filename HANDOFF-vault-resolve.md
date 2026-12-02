# HANDOFF — #814 (vault resolve chain)

Branch `fix/vault-resolve-chain`, worktree `.claude/worktrees/vault-resolve`, off main 97853385.

## Root cause (measured)
`contactWith` read a banded solid's underside at the mover's **centre**. Outdoors an underside is a planet
radius, so read up to 0.62 m off the solid it is extrapolated along the sphere (R 220; 48 m out the slope is
0.22). Seed 5 replay: her head -1.162; the vault slice beside her reads -1.181 at her centre (solid) but
-1.118 where her body meets it (absent). Each 0.2 m push out of a slice moved her outward, read the next
slice low in its turn: 26 pushes of 0.2 m across the vault, then out through the 0.3 m abutment face.
5.300 m in one resolve. Not thin slices per se, not a missing sub-step (her own move was 2 cm).

## Fix A (committed)
Read the underside where she meets the solid (nearest footprint point; her centre when inside):
`meetDisc` / `meetBox` -> `contactWith(..., meetX, meetZ)`, in both resolveAmong and deepestSolidOverlap.
Replay after: 0.020 m (her own step), resolve alone 0.

## Still to do
- Instrument: march SimPlayer at every vault/abutment, strides x frame rates, hopping; per-resolve
  displacement vs PLAYER_LONGEST_STEP, end inside a solid / behind an abutment face. Red on main first.
- Decide whether riseUnder must ask over her footprint too (apex lateral pops) — measure.
- check / test:procgen / build; PR.
