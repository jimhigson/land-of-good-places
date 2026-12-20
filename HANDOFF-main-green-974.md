# HANDOFF: main green after #974

Branch `fix/main-green-974` from origin/main f6dd2f08e, worktree
`.claude/worktrees/main-green-974`. Every PR's preview is blocked until this
lands (ci.yml skips the preview when a park is rejected).

## The reds (all from #974, merged with CI cancelled)

- [x] procgen shards: test/store/wheelchair-save.test.ts added to the last
      (light) shard in test/procgenShards.ts.
- [ ] coplanar: railRace cart.flatBed vs cart.tub, 8.6 mm stand-off.
- [ ] flat primitives: scripts/check-rail-race.mts:486 and :1267.
- [ ] boot chunk: 5297 KB > 5120 KB, the `kid` chunk 205 -> 391 KB.
- [ ] anything else red on main's CI.
