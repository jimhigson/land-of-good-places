# Half the loose walls and fences (branch feat/fewer-walls, on #1259 fix/dead-paths)

Jim, 29 Dec 2026: "too many walls and fences in the park, we could reduce both by 50%".

- Park 5 was refitted, not solved: `scripts/refit-fewer-walls.mts` names the 12 fences (23 runs) and 12 stone runs that go. If parks/5.json changes underneath, take theirs, run it again, then `save:park-answers`, `validate:parks`, `LGP_SEEDS=5 pnpm run build:parks`.
- Generator: `WALL_SHARE` in `procgen/world/sceneryBuilders.ts`. On park 5's layout it plans 24 fence and 14 stone runs, where it planned 48 and 26.
- New rule `wallsLeaveTheLawnsOpen` (invariants.ts): red on the park before, green after. No other rule changed.
- Draws are to be counted with #1268 (stone walls merged) in.
- CI shard 19 (check:tap-dash, pets 6.95 m behind): not the walls. The kitten stood in the crease between the fast coaster's stair foot (its physics ramp) and a station leg at (-66.86, 47.36), where her own body slides on, and the bunny stood behind it. Same on #1259 alone; the walls only changed which journeys are drawn. Fixed by giving companions her slide (`ParadeMember.embody`), and the journey is pinned.
