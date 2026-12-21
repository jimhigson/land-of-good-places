# Handoff: telly picture at least 60% of the window's width

Branch `feat/tv-bigger-picture` (from main after #1033). Jim, 21 Dec: "during tv
watching, I want the field of view narrower, so the tv takes up more of the display
- should not be below 60% of the device screen".

## Design
- `tvLayout` returns `picture`: the least box the picture is drawn at — 60% of the
  window's width, the telly's shape (`TvSubtitleModel.pictureTallPerWide`, from
  tvSet), centred across the clear box at its top (1.2 rem down), capped to the
  clear box so it never meets the subtitles or the remote.
- `SuiteTv.fit`: the old content fit first; if the glass comes out narrower than
  `picture`, a second settle on the glass alone into that box (fill 1, top-aligned).
  Same camera position, narrower lens; pets go off the bottom as they must.
- Test first: tvLayout.test.ts "picture at least 60%" — red before (8 fail, picture
  undefined), red with the least at 0.5 (8 fail), green at 0.6 (26 pass).

## State
- [x] tvLayout + test, SuiteTv fit, tsc
- [ ] dev measurements (three widths, coverage, overlap), pad/touch, typecheck:test, build
- [ ] PR, report sha + three percentages + one landscape shot
