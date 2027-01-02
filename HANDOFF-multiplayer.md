# RESUME HERE (written 2 Jan 2027, when Jim shut the Mac down)

All work was stopped at his word. Everything is committed and pushed;
nothing is running (no engineers, no servers, no browsers).

**Where things are**
- Working branch `claude/magical-meitner-2l7h1y`, checked out at
  `/Users/jim/dev/landOfGoodPlaces.worktrees/multi`. Draft PR #1381 to
  `main`: NOT for merging. Jim, 1 Jan: no release until "both players
  [can] do everything in their split".
- It holds: start and device screens, two markers on character select,
  creators in halves, each child's own save; one picture when close with
  his zoom rules, split otherwise, find-arrows; doors, rides, shops,
  stalls, curtain games, menus and the buildings' insides per player
  (`mp/s2-*`, joined and played); `main` merged in at 78f82064a.
  1,068 tests pass; a one-player pass on the build had no errors.
- `HANDOFF-mp-s2-join.md` has the one consolidated "Still player one's"
  list. `HANDOFF-mp-s2-seam.md` is the guide to converting a subsystem.

**Six unfinished tracks, each on its own pushed branch with its own
handoff (`HANDOFF-mp-s3-<name>.md` on that branch). None is merged.**
Two engineers were stopped mid-work on each of the first five (a usage
limit, then this shutdown); where a branch's last commit is "WIP:
unfinished edits when work was stopped ... (not checked)" that commit may
not compile: read its diff first, finish or undo it.
- `mp/s3-ferris` (43f679d61, WIP on top): the Space Ferris Wheel for both,
  the shared car seen from outside.
- `mp/s3-vehicles` (d960dde39): both children in one vehicle, the outside
  picture, a selfie from a seat, a lift panel each.
- `mp/s3-tools` (abec98f0b, WIP on top): book reader, T-shirt drawing,
  wardrobe, Keeb-Kerb cabinet, shop list panel, each in her half.
- `mp/s3-leftovers` (a839d156f, WIP on top): her map, her own save flags,
  a bubble each, close-up cameras in her half, and the rest of the list.
- `mp/s3-pause` (b920fd08e): BUILT, never reviewed. O / RB / a corner
  button pause for each child, the pause card, every pad on the start
  screens. Its handoff lists what was not watched.
