# HANDOFF: the angled split

Branch `mp/s3-angled`, from `origin/claude/magical-meitner-2l7h1y` at
`3e15a1549`. 2 Jan 2027. Part of `HANDOFF-multiplayer.md`: read that and
`HANDOFF-mp-s1-together.md` first. The model is the session's own: ask the
session, it is not written here. Pushed after every commit. No pull request.

Jim, 1 Jan: the split line is *"perpendicular to the direction between the
players"*, turning as they move. *"Each split I think is guaranteed still to
have at least one corner a hud can be put in, in one of the corners of the
display, so I think it still works."*

## Every item of this part (most-played first)

- [ ] 1. The rule, pure: the line through the middle of the screen, each
  child's region, its box, its middle, her corner of the display and the
  rectangle in it; the turn smoothed; the corner kept (hysteresis).
- [ ] 2. The layout: `GameViews` shows the angled split; `?split=straight|angled`,
  angled the default with two players. Nothing built with one.
- [ ] 3. The drawing: each picture over its region's box, and nothing of one
  child's picture in the other's region (ink, rainbow, mist, sky included).
- [ ] 4. The cameras: each child in the middle of her own region, at the scale
  the straight split has; the join and the split still one picture cut in two.
- [ ] 5. The two-colour line along the angled line, growing and shrinking.
- [ ] 6. Mouse and fingers by which side of the line they are on (`viewAt`).
- [ ] 7. Each child's pane (hop button, purse, pause, what she opens) in a
  display corner her region holds; moves corner without jumping about.
- [ ] 8. Player one's page HUD (purse, buttons, pause) kept to her own part.
- [ ] 9. Each child's iris over her whole region.
- [ ] 10. The find-arrow at the edge of her own region.
- [ ] 11. What needs a rectangle turns the line straight, eased: a map, a
  panel or tool in a half, a curtain game, a camera of her own (a ride, a
  stall), touch-only "a half each".
- [ ] 12. Tests (shard 2), each seen red once.
- [ ] 13. Measured: draws, triangles, frame p50/p99, angled against straight
  and against one player, built preview.

## Still player one's / not working for both

(filled in as the work goes)
