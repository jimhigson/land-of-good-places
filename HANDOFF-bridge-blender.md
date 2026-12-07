# HANDOFF — railway bridge as one Blender shell (3D Artist, phase 1)

Branch `art/bridge-one-shell`, worktree `.claude/worktrees/bridge-blender`.
Jim, 7 Dec 2026: the railway bridge is "a mess of intersecting solids that only
renders correctly due to z-buffer"; build it in Blender as one coherent shell,
stonework in the surface, continuous textures, normal/bump maps.

**Phase 1 only** (design note, seed 5's bridge, manifold proof + control,
comparison renders). Stop and report to the Overseer. No game integration, no
PR. Do not touch PR #820's branch (`fix/bridge-abutment-slot`, it adds the
tunnel-mouth plinths) — main has no plinths yet.

## State

- [ ] design note (below)
- [ ] skeleton exporter (TS → JSON)
- [ ] Blender build script for seed 5
- [ ] manifold proof + control on today's bridge
- [ ] comparison renders

## Findings so far

- Today's bridge (main 0ef33c53): `shell` (2 material groups), `wallTop`,
  `archRing`, `coping`, hidden `deck` marker. Exported for the control with the
  last engineer's `diag-tmp-export-arch.mts` (3.6 s on seed 5).
