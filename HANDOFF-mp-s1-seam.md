# HANDOFF: two-player, the seam for the four next tracks

Branch `mp/s1-seam`, from `claude/magical-meitner-2l7h1y` at `a52707acb`
(which already has mp/w2-cursors, mp/w3-select and mp/w2-bus merged). The plan
is `plan2b.json`'s "step 0 (b)". The model is the session's own: ask the
session, it is not written here. No pull request: the integrator merges it.

Nothing here is called with one player, and nothing yet with two: it is only
what mp/s1-views, mp/s1-doors, mp/s1-doors-big and mp/s1-halves were told they
would find.

## What the seam gives

**`src/game/views/viewScope.ts`** (new)

- `interface ViewScope { enter(index: number, view: RenderView): void; leave(): void }`
- `addViewScope(scope: ViewScope): () => void`: the answer takes it away again
  (the plan did not ask for that; it is for a test, and for what is dropped
  with a second player).
- `enterViewScopes(view: RenderView): void`: the last line of
  `ParkRender.enter()`. Scopes in the order added; `index` is `view.index`.
  The renderer's viewport and scissor, `drawing.view`, the picture height and
  the sky are already this view's.
- `leaveViewScopes(): void`: the first line of `ParkRender.leave()`. Scopes in
  reverse order, once, and only if a view was entered since the last leave.
  Every scope is left even if one throws; the first error is thrown on.
- Index loops, nothing allocated. Only the split path reaches them
  (`drawViews`, `warmViews`, `redraw()` when split).
- **Not done here** (the views track's, in its brief): `drawViews` has no
  `try/finally`, so a throw in a view's draw skips `leave()`.

**`src/game/session/PlayerSession.ts`**

- `export type SessionWipe = Transitions['irisWipe']`: (midpoint, onOpened?,
  ready?, onOpening?) => void.
- `wipe: SessionWipe | null = null`
- `wipeUp: (() => boolean) | null = null`
- `get wiping(): boolean`: `wipeUp !== null && wipeUp()`. False until the
  halves track sets both.

**`src/Game.ts`** (4,921 lines before and after)

- `private get wiping(): boolean`: `this.transitions.wiping ||
  this.sessions.first.wiping`. All 14 reads of `this.transitions.wiping` now
  read it (the plan counted 13 before the later merges): the tap navigator's
  `covered`, `canSave`, the second save's gate, `throughHerEyes`, the check
  clock, `beginEngineFrame`, the selfie's `holding`, `lookAroundBlocked`'s
  list, the castle test at "playerIsInside ||", the cabinet, the prize, the
  dex flight, `sessions.first.walk` and `sessions.walkOthers`.
- `sessions.walkOthers` is still handed Game's `wiping` as `covered`: the
  doors track changes that to each session's own.

**`test/procgenShards.ts`**, shard 2: `test/multiplayer/viewScope.test.ts`,
then one comment line for each track. Each track adds its new test files
under its own line only.

## Tests

`test/multiplayer/viewScope.test.ts` (6): order of enter and leave, no leave
without an enter, the remover, a throwing scope, and the real
`ParkRender.enter/leave` with a stub host (scopes entered after the view is
aimed, left before the canvas is whole again). Seen red: without ParkRender's
two calls, `1 failed | 5 passed`; without the entered guard, `4 failed | 2
passed`. `playerSessions.test.ts` gained the session's `wipe`/`wiping` lines.

Run and green at `7bc54d528`: `tsc --noEmit`, `typecheck:test`, `vitest run
test/input test/ui test/setup test/multiplayer test/store test/entities` (69
files, 755 tests), `check:cycle-tdz`, `check:hot-path-churn`.

Watched headless on a built preview: `/spawn?pos=0,0` and
`/spawn?pos=0,0&players=2&p2=keyboard` both boot with no console errors, one
picture and two as before.
