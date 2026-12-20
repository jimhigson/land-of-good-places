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
- [ ] slice 1
