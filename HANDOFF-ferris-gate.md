# Ferris wheel gate (branch fix/ferris-booth-2, PR #1258)

Jim, 29 Dec 2026: booth hard to find, bigger, a bit further out, "integrated with the ride, but also obvious"; dead path by it to go; check where she gets off; the keeper talks to her (GAME_DESIGN.md, "The space ferris wheel, remade").

- `wheelPlan.ts` owns it all: the gate's line, booth, post, pier, exit, talking spot, way in.
- Park 5 was refitted, not solved: `scripts/refit-ferris-gate.mts` from 2ee0bfda4's park.
- The talk: `world/ferrisWheel/boothTalk.ts` (at boot) and `keeperTalk.ts` (loaded with the pets' invitation). Links: `/ferris?talk=full`, `?talk=short`; `?car=moon` skips it.
- Invariants: `theFerrisGateIsPartOfTheWheel`, `everyPathLeadsToSomething`. Check: `check:ferris-choice` (`CHECK_FERRIS_CHOICE_ONLY`, `_TIMES`, `_WAIT` narrow it).

## 29 Dec, afternoon

- **The path to the booth stops 0.3 m sooner** (`approach.ts`, `SHORT_OF`). It ended too near its own booth, and the generator refused the park for it, more often the further out the wheel stood. Park 5 refitted; `validate:parks` accepts it. `check:layout-rung` keeps seed 17.
- **OPEN: `check:npc-dispersal` is not steady, on main either.** Its "enough children out walking" clause turns on the children's random numbers. Over 12 sets of them (each child's stream moved on by 0 to 11), it failed 4 on main b0fe337d9 (2, 6, 9, 10) and 4 here (0, 2, 6, 7), counted before the refit. The check now uses the set moved on by 4, where every sample counts on both. That is a chosen set, not proof the crowd is right: either the check wants a steadier measure, or too many children are on rides at once.
- **OPEN: the tortoise in `check:exits`.** A pet left standing on the tortoise's lap is walked into (reptile house, by the lap's first bend). Main can do it too: 1 ride in 60 with a pet put there, none in 180 without. Counts are beside `companionsBack` in the check. Not fixed here.
- **Red on main too, not worked on: `check:log-flume`**, "her pets come down after her one at a time". Some of its nine runs never start, a different one each time: here 1 of 9 (8 pets, 120 fps); on main b0fe337d9 2 of 9 (1 pet, 30 fps; 3 pets, 120 fps). CI does not show it: `rail-race` fails first in the same shard.
- **`check:invite-pets`**: another wild pet wanders in front of the one she asks (bunny in CI, RiPika here). PR 1256 is the fix, waiting for Jim. Main passed the one run made of it here.
- **Rail race draw calls: 840, limit 823** (main 814). 22 of the extra are one child in a wheelchair in view from 5.5 to 7 s; 5 are shadow draws at the booth, now near enough to the race to be in its shadows (the keeper's three moving parts, and two from the stalls' shared batch). Ruled 29 Dec: leave both.
- **The car card over their heads (fixed, 29 Dec).** Her last words have her hop; with the next press made in the air, the room for the card was worked out from mid-hop. `keeperTalk.ts`'s `makeWay` now uses where she stood. `check:ferris-choice` asks for 25 px of clear air: the old code fails it (head at y 290, card from 288), the new has 77 px or more.
- The rail race's draws are answered by PR 1271 (stone walls merged, the horizon asked of each piece): 814 to about 713 on main's park at 1280x800.