- `mp/s3-angled` (05a0ab808): the angled split (`?split=straight|angled`).
Each branch was made from the working branch before `main` was merged
into it: merge the working branch into each first (`src/core/inkPass.ts`
will need care: the hidden pictures and main's ghosts are per view).
To resume: one engineer per branch, then a reviewer who PLAYS it, then a
fix pass; then an integration engineer to join them (they will conflict),
as was done for `mp/s2-join`. The workflow scripts used are under
`~/.claude/projects/-Users-jim-dev-landOfGoodPlaces-worktrees-multi/*/workflows/scripts/`
(`two-player-remainder-resume-*.js` is the one to re-run).

**CI on PR #1381 is mostly red (first ever run on this work).** Checks
(25 of 29 shards), Procgen invariants (both shards, in seconds), Start
size, Coplanar faces, Swept bus, Park 5 still accepted, both "a reload
gets the new build". `mp/ci-green` (a194539c2, pushed, NOT merged) has the
first two fixes: the boot-chunk check (the module that keeps the mouse off
another child's panel stays in the boot) and `check:exits` /
`check:tap-open-ground` following the new names and tap routing. Leads the
engineer was on when stopped, none confirmed fixed: `check:exits` rides
part was still running; `check:camera-framing` (Escape ending a ride
differs from main); `check:icon-outlines` (its map step);
`check:update-adoption` (its "never arrives" step holds a chunk by name
and the `InputSystem` chunk may no longer exist as its own chunk: compare
main's chunk names with this build's). Not yet looked at: the Procgen
invariants shards failing in seconds (suspect the shard map /
seed-coverage guard in `test/procgenShards.ts`), Park 5 (check whether a
rewritten `parks/5.json`, manifest or `farShapes.json` was ever committed:
`git log --stat origin/main..HEAD -- parks src/art/farShapes.json`), Start
size (two-player code should load only when two play), Coplanar, Swept
bus. Red on main before this work, not ours: `check:seed-coverage`
(`test/collision/downBesideWall.test.ts` in no shard), `check:pow-operator`,
`check:flat-primitives`, `check:ink` (kerb-strip), one snowballs test.
Never weaken or skip a check to get green.

**Open with Jim**
- Invisible walls for player two on keys: he parked it; it did not
  come back with `&perf=1` on the link. If it returns he will reproduce
  it in his own Chrome for inspection over the Chrome MCP.
- My reading of his zoom rule (a chosen zoom gives way just enough to
  keep both children in the picture) is unconfirmed.
- Nothing has been tried on a real phone or with a real Bluetooth pad;
  frame times are headless Chromium on the M4 Pro only (two players split
  about 8 to 11 ms a frame against 6 to 8 for one).

**Practical**
- Engineers' worktrees `.claude/worktrees/wf_a3c08347-b70-*` (and any
  `wf_ca84e837-559-*`) may still be on disk: everything in them is pushed;
  remove them (`git worktree remove`), they are no longer needed.
- Test browsers: muted and queued to two at a time through `quietPw`
  (`quiet.mjs`). The copy used was in this session's scratchpad
  (`/private/tmp/claude-501/s/436451223254/scratchpad/look/`), which a
  restart may clear: rebuild it from the project memory notes "two
  headless browsers max" and "silent test browsers".
- `pnpm run build` rewrites `parks/5.json`, `parks/manifest.json` and
  `src/art/farShapes.json`: `git checkout --` them, never commit them.
- Jim's preview was `pnpm run build` then
  `pnpm exec vite preview --port 4874 --strictPort` in this worktree;
  two players by link: `/spawn?pos=0,0&players=2&p2=keyboard`.
- The model for this work was the session's own, chosen by Jim; the Fable
  usage limit was hit on 2 Jan (its message said it resets 8 Jan, 10am
  Europe/London). Ask him which model to continue on.

---

# HANDOFF: local two-player, split screen

Branch `claude/magical-meitner-2l7h1y`. Started 1 Jan 2027. The model is the
session's own: ask the session, it is not written here.

## What Jim asked for (1 Jan 2027)

Local two-player by split screen, with the door left open for network play
later (interfaces a remote server could implement; local and remote need not
share code paths; never at the cost of performance).

- The screen splits on its larger axis. Each half has an arrow at its edge
  towards the other player. Indoors the arrow points at the door of the
  building she is in.
- Time manipulation is off in two-player.
- Fireworks start only when both are ready to watch, then full screen.
- Both in the same vehicle: full screen, outside view of both. Ferris wheel:
  the same car type means the same car, and no first person.
- A player opening the map splits her own half again on the other axis.
- Mouse is always player one. The keyboard can be player two.
- A one-player / two-player start screen before character select, then
  device assignment (keyboard, mouse, controller). Character select has two
  markers; a new character's creation goes into that player's half.
- Phone with no controller: ask to pair one, or share the screen by touch,
  and then it is always split. Smart multi-tap in single player too: a stray
  second finger must not lose the real tap.
- Controls become interfaces with several implementations. Rationalise as we
  go. No file of 5,000 lines (`Game.ts` was 5,104, `style.css` 6,988).

## His answers to the questions (1 Jan 2027)

| question | answer |
|---|---|
| Saves | Each child picks her own saved character and keeps her own things, saved to her own slot. They play in player one's park and clock. |
| What one child's menu or mini-game does to the other | It runs in her own half and the other plays on. Only the real pause stops both. |
| Long tapped journey with fast-forward off | She runs there at normal speed. Nothing speeds up. |
| Touch-only device and the full-screen moments | Full screen where the moment is mostly not interactive, or minimally so. |
| Delivery | Stages, a draft pull request each. |
| Frame rate | 120 on a computer, 60 on phones, and some slippage is fine **so long as single player is not slowed**. Check that level of detail drops for the smaller picture. |
| Cat bus | If either character is new, both ride in together. |
| Same ride | The same vehicle only. |

Defaults taken without asking (say so if they turn out wrong): the keyboard
is one player's whole keyboard; each half shows only its own rainbow outline
and chips; first come, first served for one-child things; the two children
are solid to each other; always split on foot, however close they stand.

**One thing in the request does not match the code:** the game has no "skip
to night" for the fireworks. By day she is told to come back at night, and
the clock only stands still while the show plays.

## What the code assumes today (21 readers, 1 Jan)

One `Player`, `IsoCamera`, `InputSystem`, `gameStore`, HUD, `Selection`,
`TapNavigator`, `Parade`, `cameraOverride` and `paused` flag.
`World.attachPlayer` hands the one player to about 40 subsystems.
`FrameContext` has one `input` and one `playerPosition` (92 reads). Which
space is drawn, the light rig, the sky and the fog follow the one player's
space. The full reader reports are in the session's workflow journal, not in
the repo.

## Checked facts worth keeping (critic pass, 1 Jan)

- The menu's "Next day" pill was removed on 21 Dec 2026 and `World.nextDay`
  has no caller: there is nothing to decide about it.
- Pause writers are exactly: Cute-o-dex, what's new, dex prize, shop panel,
  face paint, book reader, shirt drawing, Escape, `/view`, and a curtain
  mini-game's `frozen`. The wardrobe does not pause.
- The claw machine is an in-park close-up, not a curtain game.
- Only one gamepad is read today, and it is the most recently connected one:
  waking a second controller steals player one.
- The renderer has no `preserveDrawingBuffer`, so holding one view's last
  picture while the other draws needs that picture kept or redrawn.
- Physics has no fixed step (`dt / slices`, no accumulator) and there are 56
  `Math.random` calls: the network door is state sync, never lockstep.
- The park camera is a `PerspectiveCamera`; ARCHITECTURE.md still says
  orthographic.
- The ink pass sizes its hidden picture from the whole drawing buffer and
  copies the window scissor onto it (`inkPass.ts` 159-175): under a viewport
  it must size and place from the view.
- "Press the keyboard in a second location" is real both ways: a second
  finger kills a tap (`PointerControls.ts` 391-399), and a held movement key
  cancels a tapped walk (`TapNavigator.ts` 596, 883, 892).
- The longest tapped route on the eight parks has not been measured.

## The shape being built

- **Controls**: hardware is read once a frame by shared devices
  (`core/input/devices/`). A `ControlSource` per assigned device writes a
  plain `ControlFrame`. `PlayerControls` is what every consumer reads, one
  per player. A remote player is a source filled from packets.
- **Profile**: `{ slot, character store, flags, autosave }` per player.
  Session state (pause, clock, debug) is separate. `gameStore` stays the
  name of player one's store, so old call sites and 61 scripts keep working.
- **Session**: one per local player: controls, `Player`, camera, selection,
  tap navigator, pets, HUD root, view.
- **Views**: one canvas, one renderer, `setViewport` + `setScissor` per
  view, render targets sized to the view. `ViewLayout` owns the rectangles:
  full, two halves on the long axis, a half divided again for the map.
- **Per-view world state** applied before each view's draw and put back:
  which spaces are drawn, light rig, fog, sky, culling, level of detail.
- **Compatibility**: `game.player`, `game.camera`, `game.input`,
  `world.attachPlayer`, `X.playerIsInside` keep meaning player one.
  `FrameContext` additions are optional.

## Added by Jim, 1 Jan, on the Mac: mouse cursors

- "if the mouse player moves their cursor to the other player's split, make
  it show a 'no action' cursor."
- "Let's also implement novelty/interesting cursors that show thing that will
  happen on click, ie if a click will make the user walk to a spot, show a
  legs walking icon, and also pre-highlight the spot they will walk to under
  the cursor on click"
- "if hovering on a door, show a door mouse cursor with an arrow pointing
  into the door etc"

- "on character selection screen it needs to be more obvious who is
  selecting, show 'player 1' or 'player 2' on the selected rectangles, and
  also on the mouse pointer. We should never use the standard browser
  pointers, but stylised ones with often showing extra info drawn in our
  standard art style"

So: the cursor says what a click will do (walk, go in a door, and the other
things a click can do), the walk spot is marked under the cursor before the
click, and the other child's half shows "no action". Single player gets the
cursors too. Icons are drawn in the family of `src/core/icons.ts`, never
emoji. The pointer already reports owner 0 with |ndc| > 1 over the other
half when `viewOf` is wired (see `HANDOFF-mp-w1-pointers.md`).


## Stages

1. **Foundations and two children on foot.** Wave 1 (single player
   unchanged): the input split, the render split with a `?views=2`
   developer flag, per-view pointers with smart multi-tap, the store split.
   Wave 2: sessions and a second player, per-view world state, a HUD per
   half, the arrows. Wave 3: start and device screens, two markers on
   character select, creation in a half.
2. Shared vehicles full screen, the ferris wheel's shared car, the cat bus.
3. Fireworks ready gate. The map's second split. Time manipulation off.
4. Mini-games and panels in a half. Pause for two.
5. Touch-only two-player, controller prompt, real-device frame times.

## State

- [x] Familiarised, questions answered.
- [x] Wave 1, merged into `claude/magical-meitner-2l7h1y` at `a4ffab5`
  (1 Jan): `mp/w1-input`, `mp/w1-render`, `mp/w1-pointers-fix`,
  `mp/w1-store-fix`, no conflicts. `tsc`, `typecheck:test` and
  `vitest run test/input test/store test/multiplayer test/ui` (47 files, 432
  tests) pass on the merge. Each track's own notes are in
  `HANDOFF-mp-w1-*.md`. Every branch is pushed.
- [x] On the Mac, 1 Jan: `main` merged in (clean), `mp/remove-next-day`
  merged (tsc, typecheck:test, weather/parade/hotel tests pass;
  `check:hotel` was still running when this was written).
- [x] Looked at on the Mac's GPU (boot about 4 s): single player at
  `/spawn?pos=0,0` is as before; `&views=2` splits left/right at 1280x720
  and top/bottom at 720x1280, no errors.
- [x] Merged 1 Jan: `mp/w3-start` (start and device screens, `PlaySetup`,
  `HANDOFF-mp-w3-start.md`) and `mp/w2-sessions` (a second child on foot,
  `PlayerSession`, `HANDOFF-mp-w2-sessions.md`, which lists everything that
  still serves player one only). Joined: `playersFromSetup` in
  `game/session/deviceSplit.ts` turns the start screen's answer into the
  game's players; a `players=2` link wins over it. Watched: start screen ->
  Two players -> Go -> creator -> the cat bus, with two sessions made
  (mouse / keyboard), and `/spawn?pos=0,0&players=2&p2=keyboard`.
- Measured by the sessions engineer, headless on the M4 Pro, 1280x720 at
  pixel ratio 2: one player 332 draws, 8.4 ms p50; two players 607 draws,
  10.9 ms p50, 14.3 ms p99. Two players miss 8.3 ms here.
- [x] Merged 1 Jan: `mp/w2-cursors` (click intents, drawn cursors, no
  browser pointer, `setPointerBadge`), `mp/w3-select` (two markers on
  "Who's playing?", both must choose, creators in halves, player two's own
  saved character), `mp/w2-bus` (both ride the cat bus, one film). Each has
  its own handoff. 749 tests pass on the merge.
- Jim, 1 Jan, later: on foot the screen is **one picture when the two are
  close**, splitting when they walk apart and joining again (this replaces
  the earlier default "always split on foot"). And: "give player 1 and 2 a
  distinct colour to show their destination waypoints, name label, cursors
  etc in".
- Jim, 1 Jan, on the joined picture: "we should be joint when close
  together, both at the start and any time they become close enough. If
  just quite far away, the view should zoom out until they can no longer
  fit at minimum zoom, and then should split. When coming together, again,
  should start at minimum zoom, and zoom in as the two get closer or
  further away, without automatically going very close. If the user
  overrides zoom, that should be respected and treated as fixed until the
  next split or join." And a bug: "if player 1 zooms, their name tag gets
  bigger or smaller in player 2's view - these should not be real-world
  models but view-dependent labels, so both can show them at their own
  size".
- Jim, 1 Jan, a bug: "we also only get shadows near player 1 - this is
  wrong, it should be near whichever player we are rendering for at the
  time, or really, near the camera's visible area, not dependent on the
  player at all". So the sun's shadow box is fitted to what each view's
  camera sees, per view, never to a player's position. `mp/s1-views` owns
  `DayNight.fitShadowsTo`; check its result against this and follow up.
- Jim, 1 Jan, two faults: "player 2 also doesn't get actions like 'pick
  flower' 'kick balls' etc and player 1 gets keyboard hints on their in-game
  actions even though they're using the mouse - both are wrong, they should
  get hints appropriate to them (for the mouse none since clicking is
  obvious enough)". So: selection, chips and zones per player (next track,
  after `mp/s1-halves`, which gives each half its own HUD), and each
  player's hints show only her own device's buttons; a mouse player gets no
  key hint at all.
