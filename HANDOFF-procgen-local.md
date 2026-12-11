# HANDOFF — procgen-local (rules at placement; acceptance only global)

Branch `feat/procgen-local-rules` off `origin/feat/physics-891`, worktree `.claude/worktrees/procgen-local`.
Task (coordinator, 11 Dec): every local acceptance rule asked at placement with nudges; acceptance keeps
only global rules; game-behaviour checks leave acceptance. One control per moved rule. Re-solve all 16
at the end (2 lanes, detached), commit parks/ alone, validate --fresh, test:procgen --maxWorkers=2.

Before (build J, 10 seeds): 46 tries, ~9 min each (accepted tries 9-14 min, rejected 3-7 min, 2 lanes).

## Done
- park-attempt: sims (cat-bus, npc-dispersal, slide-rider, pet-slide, stall-accommodate), check:rail-race
  script and check:hotel dropped from acceptance. Two stages: placement (invariants + park checks), whole
  park (check:park). Doc: STRUCTURAL-BACKTRACKING.md.

## Next (tally order)
build give-ups; cruiser supports; paving gate->door; paving under solid; bridge fold; coplanar; rainbow
path gap; lawn holes; lattice; castle-towers.
