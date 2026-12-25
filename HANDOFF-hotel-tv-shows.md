# HANDOFF: hotel telly, round 2 (feat/hotel-tv-shows)

Jim's feedback on the merged telly (#997), via the coordinator, 20 Dec 2026:
1. Balloons (and hats, held items, any companion) between the camera and the
   TV fade out as the view sweeps in, and back when she stands up.
2. The TV screen fills most of the device, landscape or portrait; the remote
   never covers the picture.
3. Subtitles (TEXT RULE sizes), short sentences paced for a six-year-old:
   - Axolotls: true facts (regrow legs, frilly gills, lakes in Mexico,
     pink/gold/wild colours, the smile); scenes match the line.
   - Park tour: a host welcomes her, talks up each real attraction as the
     camera flies past, invites her to try it; ends on the secret hints.
   - Keeb-Kerb: CHAOTIC GAG-MANGA episodes (Jim's later steer): absurd
     escalation, reversals, slapstick, running gags, reaction faces (sweat
     drops, shock lines, speed lines), deadpan narration, a punchline each.
     Kind, no meanness or scares.

Rules: merge origin/main (never rebase or force-push); checks only under
`lockf /private/tmp/claude-501/s/721454580087/scratchpad/check.lock`; push
every commit; report PR, head sha, preview URL and screenshots via SendMessage.

## Plan
- Slice 1: the fade (Game.ts, ModelFade on her, her balloons, her pets);
  framing from the remote's measured box (SuiteTv.fit); subtitles UI and the
  axolotl script.
- Slice 2: the park tour host and attractions.
- Slice 3: the Keeb-Kerb gag episodes.

## State
- [x] slice 1 code (pushed): `watchFade.ts` + `Game.advanceTvFade` (ModelFade on
  player.group, heldBalloons.group, parade.group; it sets their `visible` every
  frame after `advanceSweep` while it holds); `SuiteTv.fit` (measure-and-correct
  on the projected glass corners into `TvRemote.clearBox()`, PICTURE_FILL 0.94);
  `TvShow.subtitle()` + `SubtitleRun`/`readingSeconds` in shows.ts; subtitles in
  TvRemote (`.tv-subtitles`, `--lgp-text-xl`); axolotl script; AXOLOTL_WILD;
  `regrowLeg` (a BACK leg: a front one hides under the gills from the side).
- Verified on my dev server (:5947, headless scripts in the scratch dir
  `hotel-tv-agent/tv-round2.mjs`, `tv-lines.mjs`): balloons dissolve going in
  and come back getting up; picture fills desk / phone upright / phone sideways
  clear of the remote; every line of the documentary shot.
- Test-harness gotcha: buying balloons pops a Cute-o-dex reveal which PAUSES
  the game (sweeps freeze); Escape out and `setFollowing(uid, true)`.
- Shots on qa-screenshots: hotel-tv/09..15-r2-*.png.
- [x] slice 2 (pushed 926e02c5f): `parkTourShow.ts`. Host Sunny (an invented
  sun with a microphone, an ortho overlay at the picture's top left) welcomes
  her, then names each real place (`PLACE_LINES` by id) and invites her to try
  it. It ends with a hint for each unfound secret, the more exciting hint for
  each place. Sunny is my invention: Jim may want her changed.
- [x] subtitles go under the telly when there is room (a1cf4db5a; coordinator's
  review of the upright phone): `TvRemote.place`, `SUBTITLE_BAND_REM`.
- [x] slice 3 (f7ce1364f): `keebKerbShow.ts` rewritten as three gag episodes
  (Jim: "chaotic and like gag manga type storylines"): The Big Button (rubber
  ducks), Cake (a bit more sugar, it falls over, he eats it anyway) and Boing!
  (he has not come down yet; he comes down flat; he was fine). The running gag
  is a snail crossing the meadow behind all three: it rides a duck in 1, brings
  a fork in 2, and finishes in 3. Sweat drop, shock lines, focus lines and
  bonk bursts are an ortho overlay placed at his head (`react`). Beats are
  `say(line, stage, extra)` / `hush(seconds, stage)`, each line held
  `readingSeconds + SUBTITLE_GAP`. The film is about 148 s.
- Shots: `tv-lines.mjs <base> <out> <w> <h> <label> keebKerb 150 0.5 0.2 2.2`
  (the last argument shoots each line that many seconds in), then
  `sheets.sh <dir> <label> 30` for contact sheets.
- [ ] Still to do: the locked checks (check:text, check:flat-primitives and
  check:hotel are queued on the lock); a green CI and preview on the head; the
  PR body; screenshots on qa-screenshots under hotel-tv/.
