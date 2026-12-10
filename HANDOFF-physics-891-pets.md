# HANDOFF physics-891-pets

Worktree .claude/worktrees/physics-891-pets, branch feat/physics-891-pets,
off origin/feat/physics-891 0868bc6c. Merge into feat/physics-891 by the
coordinator. Previous round's notes: HANDOFF-physics-891-body2.md.

## Brief (coordinator, 10 Dec)
1. Jim: pets hop over the other pet beds to reach theirs (beds 0.44 m
   apart, keep layout/count). check:hotel's 4 pet-bed reds (bunny beds 0/2,
   #602, #605) green.
2. Next day jam: pets all taking her bed's trail point; the route node on
   the suite's lamp-topped bedside table (-598.75, 0.50, 1375.25): the route
   map stands only where a body fits - fix the map. Next day green, three
   identical runs.
3. Then: kitten put inside library cushion 3; park exit (-15.13, -53.99)
   walks 1.48 m; train chamfered rims (48 deg) stop her at carriages 1, 2;
   the four owl-and-child chair hops.
Not mine: clause 2, home one-ways, sofa, 0.034 m nudge (Sonnet agent).

## Log
- NavGrid (committed): (1) a solid with no floor face at all
  (RouteShapes.floored; 41 such, all hotel props: crystals, planters,
  newels, bedside lamps) is cut from just over the level like a closure ->
  the bedside-table node (-598.75, 0.50, 1375.25) is gone (levelsAt was
  [0.500], now []); (2) liftLevels never lifts the band past a floor over
  her own column -> floor under the suite's beds (bed top 0.64-0.70) and
  under station benches/bridge decks gone. Seed 5 nodes garden 79376 ->
  79192, suite 1583 -> 1544; none new. check:nav-routes green.
  Instruments: scripts/zz/node-fit.mts (per-node body fit), node-count.mts
  (before/after node diff, DUMP=... SAVE=1), cell-why.mts, let-go.mts.
- Let-go finding: her body let go on the table node perches on the crystal
  tip at 0.99 (KCC grounds on the vertex); pets (r 0.2/0.3) slide to the
  table corner. So "no body fits" was loose; the map now refuses it anyway.
- Next day jam (a): after waking formUpBehind finds ~1 m; every place past
  the trail's end samples the oldest crumb -> all pets aim at one point.
- check:hotel probes never stepped physics (heldUpBy/BVH stale): now step
  after parade.update as Game does; Player.settleOnBody honours a scripted
  straight write (placeBody) instead of snapping back. #605 walk starts off
  the bed's foot (bedZ+1.4). Seed 5 hotel-pets: 18 -> 4 problems.
- Pet hop (Jim 10 Dec): ParadeMember.runUpWalledOff (restsAt at run-up,
  people aside) -> hopSpot = first fitting spot straight out from the bed's
  open side (<= 4 m); Parade.aimAtBed routes to member.bedApproach();
  arriving there = climb as an arc over the highest thing under the line
  (hopOver: groundBelow samples + Physics.sweepClear up and across; walls
  block). Also hop from anywhere within 4 m with clear air (considerHopIn).
  Waking hops back out to hopSpot (updateHopOut). Seed 5 hotel-pets: 0.
- Bed profile (scaled pet bed): footprint +-0.9 m, rails/posts 1.36-1.41 at
  +-0.6..0.7, centre finial 1.71, cushion 0.41; rows 2.32 m pitch.

- check:hotel full: exit 0 on 790de229 (pet hop). check:exits is
  deterministic (two runs identical) but every state change moves which
  mornings/walks fail (castle inside x2 -> library bookcase, etc.).
- Next day mechanism (b): after the check's walk-out restore, catchUp
  forms a 0.15 m run by her bed and piles the line round her; past-end
  members all aimed at the oldest crumb (jam), and a member asked to go
  to a spot under its own feet routed a lap round her bed. Fix: past-end
  member waits min(offset-length, 2 m) short of the end, no routing.
- Cushion 3: two members had no room within 1.5 m (her line all round,
  standingSpot people:true none; people:false = the target itself) ->
  backpack with root at the raw target inside the cushion. placeAt now
  tries 3 m before the backpack.
- Harnesses: scripts/zz/mk-exits-nextday.sh (check-exits with 2c emptied,
  stops after section 4 + every Next day; EX_SPACE=, ND= filters; 3-4
  min), mk-exits-castle.sh, chamfer-step.mts (static 48 deg rim: always
  stepped over in the bench - the carriage case needs the real train).
- check:solids-park on 790de229: train clauses now 'standing on it: NONE
  asked at Bluebell Halt' and 'jumping: carriage 2 1 jump in 12 s'.
- c5022fa3 (past-the-end companions wait in her backpack until she walks
  their place out): check:exits full GREEN x3 (identical but for a timing
  line), check:hotel GREEN (run 2 going). Tried and dropped: "never step
  aside for one behind you" (no effect: the trace was identical).
