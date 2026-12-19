# HANDOFF — combined layout (#930 + #932 + #933 + #935 + #944)

Branch `feat/combined-layout`, worktree `.claude/worktrees/combined-layout`.
Goal: the four approved park-layout PRs plus multilevel-paths on main together,
all 16 parks re-solved once, CI green. Do not merge it; the Overseer does.

## Done
- Merged (`--no-ff`): multilevel-paths b87cf1a3c, rail-race-station 3022521e6,
  sky-cruiser-station 5fe629566, ferris-booth 5abcf361e, spooky-house-model 2fef3d8c8.
- `check` step set identical to main's after every merge (no branch adds a step).
- Conflict decisions:
  - Both station branches drop a booth: neither `railRacer` nor `skyCruiser`
    is a stall any more (stalls.ts, stallPlacement.ts, boothFootprint.ts,
    interact.ts verbs). `LAYOUT_VERSION` 8 (7 rail race, 8 sky cruiser + spooky).
  - stalls.ts: ferris's `StallDefinition.prop` / `StallProp.stand` and the
    spooky house's `BoothProp` + door band combined in `boothPropFor`.
  - Lazy models: cruiser car + station and ferris kiosk all in `loadGame`,
    `LAZY_MODULES` and `eagerInteriors.mts`.
  - ASSET_MANIFEST: spooky house renumbered #49 -> #53.
  - invariants.ts: both new invariants kept; Rail Race's riser imported as
    `RAIL_RACE_STATION_RISER` (clashed with the cruiser's `STATION_RISER`).
- tsc + typecheck:test green on 1d75140d6.

- 6e13c7206: ferris kiosk raised to the deck inside an inner group, so its
  root sits on its claim. Before: every far-out wheel failed "every stall is
  drawn, claimed and solid" (seed 3: 0.082 m vs 0.071 m allowed). After: 0.0700 m.
- Seen in the first solve, left to the restarts: the Sky Cruiser's walk to its
  stairs is sometimes blocked by the stairs themselves (seed 2 r0). The walk
  is planned against a box model in the station's flat frame; the built
  station is stood on the sphere, ~0.2 m off that at the stairs' feet. If one
  seed keeps failing on it, that is the generator to fix
  (`stationWalks.ts` `walkOffTheStation`).

- Second solve STOPPED at 12:30 on the Overseer's word, 0 of 16 accepted
  after 50 min (45 attempts on seeds 0-3): 36 ran out of the 24M-step budget,
  13 of those mostly refused by the Rail Race station's "track runs N m over
  the station's top landing"; 4 more rejected by a Rail Race station coplanar
  seam (`rail-race-station-posts` | `rail-race-station-railings-5`, 7.0 mm in
  the model alone, at (+-3.62, 9.03, -1.57), normal +z). The Rail Race agent
  is fixing both on feat/rail-race-station; the Overseer sends its head.
- Merged multilevel 67bf3d244 (only its handoff changed against ours).
  Its check:exits red ("companion stepping off a hotel bed: 4.15 m") is the
  multilevel agent's to fix; do not fix it here.

- Merged sky-cruiser 660b858d2 (Skyride rename, /skyride).
- 1eef7484f: flat-ok reasons on the 8 cruiser flat-primitive sites.
- 18e7a765b: boot set 5493 -> 5081 KB (budget 5120): spooky house outside
  (`world/spookyHouse/model.ts`) and welcome sign (`world/entrance/welcomeSignModel.ts`)
  are chunkParts loaded in loadGame, provided in eagerInteriors, in LAZY_MODULES.
  Only 39 KB headroom left.
- To run a check that needs parks before the re-solve: `git checkout origin/main -- parks/`,
  run it, then `git checkout HEAD -- parks/` (that also stages, so never commit in between).
- Asked the Overseer whether the cruiser agent owns #933's other reds (hotel facade
  door, pet-slide, cull-audit, map-indoors, nav-frame, collider-fit, tap-dash pin, put-down).

- Merged multilevel 098c898e2 (exits fix) and rail-race ae97e9ee9 (seam gone,
  junction decided at placement).
