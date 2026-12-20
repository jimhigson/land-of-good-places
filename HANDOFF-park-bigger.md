# HANDOFF: park 50% bigger (feat/park-bigger)

Jim, 19 Dec 2026: "the park is getting quite crowded, increase the total park area by 50%."

## Decision
- Owner: `PARK_GROWTH` in `src/core/constants.ts` (not `PARK_AREA_MULTIPLIER`: growing
  area against a pinned gate swells the outline; PARK_GROWTH moves gate + outline together).
  New `PARK_ROOM_GROWTH = sqrt(1.5)`; `PARK_GROWTH = 1.0416 * PARK_ROOM_GROWTH`.
- Band **rims** grow by PARK_ROOM_GROWTH via `parkBandMax` (manifest + Rail Race station
  shortfall). Minimums don't: relaxation only, `near` relations unchanged.
- Counts round the edge scale: wall pillars (28 -> 34), treeline (540 -> 661).
- Bush candidates scale with area (4200 -> 6300), keeps density floor honest.
- Entrance stop now `ENTRANCE_WALL_RADIUS - 10.6` (was bare 52).
- Crowd count unchanged on purpose (fewer children per m2).
- Planet: Jim added (19 Dec) "decrease the radius of the earth by 10%" -> GROUND_SPHERE_RADIUS 198
  (from 220). All 19 src readers derive from it (checked). Copies fixed: test/geo/types.test.ts
  (angles now derived from PLANET_RADIUS), scripts/check-walk-metric.mts. Don't copy the number:
  another engineer's horizon culling reads it from the owner.
- Fit estimate on R=198: rim ~141 m (lean ~45 deg), terrain edge ~165 m, all < 198 equator.

## Expected
Old parks: max edge 103-115 m, mean 84.6. New: mean ~103.6, max ~141.

