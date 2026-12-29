# Keeb-Kerb's stories

- One player, `src/minigames/keebStories/KeebStories.ts`, plays any of `stories.ts`. A story is a folder: `script.ts` the timetable and words, `shots.ts` the cameras (`tallStart`/`tallEnd` for a phone held upright), `stage.ts` what is drawn, `story.ts` its beats.
- Shared: `room.ts` (his room, her pets on stools), `him.ts`, `her.ts` (on foot, in her wheelchair, or on his chair), `swallow.ts` (things breathed in, the air), `bigMouth.ts`, `say.ts`, `timetable.ts`.
- Which is next: `names.ts`. The first she has not seen, then the one seen longest ago; kept in the save's flags as `keebStories`, once she has watched it to its end (a developer's link never counts). What he says at his door is there too.
- Shapes: `art/sculta/keeb_stories.sculta`, `pnpm run sculpt:keeb-stories`. Restart the dev server after a new `.glb`.
- Links: `/keeb-story?story=<name>`, `/keeb-story` (her next), `/keeb-dinner`.
- Calmed for reduced motion: `Cast.calm`. Nothing trembles, and what hiccups throw goes a quarter as high.
- Secret `secret.keebStories`, given in `names.ts` when all of `STORY_NAMES` are in that list. `feat/keepers-talk-2` adds two secrets as well: recount the number in `secrets.md` at the merge.
- No sneeze sound in the game: it is `playBreathIn` and `playSquirt`.
- `test/keebStories.test.ts` measures how deep she is in the furniture, the pets, him and the door frame, from the drawn triangles (`test/support/clashes.ts`). What she holds, and what he swallows or wears, is left out.
- Keeb-Kerb becomes four quarters in PR #1278 (`keebKerb/look.ts`: `KEEB_KERB_LOOK.quarters`, `quarterAt`, `fillQuarters` replace the checks). Whichever PR reaches main second converts any drawing of him here, then looks at all five stories again.
- The only lines here that use the old checks: `pink` and `yellow` in `keebStories/colours.ts` (`checkB`, `checkA`). He himself is the shared model.