- Jim, 1 Jan: "when controlling by keys there seems to be an invisible wall
  near the fountain that stops from entering it". NOT reproduced, parked by
  Jim ("ignore it for now"). He stopped short of the pink wall with nobody
  in the way. Tried: player two by keys from 16 bearings, as a guest by
  link (player one far, and beside the fountain) and in a real game after
  the bus: she reached the wall (5.08 m from the centre) every time. Not
  tried: a saved character with pets; a controller; the built preview.
- Jim, 1 Jan: "since each player (p1,p2) has a unique colour, the
  split-screen should show a line between them, drawn in two bands, with
  the player's colours on each side of the band, as two parallel, adjacent
  lines". So the divider is two stripes side by side: player one's colour
  on her side, player two's on hers. Colours from the one owner
  (`playerColours.ts`, `mp/s1-halves`). To do once halves and together are
  merged (the line must also grow and shrink with the join/split change).
- QUEUED for after the current split work (Jim, 1 Jan): **an angled
  split**, the line perpendicular to the direction between the two
  players, turning as they move. His words: "it would be a split
  perpendicular to the direction between the players. Let's keep this for
  after the current split work is done. Each split I think is guaranteed
  still to have at least one corner a hud can be put in, in one of the
  corners of the display". Plan: draw each view over its region's bounding
  rectangle under a stencil mask; the ink, rainbow and mist passes respect
  the mask; pointer ownership by point-in-region; each camera centres her
  in her region; each child's HUD sits in a display corner her region
  holds. Measure the frame cost (estimate, unmeasured: a few to 15%).
  Builds on `mp/s1-together`'s animated line and shared camera.
