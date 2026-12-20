# HANDOFF: main green after #974

Branch `fix/main-green-974` from origin/main f6dd2f08e, worktree
`.claude/worktrees/main-green-974`. Draft PR #977. Every PR's preview is
blocked until this lands (ci.yml skips the preview when a park is rejected).
Measuring worktree for main's own numbers: `.claude/worktrees/main-green-974-base`
(detached at f6dd2f08e; remove when done).

## The reds (all from #974, merged with CI cancelled)

- [x] procgen shards: test/store/wheelchair-save.test.ts added to the last
      (light) shard in test/procgenShards.ts (9f2a86303).
- [x] coplanar (a80a9fc9b): flat-bed vs tub declared `shownAlone` (one set
      per cart); the perch stops a clear cm short of the headboard outline;
      the tub's three baseline seams entered under the player's cart's new
      path (railRace:cart.tub). Lone-cart sweep: 5 pairs without the
      declaration (control), 3 with, all baseline. Scratch:
      scratchpad/mg/cart-sweep.mts (WT=<worktree> node --import
      ./scripts/ts-extension-resolver-register.mjs ...; CONTROL=1 strips
      shownAlone).
- [x] flat primitives (4ec452bb3): marked flat-ok, chair box read once.
      check:flat-primitives exit 1 -> 0.
- [x] boot chunk (9106813f3): wheelchair.glb bytes are WHEELCHAIR_GLB, a
      chunkPart (Sky Cruiser car precedent). loadGame() fetches it, the
      creator preview fetches it on first pick, eagerInteriors and
      check-rail-race provide it in Node, check:boot-chunk lists it lazy.
- [x] CI on 9106813f3: everything green (Coplanar faces, all 16 parks,
      procgen, preview) except check:boot-chunk at 5170 KB > 5120: the
      rest of the overage is from later merges (face paint art +42 KB in
      the ripika chunk, model icons). Diffs: scratchpad/mg/n9xx.txt.
- [x] arcade's outside fetched with the game (03b11e3da): ARCADE_EXTERIOR_MODEL
      in world/arcade/exteriorModel.ts, welcome-sign precedent, ~228 KB.
- [ ] CI on 03b11e3da. The shared lock queue is ~35 deep, so local
      verify.sh (tsc, typecheck:test, cycle-tdz, seed-coverage, boot-chunk,
      rail-race) was still waiting after 40 min; CI is the instrument.
- [ ] CI on the PR for anything else red. Main's own workflows (Deploy,
      Live version, Update adoption) are green for 9b89f1cf2..f6dd2f08e;
      the merged PRs' CI runs were all cancelled, so CI here is the only
      full reading.
