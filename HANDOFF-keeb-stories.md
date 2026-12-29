# Keeb-Kerb's stories

- One player, `src/minigames/keebStories/KeebStories.ts`, plays any of `stories.ts`. A story is a folder: `script.ts` the timetable and words, `shots.ts` the cameras (`tallStart`/`tallEnd` for a phone held upright), `stage.ts` what is drawn, `story.ts` its beats.
- Shared: `room.ts` (his room, her pets on stools), `him.ts`, `her.ts` (on foot, in her wheelchair, or on his chair), `swallow.ts` (things breathed in, the air), `bigMouth.ts`, `say.ts`, `timetable.ts`.
- Which is next: `names.ts`. The first she has not seen, then the one seen longest ago; kept in the save's flags as `keebStories`, once she has had half of it. What he says at his door is there too.
- Shapes: `art/sculta/keeb_stories.sculta`, `pnpm run sculpt:keeb-stories`. Restart the dev server after a new `.glb`.
- Links: `/keeb-story?story=<name>`, `/keeb-story` (her next), `/keeb-dinner`.
- Calmed for reduced motion: `Cast.calm`. Nothing trembles, and what hiccups throw goes a quarter as high.
- `props.ts` draws ten parts of `keebDinner.glb` where they are not modelled (Sculta shares a mesh and moves it). Left as they were: Jim to choose.
- No sneeze sound in the game: it is `playBreathIn` and `playSquirt`.
- To add at the merge: a `whatsnew.json` entry.