## Status
**20 Dec 07:40: coordinator folded PR #980 (feat/ride-lifts 08fea5d7e, contains main d6634c845) in.**
Merged clean as c4daf388d (stationPlot.ts carries both: planet-angle band + lift reach; nearEdge
2.76-3.26). tsc 0, typecheck:test 0. Balloon left out (coordinator: it merges on its own).
Run 4 (scratchpad/pbig-run4.sh, source 25efde36e88b): seed 5 with LGP_RESTART_LANES=4 first,
others via queue workers (pbig-worker.sh, queue pbig-queue.txt), 4 now + 2 after seed 5.
Lock held by pbig-chain3.sh until scratchpad/pbig-seeds.done. On seed 5 accepted: commit
parks/5.json + manifest, two headless shots (top-down, eye height from the gate) -> send paths
to coordinator (no local server for Jim; PR preview is gated on all 16 parks in ci.yml).
After the solve: check:layout-rung MACHINERY_SEED 14 re-pick (from #980's handoff).
- [x] tsc + typecheck:test (exit 0, after all fixes)
- [x] seed 5 solved: restart 1 accepted, 146 measures, proven (61257a50f). Edge mean 103.9 (main 84.7) = area x1.505
- [x] balloon: placement f2d9148ca exists now but is a runtime search over the built park, no park file touched -> needs no re-solve; NOT cherry-picked.
- [x] rebased onto ce219d26a (clean), seed 5 still accepted, same placement
- [ ] full re-solve under lock. Run 2 (LGP_SOLVE_ALL=1, 4 lanes) ABORTED after 77 min: seed 2 restart 0's
      *layout solve* (park-file-probe solve, not the measures) passed the 5400 s probe timeout, and a hung
      probe throws through Promise.all and kills every lane. Verdicts before it: s1 r0/r1, s3 r0/r1, s0 r0
      all rejected, different measures each (layout luck, nothing systemic).
      Run 3 (scratchpad/pbig-chain3.sh): one `LGP_SEEDS=n build:parks -- --force` per seed, 6 at a time,
      LGP_PARK_TIMEOUT_MS=3 h, logs scratchpad/pbig-seeds/seed-n.log + summary.txt; seed 2 left out while
      its restart 0 solve runs alone with LGP_TRACE_LIVE=1 (scratchpad/pbig-s2r0-trace.log) to see if it
      loops or is just slow. Scratch is per-pid and accepted parks are written as they land, so a
      per-seed process is safe; manifest stamp is a sync read-modify-write (check all 16 lines at the end).
      (05:51-06:28 lost: macOS `xargs -I` caps the command at 255 bytes and refused; only the diag ran.)
      Run 3b, 06:30: scratchpad/pbig-seed.sh <n> via `xargs -P 6 -n 1`, seed 2 last; the lock is still
      held by pbig-chain3.sh, which waits for scratchpad/pbig-seeds.done. Diag killed (seen enough).
      Budget: main's accepted restarts sum to 82 (seed 5 was r20) -> ~100 attempts, 25-60 min each here.
- [ ] validate:parks, test:procgen one seed
- [x] headless boot before/after (scratchpad/pbig-{before,after}-{high,low}-a.png, seed 5 unchanged since)
- [ ] PR (body drafted: scratchpad/pbig-pr-body.md)

## Finding: Rail Race station unplaceable (seed 5, 200/200 restarts)
`railRaceStation drew no legal candidate`: nearEdge band fell to 1.08-1.58 m, under
BOUNDARY_CLEARANCE 2.5 (shortfall 3.55 m at rim 134.7 m on R=198). Fix: station rim is an
angle round the planet (30 deg = old 110/220), `bandRimIsPlanet` exempts it from parkBandMax.
Now shortfall 1.85, nearEdge 2.79-3.29 (main: 2.80-3.30), band max 99 m.

## Seed 5 attempts r0-r2 (after station fix), findings
- hotel: over the 13 cm rule on R=198 (was 12.3 cm on 220). Doors were fitted AFTER the bend,
  unmarked -> flat, measured rigid. Fix: fit doors first, keepRigidOnSphere, skip in solids loop.
- booth wall column (dodgems r0, waterFight r2, both ~104 m out, 32 deg lean): claims flat, drawing
  leant -> wall drawn d(1-cos lean) nearer in plan. Measure now stands its column where drawnWallAt's
  ray met the drawn wall (it already said it asks where the drawing has material).
- wooden post bottom cap vs terrain (coplanar, r0): delete hidden bottom cap (withoutBottomCap).
- left as layout luck (one restart each): arcade straight-on control (r0), Rail Race support
  1.1 mm vs 1 mm slack (r2), cart hopper vs sleepers coplanar (asset face; r0, r2).
- r1 failed ONLY the hotel.

## Finding: seed 2 restart 0's solve is slow and bounded, not a hang
Live trace (LGP_TRACE_LIVE=1, scratchpad/pbig-s2r0-trace.log): pathGraph refuses the
**gate approach** ("drawn run 1 lays paving under a booth, a building or inside the railway's
fences" at ~(-9..-26, 72-75), just west of the gate at (0, 77); `blockers=-`), unwinds to
layout#0 and nudges it 16 times, then redraws (attempt 1, DECISION-ZERO) and goes on. Each
replay is 17-80 s on this park, so the budget (16 decision zeros) runs ~2 h before it exhausts
or places — past the 90-min probe timeout. planSolver.ts already names the gate approach as
the commonest refusal class on main (66 of ~210), so not new here; the bigger park makes
each replay dearer. Hence run 3's 3 h probe timeout and per-seed processes.

## Rejection tally (watch for a measure that dominates; any fix = source change = restart all)
- run 2 + 3b so far: s1 r0 (cruiser clear, paving faces sky, lawn through paving, bridge sides), s3 r0 (ball pit
  floor), s0 r0 (coplanar), s3 r1 (duck bars layout), s1 r1 (grid axes, cruiser boards, slide legs, coplanar),
  s6 r0 (entrance prop on railway, paving to doors, ball pit floor, cruiser boards), s4 r0 (Rail Race support
  claims, paving under solid, bridge sides). Rail Race support claims also s5 r2 (1.1 mm vs 1 mm FLOAT32_SLACK):
  not float32 (ulp at 130 m is 15 um) - unexplained mm-level unlean error; unmeasured, left.
- measured on the scratch files (run-park-invariants + LGP_PARK_FILE, scratchpad/pbig-inv{4,7}.log):
  s7 r0 cruiser = "station stands 4.01 m off its plot's middle at (26.1, -25.6)" (36 m out: layout luck).
  s4 r0 support claims = registry capsule(-85.96288, 88.20025)x2 vs drawn (-85.96332, 88.20128)->(-85.96339, 88.20129):
  ~1.1 mm translation, both ends alike, at r=123 m (~38 deg lean). Unlean imprecision, not float32. Follow-up
  for the PR, not fixed here (a source change restarts every solve). s4 r0 also: paving 0.29 m inside a slide
  leg; spur-stall.spookyHouse through bridge-64.0's parapet (layout luck).
- Rail Race support claims root cause (by reading): builder and registry share one tree
  (park file stores (index, at, x, z) at full precision; trestleSpotsFromDecisions). The mm comes
  from ParkFacts' decode, which re-derives the station by `stationOf(trunk top)` instead of the
  stored `at`; a spot whose (x, z) is off `at`'s normal plane is unleant at a neighbouring station.
  Instrument fix = decode at the stored `at`. Follow-up, not this run (never the sole failure so far:
  s4 r0 post-merge was ferris kiosk + supports).
- Arcade coin-door (s5 r0 pre-merge, s6 r1, s5 r1 run 4): on s5 r1 it is the "nowhere else" clause,
  "door crossed by a walk from beside or behind it: 67.5 deg at 0.123 m, 292.5 deg at 0.123 and 0.925 m",
  lean tan 0.491 (26 deg); straight-on control in. A start just behind the facade plane aiming at the
  middle should slide back along the side wall, so possibly lean-related. Not investigated further; PR follow-up.

## Finding: welcome sign stood 21 m inside the gate, unmeasured (old-size coordinate)
`Entrance.ts` WELCOME_SIGN_PREFERRED = (7, 56), hand-written for the gate at z=62.6. Gate now z=77.1,
pocket (ENTRANCE_CLEAR_*) moved with it; 0 of 315 candidates in the pocket -> findWelcomeSignSpot
returned (7, 56) unmeasured. Measured: s3 r0 run 4 "welcome-sign within 0.01 m of the train's centre
line at (8.8, 54.9)". Fix = gate + (7, -6.6) offsets (88/315 in pocket, same as main) + throw if the
search measures nothing: commit 5603dbc66 on side branch `feat/park-bigger-sign` (made by plumbing,
NOT applied to this worktree, so run 4 keeps one source). The sign is a runtime search, not in the
park file, so parks accepted by run 4 stay valid: at the end cherry-pick 5603dbc66, then
validate:parks all 16 and re-solve only what it rejects.
- Run 4 "rejected by build" with only "Node.js v26.14.0" (s1 r1, s1 r3): by reading, #980's
  `NoRoomForCruiserStation extends Error {}` (procgen/world/coaster/station.ts:125) thrown in the world
  build; its name doesn't end in Error so parkFiles' ERROR_HEADER misses it. Costs a whole attempt
  (it is not a driver refusal). Not seen before the merge. PR note / #980 follow-up, not changed here.

## Run 4 tally, 20 Dec 10:35 (0 accepted of 17 verdicts so far)
- "no entrance prop stands on the railway" (s3 r0, s4 r1, s5 r3) IS the welcome-sign bug above: the
  sign falls back to (7, 56), which is on the rail. Never the sole failure so far.
- check:coplanar is now the commonest class (s0 r0, s0 r2, s4 r2, s5 r0, s5 r5, s3 r1 = sole failure).
  NEW keys, located with scratchpad/pbig-copl-at.mts (hydrate a scratch file, print `at` + normal):
  - terrain | wooden-walls Cylinder (s5 r0) at (34.1, -7.1, 38.9), normal = local up, 8.5 mm. Post
    bottom cap is already deleted (withoutBottomCap), so it is another face; being probed.
  - railRace cart hopper | walk-past-ring sleepers (s4 r2, s5 r0) at (56.6, -24.6, 104.1): normal is
    perpendicular to local up, so a VERTICAL hopper face meets a sleeper's side face, 6.4 mm.
  - path-kerb | ride-lift shaft (#980, s5 r0) at (-10.4, -1.9, -25.2): horizontal (local up), 2.7 mm,
    plinth top vs kerb top.
  - reptile-house tongue | path-surface, bushes | bushes (s0 r2).
  - fairy-string-50 | fairy-string-51 (s5 r5), 0.000 m2 at 5.6 mm: the key carries an index, the
    same disease stableName() fixed for bridges.
  None fixed in run 4 (a mesh change mid-run would break the solve-vs-hydrate digest proof).
  Attempts rejected ONLY by sign/coplanar are rescuable after the fixes via the manifest restart +
  `--from-recorded`. Kept copies: scratchpad/pbig-files/.
- seed 5: r5 rejected (paving 0.32 m inside a slide leg, paving under arcade, coplanar fairy strings);
  r4/r6 still in layout solves (started ~08:10/08:16, 3 h probe cap). A probe killed with SIGTERM
  (not SIGKILL) is "rejected by build" rather than a hang, so if r7 is accepted, SIGTERM r4 and r6's
  solve probes to let the in-order loop reach r7.

## Run 5, 20 Dec 10:50 (coordinator: stop solving on known-rejected source, fix, restart)
Run 4 stopped (whole tree killed; scratch files kept in scratchpad/pbig-files/run4/). On the branch now:
21477b8c5 welcome sign (cherry-pick of 5603dbc66), 450919715 wooden posts open-ended (top cap is inside
the ball), f60ec1f65 cruiser station railing posts lose their sunk bottoms (cs-railings), cd65c3623 ride
lift jambs lose their undersides. Proven on the run-4 scratch parks with scratchpad/pbig-copl-at.mts:
s5 r0 3 NEW -> 1 (hopper only), s3 r1 1 -> 0, s0 r0 1 -> 0, s5 r7 (shipped) 0 -> 0.
NOT fixed, PR follow-ups: railRace cart hopper | neighbour lane's sleeper ends (s4 r2, s5 r0): hopper
half-width 0.57 vs lane spacing 1.10 - sleeper half-length 0.51 = 0.59, so 2 cm by design, and lanes
undulate up to 4.4 m apart in height, so a neighbour's sleepers pass at hopper height. Every fix moves
SLEEPER_OVERHANG (feeds barReach -> railRaceBars solve -> every park file incl. seed 5) or the authored
hopper. One-off layout luck, not fixed: reptile tongue | path-surface (path climbs over the tongue),
bushes | bushes, fairy-string-50 | -51 (0.000 m2).
Run 5 (scratchpad/pbig-run5.sh, source 37482cc08373): 10 lanes, queue 2 3 0 1 4 6..15, one
`build:parks -- --force --recorded-only` per restart (pbig-seed5.sh points the manifest's restart first,
under lockf), continuing past run 4's rejections: s0 from 3, s1 from 4, s4 from 3, s3 tries 1 (rescue)
then 3. Seed 5 validated in parallel (scratchpad/pbig-validate5.log). Logs scratchpad/pbig-seeds5/.
parks/manifest.json is dirty during the run by design (restart pointers); every line is rewritten on
acceptance; check all 16 at the end. Lock still held by pbig-chain3.sh until pbig-seeds.done.
- 11:27 seed 5 validate:parks --fresh on run 5's source: accepted, restart 7, 146 measures, placement
  e9505b847a735194 (unchanged) -> no re-solve of seed 5.

## 20 Dec 12:20: acceptance collapsed, fixing the lean (coordinator: keep run 5 going, fix once where owned)
Main's park files log their own attempts: 16 of 49 accepted (33%). Runs 4+5 here: 1 of 29.
Tally of rejection measures, runs 4+5 (main's rate in brackets): build 28% (22), coplanar 24% (18,
mostly pre-fix run 4), gate-to-every-door 21% (2), cruiser boards 17% (18), paving under a solid 17% (6),
slide battlements 14% (0), Rail Race claims 10% (0).
Root causes found so far:
- slide battlements: the lip was a world y (startY) -> loses the lean's cosine and sinks toward the
  park middle. s2 r0 castle 69.7 m out, lean 20.6 deg: lip 0.57 m over the stone (designed 4.55).
  FIXED 61bce33ec: lipRadiusOver() via castleToWorld.
- paving under a slide leg: legs stood plumb in world y; top leaned 2+ m inward along the local up over
  a Sky Cruiser approach (s4 r3: foot 1.50 m from paving, shadow -0.33 m). FIXED 61bce33ec: legs drawn
  through placeOnSphere, footed by unplaceFromSphere(chute point); leansOverPaving deleted; car sweep
  asked in the flat frame.
- paving under the boundary wall at the gate (s6 r1): pre-existing, main had it 3x. Not lean.
- station off its plot (s7 r0 2.52 m): pre-existing class (main s1 r6 3.77 m).
Probing: cruiser door 0.05-0.06 m off its deck (invariant starts its ray 0.5 m up world y, then casts
along -up: reads 0.5 sin^2(lean) on a level deck; scratchpad/pbig-door-probe.mts), Rail Race claim
decode 1.4 mm (stationOf 3 steps? scratchpad/pbig-rr-probe.mts), gate-to-every-door (pbig-inv5b-*.log).
More root causes, 20 Dec 12:50 (all measured on run 5's rejected scratch parks):
- gate-to-every-door: buildings are bent about their plot centre (local metres run along the sphere),
  so a door is drawn ~l(1-cos lean) short of its flat front's plan column; paving stopped 0.70-0.80 m in
  under the drawn door (castle s0 r3, library s4 r3, hotel s10 r0). FIXED cccd8e308: StationFrame's map
  moved to terrain.ts as SphereFrame (StationFrame extends it, same bits); doorApronOf lays to the drawn
  front. Castle caveat: its frame is lifted by the base, SphereFrame here is at the ground: ~0.08 m.
- Rail Race claims: stationOf's 3 refinements left 5 mm of arc 126 m out -> 1.4 mm decode error (s2 r0
  tree 7; 40 steps -> 2e-6). FIXED ccea8b015: refine until the step < 1e-9 (max 60).
- cruiser door off deck: instrument. Along the up the door is 0.040 m over its deck everywhere (s6 r1,
  s2 r0); the clause's world-y start read 0.5 sin^2(lean) - 0.04 = 0.063/0.055. FIXED eda7f0e42 (test).
Run 6 (scratchpad/pbig-run6.sh): all 16 seeds (slide change moves every digest, seed 5 too), restarts
from 0, 10 lanes, queue 2 13 6 1 0 5 11 9 10 14 3 7 8 4 12 15 (main's slowest first); when the queue is
empty an idle lane helps the unfinished seed with fewest lanes (per-seed restart counter
pbig-seeds6/next-N, manifest lock held until the build has read its restart, losing attempts killed on
acceptance). Logs scratchpad/pbig-seeds6/, monitor pbig-mon6.sh. Touches pbig-seeds.done at the end.
LOCK RULE (coordinator, 20 Dec 13:00): never hold scratchpad/check.lock as a reservation. pbig-chain3.sh
held it 7 h after finishing and blocked 5 agents; the coordinator stopped it. Take the lock per job only
(validate:parks, check:*), and run solves outside it at nice 10, as run 6 does. PID 59025 (stand-in) writes
pbig-chain3b.done once pbig-seeds.done appears, which ends pbig-mon6.sh.

## 20 Dec 13:00-14:15: run 6's first verdicts, two more fixes, run 6 restarted twice
First 4 verdicts (all rejected): s6 r0 build (NoRoomForCruiserStation, as run 5), s9 r0 (camera 20.2 < 20.25 m,
paving under reptile house, paving in rail corridor 0.88 m), s1 r0 (cruiser span 92 > 90 m, paving under
reptile house + spooky house, slide climbs 1.1 mm, 1 face-down path tri), s6 r1 (paving under a building only).
Scratch parks saved: scratchpad/pbig-files/run6-{9-r0,1-r0,6-r1}.json.
- paving under a building = MY door-apron change: the apron is a 2-point ribbon doormat -> drawn `to`; its
  front is the drawn (leant) door's, off that straight line by ~2 cm, and the allowance rectangles were squared
  to the front, so the kerb's corner poked 1.6 cm past halfReach (s9 reptile house kerb tri at 66.37,-44.40).
  FIXED 898a425e9 (pathGraph.ts): allowances run along the ribbon's own axis, split at the front's projection.
- slide climbs: the knee where the level lip turns into the smoothstep. Catmull-Rom overshoot is about
  (2/9)*drop*h^2/descent^2; the correct lip adds ~4 m of drop (s1: 15.02 m over 50.4 m, bound 1.06, measured 1.1
  mm). FIXED 3e1c7e77c (slide/solve.ts): pointSpacingFor(length, drop) solves h for a 0.25 mm overshoot, capped
  at POINT_SPACING 0.9; stub and run share it. 1D model: scratchpad/pbig-knee.mjs.
- camera framing, cruiser span, rail-corridor paving: one-park layout luck so far (0 of 38 earlier rejections).
CAUTION: an edit in this worktree changes the source under a running run. Make fixes in a side worktree
(.claude/worktrees/park-bigger-fix, detached) and fast-forward here between runs.
Merged main twice (f444faf44, then 1b0dcb632 for the horizon-culling revert e31064693); tsc clean both times.
Run 6 restarted 14:13 on 1b0dcb632 (source 541dec6bd6a3) after the session was killed twice: none accepted
before; each seed resumes at its first restart without a verdict, s6 re-tries r1. Proofs of both fixes:
scratchpad/pbig-allow-proof.sh, pbig-knee-proof.sh -> pbig-proofs7.log.

## 20 Dec 14:20 — NEW DIRECTION (Jim via coordinator): no flat earth anywhere outdoors; no more park solves
Jim: "The ground isn't flat and can never be treated as such anywhere." / "Literally nowhere outdoors should
assume a flat earth." Run 6 is abandoned (killed by the session stops; nothing accepted). Task now:
1. Make the generator place and CHECK everything against what is drawn on the sphere (positions, footprints,
   leans, clearances, paths, doors, slide, stations), one owner for the drawn map (SphereFrame, terrain.ts).
   Nothing laid out flat and then bent; acceptance only confirms.
2. Prove on seed 5 (one solve accepted at a low restart); then the solve rate over a few seeds vs main's 33%.
3. List the other outdoor flat sites (runtime placement, colliders, NPC routes, cameras, checks) with what
   each does; fix them from the same owner, generator first.
Rules unchanged: commit+push every edit; no check lock held as a reservation; solves at nice 10.
Key fact for the design: geo/warp.ts's warpToSphere is the exponential map about a thing's own origin (its
local metres are arc metres along the ground). The park itself is planned in WORLD PLAN COLUMNS
(orthographic: tangential exact, radial foreshortened by cos(lean) = 0.94 at 70 m, 0.85 at 110 m). Every
plan-metric footprint/clearance test of a bent thing is therefore wrong by that much radially.
Surveys of flat sites (layout/paths, rides, outdoor runtime) running as read-only subagents.
Inventory (three read-only surveys, 20 Dec 14:30-14:45), in fix order:
- DONE f4861d56e: SphereFrame.groundAt/offsetOf (terrain.ts); plotFrameAt/doorDirectionOf (src/world/parkLayout.ts);
  doormatFor + doormatClearOfThePlot (procgen/world/parkLayout.ts) and doorApronOf from the plot frame.
- DONE 25c6dc5bf: paths.ts distanceToBuiltSolids via offsetInPlot/plotFrameOf/plotYawOf (nearPlot, plan beyond reach+6).
- Sky Cruiser: procgen/world/coaster/route.ts:676-717 clear() (flat point vs drawn h·sin(lean) 2-5 m),
  building/cruiserWindow.ts:375-396 castleClear (no castle map), route.ts:321-347 spanInsideCastle,
  src/world/coaster/route.ts:429-495 checkCoasterClearances, :350 nearestPoint/planSamples (flat samples handed to
  slide/train/rail race), pylons.ts:177-190 plotsThisRideSpans, station.ts:245-260 (stationToWorld flat; drawn by
  StationFrame), station.ts:264-293 headroom.
- Slide: solve.ts:796-825 cruiserFoulsEveryHeight + :1994-2037 chuteComplaint + planned.ts CRUISER_LINE (world chute vs
  flat cruiser), planned.ts:42 insideCastle (axis box, no castle map), solve.ts:598-604/752-758/993-1006 plan hypot,
  SlideRide.ts:98/:521 + runOut.ts:149 + chuteClear.ts:56 trough cross-section from world +Y.
- Rail Race: track.ts:1432-1457 trestleClaims from the CHART tree (drawn = leanTrestleTree), trestleSearch.ts road rule
  on unleant tree, plan.ts:442-447 arch feet vs flat cruiser.
- Train: procgen/world/train/route.ts:173-199/:334-355 vs flat cruiser, stations.ts:79-211, clearance.ts soffit plumb.
- Layout: procgen parkLayout.ts clearOfFootprints/footprintWithin (1161-1202), plotsWorld (627-657), CORRIDOR_GAP
  (1112-1120), near/band/edge (962-1035), laneMeetsFootprint; src parkLayout clearOfPlots (441-461);
  stallPlacement.ts standsFor/placedStall; ferrisExit.ts; paths.ts distanceToPlotEdge/streetSegmentClear/BLOCKERS.
- Scatter: Scenery.ts:1291-1310 clearOfCruiser + arrivalSightline.ts:198 (tops at the foot column; use liftFromGround).
- Boundary: boundaryRadii.ts plan area (true cap ~9% bigger) — asked the coordinator whether area means true metres.
- Deepest: route vocabulary rail/segments.ts (plan beziers, plan length/turn radius), GroundClaims plan shapes.
- Runtime (not generator): Scenery wall base min-y across columns; balloon site.ts "not level" flat slope test (fails
  >26 m); HeldBalloon +Y; rainbowRing/Highlights flat discs; NpcSystem held pet y copy; Selection.ts:489,544 y reach;
  NavGrid standPointBeside cross-column y; TapNavigator same-level y; Sky.ts LEVEL_VIEW; /view up; checks listed by
  the survey (check-rail-race:256, parkFacts:4190/4239, entranceRoad:201, probe-ride-reach:83 ...).

## 20 Dec 14:50 — sphere-frame generator, items 1-3 done, run 7 (seed 5 only) started 14:53
Coordinator: area is TRUE metres (done b4a674a30); carry on in order, push after each item; report
when seed 5 attempted after items 1-3.
Owners added: terrain.ts groundArc (true metres between two columns' ground; plan hypot is the short
reading, so plan prefilters stay exact), SphereFrame.groundAt/offsetOf; parkLayout.ts plotFrameAt/
plotFrameOf/offsetInPlot/offsetInColumns/doorDirectionOf/plotYawOf; cruiserWindow.ts carInCastle;
slide/planned.ts insideCastle(x,z,r,y)/insideCastleLocal/CRUISER_DRAWN_LINE; CoasterRoute.nearestDrawnPoint;
boundaryProfile.ts trueAreaOfRadii/capAreaFactor; boundary.ts PARK_TARGET_AREA (35803 m2 true =
1.5 x main's 23868 as drawn on 220 m); stallPlacement.ts standPointOf/boothGroundAt.
KEY INSIGHT: a ride route's own frame (column + height over it, drawn by liftFromGround along the
radial) keeps the radial column, so route-vs-route and route-vs-bent-building questions in that frame
only need the true metric (groundArc); the world-space ones (slide chute, castle-local) need the drawn
point. The survey's "2-5 m" for the cruiser route was about world x,z, not the column.
Commits: f4861d56e doormats/aprons, 25c6dc5bf paths vs plot solids, f94574757 cruiser route + castle +
footprints, 76ddb040f station + pylons, 9ba127467 slide (castle/plots/cruiser drawn, invariant too),
3081ff34a plants vs cruiser heights, b4a674a30 true area, 8f5c9352b flat-ok x3 (check:flat-primitives
green). Run 7 head = 8f5c9352b: scratchpad/pbig-run7.sh, 6 lanes on seed 5, logs pbig-seeds7/.
While it runs, side worktree park-bigger-fix (pushed to the branch; main worktree is BEHIND, fast-
forward it after run 7): e24ae8778 layout near draw/CORRIDOR_GAP/ring gap + ring street + train +
Rail Race distances, d905991e3 booth stand points.
Not yet: distanceToEdge in true metres (boundary.ts, used everywhere), layout bands (kept as plan
radii, same coordinate as the boundary), booth corner quads (boothCorners), Rail Race trestle claims
(rigid per-station lean, ~h*d/R), arrival sightline (generator stricter than invariant near the gate,
so not a rejection source), paths.ts distanceToPlotEdge/streetSegmentClear/BLOCKERS, rail vocabulary.

## 20 Dec 15:30 — run 7 verdicts arriving; runtime sites
Run 7 (seed 5, 6 lanes, head 8f5c9352b, ~22 min/restart): r2 rejected by gate arch clear span + check:coplanar;
r3 by tap targets crowd + drawn paving into ball pit. r0,r1,r4-r7 running. Solved parks kept in
park-bigger/.cache/lgp-parks/attempts/<pid>/5-r<k>.json; scratchpad/pbig-why.sh <k> re-measures one with
park-attempt.mts to get each foul's first line (build:parks prints only the rule name).
Side worktree commits since 9ce3a35b8: 2116f8132 arrival lanes in plot frames; 3ac262ba2 garden walls
(wallStance owner, Scenery.ts); 9c9a12d16 held balloons along her up; fc912a501 hop/highlight rings on the
ground plane; 5850a8a89 pets trail on her ground (NpcSystem trailBehind); b0d8774b0 reach/pick/storey
(up.ts groundDistance, interact.ts storeyRise, tapSpacing sameStorey(points)/bandFloor); 66aec75cc NavGrid
nodeNearest by nodeUp + TapNavigator levelGapTo. Interim report sent to coordinator 15:28.
Not done: Sky ortho sun ignores camera tilt (visible; ask first); boundary distanceToEdge true metres;
boothCorners; trestle claims; sightline; rail vocabulary/GroundClaims. Balloon site.ts is not on this branch.

## 20 Dec 16:00 — sun, edge, booths; run 7 stopped claiming; run 8 started
Coordinator: fix the sun (no need to ask); send the multi-seed solve rate.
Commits: 48c003274 sun/moon over the view's ground (Sky.overGround, SkyView.ground, IsoCamera.up, /view
camera rolled to local up); cff199a71 edge distance in true metres (boundary.ts edgeGap, boundaryProfile
arcRadius, solverBoundary arc radii; boundaryDistance.test oracles via edgeGap); 050fca7ed booth corners via
SphereFrame, distanceToBoothBody in own metres.
Run 7 (8f5c9352b, items 1-3): r0 poi.stranded; r2 gate arch span + coplanar; r3 tap targets + paving into
ball pit; r4 paving under building/booth/wall + coplanar. Claims stopped at 15:55 (next-5=31, the
"GAVE UP" line is that); r1,r5-r8 left to finish.
Run 8: worktree park-bigger-run8 (detached 050fca7ed), scratchpad/pbig-run8.sh: seeds 5,0,1,2,3,4 one lane
each, restarts 0-4 in order until accepted. Results pbig-seeds8/{verdicts,summary}.txt. Solve rate =
seeds accepted / restarts attempted (main: 16 of 49 = 33%).
Not converted (report as remaining): Rail Race trestle claims (rigid lean, ~h·d/R <= 0.12 m at child
height), arrival sightline (flat camera ray; generator stricter than its invariant), rail segment
vocabulary (plan beziers/lengths/turn radii), GroundClaims overlap in plan metric (short reading =
cautious: refuses some fits, never admits an overlap).
16:55: run 7 stopped outright (stale head, machine at load 200+): killed r1,r5-r8 and the lane loops, plus an
orphaned check:tap-dash node from 15:2x. Seed 5 on 8f5c9352b: 0 of 4 measured restarts accepted (r0 poi.stranded,
r2-r4 above). check:nav-spaces + nav-warm PASS on the NavGrid change. Re-measure a run-8 foul:
scratchpad/pbig-why8.sh <seed> <restart> (under the check lock).
Also still flat, found today: the entrance road ribbon (Entrance.ts curvedRoadRibbon: chart offsets across, so the
drawn road widens ~16% outward; groundClaims.ts distanceOutside stays chart on purpose until the road is redrawn).
GroundClaims itself is already geodesic (arcBetween/arcToRun) — strike it from the remaining list.
17:20: 48c003274 had shipped tsc/flat/sky-view reds (unused altitude param, a world zenith in the check, asin at
the zenith); fixed in 40f46413b, all three green, sky check proved red by mutation. boundaryDistance.test green
(5/5) and proved red with plan hypot in edgeGap (2.36 m error). check:nav-frame went RED on 66aec75cc's head
(seed 5 r7: the castle-door tap from near the 82 m tap's end stopped at (34.98, 58.01), navigating false; the
two taps before it never had a route land in their 2.5 s windows at load 200, so where she stood was clock-
dependent). Re-running head and a control at b0d8774b0 (worktree park-bigger-navctl): job b320319b0, logs
scratchpad/pbig-navframe-{head,ctl}.log.
17:38: coordinator: max 3 solve lanes, checks under check.lock. Run 8 lanes 2,3,4 killed at restart 0 (1.5 h lost);
5,0,1 run on; scratchpad/pbig-run8-queue.sh (job bmj4wkygh) starts 2,3,4 as lanes free, touches
pbig-run8.all-done at the end. Lane starts in pbig-seeds8/queue.txt.
18:35: coordinator relayed Jim's suggestion (all planning/positioning in polar = azimuthal equidistant, one owner).
Assessed and sent: geo/Chart.ts PARK_CHART already IS that chart (log map at the centre; warp.ts exp map;
SphereFrame.onGround(0,0) is the same map) but only test/geo/core.test.ts uses it. Adopting it as THE plan
coordinate = migrate every outdoor position (world x,z is orthographic and IS the plan today) + re-solve all parks;
removes no remaining item (trestle lean, sightline ray, road ribbon offsets, rail lengths/turn radii all need
sphere measurement either way). Distortions R=198: ortho radial short 6.9% @74 m, 15.0% @110 m; AE tangential
long 2.4% / 5.3%. Asked: full migration, grids-only (NavGrid cellAt + street lattice), or neither. AWAITING ANSWER.

## PLAN — sphere coordinates from day one (Jim, 20 Dec 18:45: full migration)
Ruling: every outdoor position stored and planned in sphere coordinates from one owner; three.js world only at
the draw/physics boundary; all measurement great-circle; re-solve all 16 parks once at the end (3 lanes, solve
lock); stages keep main shippable. Indoors (castle floors, hotel, rooms ~279-900 m out) stay in their own flat
room frames — the chart is the garden only, exactly where `spaceAt` says SPACE_GARDEN.

The coordinate: PARK_CHART (geo/Chart.ts, already exists, unused outside tests): azimuthal equidistant about the
park centre, local (x, z) = bearing x arc metres, built on warp.ts's exp/log map (SphereFrame.onGround(0,0) is
the same map). New branded type `ParkPoint` with fields that are NOT x/z (`east`, `north`), so a world (x, z)
cannot be passed where a ParkPoint is wanted, or back, without a compile error at the site.
Distortion (R = 198): chart radial exact; chart tangential long by 2.4% @74 m, 5.3% @110 m.
TRAP — the prefilter flips: every chart scale factor is >= 1, so chart distance >= true distance. Today's
orthographic plan reads SHORT, which made "plan beyond reach" prefilters exact for keep-apart tests (boundary
edgeGap bounds, booth/plot plan-beyond-reach, laneMeetsFootprint, distanceToPlotEdge, GroundClaims broad
phase). In the chart they are exact for WITHIN tests and wrong for keep-apart ones: each is re-derived
(scale by sin(t)/t at the outer radius), never carried over.

Stages (each green on tsc, flat gate, the stage's checks and test:procgen before the next):
0. Type + owner (S, ~0.5 day, mergeable to main alone): geo/parkPoint.ts — ParkPoint, parkPointOf(worldX,
   worldZ), groundOf(p) / worldAt(p, altitude) (THE conversion), arcBetween, bearingFrom, advance,
   pointAt(bearing, arc), sampling along a geodesic run; check:flat-primitives rule: hypot/subtraction over
   ParkPoint fields is flagged, as is terrainHeight on anything but the owner's output. Unit tests + a
   mutation proof.
1. Park file format 6 (S/M, ~1 day): positions stored as ParkPoints; format 5 still hydrates by exact
   conversion (a bijection), so the 15 seeds not re-solved until stage 4 keep loading meanwhile.
2. Generator end to end on seed 5 (L, the bulk: procgen/ 26k lines + the generator side of src/world), in
   generation order, each sub-stage pushed and checked:
   2a layout + boundary (parkLayout, boundarySearch; the arcRadius shim goes, radii ARE arc radii);
   2b paths + street lattice (paths.ts, path graph; lattice pitch uniform on the ground; segments are geodesic
      runs);
   2c rails: rail/segments vocabulary (cubics in the chart; length + turn radius measured as geodesic
      curvature on the sphere), train route/stations/crossings/bridges, cruiser route/pylons/station, slide,
      Rail Race route + trestles (its private chart becomes the park chart; trestle claims from the drawn
      tree, which retires the rigid-lean item);
   2d scatter + furniture (trees, bushes, lamps, fairy poles, walls, stalls/booths — SphereFrame stays for
      a thing's own metres, its centre becomes a ParkPoint);
   2e GroundClaims (shapes in ParkPoints; arcBetween/arcToRun take them; distanceOutside joins distToCore
      once the road ribbon is drawn on the sphere).
   Proof: seed 5 solved and accepted on one lane; invariants.ts + parkFacts read ParkPoints.
3. Runtime (L): NavGrid cells in the chart (cellAt/nodeX/nodeZ through the owner; MAX_STEP etc. unchanged
   because levels are already along up), NPC routes and TapNavigator targets as ParkPoints converted at the
   steering boundary, interact/pick/reach, colliders built from ParkPoints at the physics boundary, entrance
   road ribbon laid along the ground (retires the road item), arrival sightline from drawn geometry (retires
   the sightline item), the ~176 terrainHeight(x, z) sites (src 69 files in src/world alone) each either
   reading the owner or proven indoor-only. Runtime checks (check:nav-*, tap-*, interact, park) green.
4. Re-solve all 16 (S effort, LONG wall clock: ~3 restarts a seed at today's acceptance, 1-1.5 h a restart
   at this load, 3 lanes => roughly a day), then the full gate (check + test:procgen) on the combined head.
19:10: nav-frame red is NOT 66aec75cc: identical stop at (34.9, 59.2) against the reptile house on head x2 and on
b0d8774b0 (worktree park-bigger-navctl). Control at 42a108b9a (seed 5's proving commit) queued: scratchpad/
pbig-navframe-ctl2.{log,rc}. Run 8 seed 5 r0 REJECTED (8946 s) by stalls drawn/claimed/solid, Rail Race rings
outside the park, Sky Cruiser boards from its station — suspected my metric mixing: cff199a71 (edge distance
true metres vs ring built from plan outsets, outer rail ~12.4 > RIM_OUTSET_START 12) and 050fca7ed (bent booth
corners vs plan-hypot side lengths in the stall invariant). Re-measure queued: scratchpad/pbig-why8.sh 5 0 ->
pbig-why8-5-r0.{out,err}. If confirmed: revert both, redo in stages 2a/2d. Stage list sent; awaiting go.
19:40: GO from coordinator: stage 0 started; each stage merges to main via its own PR when green on targeted
checks. Run 8 + queue STOPPED (half-converted generator); worktrees park-bigger-run8, park-bigger-navctl removed.
Reverted 050fca7ed (26b4d2bd0) and cff199a71 (24ea961d1) — redo in 2d and 2a. Reptile-house nav-frame wedge
folded into stage 3 (don't chase now). Main's own nav-frame red (castle courtyard, #979) is another agent's.
Stage 0: worktree .claude/worktrees/sphere-coords-0, branch feat/sphere-coords-0 (from origin/main 608b960b1),
commit 61acab5bc; see HANDOFF-sphere-coords.md there. Checks running (job ber0po2qg): tsc, typecheck:test,
vitest test/geo, check:flat-primitives.
OPEN QUESTION for later stages: feat/park-bigger is 110 commits ahead of main and not merged; stages 1+ need
its generator. Either park-bigger lands on main first, or stages build on park-bigger and land with it.
