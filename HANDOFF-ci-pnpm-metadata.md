# Handoff: main red on pnpm lockfile verification (2 Dec 2026)

Branch `fix/ci-pnpm-metadata`, worktree `.claude/worktrees/ci-pnpm-metadata`.

## Root cause (measured)

- Main run 46855528322, Procgen invariants shard 3 (job 143370976105, AWS
  us-west-2, cold store cache): `pnpm install --frozen-lockfile` died after
  4m11s on ERR_PNPM_META_FETCH_FAIL reading typescript's full packument.
- The check is pnpm 12's built-in `minimumReleaseAge: 1440` (nothing in the
  repo sets it); `trustLockfile` defaults false, so every install verifies.
- Cold, one check = 429 abbreviated docs (65 MB raw) + full docs for typescript
  (16 MB raw, 2 MB gz) and its 7 platform packages. Normally 1.3 s.
- Survey: 225 job installs over 17 runs (main + 16 PR runs): 224 passed in
  0.86 to 6.1 s (median 1.3, p90 1.6); 1 failed (that job). Not systemic in
  rate; systemic in exposure (every job, ~45 per run, refetches).

## Fix

`.github/actions/pnpm-install`: restores/saves pnpm's own
`lockfile-verified.jsonl` (keyed on lockfile + policy files + pnpm version)
around `pnpm install --frozen-lockfile`; all 13 install steps use it.
Controls (local, `--offline`): empty cache fails; verdict alone passes;
semantic lockfile change and policy change both re-verify.

## Residual

Cold cache (lockfile change, or main idle >7 days) still verifies and still
downloads tarballs; the failing job was cold on both.

## State

- [ ] PR, CI run 1 (all miss, save), CI run 2 (hits: "verified Nm ago").
