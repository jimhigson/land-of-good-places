# HANDOFF: two players, the Space Ferris Wheel

Branch `mp/s3-ferris`, from `origin/claude/magical-meitner-2l7h1y` at
`3e15a1549`. 2 Jan 2027. Part of `HANDOFF-multiplayer.md`; the list this
comes from is "Still player one's" in `HANDOFF-mp-s2-join.md` (Rides: "The
ferris wheel, all of it"). The model is the session's own, chosen by the
workflow that started it: ask the session, it is not written here. Pushed
after every commit. No pull request.

Jim's words: *"Both players get the same car if they choose the same type in
the ferris wheel and we skip being first person view again to show both of
them"* and *"If both are on the same ride, it is also full screen and shows
the external view of both of them"*.

## Every item of this part, most played first

All done, played headless in a real Chromium (seed 5; keyboard, a second
controller, and two children's fingers on one phone at 390x844, 844x390 and
667x375), unless a line says otherwise.

1. [x] A second child rides: kiosk, car, her half with her own controls
   (look round by stick, keys or a finger in her half; wave; "let me off";
   the end card), her words in her half, put down at the foot.
2. [x] The other child keeps her park: each picture has its own sky and its
   own park put away (`ferrisScope.ts`, `wheelShare.ts`: the frame's sky is
   the lowest any child is under). A child in a car that is not in this
   picture is hidden in it.
3. [x] Player one rides with two playing, the other child walking about.
4. [x] The cars' card in the chooser's half, by her own buttons, all four
   cars inside half a phone either way up.
5. [x] The same kind chosen by both: one car, both in it, one full-screen
   outside view from boarding to the end.
6. [x] Different kinds: a car each, a half each, each leaves by herself.
7. [x] Pets for each, in both cases.
8. [x] The keeper's talk for a second child, in her half.
9. [x] `/ferris?players=2`: both are stood at the kiosk. It starts nothing
   for player two; she presses like anybody.
10. [x] Both children talking to the keeper at once.
11. [~] Selfie in the shared car: player one's works and has both of them in
    it. Player two's, and player one's from a car of her own: below.

Tests: `test/multiplayer/ferrisForBoth.test.ts`, `ownPress.test.ts`, and
cases in `labelsPerView.test.ts` and `hintWords.test.ts`; each seen red.

## Decided here

- Either child's "let me off" in a shared car ends the ride for both.
- A car that is down waits up to 12 s for a child still choosing.
- If player one walks off before the shared car is down, the other child
  keeps the ride, in a car of her own.
- The words name only the riders' own devices.
- In a shared car either child looks round and either child's finger, anywhere
  on the glass, waves. In a car each, only a finger in her own half does.
- `lookWith` (`rides/aboard.ts`) now gives every shared ride her finger's drag
  in her own half, not only the wheel. Only the wheel was played with it.

## Still player one's

- **A selfie from her seat on the wheel** for player two; and player one's
  takes the whole screen when they are in separate cars. `mp/s3-vehicles` owns
  selfies from seats. At the join: add `'the ferris wheel': 'ferris'` to
  `SEATS` in `childSelfie.ts` with the ride's `seatedForSelfie` settle; its
  `selfieInHalf` covers player one.
- `/ferris?car=` and `?see=` (links a developer types) board player one only.

## Known and left

- With `p2=touch` in the link, player one's words say "Press Space" on a phone
  with no keyboard: her devices there include one until something is pressed.
- When a shared car is left early, player two's half closes at once while
  player one's shows the empty car for the iris's 0.3 s.

## At the join

- `Boarding.outside` is in both this branch and `mp/s3-vehicles` (typed
  `outside?: PerspectiveCamera | undefined` there), and both changed
  `RideScreens.update`: keep one.
- `mp/s3-pause` edits `InputSystem.ts`, `mp/s3-leftovers` edits
  `parkClicks.ts` and `rideGlide.ts`; this branch touches neither file.

## Checks, 2 Jan

Green: `tsc`, `typecheck:test`, the six vitest folders (1077 tests),
`check:cycle-tdz`, `hot-path-churn`, `ride-camera`, `ferris-sights`,
`ferris-cars`, `gondola-sightline`, `labels`, `orientation`, `text`,
`look-around`, `chain-coverage`. One player's `/ferris` replayed: unchanged.
Not measured: frame time with two playing, and a built preview.

Red, in files this branch does not touch, left alone: `check:seed-coverage`
(`test/collision/downBesideWall.test.ts` is in no shard, so CI never runs it)
and `check:radial-hop` ("no landing on the top" at 15 degrees).
