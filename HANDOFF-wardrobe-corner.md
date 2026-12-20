# HANDOFF — wardrobe height cap (#1004) + corner/easier walk-in (#1009)

Paused by Jim, 20 Dec 2026. Nothing of mine running; worktrees left in place.

## Branches / PRs
- **#1004** `fix/wardrobe-under-walls` @ 879c66850 (worktree
  `.claude/worktrees/wardrobe-walls`). Fixes main's red check:hotel pillar
  clause (#989's 4.4 m wardrobe in 3.0 m walls): wardrobe 2.9 m tall, uniform
  ×2 scale, shelf/rail hung off the top. CI: coplanar pass; shard 4 was
  pending at pause. Its first push already turned shard 4 green, and #1009,
  which contains both of its commits, is green on shard 4 and coplanar.
  Other reds are pre-existing (shards 2/17/19, 3/20 watchdog, 11 claw chip).
- **#1009** `feat/wardrobe-corner` @ b1cfd9055 (worktree
  `.claude/worktrees/wardrobe-corner`), stacked on #1004. NE corner, band out
  past the door tips by her radius, stand outside the band, keep-clear only in
  its own bedroom, north sconce moved, probe 35 doorway march.
  CI on b1cfd9055: shard 4 (check:hotel incl. new doorway clause) pass,
  coplanar pass.
- **#992** `feat/pet-wardrobe` @ 7516c0ac2 — see its own HANDOFF-pet-wardrobe.md.

## Evidence
- Doorway march (scratch `$SCRATCH/hb/march-wardrobe.mts`): main 0/180 opened
  at the doorway (fired 2.30–3.03 m past the tips); corner 156/156 (fired
  0.08–0.62 m before the tips). Shot: `$SCRATCH/hb/wardrobe-corner-3s.png`.
- petBedSlots(n, 0..2), n = 1..8: identical to main.

## Exact next step
1. Once #1004's shard 4 is green, send its sha (879c66850) to the coordinator to merge.
2. After #1004 merges, rebase #1009 onto main (drop #1004's two commits),
   push, get the preview URL from the "Deploy PR preview" comment and hand it
   over with the link `/hotel-wardrobe`.
3. Remove both worktrees once both PRs are merged.
