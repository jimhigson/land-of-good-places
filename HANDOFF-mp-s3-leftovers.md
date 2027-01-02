# HANDOFF: two players, the leftovers

Branch `mp/s3-leftovers`, from `origin/claude/magical-meitner-2l7h1y` at
`3e15a1549`. 2 Jan 2027. Part of `HANDOFF-multiplayer.md`; the list this
works from is "Still player one's" in `HANDOFF-mp-s2-join.md`; the guide is
`HANDOFF-mp-s2-seam.md`. The model is the session's own, chosen by the
workflow that started it: ask the session, it is not written here. Pushed
after every commit. No pull request, no sub-agents.

**Taken over 2 Jan 2027** by a second engineer (the first was stopped without
warning after item 5, its handoff still saying nothing was started). Main was
merged in through the integration branch at `6499b184e` (`inkPass`,
`FoliageFade`'s ink line: both sides kept, it merged clean).

A third engineer took over the same day, from item 7 on.

Five other engineers have the rides (ferris wheel, one vehicle for both),
the whole-screen tools (book reader, T-shirt drawing, Keeb-Kerb), and pause
and controllers. This branch has everything else.

## The list, most-played first

State: `[ ]` not started, `[x]` works for both (how it was seen is said),
`[~]` part done (what is left is in "Still player one's"). "Test" is
`test/multiplayer/leftoversForEach.test.ts`, each clause seen red once.

1. [x] **Player two's map**: a pick on a ride or a stall uses it on arrival
   as player one's does; a pick from inside a building lets her out first.
   Test. (`childMap.ts`, `wayOut.ts`, `Selection.ts`.)
2. [x] **Each child's own save flags**: hidden reptile babies found and her
   book's count (test), read books shown grey in her own picture (test),
   secrets' progress words (`CuteODex` is given her `flags`), the hotel key
   (`interior.ts`'s `flagsOf(stay)`, from the hotel branch).
3. [x] **One bubble per child, sized by her camera** (`SpeechBubble.fitView`
   through `ViewLabels`), and the hotel desk fault: words that answer one
   child put away her chip only (`LabelManager`'s `owner`). Test.
4. [x] **Tree climbing** for a second child, down by her own hop, use
   button, walk or press anywhere. Test.
5. [x] **Her name over each building** (`NameLabel.place`), and
   `FoliageFade` and the buildings' fade per camera (`FoliageFade.watch`).
   Test.
6. [x] **The crowd** does not notice, talk to, plan a walk towards, or step
   round, the spot a child left when she went into a booth
   (`NpcSystem.noticedBy`, `playerInGarden`, `asideFrom` ask `Player.away`).
   Test.
7. [x] **Close-up cameras in her half**: a hidden baby snake's
   (`session/closeups.ts`), the penguin hill, the planetarium's sweep and
   "Whose sky?" (asked of the child whose show it is, in her half, or over
   the whole picture when both watch), feeding time's sweep
   (`players/OwnSweep.ts`), and a second child's booth door shot
   (`session/doorShot.ts`). Tests: `ownSweep`, `booths`, `leftoversForEach`.
   The planetarium and feeding time watched in a browser.
8. [x] **"Press anywhere" for a second child**: a baby snake's close-up,
   off the tortoise, up from a story cushion, down a tree
   (`parkClicks.ts` asks each of the child whose press it is). Test.
9. [x] **Two watching the telly together**: side by side on the sofa, one
   picture of it, the remote either's, each up by herself
   (`hotel/tv/SuiteTv.ts`, `TvInPane.ts`); the remote's red button gets up
   whoever pressed it, and the other watches on. Test: `bothInTheHotel`.
10. [x] **The feast**: all three dishes for a second child, and her hop
    button gets her up, named on the chip (`ZoneAction.hop`; "Leave
    breakfast" in the hotel the same). While both eat, each child's pets have
    their own end of the pets' table, two places each; a pet with no bowl
    stays in her line. Test: `castleForEach`.
11. [x] **Pets sliding by themselves** (Penguin House) and **pets at the
    fireworks** (each child's in front of her own end of the bench). Test:
    `leftoversForEach`.
12. [x] **A second child's save restored into a room**: decided, two begin
    side by side where player one was saved (`HANDOFF-mp-w2-bus.md`), and
    each building takes a second child in from where she stands. Her own
    saved place is not used while two play.
13. [x] **Deep links placing both**: `PlayerSessions.followFirst`.

## Still player one's

- The second telly watcher's pets stay in her line, not in the row in front.
- Player one's close shot walking through a building's door
  (`throughDoor`) has no twin for a second child: she goes in by her iris.

## Watched, 2 Jan 2027 (headless, seed 5, player two on the keyboard)

No page errors in any. Player two alone, player one with two playing, and
both at once: the planetarium, feeding time, the telly, the feast. Player two:
the dodgems' door and out again, a tree up and down, her map. Saves made in
the hotel, the library and the castle, gone back to through "Who's playing?"
by two: both side by side in the room. `/statue` and `/hotel`: both placed.
One player: the telly, the planetarium, the dodgems. Not watched, only
tested: the fireworks with both children's pets, two children with several
pets each at the pets' table.

`tsc`, `typecheck:test`, the six test folders (111 files, 1082 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:fireworks` and
`check:penguin-house` pass.

## Notes for whoever takes over

- `Player.away` is only ever set with two players (`booths.ts`'s `holdFirst`
  returns early with one), so the crowd's new clause changes nothing alone.
- The test file's park is built once (about 15 s) and each `describe` is on
  its own; `-t "<words>"` runs one.
