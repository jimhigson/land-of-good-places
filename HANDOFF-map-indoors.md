# Handoff: map works indoors (#789)

Branch `feat/map-indoors-789`, worktree `.claude/worktrees/map-indoors`, draft PR #794.

## Done
- `src/world/wayOut.ts`: `WayOut` + `LeavableBuilding { wayOut(); leaveNow(then) }`.
- Castle/Hotel(+HotelInterior)/Library/ReptileHouse: `wayOut()` is the one owner of the
  exit spot; their door exits teleport to it (ReptileHouse via its `doormat` getter).
  `leaveNow(then)` = the door's own `spaces.changeTo(<door midpoint>, undefined, then)`:
  `then` runs on the iris's `opened` callback, once the iris has opened on her at the door
  (InteriorControls.iris / SpaceManager.changeTo take an optional `opened`). All four refuse
  while riding or mid-change.
- Castle `frontDoor` zone gated on `BuildingZoneState.inside`: a tap on her own building is refused
  in all four.
- `World.buildingOf(space)`; `World.openAreaAt` no longer memoises []; `openAreaOf(garden)` asks
  each building's `wayOut()`.
- `ParkMap`: indoor castle floor-plan mode deleted; one park view (GAME_DESIGN #24 waits on Jim).
  `pickAt` decides first (attraction thunk / reachable / refuse), then from indoors calls
  `leaveBuilding(go)`; a `picks` counter makes the latest pick win over a door's pending walk.
  Reachability asked against `GARDEN_PLAY_BOUNDARY`. `clientPointOf(x,z)` for checks. Marker at
  `whereInPark()`.
- `Game`: `attractionNear` (thunk), `whereInPark`, `leaveBuilding` (no walk cancel; drops the
  deferred walk if she is not in the park or is riding when the iris opens).
- `scripts/check-map-indoors.mts` + `check:map-indoors` / `check:served-map-indoors`, in
  `check:shard-12`. 15 cases: 12 building spaces, keyring rack picked from the lobby, castle
  tapped from its roof, a later pick made as the iris opens. Prove modes: no-space-switch,
  wrong-door, no-walk, midwalk-program, own-door-offered, attraction-walk-only, walk-behind-iris.
  The later-pick case was proved red by a temporary src edit (deferred walk always runs): "the
  keyring rack was used — the first pick's walk replaced the later one".
- Procgen invariant `everyBuildingsWayOutIsUsable` incl. `wayOutIsAtItsDoor`: green 16/16.

## Proved
- check:map-indoors green 12/12 on seed 5. Red: no-space-switch (bounds/pets/drawn/walk fail per case),
  wrong-door (12x "landed 3.000 m from the door spot"), no-walk (12x "walk ended 79-93 m from"),
  midwalk-program (pending). Logs in scratchpad run*-*.log.
- Invariant green 16/16 seeds. Red (throwaway worktree, diff in scratchpad inv-redproof.diff): castle
  way out moved into the facade -> "not clear ground" + "put-down moves her 0.750 m"; reptile wayOut
  null -> "no way out"; library 10 m back into the cella -> "cannot be walked to from the gate".
  CORRECTION (review, comment 7344964372): the browser check's 1 cm pin is to `wayOut()` itself, so it
  CANNOT catch a moved door — the reviewer moved the library's 4 m and it stayed green. Fixed by
  `wayOutIsAtItsDoor` in the invariant: measured against each door's own walk-in band (castleFrontDoorBand,
  Hotel.towerDoorBand, library/reptile doorBands()[0]) and drawn front (drawnDoorstep: entrance-steps,
  tower-door-glow, shell-steps, rh-mouth). Clauses: out of the trigger by PLAYER_RADIUS; |across| within
  halfAcross - radius; not more than radius up the drawn front; within 8 m of the trigger; facing the band yaw
  (0.05 rad). Measured on 16 seeds (scratchpad measure2.log): castle along 3.25 (0.37-0.54 m behind the steps'
  edge), hotel 4.0, library 6.42-6.52 (front 4.30-4.51), reptile 4.37. Red proof (inv2-redproof.diff,
  inv2-red.log, seeds 5 and 0): library 4 m in -> "1.97 m up its drawn front"; hotel 3 m sideways -> "not
  within its 3.40 m opening"; reptile 10 m out -> "13.18 m out from its trigger"; castle facing PI -> "faces
  3.14 rad off". Green 16/16.
- check:exits (NOT_DRIVEN key updated), park-map, hud-during-rides, castle, hotel, library,
  reptile-house, tap-spacing: all exit 0. tsc + typecheck:test exit 0.
- Preview https://pr-794-2453830-land-of-good-places.blockstack.workers.dev/hotel loaded headless, works;
  sent to main. Screenshots on qa-screenshots under map-indoors-789/ (1..9).