- Train harness: scripts/zz/mk-solids-train.sh (check-solids --part=park,
  clauses 10/12 off; STEPOFF_TRACE=1 traces the spots search and her step
  off a carriage; run with SOLIDS_SKIP_CENSUS=1). On 790de229 clause 13
  found NO spot beside Bluebell Halt's platform at all (not the rim).
- check:hotel GREEN x2 on c5022fa3 (identical). Run 3 still to do.
- Train (ac1ef2f9, CharacterBody): (a) carriage-1 step-off stuck in the gap
  behind the engine: stepUp's straight-down cast scraped the engine's back
  face (leans 0.6 deg off her up) 2 cm short of the floor -> stepDown turns
  off a wall within 10 deg of upright. (b) carriage-2 jump hung on the rim
  (44 deg edge, slide-off) because a body exactly a skin off an edge cannot
  be swept along it (toi 0); 0.2 mm off it slides -> clearOfHolds 0.5 mm.
  Harness: both train clauses red -> green. test/collision 48+1.
- Merged origin/feat/physics-891 (cdbe46f3) as b6dcb37c.
- d0a8c1c7: the step's way down turns only along the face her walk's sweep
  was against (same collider, normal within 1 deg). The any-wall version
  (ac1ef2f9) let her onto the suite's 0.2 m wall tops (SOLIDS_SPACES=suite
  --part=core red; A/B via scripts/zz/swap-cb.mjs loader hook, which maps
  CharacterBody.ts to src/physics/zz-CharacterBody-base.ts - delete that
  file after, it breaks tsc). Core on d0a8c1c7: 2 reds, corridor one-way
  (Jim's) + clause 2 drawn tops (Sonnet's). Park v2: railway fence still
  'stopped her dead' x6 (not on my list).
- After the body change, exits/hotel need re-running on the final code.
- 9d43d681 check:library GREEN (was 4 red): instrument = her capsule (old
  cylinder rim beside her rounded foot: 0/864 frames in her capsule);
  LIBRARY_CHECK_MUTATE=owl-not-solid proves red (736/864). Case 2 set-up
  = on the story chair at all (her 1.24 m body cannot stand on the seat
  between the arms). LibraryOwl OWL_STOOD_ON 3 cm (a child on her head
  rests 1.8 cm over it; the owl rose and waited airborne).
- Scratch: scripts/zz/mk-library-owl.sh (OWL_TRACE=1, OWL_CASE1=1).
- Next: check:exits + check:hotel on the final code (run 1 going), x3.
- check:hotel GREEN on 9d43d681 (run 1 of the final code).
- check:exits went red on the final code: the tortoise's hop-off by its bay
  put her outside the hall's south wall on the floor slab's lip, and she
  fell into the void. It was green on c5022fa3 only because bodyReaches
  counted a body falling past the way out (0.60 m "reached", 20 m under).
  23a69210: dismount takes the inboard flank when the outboard spot is past
  the wall; bodyReaches counts only resting places (ledge control,
  EXITS_PROVE=count-falling proves red at 0.60 m). Scratch harness:
  scripts/zz/mk-exits-tort.sh (TORT_TRACE=1).
- Next: exits + hotel run 2 going; then run 3; then report.
- check:exits run 2: 'one frame carried her 0.54 m' at tree-14's walk-out
  onto a garden wall coping — pre-existing (0.505 on c5022fa3; identical on
  the old body, scripts/zz/coping-step.mts). 2ac1569f: stepUp's edge nudge
  goes straight at the edge (was along the walk: 0.345 m at a slant edge;
  now the frame is 0.363 m). Merged origin/feat/physics-891 (ceilings) as
  be0e001d. Next: solids core+park, then exits x3, hotel, library, on the
  merge. Baselines: solids-3 (2 red), solidspark-3 (5 red) in scratchpad p3.
- DONE on be0e001d (merge incl. ceilings): check:exits GREEN x3 identical,
  check:hotel GREEN x3 identical, check:library GREEN, check:solids core 1
  red (clause 2 drawn tops: the Sonnet agent's; corridor one-way now green),
  check:solids-park 5 reds = the d0a8c1c7 baseline set (roof 2111, reptile
  one-way 3, drawn 3, low walls/railway fence, one-answer 2); train clauses
  green. test/collision 48 + 1.
- 62ef0f8a: merged e33530a7 (pet slide). ParadeMember.seatedFromBackpack
  is the one owner for rideSeat + rideSlide (a waiting companion is drawn in
  its seat). check:exits asks unseen === 0 on seat/chute rides; the Rail
  Race is boarded with her line waiting (lineWaits). Proved red with the
  rideSeat call removed (cat bus, Rail Race, coaster). findAside measures
  along up; bed hop-out y lerp flat-ok (hotel-only). check:flat-primitives
  green (with scripts/zz set aside), check:pet-slide green.
- 62ef0f8a: check:exits GREEN x3 identical, check:hotel GREEN.
