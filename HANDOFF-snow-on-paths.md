# Snow on the paths (#1367), on #1358 and #1361

- `snowDriftsOn` in `src/world/lyingSnow.ts`; each corner of `path-surface` has how far in from the kerb it is and how few go there (`buildPaths`). `snowLies` is the one owner for lawn and paths.
- `check:path-snow` measures it in a browser: 21% white, 10% of the middle, none at doors.
- Land #1358 and #1361 first, then point the PR at main.
