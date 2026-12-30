# Doors where the Skyride goes through the castle

- `castleShow/CastleDoors.ts`: a pair of leaves in each `CASTLE_WINDOWS` hole. Open by where the trains are
  (`forTrains`, a floor under the swing) or for her (`forHer`, timed for her fastest flight). `CastleShow` owns it.
- The show is drawn only by an open door, or while she or the camera is in the hall. The front door no longer counts.
- Model: `door_*` in `art/sculta/castle_show.sculta` (`pnpm run sculpt:castle-show`), one instanced draw.
- `check:castle-show` parts 2, 6 and 7; `MUTATE=trains|her|drawn|open|late` must each go red.
