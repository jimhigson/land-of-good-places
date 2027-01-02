# HANDOFF: the angled split

Branch `mp/s3-angled` (up to date with `origin/claude/magical-meitner-2l7h1y`
at `11df7b3e3`). 2 Jan 2027. Part of `HANDOFF-multiplayer.md`. Two engineers:
the first was stopped part-way, the second finished it. The model is the
session's own, chosen by Jim: ask the session. Pushed after every commit. No
pull request: the Overseer merges it into the working branch.

Jim, 1 Jan: the split line is *"perpendicular to the direction between the
players"*, turning as they move. *"Each split I think is guaranteed still to
have at least one corner a hud can be put in, in one of the corners of the
display, so I think it still works."*

## Where things are

- `game/views/angledRule.ts`: the arithmetic, pure (the line, each part, the
  pane in a corner, how many buttons fit beside each other, the turn).
- `game/views/AngledSplit.ts`: the line this frame. `GameViews.turn` /
  `arrange` lay the screen out by it; `Together.ts` says which way the
  children lie and when something needs a rectangle.
- `game/render/regionKeep.ts`: player two's part kept while player one's is
  drawn over its own box, then put back on her side of the line. No pass
  (ink, rainbow, mist, sky) has to know there is a line.
- `?split=straight` is the old split, `?split=angled` or nothing the new one.
  One player: none of it exists.

## Every item (most-played first)

- [x] 1. The rule, pure; the turn smoothed; the corner kept (hysteresis).
- [x] 2. The layout, and `?split=`.
- [x] 3. Each picture over its region's box, nothing over the line.
- [x] 4. Each child in the middle of her own part, as big as in the straight
  split; joining and splitting is one picture cut in two.
- [x] 5. The two-colour line, growing and shrinking.
- [x] 6. Mouse and fingers by side of the line.
- [x] 7. Each child's pane in a display corner her part holds.
- [x] 8. Player one's purse, buttons and pause in her own corner. Her row, her
  pause button and her hop button are never over each other in any corner
  (they were, on the right and at the foot, and on a phone everywhere): the
  row goes to two columns or one on a small pane (`buttonsAcross`), and the
  hop button to the left in a phone's top left corner (`hopOnLeft`).
- [x] 9. Each child's iris over her whole part.
- [x] 10. The badge towards the other child, at the line; clear of her own
  head and name; its pointer longer than wide, so it reads at any angle.
- [x] 11. The line turns straight, eased, for a map, a book, a selfie, a ride,
  a stall, a curtain game; always straight for touch alone.
- [x] 12. Each child's action chips: over the thing in her own picture (they
  were placed in her pane, so beside it), on her own side of the line
  (`ActionChips.part`, `keepToPart`), clear of her buttons in any corner.
- [x] 13. Tests: `angledRule.test.ts`, `together.test.ts`,
  `chipsInHalf.test.ts`, `findArrow.test.ts`, each seen red.
- [ ] 14. Measured (see below).
