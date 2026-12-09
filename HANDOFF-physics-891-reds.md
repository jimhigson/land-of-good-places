# HANDOFF — #891 reds (feat/physics-891-reds)

Branch off `origin/feat/physics-891` @ 60e223bd. Worktree `.claude/worktrees/physics-891-reds`.
Node 26.14.0 (`fnm use 26.14.0`; `fnm use` with no arg fails on the `26` dotfile). Logs: session scratchpad `reds/`.
Order: 1 exits arrivals, 2 shop counter, 3 station canopy, 4 library, 5 hotel, 6 the rest.

## Findings (as found)
- Station canopy item 3 (read, not yet measured): the failing clause is check:solids-park's "nothing she wears goes
  through a station's canopy"; the lowest place is probably the bench BACK's top (0.66 + 0.22 = 0.88 over the deck), not
  the seat (0.47), which `CANOPY_HEIGHT` derives from.

## State
- (nothing fixed yet)
