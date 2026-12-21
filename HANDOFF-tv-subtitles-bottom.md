# Handoff: telly subtitles at the bottom, remote in the corner

Branch `feat/tv-subtitles-bottom` (from main after #1031). Jim, 21 Dec, on the live
telly at ~1280 wide: subtitles huge over the picture; "show them in the huge amount
of free space we have, move the remote to the side and put it at the bottom".

## Design (decided)
- `src/ui/TvSubtitles.ts` `tvLayout()` is the one owner of the watching screen's
  layout: `clear` (telly + pets), `remote` (bottom-right corner box), `subtitles`
  (bottom, centred). Two arrangements, bigger telly wins: **beside** (subtitles along
  the bottom between the remote and its mirror; wide windows) / **above** (subtitles
  across the window just over the remote; upright phones).
- Subtitles: `--lgp-text-md` (was xl), pill hugs words, sit on the box's bottom edge.
  One line reserved where the strip is >= 32 rem, else two.
- Remote: in her hand during the sweep in (kept whole while she dissolves; the hand
  now dissolves too), then floats (0.45 s) to the corner once `Game` says the view
  arrived (`TvWatch.viewArrived`). In the corner it is the suite's child, 0.6 m in
  front of the camera, sized by measure-and-correct (`SuiteTv.fitRemoteToCorner`).
- Remote no longer in the fit; `REFIT_MOVE`/`remoteCorners`/picture boxes removed.

- Corner remote faces her eye (`setFromUnitVectors` of the corner ray), else the lens
  shows its side and it fits its box by width at 2/3 height.

## Measured (dev, 381abbab1)
- Overlap picture/pill, picture/remote, remote/pill: 0 px at 1280x800, 844x390,
  390x844 (control: picture with itself > 0). `layout.mjs` in the scratchpad.
- Pet coverage worst: sit 3.7%, hop 12.2% (5 pets 844x390). Limits 10/20.
- pad.mjs (18 checks) and interact-pad.mjs ALL OK at all three sizes.
- `test/ui/tvLayout.test.ts` 18 pass; red with the clear box let over the subtitles (10 fail).
- tsc, typecheck:test, build: exit 0.

## State
- [x] code, tsc, typecheck:test, build, dev runs
- [x] check:hotel under the lock: OK (381abbab1)
- [x] PR #1033 open. Merged main (871a820d7); sharded glasses-colours test (5f0f4d09f).
- CI reds from main, reported not fixed: flat-primitives farSceneryFacts.ts (#1019),
  cull-audit far-trees stale bounds (#1019), map-indoors Reptile House (shared).
- [ ] preview loaded, shots uploaded to qa-screenshots, report
