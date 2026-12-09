# HANDOFF — #891 reds (feat/physics-891-reds)

Branch off `origin/feat/physics-891` @ 60e223bd. Worktree `.claude/worktrees/physics-891-reds`.
Node 26.14.0 (`fnm use 26.14.0`; `fnm use` with no arg fails on the `26` dotfile). Logs: session scratchpad `reds/`.
Order: 1 exits arrivals, 2 shop counter, 3 station canopy, 4 library, 5 hotel, 6 the rest.

## Findings (as found)
- Station canopy item 3 (read, not yet measured): the failing clause is check:solids-park's "nothing she wears goes
  through a station's canopy"; the lowest place is probably the bench BACK's top (0.66 + 0.22 = 0.88 over the deck), not
  the seat (0.47), which `CANOPY_HEIGHT` derives from.

## Item 1 - check:exits (seed 5, 11 min, 11 problems at 60e223bd; the lead's list of "arrivals inside solids" was stale)
Arrivals are clean: every `arrived at ... out=true`; inside-something walks 34 -> 2 (both pet shoves). Current reds:
- rule (e) stool: FIXED 97329649 (measured across the ground as up leans; red 0.249 m / green 0 m).
- router agreement 1/3088: library cushion-4 top (-597.25, 0.35, -609.25), rule moves 0.25 m. Cause: Physics.clearAt knife-edge:
  a body dropped on a CONVEX HULL (cushion-4 is rounded) rests 7.6 mm off it (cast aimed at 10 mm), `fitsAt` wants >= 9 mm.
  Not mine (clearAt is the nav agent's).
- inside-something (breakfast, (-588.91, 859.61) heading +x; arcade): PET SHOVE THROUGH A WALL. Trace: pushed (0.202, 0.001, 0.247)
  in ONE frame (t=0.13) from Keeb-Kerb overlapping her; she rests flush on the east wall (inner face -588.25, her edge -588.26,
  inside the 1 cm skin) and ends 0.19 m inside it. `CharacterBody.pushOut` -> `castAlong` passes stopAtPenetration=false, so a
  wall already within the target distance (skin) is ignored and the push goes through. Body agent's (CharacterBody).
- "one frame carried her 1.28 m" (park) + off-lattice walks 0.5 m (park (68.20,-17.19,50.95): stall booth + Keeb-Kerb) + corridor
  lift door niche (-610.45, 1119.66): all three pets formed up ON/at her spot (Parade.formUpBehind finds no clear run in a bush
  corner / a lift niche 1.0 m wide), so `pushOut` shoves her 0.7-1.3 m in a frame, or the pets (0.9 m centres) leave a 1.2 m gap
  against her 1.24 m. Parade/body, not arrival spots. Lab: scripts/zz-exits-lab*.mts (scratch, untracked).
- Leave breakfast lobby-a-1 (full-run only; in isolation it passes): pets (Trilla, bunny, kitten) within 5 cm in the café strip.
- Next day pets (lobby, arcade): pets up 5.6-8.8 m from her after the wait: Parade/pets.

## Item 2 - shop counter
Not a floating collider. check-solids clause 9 measured interior rises with `terrain.altitudeAt`, the SPHERE's height, which its doc
says is outdoors-only: counter plank y -5.751 over floor y -6.791 read 0.279/0.235 m, so the 1.04 m plank was classed a 0.28 m
"step" and "stopped her dead" (6 faces). Fixed: `altitudeAt` in check-solids is `y` indoors (isOutdoors). After: 0 counter faces;
control SOLIDS_PROVE=low-step on the mall still stops her at 6 deck-bench faces 0.44 m. The plank's 0.096 m overhang is drawn.

## Item 3 - station canopy (REAL, fixed; VISIBLE: awning 0.41 m taller)
She stands on the bench BACK (seat 0.47 + a 0.41 step = 0.88 m), 2.73 m under a roof derived from the seat, at both stations
(hat 2.97 m). `CANOPY_HEIGHT` now derives from `BENCH_STAND_TOP` = back top: 3.75 -> 4.16 m over the deck; least room 3.14 m
(176 platform + 7 bench places, 4 canopies). Roof tilt actually lowers it over the bench side (comment says towards the track).
Red: `SOLIDS_PROVE=low-canopy` (restated: canopies built 1.2 m low; the old slab proof could never go red - the clause sees the
slab as 'what is under the roof') -> 2.86 m of room, red. Same work found (all park part, `SOLIDS_SKIP_CENSUS=1`, 2 min):
- hop under canopy was NOWHERE ASKED: the drop started from the roof's TOP (own slab 0.2 m thick -> inside the slab) and
  teleportTo's put-down refuses a roof < head + 0.62 m (rule drops her from a step up) so she was put 1.46 m out. Now raw
  placement + under-the-roof feet. Green: 237 hops rising 0.04 m. Red: soft-canopy (restated: roof switched off) 1.28 m, head 1.24 m through.
- bench 'up onto': pets stowed (a kitten on the platform she 'stepped up' onto), train/crowd out, rest-based stand search
  (platform plate 1-2 mm under the collider at Bluebell Halt). 5 of 5 at both benches; red: low-step 0 of 5.
- bench shove 'mid-step' had no frame (her step is one frame now): shoves at the first 3 frames within 0.3 m of the face.
  Red: shove-throws 0.600 m thrown clear.
- Still red in park part (not touched): train clauses at 15, 35, 36 (train 1.06 m short of her on the line; standing/jumping on it).

## Item 4 - check:library (49 red lines at 3c0fa1b3 -> 46 after the pocket restatement; west-wall edit pending a run)
- (15.00, -10.25) 'unreachable pocket': the east armchair's SEAT (feet 0.392), a place her body fits that the 4-neighbour walking fill
  cannot reach (arms 0.86 apart, she is 1.24). Not a trap: her body leaves it walking. Restated on her body (`leavesBy`: 8 ways,
  walk then jump, 1.5 m in 2.5 s, as check:exits' WALK_AWAY) in both pocket clauses; control: trapped in a 2.0 m pen, out on open
  floor (the first control pen was 4.4 m across and 'left' by walking round inside it - caught by its own control).
- aisle 'north' blocked (1.50, -7.40) = cushion-1: the clearAt knife-edge again (hull: floorBelow rests 8.6 mm, standsClear wants 9.0).
- west wall flier: the 5.00 m march is 0.20 m under the wall's top = inside her step, so she mounts the lintel (x -17.23, 0.12 m past the face).
  Restated: only heights more than a step under the top must stop at the face (BUILDING_STEP_UP, Jim 8 Dec).
- NOT DONE (each is the instrument's footprint vs the mesh): armchair edges 0.106-0.115 vs 0.071 (she stops on the arms' ROLLED fronts,
  the drawn box is the AABB; parts tile it); story-chair landing 162 'missed' + CONTROL 0.1 m outside (AABB edges of a rolled chair);
  facade cella 0.328 / portico 0.293 / plinth 0.074 (3 mm over); dragon 0.43/0.37, cat 0.118/0.399, cat top 1.250 vs 1.261.
  Kids/owl/story chain reds (summoned cushions, NAV REBUILDS, desk spot, owl inside her): crowd/pets, not restatements.

## State
- 97329649 rule (e); altitude fix (next commit).
