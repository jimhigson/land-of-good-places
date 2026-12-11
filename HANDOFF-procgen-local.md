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

- de90885dc pylons: whole-gap fill (longest first, round the seam), column up to the rail (chute);
  CRUISER_MAX_UNSUPPORTED_SPAN owned by src/world/coaster/pylons.ts. Control: scratchpad/local/pylon-control-s7.txt.
- Repro at ee7c54e43 (scratchpad/local/repro/*.out, repro.sh): 6r1, 15r2 lattice and 2r5 door reproduce;
  a rejected try now ~170-190 s wall (build ~90-110 s CPU, invariants ~40 s, checks ~40 s).
- Coordinator 11 Dec: 6 lanes (4 if memory pressure); after re-solving all 16 at one commit, NO validate --fresh.

## Next (tally order)
build give-ups; cruiser supports; paving gate->door; paving under solid; bridge fold; coplanar; rainbow
path gap; lawn holes; lattice; castle-towers.
