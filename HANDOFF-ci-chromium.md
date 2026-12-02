# Handoff: CI "Install Chromium" red on every cache hit (2 Dec 2026)

Branch `fix/ci-install-chromium`, worktree `.claude/worktrees/ci-chromium`.

## Root cause (measured, run 46844955699 + Update adoption run 46844955265)

- The cache is *not* restored onto a different image. Saver (Update adoption,
  job 143334765482) and the 13 failing shards were all on image
  `20261122.9.1`; all had `libasound2t64` 1.2.15.3-1ubuntu1.1 installed.
- An SRU (`alsa-lib` 1.2.15.3-1ubuntu1.2) reached `resolute-updates` after that
  image was baked, so `install-deps` on that image *upgrades* libasound2t64 +
  libasound2-data (2 upgraded, 9 new). apt unpacks libasound2t64 first, then
  -data, so nothing is ever broken.
- The hit path ran `dpkg -i ~/.cache/chromium-debs/*.deb`: glob order puts
  `libasound2-data` first, its `Breaks: libasound2t64 (<< ...1.2)` hits the
  installed 1.1, and plain dpkg will not deconfigure without
  `--auto-deconfigure`. So the cache was poisoned the moment it was saved;
  every hit on the same image fails.
- Shard 11 passed only because it landed on `20261129.15.1`, which already has
  1.2 (no upgrade, cache miss, apt path).

## Fix

- Hit path: `apt-get install --no-download --no-remove --no-install-recommends -y`
  on the cached .debs, so apt orders the unpacks exactly as it did when the set
  was resolved. Any set apt fetched on a machine, apt can reinstall on the same.
- Key: adds a hash of the installed dpkg state (the thing apt resolved
  against), not only ImageVersion.

## State

- [x] commit 37f6f3d9 pushed, PR #796 opened.
- [ ] watch CI run 46849363730 (CI) + 46849363530 (Update adoption); want a
      hit on 20261122.9.1 green (its set holds the libasound upgrade). Rerun
      single shard jobs (`gh run rerun --job <id>`) to force hits if needed.
- Not run locally: `pnpm run check` / `test:procgen` (no source touched; CI
  runs both).
