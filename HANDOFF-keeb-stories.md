# Keeb-Kerb's stories

- One player, `src/minigames/keebStories/KeebStories.ts`, plays any of `stories.ts`. A story is a folder: `script.ts` the timetable and words, `shots.ts` the cameras (`tallStart`/`tallEnd` for a phone held upright), `stage.ts` what is drawn, `story.ts` its beats.
- Shared: `room.ts` (his room, her pets on stools), `him.ts`, `her.ts` (on foot, in her wheelchair, or on his chair), `swallow.ts` (things breathed in, the air), `keebKerb/mouth.ts` (his mouth, one number, `mouthOpen`), `say.ts`, `timetable.ts`.
- Which is next: `names.ts`. The first that has never begun for her, then one she has yet to see to its end, then the one that began longest ago; never the one she has just had. The save's flags keep two lists: `keebStoriesBegun`, from its first moment, and `keebStories`, once she has watched it to its end (a developer's link never counts). What he says at his door is there too.
- His size: `KEEB_KERB_SIZE` in `sizes.ts`, for all five; at his door (`world/keebHouse/host.ts`) it is that times 1.27.
- Her pets' share: `share.ts`, used by the dinner (the end of his half of the biscuit) and the cake. The other three have no food he gives her. A new kind of pet needs its face's mesh named in `FACE` there.
- Shapes: `art/sculta/keeb_stories.sculta`, `pnpm run sculpt:keeb-stories`. Restart the dev server after a new `.glb`.
- Links: `/keeb-story?story=<name>`, `/keeb-story` (her next), `/keeb-dinner`.
- Calmed for reduced motion: `Cast.calm`. Nothing trembles, and what hiccups throw goes a quarter as high.
- Secret `secret.keebStories`, given in `names.ts` when all of `STORY_NAMES` are in that list. `feat/keepers-talk-2` adds two secrets as well: recount the number in `secrets.md` at the merge.
- No sneeze sound in the game: it is `playBreathIn` and `playSquirt`.
- `test/keebStories.test.ts` measures how deep everybody and everything is in everybody and everything else, from the drawn triangles (`test/support/clashes.ts`), and that each pet's bit is on its mouth. What he wears, hides under and bites is left out. `pnpm run check:coplanar -- --stories` finds two faces in one plane in the five rooms.
- PR #1278 (his four quarters and the mouth that opens) is merged into this branch: it must reach main first or with this one. `him.ts` opens his mouth no faster than an eighth of a second, and `talking()` in `timetable.ts` moves it while he says a line (`still` on a line: it is hers, or a noise).
- The pie (`hide/pie.ts`): where he lies in it is three numbers there and in `keeb_stories.sculta`; `test/keebPie.test.ts` holds them together, finds nothing of him outside it but his face, and nothing cut as he sits up.
