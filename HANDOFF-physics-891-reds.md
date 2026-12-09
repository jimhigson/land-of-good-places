# HANDOFF — #891 reds (feat/physics-891-reds)

Branch off `origin/feat/physics-891` @ 60e223bd, merged forward at 3c0fa1b3 and 1167ff7c. Worktree `.claude/worktrees/physics-891-reds`.
Node 26.14.0 (`fnm use 26.14.0`; `fnm use` with no arg fails on the `26` dotfile). Logs: session scratchpad `reds/`.
Scratch (untracked, never commit): `scripts/zz-*.mts` (labs/probes: exits-lab*, probe*, wedge, canopy, counter, hotel-lab, library-lab, navframe-lab).
All numbers seed 5 (`LGP_SEED=5`).

## Item 1 - check:exits (11 min, 11 problems at 60e223bd; the brief's "arrivals inside solids" list was stale)
Arrivals are clean: every `arrived at ... out=true`; "inside something" walks 34 -> 2. Current reds:
- rule (e) stool: FIXED 97329649 (measured across the ground as up leans; red 0.249 m / green 0 m).
- router agreement 1/3088: library cushion-4 top (-597.25, 0.35, -609.25): `Physics.clearAt` knife-edge (nav agent's): a body dropped on a
  CONVEX HULL rests 7.6 mm off it (cast aimed at 10 mm), `fitsAt` wants >= 9 mm. Same cause: aisle 'north' (1.50, -7.40) in check:library (cushion-1: 8.6 mm).
- inside-something (hotel.breakfast (-588.91, 859.61) heading +x, 71 frames, "in hotel wall"; arcade east wall): PET SHOVE THROUGH A WALL. Trace: pushed
  (0.202, 0.001, 0.247) in ONE frame from Keeb-Kerb overlapping her; she rests flush on the east wall (inner face -588.25, her edge -588.26, inside the 1 cm skin)
  and ends 0.19 m inside it. `CharacterBody.pushOut` -> `castAlong` passes stopAtPenetration=false, so a wall already within the target distance (skin) is ignored
  and the push goes through. CharacterBody (body agent's).
- "one frame carried her 1.28 m" (park) + park off-lattice 0.50 m (68.20, -17.19, 50.95: stall booth + Keeb-Kerb) + corridor lift niche (-610.45, 1119.66): pets
  formed up ON her (Parade.formUpBehind finds no clear run in a bush corner / a 1.0 m niche), so pushOut shoves her 0.7-1.3 m in a frame, or the line leaves a 1.2 m gap
  against her 1.24 m. Parade/body.
- Leave-breakfast lobby-a-1 (full run only; passes alone): pets in the café strip. Next day pets (lobby, arcade) 5.6-8.8 m from her: Parade/pets.
Lab: `scripts/zz-exits-lab*.mts` (LAB=<space>, TRACE=x,z, ZONE=<id>).

## Item 2 - shop counter: NOT a floating collider
check-solids clause 9 measured interior rises with `terrain.altitudeAt` (the sphere's height; outdoors-only by its own doc): plank y -5.751 over floor y -6.791 read
0.279/0.235 m, so the 1.04 m plank was classed a 0.28 m "step" and "stopped her dead" (6 faces). `altitudeAt` in check-solids is `y` indoors now. 0 counter faces after;
SOLIDS_PROVE=low-step still stops her at 6 deck-bench faces 0.44 m. The plank's 0.096 m overhang is drawn. (fe0b6b8b)

## Item 3 - station canopy (REAL; fixed; VISIBLE: awning and posts 0.41 m taller)
She stands on the bench BACK (seat 0.47 + a 0.41 step = 0.88 m), 2.73 m under a roof derived from the seat, at both stations (hat 2.97). `CANOPY_HEIGHT` derives from
`BENCH_STAND_TOP` now: 3.75 -> 4.16 m over the deck; least room 3.14 m (176 platform + 7 bench places, 4 canopies). (The roof tilts DOWN towards the bench; the comment
said towards the track.) Red: `SOLIDS_PROVE=low-canopy` restated (canopies 1.2 m low) -> 2.86 m. Same clause 13 work (park part, `SOLIDS_SKIP_CENSUS=1`, 2 min):
hop-under-canopy was NOWHERE ASKED (drop from the roof's TOP; teleportTo refuses a roof < head + 0.62 m) -> raw placement, 237 hops rising 0.04 m, red soft-canopy
(restated: roof switched off) 1.28 m; bench 'up onto' pets stowed / train out / rest-based stand search -> 5 of 5 at both benches, red low-step 0 of 5; bench shove
asked on the 3 frames within 0.3 m of the seat (her step is one frame now), red shove-throws 0.600 m. (910009de, 53ed18a4)

## Item 4 - check:library (49 red lines at 3c0fa1b3 -> 40)
- (15.00, -10.25): the east armchair's SEAT, a place her body fits that the 4-neighbour fill cannot reach. Not a trap (leaves by walking). Pocket clauses ask her body
  (`leavesBy`: 8 ways, walk then jump, 1.5 m in 2.5 s); control: trapped in a 2.0 m pen / out on open floor (the first pen was 4.4 m and 'left' inside - its control caught it).
- west-wall flier: the 5.00 m march is 0.20 m under the wall's top = inside her step, so she mounts the lintel; only heights > a step under the top must stop at the face.
- the four armchairs: measured on their drawn MESH (`library.<id>.body`, capsule axis vs triangles; control wall plane 0.1000 / -0.0500): worst -0.010 m (a skin clear),
  allowance 2 skins; red `LIBRARY_CHECK_MUTATE=chair-mesh-slips`. (dcefef8d, afbde2d9)
- NOT DONE: aisle 'north' (clearAt knife-edge, above); story-chair LANDING 162 'missed' + CONTROL 0.1 m outside (AABB edges of a rolled chair; not the mesh top);
  facade cella 0.328 / portico 0.293 / plinth 0.074 vs 0.071 (3 mm); dragon 0.431/0.366, cat 0.118/0.397 (hull vs plan box; the same mesh-measure would do it, needs the
  creatures' triangles), cat top 1.250 vs 1.261; kids/owl/story chain reds (summoned cushions, NAV REBUILDS, desk spot, owl inside her): crowd/pets.

## Item 5 - check:hotel (14 problems at 60e223bd; the full run is 30 min under load)
- probe 31 "unreachable floor" in 5 rooms: NOT real. The unreachable cells are TOPS: wall tops 3.0-3.2 m (ocean 58/58, corridor 106/106, suite 70, garden 122, breakfast 20),
  partition tops 2.2, buffet / hedge / reception desk tops (1.0-1.7 m): the lattice stands on everything she can stand on (8 Dec) and the router plans walks, never jumps.
  Router-failed tops > a step over the floor are counted by kind on stderr. Garden 173 -> 10 (known 12 -> 10), lobby 0 (entry dropped), ocean/corridor/breakfast 0.
  SUITE keeps 5 floor cells (two nooks beside bed ends at local (-1.05..-1.55, -6.75..-5.75) and (9.95..10.45, -6.75..-5.75)): still red; probe 33 trapped 0 there.
  Red: `CHECK_HOTEL_PROVE=pen31` (a sealed 2.0 m pen on the corridor floor) -> 75 unreachable floor cells.
- probe 33 ocean "15 ways in": REAL TRAP. Walking off the toilet privacy roof (top 2.64 m) lands her in the 1.25 m strip between the bathroom's south partition and the
  north wall; her body is 1.24 (1.26 with skins): she HANGS there, wedged by her rounded bottom, y 1.687 for 100 frames, never grounded (Walker repro). Moved the partition
  6.8 -> 6.7 (strip 1.35): she drops to the floor (frame 30) and walks 3.4 m out in 4 s. VISIBLE: bathroom 0.1 m smaller. (6.9, strip 1.15, hangs at 1.934: a narrower gap wedges her too.)
  The generic fault is CharacterBody: any gap between her body and body + 2 skins holds her. Body agent.
- pet nap probe: the parade had no route map (the #602 probe wires it, this one did not): 6 beds read 'pressed against a hotel partition'. Wired like Game; ten seconds as
  #602. Still red (REAL, layout, not fixed): bunny bed 0 stays 3.28 m short at 130 AND 600 frames; bunny bed 2 1.37 m; RiPika in #602 0.84 m from its run-up. The run-up is
  halfway between two pet beds: pitch 2.32 - rim leaves a 0.44 m gap (`petBedFit`: pitch = bolster + 2 * PARADE_MEMBER_RADIUS 0.22) for pets whose SOLID radius is 0.45 (mouse) .. 0.64
  (puff) .. 0.86 (snakes) (`ParadeMember.bodyRadius`). Fix = pitch += 2 * the widest walker's body radius (or a run-up beside the bed): changes #582's bed capacity -> Jim's call.
- (e2833e8f). The full hotel run after these edits: see report.

## Item 6 - the rest
- check:doorframes: Reptile House 4 problems FIXED (a post march started inside the OTHER post: 0.6 m posts; starts inside a solid are not counted; control still 0.031 m
  inside). Castle 6 of 156 jumps REMAIN: frameless apex 1.40-1.45 (> JUMP_APEX 1.28: an airborne step at the porch) so the lintel (3.50 - 2.12 = 1.38) legitimately caps
  the framed jump at 1.36-1.37. Body (jump reach), not a frame fault.
- check:nav-frame: FIXED (set-off = speed over 0.02 m/s, not 1 mm; first tap of the session 'late 3' with nothing in her way); red run 'late: mall, 15 m -1 ...'.
- check:tap-dash seed 5: exit 0. Seeds 0/9/13: see report.
- check:solids park part (SKIP_CENSUS, 2 min): 3 clauses left: train clause 15 (train stays 1.06 m short of her on the line, Sunny Side), 35/36 (standing / jumping on it).
  Mall-only core run (`SOLIDS_SPACES=mall`): clause 2 (crates / deck benches / porch: 'nothing drawn under her' - the drawn-tops instrument does not see the castle floors),
  clause 7 (83 of 256 past the park's edge: middle 0.53-0.57 m from it at 4-10 m up, her radius 0.62), clause 9 hotel.sofa faces 'stopped / up' (armrest 0.64 m, 2 cm over her step).
- check:map-indoors: NOT RUN (needs a served game; no dev server this task).
- measure-walk-reach: see report.
