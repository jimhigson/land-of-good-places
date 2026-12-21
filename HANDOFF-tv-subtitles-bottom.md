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

## State
- [x] code, tsc, typecheck:test
- [ ] dev run at 1280x800, 844x390, 390x844: shots, coverage, pad/touch runs
- [ ] check:hotel under the lock
- [ ] PR, preview, preview shots, report
