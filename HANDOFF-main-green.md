# HANDOFF: main-green (PR #896)

Branch `fix/main-green-rapier` (the older `fix/main-green` is someone's earlier, unrelated effort).
Task: main red since #891 (Rapier) admin-merged; fix the red shards. Main's failed log: scratchpad `mainfail.log`.

Push policy: the PR branch is pushed deliberately (each push cancels CI); WIP backup goes to
`origin/fix/main-green-rapier-wip`.

## Done (each verified by running the one script locally)
- flat-primitives: 4 port sites flat-ok'd (shard 1)
- layout-rung: loadPhysics() in script + child (shard 7)
- boot-chunk: `import './world/ceilings'` in src/Game.ts pins it into the boot (shard 6)
- map-indoors lobby: companions put down but still popping (pop 0) at the iris's first frame after
  waiting in her backpack; clause now counts `!member.waiting` as out. They are visible 2 s later.
- collider-fit: baseline re-taken. Wall/bridge 1.4/1.5 m checked by rays: collider == drawn top.
- cull-audit: rail race re-measured 72,698. SLIDE LEFT: ball pit balls 93,312 tris (feat/ballpit-rapier).
- shard 4 timeout: probe 33 skips pockets over her hop from every start; labels..undrawn-still moved
  to new shard 19 (check chain step sequence identical to main, parsed; chain-coverage ok).
- tap-open-ground park 7: precise pick boxes (pickBox.ts). Park 0 fails LOCALLY ONLY on the ball pit
  floor (RouteShapes floor hole at (-40,-55); fails with and without my change; CI passed park 0).

## Tried and reverted (over time box) — open
- bridge-shell (shard 18, behind collider-fit): far level folds = 1 cm slivers of the far model
  crossing the road bed knot (canonical x=+-14.74, y -0.6..0.8; x=-3.20, y 2.31..5.21). Un-leaning
  the far level fixed it but park 1's acceptance then REJECTED (parapet see-through, bridge-62.0).
  Needs the far model re-exported with an edge loop at the knot (3D Artist).
- solids clause 2 (shard 3): RiPika statue hull roofs her ears, 0.40 m over drawn. 'mesh' and
  per-piece hulls both made it 0.97 m (2 places). Not diagnosed.
- radial-hop (shard 1): 12 fps standing hop lands 1.09-1.26 cm off (tol 1 cm).
- deck-fallthrough (shard 1): falls through ramps at 12-15 fps. Engine.
- tap-dash (shard 19): dashes up to 5.93 s vs 4.35 s; pets 100 m behind.

## Also done since
- hop-clearance: rig judges the step where she went up (terrain rises along the wall). Green; proved red.
- shard 2's tap-open-ground moved to shard 19 (shard 2 at 1528/1591 s).
- PR body lists everything (fixed / still red).
- check:library moved shard 4 -> shard 7 (shard 4 was 22m52s on 48842264206, hotel 991 s).
- CI 48842264206 (708bb9665): red 1 (radial-hop), 3 (statue), 6 (nav-frame 6.00 ms vs 6 ms: a timing
  flake, green the run before), 11 (ball pit cull), 12 (tap-open-ground park 0, ball pit floor at
  (-40,-55)), 18 (bridge-shell), 19 (tap-dash). Parks all accepted; 2, 4, 5, 7-10, 13-17 green.

## Round 2 (coordinator, 11 Dec evening)
- Another agent pushes CharacterBody/movement fixes to this branch (radial-hop, deck-fallthrough, tap-dash):
  `git pull --rebase` before every push; keep out of those files. Jim: cases under 30 fps get deleted.
- nav-frame: CPU ms per frame is printed, not gated (header says why). Done.
- bridge-shell: far level gets an edge loop at the bed on its outer faces (bridge_shell_build.py
  `cut_bed_line`), rebuilt headless (`pnpm run blend:bridge-shell`): 1316 -> 1492 tris; check:bridge-shell
  ok (34 bridges, 0 folded). Parks: rely on CI's Parks job (local validate was on a mixed tree, stopped).
- RiPika statue: body hull + one hull per ear ALSO gives 0.97 m x2 (same as mesh/per-piece/per-part).
  Reverted to main's single hull (0.40 m x1). Stopped as told; reported.
- nav-routes (shard 19, newly revealed): ceiling tops were route floors; a tap in the lobby picked the
  ceiling 9.91 m up. RouteShapes skips floors of `* ceiling (not drawn)`; CEILING_SUFFIX moved to
  world/ceilingSuffix.ts. check:nav-routes ok.
- Shard 19 rest run locally: all green except nav-routes (fixed) and tap-dash (other agent).
- CI 48851601029 on 1f8f76bf7: green 2, 4-10, 13-18, all parks + procgen. Red: 1 deck-fallthrough and
  19 tap-dash (other agent), 3 statue (mine, stopped, coordinator's call), 11 + 12 ball pit (ball pit agent).

## Round 3: RiPika exception, then check:solids-park (shard 3's last step, never run on CI)
- RiPika: named exception in clause 2 (ACCEPTED_OVER, stderr every run, fails past 0.45 m). fb39d188e.
- check:solids-park on seed 5 (~5 min): 5 red clauses = the d0a8c1c7 baseline #891 shipped with.
  1. **No roof reached: 2111. REAL, needs Jim.** One landing opens it all: a run-and-jump from the
     ground (-24.99,-1.16,-19.49) into the giant slide's low end (-24.87,0.01,-20.61), then she walks UP
     the trough to the castle (real Player probe: from t 0.9 to t 0.6 in 3 s, feet up to 9.8 m), off
     its top onto the park-space castle roof deck, towers, curtain wall, courtyard. Old engine: the
     slide had no collider. Fix needs a ruling (blocker at the slide's top? leave it?). Traced with a
     temporary LANDING print in solidReach.census (reverted); probes in scratchpad mg/slide-*.mts.
  2. Fairy light pole x3 (clause 2, 'nothing drawn under her' at 3.56 m): only reachable from the slide.
  3. One-way 3: 2 single spots on the reptile house's trimesh shell (28.9,-8.33,53.6) and
     (28.3,-8.13,53.0), 0 tries back; 1 on the castle courtyard (slide escape). Reptile house = #895's.
  4. Clause 9 'stopped her dead' x6. FIXED in the check (67cb214dc) for 4: where her body at the contact
     rests on the wall itself (ground falling away + planet lean), the rise is from the floor under her
     middle (copings 0.85 m tall had read 0.38-0.45 m); a hold whose lifted body is inside another solid is
     'crowded', printed not asked (wooden wall end against its post). STILL RED, real, CharacterBody.stepUp
     (movement agent's file): coping (-32.3,53.0) 0.37 m stops her at a 120 fps SPRINT only; coping end
     (52.4,52.8) 0.51 m stops her at a 60 fps walk with her lifted body clear (probe mg/held-by.mts).
     An earlier variant (rise from under her middle everywhere) newly asked a railway-fence edge and a
     dodgems barrier; rejected, the controller measures its floor where she touches the ground.
  5. One-answer x2 -> x1: the post face is crowded now; the 120 fps coping stays (real).
  6. Clause 13 'jumping on it' went red after the clause 9 edit alone: the train stopped wherever it first ran
     clear, i.e. wherever all earlier driving left it, here under something with no engine top having a
     jump's headroom. FIXED (67cb214dc): passes over up to 5 such stretches, printed (2 here, 0 skip-census).
- Local on 67cb214dc's tree (before rebasing onto the movement agent's Player change): check:solids OK,
  check:solids-park 5 red = roof (Jim), one-way (reptile x2 + slide), fairy poles (slide), clause 9 x2 +
  one-answer x1 (CharacterBody). Rebased onto 008c3eec4 (Player plan-walk change) and pushed.

## Round 4: reptile house one-ways (mine), CI watch
- Coordinator: reptile shell is mine; slide/castle roof/fairy poles wait on Jim; stepUp faults are the
  movement agent's. Keep the worktree; watch CI, report the shards still red and whose.
- (28.9,-8.33,53.6) and (28.3,-8.13,53.0) were NOT collider pockets: both sit inside the front door's
  band, and in play a jump landing there goes through the door (bandWalkedThrough is in plan). The census
  missed the crossing because reptileEntryBand had y: 0 while the park's house is at y -8..-11 (sphere).
  FIXED 247db3b3b: the band's y is outsideLevel at its centre (terrain with a plot). Both gone.
- Then two new one-ways surfaced on the movement agent's Player change: 1 at (20.27,-7.88,55.62) on the
  plinth rim under the coil and 456 at (20.27,-6.94,51.49) = the plinth INSIDE the greenhouse. The
  greenhouse (rh-house-wall, radius 7.02 local) is one sheet of triangles round a hollow floored by the
  plinth top; putDown (every teleport) from the rim found her body did not fit and stood her 1.4 m away
  through the sheet. FIXED f911b7f20: greenhouseFill = physics.solid(rh-house-wall,
  'hull'); load-time throw if the greenhouse reaches the bore's back wall (7.22 m). Probe mg/rh-wall.mts:
  put-down from the rim now lands outside at (20.65,-8.27,57.17).
- CI: check:solids-park moved from shard 3 to 18 (d73227a4f): shard 3 ran out its 26m30s watchdog with the
  census done on 48869081168.
- Verified on f911b7f20's tree: check:solids-park reds = roof 2149 + castle one-ways (slide, Jim), fairy
  poles x3 (slide, Jim), clause 9 stopped at coping end (52.4,52.8) 60 fps walk (movement agent). Reptile
  house 146 places (was 662), no reptile one-way. check:reptile-house green, OPEN_SHELL control red (64),
  check:collider-fit, check:exits, check:tap-spacing, tap-target invariant x16 seeds green.
- Next: watch CI on the head; report shards still red and whose.

## Round 5: clause 9 crowded test (coordinator, 12 Dec)
- Jim ruled the slide: she may climb it; its top is a door into the castle's top floor (movement agent,
  4c3433615). Not mine.
- Clause 9's crowded test lifted her body only 5 cm on; the finial on the coping end at (52.4,52.8) is clear
  at 5 cm and 0.1 m into her at 0.2 m, so it read 'stopped her dead'. 58fa8d0ed: sweep out to her radius.
  Normal run: clause 9 green, crowded 2 (wooden wall (-76.9,-20.7) + the finial). BUT SOLIDS_PROVE=low-step:
  6 stopped (still red) with crowded 13 — the sweep grazed the wall under a coping and the coping beside it,
  excusing 11 faces the too-short step was refused at. 18351713c: the swept solids are taken out
  (setEnabled false) and the same walk-in re-run; crowded only if she then steps up. 2d0419b39: the printed
  stopped count was the six-example list's length; now every face is counted.
  VERIFIED: normal run clause 9 green (0 stopped, crowded 2: wooden wall (-76.9,-20.7) + the finial);
  SOLIDS_PROVE=low-step red, 53 stopped her dead, crowded 1. Remaining solids-park reds on 18351713c: roof
  2122, castle one-ways, fairy poles x3 (all the slide; movement agent's slide-top door work).
- CI 48890968644 on 05d5247fc (last full run): red 1 (flat-primitives Building.ts:1700, 4c3433615's slide-top
  storey test), 11 (cull-audit slide), 12 (tap-open-ground park 0 (-40,-55)), 18 (solids-park: roof 2122 +
  castle one-ways + fairy poles + clause 9 finial), 19 (tap-dash pets 5 m).
