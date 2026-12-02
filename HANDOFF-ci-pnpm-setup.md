# Handoff: "Set up pnpm" hung 20 min (2 Dec 2026)

Branch `fix/ci-pnpm-setup`, worktree `.claude/worktrees/ci-pnpm-setup`.

## Root cause (measured)

- Run 46861599986, job 143392740940 (Park 10, Azure westcentralus):
  `pnpm/action-setup@v4` "Running self-installer..." reached
  "resolved 9, downloaded 2, added 2" of +3 packages, then nothing for 20 min
  until the job cap cancelled it.
- action-setup reinstalls pnpm in EVERY job: rm -rf ~/setup-pnpm, then its
  bundled older pnpm runs `install pnpm@12.1.0 --no-lockfile` against
  registry.npmjs.org: 9 packuments (pnpm + 8 @pnpm/exe.* incl. win32) + 3
  tarballs (one is the native binary). No stall timeout on a tarball body.
- Job 143400111665 (72 s): a GET for @pnpm/exe.win32-x64 hit a 60 s
  ERR_SOCKET_TIMEOUT before its retry.

## Fix

`.github/actions/setup-pnpm`: cache ~/setup-pnpm keyed on
`setup-pnpm-$OS-$ARCH-<packageManager>`; hit = add .bin to PATH + PNPM_HOME
(what action-setup exports), miss = pnpm/action-setup@v4 then save. Version
check on both paths. All 14 usages replaced, each with `timeout-minutes: 4`.

## State

- [ ] PR; CI run 1 (miss, saves), run 2 or re-run (hits).
