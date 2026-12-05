# Handoff: claw machine art (#825), 3D Artist

Branch `art/claw-machine`. The worktree is `.claude/worktrees/claw-machine`.
The engineer is on `feat/claw-machine-825`.

## State

These are done and pushed:

- the build, export, pack and render scripts;
- the glb and module;
- the contract (`art/blend/CLAW_MACHINE_CONTRACT.md`);
- ASSET_MANIFEST #47. The arcade is #45 and Keeb-Kerb #46 once the branches meet.

The coordinator saw the blockout and approved the look. Jim has not yet
chosen the prize, so the capsule is generic: two cups with a hinged lid.

## Decisions

- **The stand spot is not in the leaf.** The arcade's `layout.ts` owns it,
  at the engineer's request. The render puts the stand-in child at
  HALF_Z + 0.92 as a camera choice only.
- **Leaf values that are measured from the geometry:**
  - LOWEST_Y 1.331;
  - PRONG_CLOSED 0.53;
  - PRONG_GRIP 0.19;
  - PRIZE_ROOM 0.083;
  - CAPSULE_LID_OPEN 2.4 (the lid clears to 140°);
  - DOOR_OPEN 0.85 (keeps the door inside z 0.8).

  Each is asserted by the build, and each assertion was seen to fail when
  deliberately broken (lid at 2.7, a 12 mm wall, door at 1.4).
- **Pile at 16 × 4** (9216 triangles). At 12 × 3 the facets showed in the
  zoom; at 20 × 5 the glb was 596 KB.
- **Glass opacity 0.12, shine 0.35.** At 0.2, the pile seen through the glass
  looked washed out.

## #829: coplanar seams (3 Dec)

`check:coplanar` found 7 seams. At a5340160 the engineer's probe reports 0;
the steps to rerun it are below. Hidden faces are deleted after emitting, by
`prune()` in the build. The capsule went from 2016 to 448 triangles, because
`check:render-budget` was red. `joystick-base` is a new static node.

Rerunning the probe:
- The probe is `.cache/claw/coplanar.mts`, in the engineer's worktree
  (gitignored).
- Copy it into a scratch worktree checked out at `origin/feat/claw-machine-825`.
- Copy in this branch's `clawMachineGlb.ts`, `clawMachineStyles.ts` and
  `clawMachineDimensions.ts`.
- Run it with
  `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs .cache/claw/coplanar.mts`.

## To regenerate

Run `nice -n 15 pnpm run blend:claw-machine`, then `pnpm run render:claw-machine`.
The build is deterministic: a rebuild gives a byte-identical glb.
