# HANDOFF — #891 exits package (feat/physics-891-exits)

Stopped 8 Dec on the coordinator's word (tokens). Worktree
`.claude/worktrees/physics-891-exits` left in place: its untracked
`scripts/zz-*.mts` and `tsconfig.exits-scratch.json` are scratch, never commit
them; delete them and remove the worktree when done. `origin/feat/physics-891-player`
is merged in (38d70347): playerSim.mts gone, standing.ts cut; none of the files
below import either.

## Done, file by file

- **scripts/check-exits.mts** — on physics throughout. Rule clauses on small
  trimesh benches (`slab()`; a cuboid floor is off by mm in Rapier, see the
  doc): open spot left exactly (xz ≤ SKIN), inside a post moved clear (1.25 m),
  stool within a step stood on, crate over a step not, crate top left alone,
  nowhere-within-reach warns, cost bound on the thread CPU clock (worst 5.3 ms,
  limit 25). Walk-out instrument (1b): her real Player + physics.step + her
  parade, 8 bearings walk then jump; controls (open, knee ring walk out; waist
  ring jumps out; sealed pocket, boxes, crate in a sealed round pit trapped)
  and an inside-probe control. Way out: router first, else her body
  (`bodyReaches`). Header rewritten for #891. **All bench clauses proved red**
  (rule bypassed → (c)(e)(e2)(n) red; no jump pass → waist ring red; stick
  never pushed → 4 controls red; blind inside probe → probe control red;
  limit 1 ms → (f) red 5.3 ms) and green after.
- **test/procgen/standingCars.ts** — real Player via RealPlayer, asks
  `putDown`; controls (ring trapped, open free, shove put out) green, and
  proved red 4 ways (ring 2 m wider; stick never pushed; no post; cameDown
  forced false). DT 1/30.
- **scripts/check-nav-frame.mts** — physics.step per frame; window clause now
  asserts the put-down lays no lattice (`NAV_FRAME_MUTATE=window` added, NOT yet
  run red); a late tap now names what was round her body.
- **scripts/check-tap-dash.mts** — physics.step per frame; spawn spots via
  `standingSpot`; tunnel probe is a thin centre-line `standsClear` from a step
  over her feet to her crown.
- **test/lazy/** — `vitest run test/lazy/` passed earlier; untouched.

## Left

1. **standingCars early stop is a weakening — fix it.** The walk `break`s once
   she is down and grounded, so `sideways` is read at landing, not at the walk's
   end: "put out" fell 67 → 33 on the canonical park. Fix: keep the max of
   `sideways` over the down frames, and only break when down + grounded and
   (`toward >= SQUARE` or that max > R). Re-measure (it took 98.9 s at 30 fps
   unloaded; a 3358 s run at load 90+ means nothing).
2. **check:exits exits 1** (run4 log, canonical seed). Mine to fix: the two park
   instrument controls went wrong on this run — "walled in on the park's floor
   got 11.74 m" and "walled in got to 0.52 m of the way out" (they passed on
   run3 before the parade was stepped in walk-outs: suspect the parade pushes
   her over/through the leaned pocket walls — check `alongside` in the controls,
   or keep the parade out of the control). Also "one frame carried her 8.02 m"
   on breakfast b1-c-0 "Leave breakfast" — find out whether that is the chip's
   own teleport counted as a walk frame. Not mine (report): router agreement 9
   of 3009 moved (dismount fitsAt headroom + vertical raise vs leaning up),
   Little Bunny 0.01–0.02 m inside after breakfast chairs b1-c-1 (−597.10, 864.95)
   and b1-d-1 (−591.54, 863.87), ReptileHouse.ts:738 never driven (Keeb-Kerb
   blocks the exit walk), 250 walks with her body inside something.
3. **check:nav-frame exits 1**: "the way out, by its own tap path" set off at
   frame 4 (> 2). Re-run with the new diagnostic to see what held her (suspect a
   pet's capsule pushing her in `CharacterBody.pushOut`). Then prove
   `NAV_FRAME_MUTATE=window` red.
4. **check:tap-dash exits 1, 17 failures** (seeds 5/0/9/13): dash gave up short
   (seed 5 184.9 m at 1/30 7.48 m out; seed 9 229.8 m at 1/12 120.55 m out;
   seed 13 9.1 m runs), door-to-door over 4.35 s, frame-path contract broken
   (`previousPosition`/framePath end ≠ position after `physics.step` — likely
   `pushOut` by a pet mover moving her after the path is written; real game
   behaviour if so, report), seed 0 tunnel at (−26.15, −5.58, −41.16), seed 9
   walked-journey control found 1 tunnel (probe names nothing: name the
   colliders with `intersectionsWithShape` before judging), hitch run did not
   arrive. Diagnose which are check artefacts vs the new body before changing
   anything; `LGP_SEED` + `LGP_TAP_DASH_CHILD=1` runs one seed.
5. Then: `pnpm exec tsc --noEmit -p .`, `pnpm run typecheck:test`, one seed
   vitest (`pnpm exec vitest run test/procgen/seed-5.test.ts`) and
   `test/lazy/`; delete scratch; remove the worktree; report.

Machine load rule from the coordinator: at most two heavy headless runs at once.