- [ ] In flight, one workflow: a seam commit (`mp/s1-seam`), then
  `mp/s1-views` (each half draws and lights its own child's space),
  `mp/s1-doors` then `mp/s1-doors-big` (doors open for the second child),
  `mp/s1-halves` (HUD and iris per half, player colours, name labels,
  find-arrows) then `mp/s1-together` (one picture when close). Each is
  reviewed by running it, then fixed. The plan they follow is the design
  run's output, kept at
  `/private/tmp/claude-501/s/436451223254/scratchpad/plan2b.json`.
- [x] Merged 1 Jan evening: `mp/s1-seam`, `mp/s1-views`, `mp/s1-doors`,
  `mp/s1-halves` (each reviewed by running it, all approved; 856 tests pass
  on the merge; watched: two halves, both names, find-arrows, shadows in
  both). Still in the workflow: `mp/s1-together` and `mp/s1-doors-big`, in
  review. Known from the reviews: the library half has no lamp pools when
  the other child is in the park; player two's name hides behind player
  one's when they stand close and zoomed out; the wheel zooms player one's
  camera wherever the pointer is.
- Jim, 1 Jan: "player 2 can't hit 'p' to take a selfie, and also the train
  doesn't stop if they are standing in front of it, like it does for p1 -
  all dynamics that apply specifically to p1 are wrong and need to be
  addressed". So the next wave is a sweep: every subsystem in
  `World.attachPlayer`, every `playerPosition` read in `World.update`, and
  `Game`'s own player-one things (selfie, map, dex, pause keys, pet menu,
  chips and zones), converted to serve every player. The list to work from
  is "Still serving player one only" in `HANDOFF-mp-w2-sessions.md`, less
  what the s1 tracks did.
