# HANDOFF: two players, the whole-screen tools in her own half

Branch `mp/s3-tools`, from `origin/claude/magical-meitner-2l7h1y` at
`3e15a1549`. 2 Jan 2027. Part of `HANDOFF-multiplayer.md` (Jim's rules, in his
words); the list this comes from is "Still player one's" in
`HANDOFF-mp-s2-join.md`; the guide is `HANDOFF-mp-s2-seam.md`. The model is
the session's own, chosen by the workflow that started it: ask the session.
Pushed after every commit. No pull request: the Overseer merges it.

## Taken over, 2 Jan 2027

The first engineer was stopped without warning after three commits; a second
took over on a worktree branch `mp/s3-tools-b`, pushing to `mp/s3-tools`.
`origin/claude/magical-meitner-2l7h1y` is merged in (clean). The "WIP" commit
was one line in `game/tools/readers.ts` (a second child's book no longer
refuses while her controls are taken: her Cute-o-dex has only just shut); kept,
and played.

## My part, every item (most played first)

State words: **played** = watched in a headless browser on the dev server
(`/spawn?pos=0,0&players=2&p2=keyboard`, player one on the mouse) as player
two, as player one with two players, and both at once; **built** = code only.

1. [x] **A shop's list panel** (`Shopping.firstPanel`, `ui/ShopPanel.ts`):
   each child's in her own half, no keycaps for a mouse player, the park goes
   on. Played in the Reptile House (`reptileStall`): the only counters that
   still open a list are its two; every castle counter is a stall view.
2. [x] **The face paint stall's hint** (`FacePaintStall.hintFor`): built,
   each child's in her own pane. Not yet watched.
3. [ ] **The walk-in wardrobe / dressing up / pets' wardrobe**: to check.
4. [x] **The book reader** (`game/tools/readers.ts`, `storyCameras.ts`):
   played for player two, for player one with two, both at once (two
   different books); the other walks on, nothing is paused, her keys turn the
   page and do not walk her, Escape shuts it and she walks again. "Read it
   again!" from a second child's Cute-o-dex and story time: built, not watched.
5. [x] **Drawing her own T-shirt** (`game/tools/shirtDrawing.ts`): played for
   player two, player one with two, both at once; into her own store.
6. [ ] **Keeb-Kerb's cabinet in the arcade**, its prize card, and a hint line
   for her device.

None may stop the park for the other child. In a joined picture, opening one
splits the screen (`GameViews.tools`, asked by `Together`): played, it splits
and joins again.

## Still player one's (precise, kept current)

- Keeb-Kerb's cabinet: not offered to a second child; player one's prize card
  and hint line are the page's.
- The wardrobe, dressing up, the pets' wardrobe: not checked by this track.
- Not watched (built): the face paint hint, "Read it again!" for a second
  child, story time's camera for a second child.
