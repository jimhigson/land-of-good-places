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

- 8a50bb108 pathGraph screens: (a) street lattice on expectedBridgeFootprints (unobstructed real bridge;
  padded reservation excused 6r1 via stone, 15r2 via onBridge); diagonals keep padded. Survey of the 16
  shipped parks (scratchpad/local/survey2.txt, survey3.txt): screen refuses none. 6r1 plan now refuses 3x
  and unwinds to train; its built park passes the lattice. (b) cruiser posts: plannedSpotRefusal (height,
  paving, unspanned plots) one owner for tryPlace and longestRunWithoutASupportSpot; refuse > 90 m,
  consumed cruiser. 7r2 cause: loop flies 75 m along a street (pylon-7-2.txt, LGP_DEBUG_PYLONS=1).
- 4accc8f4d pathGraph screen: race-ring rainbow legs >= WALKABLE_GAP from drawn paving, consumed
  railRaceBars. 13r3 cause: gate-approach 0.05 m from the legs (arch2-13-3.txt).
- Scratch probes (untracked, scripts/physics/): plan-only.mts (LGP_SOLVE=1 to force a shipped seed),
  lattice-probe.mts, lattice-survey.mts; exp worktree procgen-local-exp has fold-probe.mts.

- Controls (plan-only, scratchpad/local/plan-*.txt): 7r2 cruiser screen fires (97.5/109.5 m, unwinds
  to cruiser; that restart then gives up, no bad park); 13r3 rainbow screen fires (0.05 m), next arch
  station, plan solves in 226 s; 7r3 shipped forced solve: no new refusal.
- b9c6f528b plan budget 24 M pieces (was 40 M): J spent 15/46 tries giving up at 40 M.
- Rebased onto origin/main (physics-891 squash-merged as #894; trees identical), force-pushed.

## Build K (the final re-solve)
Started at 5fa835567, source hash 5ca4dd4014dc, LGP_SOLVE_ALL=1 LGP_LANES=6 build:parks --force, detached.
Log: scratchpad/local/buildK/build.log, meta.txt (start/exit). When it exits 0: commit parks/ alone, push,
test:procgen --maxWorkers=2, open PR. Do NOT edit any source in the hash closure until parks are committed.

## Left global / not moved
- bridge fold (13r0, 7r0, both bridge-0.0): fold at the ramp toe's outer foundation corner (model along
  -18.36 = lengthNeg, y -0.6, across -2.03), terrain-dependent. Lever when moved: measureBentShell in
  planReal pass 2, shorten that ramp. Not done.
- paving gate->door: plan nodes all reach paving (door.txt: 16 shipped and 13r1 within 0.18 m), so 13r1's
  1.21 m and 2r5's unjoined paving arise in the built raster: stays at acceptance.
- poi.stranded, built-the-park-asked-for: global by nature.
- coplanar, lawn holes, castle-towers, paving under solid: not investigated.
