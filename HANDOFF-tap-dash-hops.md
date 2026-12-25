# HANDOFF: check:tap-dash red since #979

- Cause: #979 (061d687c9). Parks 5 and 13 pass on its parent d956c484d, fail on it.
- Her routes hop fences since then; the railway's closure covered only the
  fenced boxes, so the station track was a way across. A tap across the park
  took her over the fence and down beside the standing train, where she stuck.
- Fix 1, `train/fence.ts` `stationRun`: the far half of the track along each
  platform is a closure (stops 0.5 m short of the platform edge).
- Fix 2, `TapNavigator.hopOntoTheMap`: asks `NavGrid.isOpenAt`, so she hops out
  when held up on the track (it is on her map since #979).
- Check: routes that hop get her jump's air time on top of 4.5 s; new clauses
  "hop onto the railway or off it" and "the walk finishes every pinned
  journey"; park 6 walked in place of 11.
