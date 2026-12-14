# HANDOFF — 909-park5-reds (helper for PR #909)

Branch `fix/909-park5-reds`, worktree `.claude/worktrees/909-park5-reds`. Commits here are
cherry-picked by the #909 engineer; this file is in handoff-only commits so it can be skipped.

## 1. check:npc-sim-lod — DONE (6a768c57a, 6e4cb0a85)

Root cause: clause 4's premise "open, level ground at the spawn" is false.
- Walker put down from the *spawn's* height (`settle(at.y)`); on park 5 the first corner is 0.76 m
  higher (up leans 13.5° with the planet 51.6 m out), so it was stood 0.86 m off its circuit,
  walked a diagonal first leg into a lamp post (17 swept moves) and a 97° first corner, turned a
  frame early: 9.25 cm vs 8.5 allowed.
- Since #894 (Rapier, 11 Dec) up leans; `CrowdBody.walkedOver` re-reads velocity off a walk laid on
  the slope once per *step*, so a 2-frame-step walker turns corners faster: lead moved 1.6 strides
  at one corner at the spawn (level ground allows 1).
- The (n+1)·stride bound is right on level ground; doc derivation corrected (early turns exist;
  across-track stride; sqrt((n+½)²+1) ≤ n+1). Frame-exact model (scratchpad only) over 1600 phases:
  ≤ 0.954 of bound. On level ground the real walk = 28.05 cm, the 13 Nov reading exactly.

Fix: circuit = open square nearest the planet's top (rings of 2 m out to 30 m), accepted only if
both walkers' laps have zero swept moves (seed 14 needed the "both" — a ground-mesh crease refused
one 8.5 cm step); walker put down from its own corner's ground, square laid from where she stands;
measured lean term `stride·M²·sinλ·tanλ/4` per corner added to the bound.

Results: all 16 parks exit 0, 28.0–28.1 cm worst vs 38.7–40.9 allowed. Mutations drop-banked,
no-throttle, blind all exit 1.

Side finding (not fixed, report only): throttled children turn corners differently on leaning
ground; per a no-physics model it grows fast with distance (≈9.5 strides/corner at 100 m out).

## 2. check:served-cull-audit — IN PROGRESS