- Third solve (13:4x): scratchpad `combined/solve3.mjs` — one build:parks per seed,
  4 at a time, each capped at 45 min, under park-solve.lock. Seed 0 = the Rail Race
  agent's restart-3 park adopted (parks/0.json copied, its manifest line dropped)
  and validated, not solved. Logs + `summary.log` in scratchpad `combined/solve3/`.
  When done: report to the Overseer one line (accepted seeds; top refusal per other).

- Seed 4 accepted (r0, c26b52f58) and still accepted after rail-race e17f34184.
- Merged rail-race e17f34184 (f5eb153e6). Load >100: Overseer asked for 2 lanes.
  Solve now `combined/solve4.mjs ... 45 2 0,1,2,3,5,...,15` with
  LGP_PARK_TIMEOUT_MS=2700000 (a probe was killed at the 30 min default under load),
  nice 10, under park-solve.lock; logs `combined/solve5/`. Seed 0 is solved, not adopted
  (the Rail Race park failed: spooky booth walls 2.65x4.20 vs body 6x7).
- Watch for "no drawn paving inside the railway's fences" + check:castle-towers
  (the Rail Race agent's seed 3 hit both): fix at root after the pass, then validate.

- Fence-paving root cause found (seed 5 r4, 0.02 m2 at -41.1,32.4): the plan's
  five-point screen misses the corner of fenced ground a drawn quad cuts where a
  station gap's exemption ends; also railInfoAt's 0.5 m memo misjudges points near
  the fence. Fixed on `fix/combined-fence-corner` (efa95bfa7, worktree
  `.claude/worktrees/combined-fence`, branched from 6bec95875) — NOT yet merged here,
  because the solve is running on this tree. Merge it after the pass, then validate
  the accepted parks (build:parks without --force) and re-solve the rest.
  Proof script: scratchpad `combined/diag/fence-quad.mts` (WT=<worktree>).

- Accepted and committed so far: seeds 4 (r0), 8 (r1), 9 (r2).
- 18:2x: merged fix/combined-fence-corner (08c035e44) and fix/cruiser-loop-cost
  207ea4668 (961aecc9c). Pass 6: validate 4/8/9, solve the other 13, 2 lanes,
  nice, 45 min a seed, LGP_PARK_TIMEOUT_MS=2700000; logs `combined/solve6/`.
  This pass is also the cruiser fix's procgen proof (it has not had test:procgen).
- Seen in pass 5 on seed 7: check:coplanar three times (r3, r5, r6) — look at it
  if it recurs (`LGP_COPLANAR_CHILD=1 LGP_COPLANAR_GARDEN_ONLY=1` on the attempt file).
- Pass 6 coplanar refusals measured with the real ratchet (scratchpad
  `combined/attempts6/regress.mts`, run under LGP_SEED=4): seed 0 r5 NEW
  `path-kerb|path-surface` 0.32 m2 at 7 mm, at (72.4,-12.56,10.05) on a 29 deg slope;
  seed 1 r0 NEW `waterfight:plot|terrain` 0.09 m2 at 6.5 mm on a 17 deg slope.
  Both are park-dependent (the loop searches round them); KerbCover is unchanged
  on this branch. Locate with `combined/attempts6/where.mts` (WANT=a,b).
- Pass 6 accepted so far: 0 (r7), 1 (r8), 3 (r1), 6 (r10), 10 (r2), plus 4/8/9 kept.
  Capped (45 min): 2 (top: build budget, railway loop dead-ends), 5 (top: Sky
  Cruiser boards from its station, 4 of 11).
- Sky Cruiser boarding refusal = station walks grazing their own stairs; fixed by
  the cruiser agent on `fix/cruiser-station-walks` 101de9cf3 (code 670b45228).
- check:coplanar refusals (8 by 20:20) are each a different object on a slope
  6-10 mm off terrain/paving — no common code cause; the loop searches round.
- Pass 6 done 22:32: accepted 0 1 3 4 6 8 9 10 14; capped 2 5 7 11 12 13 15.
- 22:3x: merged castle-door (d5ee72f29) and station-walks (2b2094937); step set
  = main's (121); tsc green. Pass 7 (`combined/solve7/`): validate the nine
  accepted, then re-solve 5 2 7 11 12 13 15 — 2 lanes, nice, 45 min a seed.
- Pass 7 so far: all nine accepted VALIDATED unchanged; 7 (r1) and 12 (r0)
  accepted and committed; 5 and 2 capped again.
- Seed 5 pass 7 "paving under a building" refusals: (a) Sky Cruiser approach
  paving laid after the slide legs (World.ts 258 vs 395) — cruiser agent fixing,
  head to come from the Overseer; (b) plumb slide legs lean 10-13 deg off local
  up, paving 3 m in sees the top — fixed on `fix/combined-leg-lean` f90e2b135
  (worktree combined-leg-lean; legs.ts leansOverPaving). Merge both after pass 7.
- 23:5x: stopped pass 7 (11 and 13 mid-solve), merged cruiser-approach-clear
  549a39819 (79d2cfd19) and leg-lean f90e2b135 (a47283011); step set = main's,
  tsc green. Pass 8 (`combined/solve8/`): validate 0 1 3 4 6 7 8 9 10 12 14,
  re-solve 5 2 11 13 15.
- 00:2x: stopped pass 8 (5, 2 mid-solve; 11 accepted all validated), merged
  cruiser-first-step de0c3be57 (ee3af9a46); tsc + typecheck:test green. Pass 9
  (`combined/solve9/`): seed 5 first, validate the 11 alongside, then 2 11 13 15.
- Seed 5 arcade refusals (5-r1 0.12 m, pass-8 5-r3 0.38 m "inside arcade"): the
  arcade's control-deck canopy (ARCADE_DECK_FRONT_Z 3.9 > keep-off front 3.0,
  half-x 6.3, underside 4.6 m) is in the arcade trimesh; connectors fanning off
  the arcade door run under its sides. Pre-existing on main (#791); exposed by
  the new stall connectors. Not fixed — the keep-off cannot simply grow (the
  doormat is only 1.17 m past the canopy front). Look again only if seed 5
  keeps failing on it. Diag: `combined/attempts8/arcade.mts`, `arcadehit.mts`.
- (done) AFTER PASS 6: merge fix/combined-castle-door (1718fe219) and
  fix/cruiser-station-walks (101de9cf3); validate accepted parks (build:parks, no
  --force); re-solve the rest (2, 5, others) 2 lanes nice park-solve.lock; then
  draft PR, fix reds, report PR number/head/preview URL to the Overseer.
- check:castle-towers refused seed 2 r5: the slide's low chute lies across the
  castle front door's line 7.5-10.3 m out ("front door is not reachable").
  Root fix on `fix/combined-castle-door` 1718fe219 (worktree
  `.claude/worktrees/combined-castle-door`): the slide judge's new
  `castleDoorComplaint`, the pit-door rule applied to the castle door's line.
  Proof: `combined/attempts6/doorscreen.mts` (WT=, LGP_SEED, LGP_PARK_FILE): fires on
  2-r5 (-0.94 m), clear on 0 1 3 4 8 9 (nearest 12.96 m). Second instance:
  15-r2 (chute -0.95 m from the line at 5.45 m out; body stopped 3.96 m short) —
  the screen fires on it too. tsc, cycle-tdz,
  flat-primitives green. NOT merged here yet (solve running): merge after the
  pass, validate the accepted parks, re-solve what is left.

## Next
- When the Rail Race head lands: merge it, then re-solve all 16:
  `LGP_SOLVE_ALL=1 lockf -t 14400 <scratchpad>/park-solve.lock pnpm run build:parks -- --force`
  (`LGP_SOLVE_ALL=1` is required with `--force` and no LGP_SEEDS).
- Merge the newest heads of sky-cruiser-station (Skyride rename, /skyride link)
  and multilevel-paths (exits fix) before reporting green.
- Draft PR once parks are in, CI, fix reds.
- Pass 9: all 11 accepted parks VALIDATED unchanged under first-step (0 1 3 4 6 7
  8 9 10 12 14). Seed 5 capped again (r0-r6, seven different refusals: bridge
  masonry, paving under the arcade canopy x2, slide climbs, race camera, build
  budget, coplanar). Restarts are deterministic and every pass starts at r0, so
  re-running repeats r0-r6. Plan: after the pass, search r7+ only with
  scratchpad `combined/block.mts <worktree> 5 7 60 2` (the repo's own
  `acceptParkInRange`), then set seed 5's manifest `restart` to the accepted N
  and install it the official way: `LGP_SEEDS=5 build:parks -- --recorded-only`.
  Same for any other seed that caps (start at its first unrun restart).
- 01:57 Overseer: 6 lanes, nice, park-solve.lock, start nothing while 1-min load > 14.
  Pass 9 stopped (13/15 had barely started). Search now: scratchpad
  `combined/blocks.mts` (BLOCKS_FILES=<dir>; args `<worktree> 6 13:1 15:0 5:7 2:3 11:4`),
  log `combined/blocks2/log`, solved files `combined/blocks2/files/`. It is
  build:parks' own file route (park-file-probe solve, then park-attempt on the
  file) through `acceptParkInRange`, so a restart equal to a manifest's recorded
  one is solved, not hydrated from the stale parks/ file (that broke seed 5 r7
  on the first try: parks/5.json and its manifest line are out of step).
