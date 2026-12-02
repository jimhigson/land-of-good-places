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

## Done (commits on branch)
- c5b4ef41 check: front of her line = every distinct body that walksInParade (dedup by measured box,
  9 bodies on main), kitten+bunny behind; stderr line names the max rider + per-rider shares.
- bd200633 fix: `Parade.nearestRiderBody(out: RiderBody)` (centre + 3 world half-axes from
  `ParadeMember.bodyHalfAxes` = root.matrixWorld columns x own half-size measured at build);
  `projectedRadius(halfAxes, view)` in petFraming.ts = ellipsoid-outline equivalent radius;
  chaseEye uses it per candidate (PET_SCREEN_RADIUS only when no body). petSlide prints raster/estimate.
- 8191bf64 `?pet=<species>` deep link ported from #801 (so `/slide?seed=1&pet=puff`).

## Findings (2 Dec, measured)
- RED on main + new check (c5b4ef41), all 9 bodies: seed 1 Trilla 47.8% (exit 1), seed 6 Trilla 54.1%
  (exit 1; Minty Snake 31.9%). Logs scratchpad/slide-lens/red-main-seed{1,6}.txt.
- SECOND defect found: Building read eyeMount.matrixWorld via updateMatrixWorld -> parent's matrix as last
  computed. Headless, the check refreshed the rig only on chase frames, so through trackside shots the basis
  froze and on the cut back the lens jumped 7 m (puff seed 6: 54% raster with the size fix in). Fixed with
  updateWorldMatrix(true,false) (29c3bc24). Control: main + ONLY that fix -> puff still 32.1% (s1), 27.9% (s6):
  the size defect is independent.
- Size fix: raster / estimate ~0.45-0.76 for pets (model conservative), ~1.0-1.4 for the tiny star, 0.32-0.44
  snake. Kept CEILING_SAFETY 0.6: easing lag eats margin (kitten 18% at seed 6 before the basis fix).
- Profile: 92% of a descent is raster() raycasting the batched scene. Raster now asks bodies first and the
  scene only up to the body hit (same answer by construction; equivalence run in scratchpad eq-seed1.txt).

## Cost (why riding 9 bodies matters)
One descent ~55-60 s locally (World build only ~3 s). 9 riders ~9-10 min. CI: shard 2 was 8 min,
Parks jobs 5-6 min with a 20-min cap. Watch these; profile in scratchpad/slide-lens/prof/.

## Screenshots
Before/after taken with `/slide?seed=1&pets=7` (7th catalogue companion = Trilla the puff at front),
1280x720, at ride distance 27 and 32 m (chase shots). Before worktree `.claude/worktrees/slide-lens-before`
(detached origin/main). Dev servers: before :5862, after :5861 — kill by PID.

## Todo
- [ ] red proof on main (seeds 1, 6) -> scratchpad/slide-lens/red-main-seed*.txt
- [ ] fix green on 0/1/6/canonical; all 16 parks (validate:parks); raster/estimate range -> CEILING_SAFETY?
- [ ] upload shots to qa-screenshots slide-lens/; PR; preview; message main; rebase #801.