- Jim, 1 Jan, still open: invisible walls for player two on keys "in many
  directions", within seconds of holding down-right from
  `/spawn?pos=0,0&players=2&p2=keyboard`; player one on the mouse is fine.
  Not reproduced headless (Chromium, fresh profile, seed 5): she walked
  80 m. Untried: his saved game's park seed, real key auto-repeat, 120 Hz.
- [x] Merged 1 Jan night: `mp/s1-together` (one picture when close, Jim's
  zoom rules, the two-colour split line) and `mp/s1-doors-big` (castle and
  hotel doors for the second child). 896 tests pass on the merge; a
  one-player pass on the built merge (fresh start, walking, returning save,
  ride links, hotel) had no errors.
- Jim, 1 Jan: NO RELEASE until both players can do everything in their
  split: "this is basic functionality required for gameplay, not extra ...
  When done we will consider a release". The branch is held, not split.
- Jim's invisible walls: parked by him ("ignore them for now until they
  do [come back]"); if they return he will reproduce in his own Chrome for
  inspection over the Chrome MCP. One clue: the together engineer saw a
  second child at (2, 0) from `/spawn?pos=0,0` not move when `W` was held.
- [x] 2 Jan: the foundation (`mp/s2-seam`) and all eight area branches
  (`mp/s2-park`, `-rides`, `-stalls`, `-menus`, `-castle`, `-hotel`,
  `-houses`, `-touch`) are built, each reviewed by playing it and fixed,
  all pushed, each with its own handoff and "still player one's" list.
  `mp/s2-seam` and `mp/s2-park` are merged into the working branch
  (tsc passes). The other seven conflict with each other.