- Accepted so far: 15 at r0 (02:14). Install all at the end, one run:
  set each seed's manifest `restart` to its accepted N, then
  `LGP_SEEDS=... LGP_LANES=5 pnpm run build:parks -- --force --recorded-only`.
- Seed 5 is the default seed most checks use: open the draft PR as soon as 5 is in.
- blocks2 (old source): accepted 15 r0, 11 r6 (files in `combined/blocks2/files/`).
  Judged and rejected: 5 r7-r12, 13 r1-r7, 2 r3-r7. Seed 2 r8 BROKEN: RangeError
  'bridge-screen draws 1 point(s) from 3' — routeCurve throws (#706) before
  drawnBridgeTrespass's own collapse guard could run; solid- and chute-screen had
  the same dead guard. Fixed on `fix/combined-screen-collapse` 9e8c98ceb
  (`drawnCurveOf` in src/world/paths.ts, one owner; routeCurve still throws for a
  laid route), merged a431cc908; step set = main's; tsc green. Proof:
  `combined/collapse/probe.mts` (WT=, LGP_SEED=4): before throws, after false.
- 03:2x blocks3 on the fixed source: `2:8 13:8 5:13`, log `combined/blocks3/log`.
  Seed 2 r8 giving a verdict (not broken) is the fix's proof in a real park.
- Final install (all 16, official path), once 2/13/5 have restarts: set manifest
  `restart` for 15->0, 11->6, and 2/13/5 -> theirs; then
  `LGP_LANES=4 LGP_PARK_TIMEOUT_MS=2700000 pnpm run build:parks -- --recorded-only`
  (validates the 11 under the new source, re-solves the 5 at their recorded restart).
- 03:45 seed 2 r8 broke again, further on: 'desire-10' — a desire line's two
  junctions snapped to one spot (< COINCIDENT 5 cm, > the old 1e-6 guard).
  Fixed on fix/combined-screen-collapse f0651621b: layDesireStreet refuses ends
  drawnCurveOf calls one point; chooseConnector refuses a candidate that draws
  nothing before drawing it. Proof `combined/collapse/desire.mts` (WT=, LGP_SEED=4):
  before THREW, chooseConnector guard alone laid a 4-point loop, both -> null.
  To merge when seed 5's r13/r14 give verdicts, then restart blocks with 2:8.
- 03:5x merged f0651621b (f8055d861); step set = main's; tsc green on the fix branch.
  blocks3 judged: 5 r13-r14, 13 r8-r9 rejected. blocks4 now `2:8 13:10 5:15`,
  log `combined/blocks4/log`.
- blocks4: 13 ACCEPTED r12 (04:31), 2 ACCEPTED r11 (04:48). Seed 2 r8 now gives an
  ordinary verdict (coplanar), the real-park proof of both collapse fixes.
  Judged and rejected: 5 r15-r17, 13 r10-r11, 2 r8-r10. Only seed 5 left (r18+).
  Accepted restarts to install: 15 r0, 11 r6, 13 r12, 2 r11, 5 (pending).
- 05:5x ALL 16 ACCEPTED (1c6bfa29c): build:parks --recorded-only kept 0 1 3 4 6 7 8 9
  10 12 14 unchanged and installed 2 r11, 5 r20, 11 r6, 13 r12, 15 r0 (proven,
  control seeing). Draft PR #946 opened. Next: CI reds at root, then report
  PR number, head, preview URL (newest "Deploy PR preview" comment, curl 200).

## CI phase (Overseer: fix each red at root, one check at a time under check.lock
## with nice, push after each, one line with the head sha when all green)

Scratch: `/private/tmp/claude-501/s/721454580087/scratchpad/combined/ci/`
(`run-checks.sh <script>...` runs package scripts under check.lock, logs
`<name>.log` + `summary.log`). Control worktree at the green #944 head:
`.claude/worktrees/combined-control-paths` (detached, remove at the end).

Fixed and pushed:
- shard 1 check:npc-hop: harness found no open ground at exactly 40 m on 5 r20;
  openSpot searches +-5 m (6549ce9ff; slow-walk mutation still red).
- shard 3 check:park-map: the unclamped-view precondition now covers the focal
  probe's 0.9x zoom-out (7999d8620; --mutate=focal still red).
- Every seed builds: baseline re-taken, seed 0 decision zero 0 -> 1 (e34430315).
- shard 12 check:static-freeze: floor 300 -> 140; 180 frozen because booths
  went (376 on #944, 315 #933, 337 #930) (31afdb2c5). Rest of shard 12's
  served chain green locally.

Open reds (run 50449524697 / 50450834793):
- shard 19 check:tap-dash: ALL FIVE pins dead (seed 0/9/13 parks differ from
  where they were found: seed 0 is r7 here, r4 on #944; 0, 9x2, 13 no longer
  route; 5's routes but 3.98/4.00 s under every variant). Probe
  `combined/tapdash/probe.mts` (copy of the check's child; variants by
  monkeypatch: hop out = player.blocked false, clear-dash out = clearAhead
  false — the same as #901's source edits reversed). Scans: `tapdash/scan/`.
  ARRIVE_BY is 4.5 s now (#921). Chain after tap-dash (look-around ..
  served-tap-open-ground-4) not yet run.
- shard 20 check:collider-fit: spooky house roof/walls/windows (from #930's own
  CI), ball pit wall, bush, hotel tower side, castle tower top 11.6 m (seed 9:
  top paired to a face with lean 88 deg — mispaired), fairy light pole, train
  engine, sky cruiser pylon place/top (cruiser: tell Overseer). Chain after
  (boundary-wall .. speech-bubbles:wide) not yet run.
- shard 7 check:layout-rung: forced-refusal solve (LGP_LAYOUT_REFUSE=hotel:40)
  child exit 1, budget 'pieces'.
- shard 13 check:no-midwalk-links: 10 shader programs linked after the park is
  on screen, first a ShaderMaterial mesh at (33,-14) seed 5.
- shard 11 check:cull-audit: rail race 10 draws > 9; sky cruiser 226896 tris >
  203430; slide 214426 > 170562.
- Walk reach: seed 5 station at (44.6,-21.0) refused climbs onto the reptile
  house near (55.95,-9.68).
- 06:2x Overseer split collider-fit + cull-audit to the Sky Cruiser agent
  (fix/combined-fit-cull off 6d47d1b31; Overseer sends its head to merge).
  NOT mine now. Mine: tap-dash, layout-rung, no-midwalk-links, walk reach,
  shard tails.
- tap-dash: pins pushed (70ffe999d), one a park, from off-map starts.
  Proof running in the control worktree (moved to 70ffe999d):
  `combined/tapdash/controls.sh` -> `controls.summary`, `control-<v>.log`.
  NB the probe's first noHop variant made player.blocked false everywhere,
  which also kills the recovery trigger (TapNavigator:571): fixed in probe
  (hopOntoTheMap wrapper); the pins' noHop numbers in 70ffe999d's message are
  from the old variant until the in-check controls confirm them.
- walk reach: instrument fault. 20 of the station (44.6,-21.0)'s marches start
  16 m out INSIDE the reptile house (ring of walls; put-down finds nowhere),
  so every frame reads as a refused climb (3200). Uncommitted fix in
  measure-walk-reach.mts: such a march is not walked, counted and said per
  site + total. Proof queued (check:walk-reach + MEASURE_WALK_REACH_MUTATE=no-step).
- layout-rung: the forced-refusal child solves canonical seed 5 from r0; on the
  combined layout it burns the 24 M piece budget over restarts 0-11 (train /
  cruiser refuse layouts) -> ParkSolveExhausted 'pieces'. Reproduced locally
  (704 s). Plan: swap the child's seed (CLAUDE.md: swap the seed, write why).
  Tried: seed 3 solves in 214 s but reaches r1 by a dead-end, no
  ' decision-zero ' line (fails the dz clause); seed 14 walking restarts.
  Driver `combined/rung/child.sh <seed>`, `rung/summary.log`.
- no-midwalk-links: diagnostic copy `combined/midwalk/diag.mts` (records
  compile() callers + objects), `midwalk/run.sh`, queued. Suspects: the 7
  programs via compile() at 10 s / 21 s; a ShaderMaterial Mesh<Scene at the
  spooky house (30.5,-16.5) (sun shadow cache tap/sentinel?).
- Shard tails queued via run-checks.sh (23 checks) -> ci/summary.log.
- 06:50 Head b2d0a104e's full CI run: also red on render-budget (park 452 >
  437), camera-framing bridge shake (desktop + iphone), check:solids (edge
  clause 6997 places out; cruiser stairs drawn-top -> Sky Cruiser agent, not
  mine), procgen scatterDecoupling-seed12 (bowed seed 12 out of 24 M pieces).
  Overseer: no render ceiling raise; cut the draws (merge/instance/lazy).
- Lanes: Overseer allowed 3, on scratchpad/check-c{1,2,3}.lock (NOT check.lock).
  `combined/lane.sh <n> <cmd>...` (load guard 14), log `combined/lanes.log`.
  Jobs: `ci/check1.sh <script>`, `tapdash/control1.sh <variant>`,
  `render/run.sh` (probe.mts: draws per group), `camera/run.sh` (bridge dump).
- layout-rung: child now on MACHINERY_SEED 14 (uncommitted edit). Forced
  trials (rung/summary.log): 14 ok 14 M pieces, 9 ok 18.7 M, 3/4/15 no
  decision zero, 5/7 budget out.
- no-midwalk-links: root cause = the tour stood her by the Spooky House's
  walk-in door (zone id 'stall:spookyHouse' slipped the doorLike regex); the
  step walked her in and the curtain game's warm-up (MiniGameHost.warm)
  compiled 9 programs. Fix (uncommitted): stops kept DOOR_CLEAR_M clear of
  world.stalls.doorBands().
- scatter seed 12: bowed seed 15 r0 solves at r0 but moves no scenery (like
  canonical). Trying 4/3/11 bowed+base (combined/scatter/) for one that moves trees.
- edge clause: diag edits in control worktree's check-solids/solidReach
  (EDGE_DIAG); full run -> combined/edge/diag-full.log. First out node is the
  Rail Race platform (allowed); looking for the ground escape.
- 07:15 pushed: walk-reach (51741f74c), no-midwalk (ed50997d6), scatter ->
  seed 15 (800bccfad; the rename rode in 51741f74c by mistake), edge clause
  (5db641a81: Flood files a drop under the cell she lands in — on the planet a
  9.4 m fall off the station's top landing moved her 3 m in, and the flood
  walked on from 3 m out; clause now asks insideTheEdge + exempts the
  platform), camera-framing bridge on a gamepad stick along the deck
  (def5ff468; green both screens, 0 reversals).
- Uncommitted: parkStatics.ts batches the Rail Race station per fade group
  (probe: park 451 -> 420 draws, ceiling 437); check:layout-rung seed 14.
  Waiting on lane 3 served-render-budget + served-static-freeze, lane 1
  layout-rung then solids-park + SOLIDS_PROVE=open-edge control.
- tap-dash controls (source edits): noHop red on 0/5/13 but NOT seed 9 (4.33
  s), noClear red on all 4, none pending. Seed 9's `why` overstates the hop:
  rewrite whys from the source-edit numbers.
- Side finding to report (not mine to fix): sliding along a bridge parapet
  (trimesh) kinks her path each metre and the follow camera swings ~2 px.
- 08:40 pushed: layout-rung seed 14 (002bbe8d8), station batching
  (ebe7cef80), tap-dash whys (eb960b679), tie-frame on placeCar (9b0cc2136),
  Spooky House roof in ROOF_KINDS (14ef9bea1).
- render-budget (Overseer: (c) + merge, (a) only in reserve): b4195567c makes
  the check read the worst of ?clock=0 stepped 0.25 s to 8 s (park 470 x3,
  GPU twice + SwiftShader; main 371; MUTATE=hold red). 3c6ff1c58 batches
  each rival kid per moving part in parkStatics (RailRace.rivalKids): park
  418/437, rail race 1089/1257, all 7 green; static-freeze 145 batches 0
  drift. Pictures: scratchpad combined/kid/rival-{before-unmerged,
  after-merged,diff-merged-vs-unmerged}.png (115 px under the cart, = the
  toggle's own restore control).
- open-edge control: red on the edge clause (7185 out) — proof done.
- solids-line red (shard 20 tail): slot drops at seed 5's curved stations
  (Bluebell Halt R 14.5 m, Sunny Side R 27.5 m; main's are 103/252 m).
  Uncommitted: check drops square off the line (`farSide`, was "away from the
  platform", which on Bluebell's bend put the carriage-3 drop 0.40 m off the
  line, on the roof); fence.ts stands a platform's far fence out by
  swingOnTheBend (L²/8R of the longest car + rail span). Square drops alone:
  Sunny Side c2 still wedged (0.55 m), Bluebell c1/c3 "never on her feet in
  10 s" (drifts ~9 m). Fence run in progress on lane 3.
- 08:58 solids-line: f7904074a commits only the square-off-the-line slot
  drops. The fence nudge (swingOnTheBend in fence.ts) is REVERTED: Jim's 5
  Dec squeeze-trap ruling puts train/fence traps in the engine, and it did
  not land her anyway. Remaining red, reported to the Overseer with options
  (engine: an airborne body resting on a solid slides off; train: a body
  touching a standing car counts as beside it; or procgen keeps stations off
  tight bends): at Bluebell Halt (R 14.5) she hangs ~0.4 m up on the
  carriage for 10 s (one run the train left with her: 35 m), at Sunny Side
  (R 27.5) she is wedged carriage-to-fence (0.55 m walk). Waiting on his
  call. Trajectory diagnostic was an env-guarded stderr line in the drop
  loop (LINE_DIAG), not committed.

## fix/air-rest-slide (Overseer 19 Dec: engine (a) + train (b) for solids-line)

Worktree .claude/worktrees/air-rest-slide, branch fix/air-rest-slide off
f7904074a; merge into feat/combined-layout when green.
- Root of the Bluebell hang (measured, LINE_DIAG engine dump): she rests
  beside the carriage's lower side, which tucks under (face normal y -0.03),
  nothing under her within reach, wedged() finds straight down clear
  (slideDrop 1.0) — and Rapier's controller refuses the fall (12 hits/frame
  on that face, along = 0). The air slide was gated `slideDrop < 0.999`, so
  it never ran: vUp reset to 0 every frame. Fix (a): drop the cap.
  Result: Bluebell 1 and 3 now land — then all three slots fail "walk a
  metre out in 2 s" (0.01 / 0.55 / 0.48 m), resting on the fence rail's
  inner edge pinned under the carriage's overhang. Tracing stepUp next.
- (b): in every run so far the train stood through all the drops; wayAhead
  already returns 0 for a body beside it within ON_THE_LINE + r (not on a
  platform). Likely nothing to add; prove with SOLIDS_PROVE=train-ignores-her-line.
- 09:30 (a) alone: Bluebell lands, then all 3 slots stuck on the fence
  rail's inner edge (walk 0.01/0.55/0.48 m): a taller post blocks the step
  out at carriage 1; at 2/3 her footing misses the rail so the step counts
  from the ground (0.67 > 0.62); along the slot the controller gives nothing.
  Note the lab (scripts/physics/edge-landing.mts) sets velocity to 7.4 m/s
  each frame; the real Player re-accelerates from 0 when blocked (want
  0.013 m/frame), so labs at full speed overstate a walk-out.
- Perch rule (CharacterBody.perchedOnNarrow/leavePerch): resting (moved
  < 3 mm, vUp <= 0, supported) held up by a narrowTopped solid with no
  standable non-narrow footing → 24-bearing swept search (up <= step, across
  <= 2r+0.2, down) for the nearest spot with a non-narrow floor straight under
  her middle (<= 30° slope's distance), no higher than her feet + 5 cm.
  First tries put her on a post rim / post top — hence floorUnderMiddle and
  PERCH_RISE. solids-line GREEN with (a)+perch (p2, 26 ✓).
- Controls, all red: ctlA (0.999 cap restored) "never on her feet" at
  Bluebell carriages 1 and 3; ctlP (perch off) walk-outs 0.01/0.55/0.48 m;
  ctlB (SOLIDS_PROVE=train-ignores-her-line) the train moved 1.1-36 m on 5
  drops. (b) needed no code: ParkTrain.wayAhead is the one owner.
- 19 Dec: #946 squash-merged to main (a8047411f) past the reds. This commit
  is cherry-picked onto fix/main-green-946 (off origin/main), with the Sky
  Cruiser agent's fix/combined-fit-cull and the shard-3 timeout fix.

## fix/main-green-946 (PR #948): main green after #946's forced merge

Worktree .claude/worktrees/main-green-946 off origin/main a8047411f (main's
tree == 26196ac87). NB fix/main-green is an older, unrelated branch, and
.claude/worktrees/main-green is another agent's (fix/main-green-rapier).
- 2df013dc5: air-rest-slide cherry-picked (solids-line).
- 0449f31e5: fix/combined-fit-cull 4e77e1ba0 merged in (Sky Cruiser agent's;
  its reds on #948 — lamp glow not warped (procgen + all parks), flat
  primitive parkFacts.ts:2691, treeline coplanar seed 15 — are its to fix;
  re-merge its head when the Overseer sends it).
- Shard 3 (watchdog, check:exits 12 -> 21 min): ROOT CAUSE = CruiserTrip's
  straight Errand from the ball pit's sign to the Sky Cruiser's stair foot
  crosses the pit; one brush wakes all 1100 balls (one Rapier island).
  Rail Race 189 s, seed 5: 3 wakes, awake 1485/5670 frames, physics 29.4
  ms/frame awake vs 2.4 asleep; old main 0 wakes. Probe:
  scratchpad/combined/prof/rr-exits.mts (copy into <worktree>/tmpprof/).
  7a6f922a7: Errand gains required `throughBallPit`; only ballPitPlay's
  errands true; others steer along the tangent of a circle BALL_PIT_REACH +
  NPC_RADIUS round the pit (errand.ts roundTheBallPit). Registry moved to
  crowdBallPit.ts.
- 47e5724d0: main merged in (#949-#956; spookyHouse doc conflict: ghosts
  not solid + walls/roof triangles + door/hood/chimney hulls); check:solids
  moved to the head of shard 4 (shard 3 was 19m21s).
- NEW red, shard 3 check:exits 2c "inside castle tower" at (-17.55, -30.29)
  heading 45°. Fit-cull alone (4e77e1ba0) reproduces it; main alone does not.
  No fit-cull collider is near; fit-cull adds lamp part colliders, which
  reorders the collider set. In-sequence trace (EXITS_TRACE=-17.103,-31.041,1
  on scratch prof/exits-2c.mts): she wedges at (-17.579, -30.291) in the
  tower/curtain-wall corner, then ONE move() frame (pushed 0) puts her 3.3 cm
  +x into the tower. So it is an engine move() bug that fit-cull's collider
  reordering exposes. Stage-instrumented run: prof/repro-fitcull4.log
  (scratch edit to CharacterBody.ts in fitcull-repro only, never commit).
  RESULT (repro-fitcull5.log): after that sweep her overlap is 19.94 mm,
  0.06 mm under sweep()'s guard SWEPT_INTO = 2*SKIN, while check:exits calls
  > 1.1 skin inside (INSIDE = r - 2 SKIN, clear capsule + 0.9 SKIN).
  5e48d2e68: SWEPT_INTO = SKIN. Repro on fit-cull + fix: inside on 0 of 6
  (control: 1 of 6, 22 frames). test/collision + arcadeRoom vitest green, tsc 0.