## CI
#796 (Install Chromium fix) merged; main merged into this branch at 7d418b95 (rerere off).

## Open question (do NOT change until the Overseer relays Jim's answer)
The castle's old indoor floor-plan map view was removed by this PR. Jim has been asked about it.

## CI cost
check:served-map-indoors on CI (SwiftShader): 16m19s; shard 12 18m26s of 30m (11m34s spare), run 46855620724.

## Gotcha
The session scratchpad is SHARED with sibling agents: a generic `pr-body.md` there was overwritten by the
#790 engineer and briefly clobbered #794's body (restored from GraphQL userContentEdits). Use unique names.

## Review round 1 (all in commits 10ee6b7e, 029e2af4)
- openAreaAt no longer memoises []; openAreaOf(garden) asks each building's wayOut().
- ReptileHouse.wayOut reads its doormat getter. Building.leaveNow refuses while riding.
- Game.leaveBuilding no longer cancels the walk (changeTo does it on accept).
- Castle frontDoor zone gated on BuildingZoneState.inside -> tapping the castle from inside refuses.
- check: keyring rack picked from the hotel lobby (used on arrival; red under attraction-walk-only);
  castle tapped from its roof (refused; red under own-door-offered: "moved her to castle.mall");
  pets vs boot count. NB the keyring view moves her 3.5 m to the rack on arrival (same outdoors), so
  that case's arrival is "the rack was used", which Selection only does within reach.
- NOT changed: a tap on the castle's steps inside the trigger band from inside takes her out and in
  (reachable open ground); same as walking there.

## QA round (coordinator: QA pass, two follow-ups)
- In this PR: the walk now starts on the iris's `opened` callback (InteriorControls.iris / SpaceManager.changeTo
  gained optional `opened`; all four leaveNow pass `then` there). Game.leaveBuilding skips it if she is no longer
  in the garden or is riding. Real-clock probe (scratchpad reveal-realtime-probe.mjs), hotel lobby: old = walking
  at reveal, 14.65 m off the door when fully open; new = 0.00 m, not walking, at reveal. Check asserts it at
  reveal via MutationObserver on transitions.iris data-closed; red under MAP_INDOORS_PROVE=walk-behind-iris.
- Separate: filed #810 (map tap on the castle from the park walks her round the back: isReachable calls the
  castle's hollow middle open ground). Fix in its own PR AFTER #794 lands; check every building.

