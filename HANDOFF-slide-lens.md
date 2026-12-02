# HANDOFF — slide chase lens keeps big companions under the ceiling (#803)

Branch `fix/slide-lens-companions`, worktree `.claude/worktrees/slide-lens`. Engineer (Opus).
Spun out of #801 (Keeb-Kerb pet) on the coordinator's answer "B": its own PR; #801 rebases onto it.
Scratch: `scratchpad/slide-lens/` only (fleet rule: never the scratchpad root).

## The defect (measured, prebuilt parks, check:pet-slide raster, biggest pet share)
| park | mouse | Keeb-Kerb | puff |
|---|---|---|---|
| canonical | — | 23% | 22% |
| 0 | 18% | 25% | 36% |
| 1 | 19% | 25% | 36% |
| 6 | 18% | 25% | 37% |
Guard fires (puff seed 6: 2951/3689 rejected, worst est 66.5% vs 15%) but the accepted placement
rasters 36-37%: `chaseEye.ts` estimates every rider with ONE radius `PET_SCREEN_RADIUS`
(petFraming.ts, from child's 1.53 m reclined length x 0.22 m collision radius).

## Asked for (coordinator, 2 Dec)
1. own issue (#803) + PR; 2. lens keeps every companion <25% (back off / reframe); if no room,
procgen backtracks — never shrink the ceiling; 3. check:pet-slide rides the worst case on every park,
reports to stderr which rider set the max; prove red on main's puff at seeds 1 and 6 FIRST;
4. before/after screenshots of the puff on the seed-1 slide; preview; 5. then rebase #801 on it.

## Plan
- [ ] check: ride set = every pet that can ride (or worst measured), stderr names the max rider; red on main.
- [ ] parade hands the solve the nearest rider's drawn extent (like nearestRiderBodyCentre); estimate from it.
- [ ] sweep all 16 parks x riders; validate:parks; before/after screenshots; preview.
