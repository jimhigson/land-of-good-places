# Handoff: on foot down the log flume's fall (feat/flume-slide)

Engineer: Opus 5.6. Jim, 27 Dec 2026: running in the flume and onto the fall, she slides down; a new secret, with a hint.

- `src/world/flume/footSlide.ts` owns it: what counts as being on the fall, the way down it, the splash, getting up, the secret (`secret.flumeSlide`, only for a slide from the top half).
- Her body is the ginormous slide's `SlideBody`, now for any `SlideWay`, with buoyancy and drag when it is given a `SlideWater`.
- `LogFlume.ts` `sheIsInTheWay`: the logs wait only while one is behind her and near, or beside her; in the pool, only one about to come down on her. It was: all stop wherever she is in the water.
- Before this: she could already walk in off the platform and all the way round; on the fall she ran down and up it like a hill.
- Tests: `scripts/lib/flumeOnFoot.mts`, run by `check:log-flume` (seed 5).
- #1220 is merged in: she knocks a hole in the pool's waves as she lands (`HER_HIT`).
- Seen by eye in WebKit: on foot, wheelchair, three balloons, rain, pets, and tapping (both into the channel off the platform and onto the fall).
- The local check locks were held for hours on 27 Dec, so CI is what runs `check:log-flume` for this branch.