## Re-QA round (coordinator: FAIL; fold #810 in here)
- Cause: ParkMap.isReachable called a building's hollow middle open ground; only the wall line was refused,
  and the own-castle tap sat on the wall. Fixed: ParkMap.buildingTapped (footprint from ANCHORS_BY_ID at the
  map feature's x,z, castle at BUILDING_CENTRE; else the picture core box recorded at render). Own building ->
  refused "You're already here!" BEFORE attractions; other building -> attraction (its entrance) else walkTo(wayOut);
  isReachable false on building ground. World.leavableBuildings pairs anchor<->building. ParkStand.inside replaces indoors.
- Chip over iris: CSS `:has(> .iris[data-closed='true']) > .action-chips {visibility:hidden}` (immediate; the
  check clock holds ticks during an iris, so a tick-based fix could not be measured).
- Found by the check's hit test: hidden chips caught taps (.action-chip pointer-events:auto beats parent none).
  CSS: `.action-chips[data-show='false'] .action-chip { pointer-events: none }`.
- Check: own-building sweep (13 pts/building, every case), park sweep (4 buildings, entrance taps <= 7 m of
  wayOut, others exactly wayOut, castle middle walked), chip sampling while iris shut (lobby + reptile chipUp),
  every tap dispatched in-page via __tapMap (Playwright click flaked past TAP_MAX 600 ms) with elementFromPoint hit test.
- Red: unfixed head f55c5eb1 31 problems; no-building-ground 32; chip-over-iris 6; hit test red on c04a730d.
  Green 96e4d4e0: 15/15, 165 own taps refused, 14+30 park taps, 6 chip cases.
- The repick case's second pick now dispatched inside the reveal callback (CI run 46913238025 lost the race).
- CI 46929595539 (9838bc17): shard 12 ran out of its watchdog (26m28s) - per-tap round trips cost ~1 s+ each
  under SwiftShader. 6266686d batches each case's / building's taps into one page.evaluate (local 47 s green).
- Pushes c04a730d..277620b1 created NO CI runs: GitHub Actions/webhooks incident 2 Dec ~17:00-19:00 UTC
  (githubstatus: "Incident with Webhooks and Actions"; dropped events are not replayed). Re-push to trigger.

## Shard split (coordinator: shard 12 at 23m24s vs 26m28s watchdog is too thin)
- Main's last 3 CI runs, Checks shards max: 12 is lightest at 2m31s; map-indoors alone 20m49s on CI (46944720307),
  so no shard (and no runner of its own, <5 min spare) gives 10 min. Split: MAP_INDOORS_PART=rooms (castle floors +
  hotel rooms, 9 cases) on shard 12 via check:served-map-indoors-rooms; =rest (6 cases + park taps) on NEW shard 15 (17 since #793)
  via check:served-map-indoors-rest. Case.part is the partition. Estimated 12 ~14m30s, 15 ~10m30s.
- Chain parsed (scratchpad chain-compare2.mjs): nothing lost vs main or 05d54e2d; shard steps: served-map-indoors
  -> -rooms + -rest. chain-coverage ok (15 shards, 102 steps). Both served parts green locally (99 + 66 taps).

## When #793 merges first (it adds shards 15 and 16): renumber ours 15 -> 17
Rehearsed on a throwaway worktree (3e4b913f + origin/fix/camera-bottom-edge-790), all green:
1. `git -c rerere.enabled=false merge origin/main` - conflicts: package.json, checks.yml, with-dev-server.mts.
2. with-dev-server.mts: keep BOTH env lines (CHECK_MAP_INDOORS_URL and CHECK_CAMERA_FRAMING_URL).
3. package.json: do NOT take git's text. `git checkout --theirs package.json`, then
   `node <scratchpad>/map-789/rebuild-chain.mjs $(git merge-base 3e4b913f origin/main) 3e4b913f origin/main --write`
   (rebuilds from main's step list: main's scripts + ours; our new shard renumbered after main's highest; our
   step appended to shard 12; `check` = all shards; it fails on lost/extra steps). Expect shard-17 = -rest.
4. checks.yml: take #793's 15/16 comment, matrix [1..17], our comment "12 and 15" -> "12 and 17" (twice).
5. check-map-indoors.mts header: "CI shard 15" -> "CI shard 17".
6. pnpm run check:chain-coverage; parse check/check:all reachable sets vs main and vs pre-merge head: lost [].

## #793 merged first (main b0bb1b8a): renumber DONE
- Applied the procedure above in the merge commit: shard-17 = check:served-map-indoors-rest; matrix [1..17].
- CI 46971827673 on 3e4b913f measured the split: shard 12 9m19s, rest part (then 15) 8m30s. checks.yml comment
  now records those (estimates were 14m30s / 10m30s).

## QA round 3 fail: picture taps (castle tower roofs, hotel canopy + flag) taken
- Cause: buildingTapped used a hand-kept "solid core" box (x +-0.3, y -0.42..0.4 of size); drawCastle's
  roofs reach -0.52 / +-0.44, drawHotel's canopy +-0.32 / -0.44, flag -0.58. Two definitions.
- Fix (one owner): src/ui/canvasSilhouette.ts recordSilhouette(ctx, draw) - a Proxy ctx passes every call
  through and keeps each filled/stroked path (canvas px); contains() asks isPointInPath/isPointInStroke.
  parkMapArt.drawIcon now returns the picture's Silhouette (shadow excluded; drawPicture = no shadow).
  ParkMap.pictures (all features, draw order) replaces buildingPictures; buildingTapped = ground (with
  slop) then topmost picture (BUILDING_TAP_SLOP_PX = 2). A picture-only tap (off the plot) skips
  attractionAt and goes to the door. iconBoxes (core) kept for labels only.
- Check: __picturePoints(id) paints the picture alone (art kit, map's place/size via exported iconKey,
  featureIconPx) + all others; points = whole-pixel corners wholly painted by it, no other paint, on-screen
  colour matches; tops/bottoms of 8 strips, edges of 6 bands, middle. Tapped from inside (refused) and from
  the park (door, or entrance stand spot within 7 m).
- Red on the core-box hit test (a7376b28, src/ui = 3e4b913f's hit test + exports): 29 problems over 3 of 15
  (seed 5 1280x800: castle roof (666,235) over (14.3,-61.8); hotel flag (578,243) over (-14.1,-59.2)).
- Green 15/15: 549 own taps refused (384 on picture).
- QA harness replay (copy in scratchpad map-789/qa-replay, lib patched: buildingPictures is gone, size from
  featureIconPx): desktop 240/240 castle, 91/91 hotel refused. WebKit found 17 plot-edge taps taken (touch
  rounds to whole px, 0.1 m outside the plot) -> plot gets the same 2 px slop (e250f379).
- QA's own harness reads parkMap.buildingPictures, which no longer exists: tell QA.

## Next
Push all (renumber + picture fix) as one; CI green -> SubagentHandback with head sha.
Don't merge. GAME_DESIGN #24 still waits on Jim. Comment on #810 that #794 now closes it.

## Port
Dev server 5811 (pid in scratchpad vite5811.pid). Kill by PID.