- [x] 2 Jan: the seven are merged on `mp/s2-join` (pushed; not yet merged
  into the working branch), with the joins between them done and played
  with two players and with one. `HANDOFF-mp-s2-join.md` has every
  conflict, every join, what was played, and the one consolidated "still
  player one's" list. Four joins found there were real faults: two pets
  menus and two carried things for a second child, her pause press heard
  twice (the park stopped and started in one frame), and player one's
  game cross lying under her pause button.
- [x] 2 Jan: `mp/s2-join` (all nine s2 branches joined, played by three QA
  players, six findings fixed) is fast-forwarded into the working branch;
  `main` is merged in (one conflict, `src/core/inkPass.ts`: main's ghost
  outlines are now per view too). 1,068 tests pass. A draft pull request
  is open from the working branch to `main` so CI runs; it is NOT for
  merging until Jim says so. The consolidated "still player one's" list
  is in `HANDOFF-mp-s2-join.md`.
- 2 Jan: the first `two-player-remainder` run was cut off by a usage limit
  on the model. Only `mp/s3-pause` finished building (its review never
  ran). The other five had pushed 4 to 9 commits each; their unsaved edits
  were committed as "WIP: unfinished edits when the engineer was stopped
  (not checked)" and pushed. Nothing was lost.
- CI's first run on draft PR #1381 is mostly red: Checks (25 of 29
  shards), Procgen invariants (both shards, in seconds), Start size,
  Coplanar faces, Swept bus, Park 5 still accepted, and both reload
  checks. Causes not yet established.
- [ ] In flight: workflow `two-player-remainder-resume`: the five tracks
  resumed from their branches (each merges the working branch first),
  then reviewed by playing and fixed; `mp/s3-pause` reviewed and fixed;
  and `mp/ci-green`, one engineer triaging the CI reds by cause.
- (superseded) The line below was the run that was cut off.
- [ ] In flight: workflow `two-player-remainder`, six tracks from the
  working branch, each reviewed by playing and fixed: `mp/s3-ferris`,
  `mp/s3-vehicles`, `mp/s3-tools`, `mp/s3-leftovers`, `mp/s3-pause`,
  `mp/s3-angled`. Then: join them (expect conflicts: use an integration
  engineer as for s2), fix CI reds on the PR, real phone and pad.
- (done) The next line's run produced the join above.
- [ ] In flight: workflow `two-player-join-areas` merges those seven onto
  `mp/s2-join` (from the working branch), then three QA players play the
  result and one engineer fixes what they confirm. Then merge
  `mp/s2-join` into the working branch, rebuild Jim's link (port 4874),
  and give him the consolidated "still player one's" list from
  `HANDOFF-mp-s2-join.md`. Biggest known gaps before the join: ferris
  wheel and giant slide for a second child, both children in one vehicle
  (Rail Race and Skyride are one at a time), the book reader, drawing a
  T-shirt, wardrobe/dressing up, the Keeb-Kerb cabinet, shop pet-invite
  scenes.
- (superseded) The line below describes the run that produced the above.
- [ ] In flight, one workflow (`two-player-everything-for-both`): a
  foundation on `mp/s2-seam` (actions, outline and chips per player, hints
  by device, every player attached to the park, a half-screen seam for
  whole-screen moments, shadows by camera), then eight tracks from it:
  `mp/s2-park`, `mp/s2-rides`, `mp/s2-stalls`, `mp/s2-menus`,
  `mp/s2-castle`, `mp/s2-hotel`, `mp/s2-houses`, `mp/s2-touch`; each is
  reviewed by playing it, then fixed. Then: merge, the angled split, a
  draft PR for CI, real-device frame times.
- [ ] After that: player two pressing things (lifts, seats, shops, rides),
  then stages 2 to 5.
- Test browsers on this Mac go through
  `/private/tmp/claude-501/s/436451223254/scratchpad/look/quiet.mjs` (muted,
  two at a time over all agents). `pnpm run build` rewrites the three park
  files here too.

Left open by wave 1, for a real phone: a very small quick pinch, and a quick
pinch with one finger anchored, now read as taps and not a zoom (one line in
`lookForPinch` puts the zoom first; see `HANDOFF-mp-w1-pointers.md`).

Red on `main` itself, not ours: `check:seed-coverage`
(`test/collision/downBesideWall.test.ts` is in no shard), `check:pow-operator`
(7 uses in `src/world`), `check:flat-primitives` (5), `check:ink` (kerb-strip),
one snowballs test.

## Working notes

- Node 26 here is `/opt/nvm/versions/node/v26.15.1/bin`; put it first on
  `PATH`. `pnpm` then self-switches to 12.1.0.
- `pnpm run build` rewrites `parks/5.json`, `parks/manifest.json` and
  `src/art/farShapes.json` on this Linux container. Restore them
  (`git checkout --`) and never commit them from here.
- Headless look: `pnpm exec vite preview --port <own> --strictPort`, then
  Playwright Chromium with `--use-angle=swiftshader
  --enable-unsafe-swiftshader`. A boot takes up to a minute in software.
- `scripts/` is not typechecked: a renamed member of `Game`, `Player` or
  `World` breaks checks only at run time.
