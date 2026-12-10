# HANDOFF — #891, the switch to Rapier

Branch `feat/physics-891`, worktree `.claude/worktrees/physics-891`.
This is one PR for the whole port. It opens as a draft at the first visible
slice (her walking on Rapier), and its preview grows at each milestone.

## Jim's rulings (8 Dec 2026; also on #891 and in memory `physics-port-rulings`)

- *"a 'normal' physics-based engine with as few special rules as possible"*.
- **Her body: "do it the way most games do"**, a kinematic character
  controller (capsule, collide-and-slide), not a simulated ball.
- **Step up**: she walks onto knee-high things without a hop.
- **Everyone solid**: children, grown-ups and pets are solid, pets included.
- **The slide is real physics**: she really slides down it. Every other ride
  stays scripted.
- Explain choices to him in game terms ("like Mario"), never engine jargon.

## Findings (record as found)

- **Rapier's `World.step()` is O(colliders) in its JS wrapper, not in the
  physics.** After every step, `World.mapNewSoftBodies()` walks every collider
  and body in JS (`unmapRemovedColliders` calls `raw.contains` on each), at
  ~55 ns per collider: 5,000 statics cost 0.27 ms per step. The pipeline step
  alone (`world.physicsPipeline.step(...)`, the same arguments) costs
  **~15 µs with 10,000 statics and 30 moving capsules**, and queries see the
  moved bodies. We never let the engine create or remove colliders itself (no
  soft bodies, no tearing), so the re-mapping has nothing to find: we step the
  pipeline. See `scripts/physics/stepbench*.mts`. So every solid keeps its own
  collider (identity, a real inside); no merged batches are needed.
- **Queries do not see a moved collider until the next step** (measured;
  `propagateModifiedBodyPositionsToColliders` removes the old place from the
  broad phase but does not add the new one). The frame steps once, after the
  movers move and before anything queries.
- **The drawn park is too big to collide with mesh for mesh**: seed 5 has
  7,333 mesh objects, ~2.0 M triangles plus ~3.7 M in instances
  (`scripts/physics/census.mts`). So the builder marks the drawn part that
  is solid and picks its shape: a box or a hull for props, its own triangles
  for walls, floors, stairs and shells. That is how most games do it.
- The spike (`spike/physics-engine` 063b3eef) found Rapier's autostep at
  0.62 m put her inside things. Jim wants step-up, so it gets built and
  measured properly here, with controls.
- **Rapier's character controller adds the velocity of a kinematic body she
  stands on by itself** (it lagged and drifted: a 6 m deck ride carried her
  8.3 m). So movers are posed with `setTranslation`/`setRotation` (zero
  velocity, measured) and she is carried exactly by the mover's matrix delta
  `now · was⁻¹` in `CharacterBody.afterStep`: the deck ride is then 6.000 m.
- **Gravity integrated exactly** (rise = mean speed × dt): hop apex 1.281 m at
  any frame rate, the game's `JUMP_SPEED²/2g` (semi-implicit Euler gave 1.227).
- **Solids are built at the next `flush()`**, not when registered, so a
  builder may register before its group is placed. Seed 5: the ground and the
  boundary wall (732 colliders) build in 43 ms.
- **The march instrument works** (`scripts/physics/marches.mts`): on the
  boundary wall 83 walks stop, 1 goes through (a pillar whose old footprint
  is wider than its drawing: (65.18, 67.16)), and the control (solids taken
  out) sends all 96 through. Solids standing on the ground have no base of
  their own (`baseAt` is -Infinity): the instrument looks down from the top.
- **She walks on the body** (`?physics=rapier`, `Player.updateOnBody`;
  `scripts/physics/player-walk.mts`, seed 5): 21.63 m in 3 s from rest,
  0.008-0.011 m over the terrain throughout (the skin), apex 1.280 m, and
  the boundary wall holds her 0.94 m from the edge, sliding along it.
- **Auto-hop is not on the body.** Most games do not hop walls for you; a
  tap route across a wall stops at it. Step 4's nav lattice decides routes;
  ask Jim only if it shows up as a problem.
- **A character controller costs ~42 µs a body a frame on the real ground**
  (Node, M-series; `scripts/physics/crowd-cost.mts`): 30 bodies 1.25 ms. On
  a plane it is 8.5 µs, so the cost is sweeping against the terrain's
  triangles. Not the trimesh flags (FIX_INTERNAL_EDGES: same), not step-up
  or snap (same without either), and a height grid is *slower* (63 µs at
  1 m cells, 116 µs at 0.5 m). So **the player gets a controller; the crowd
  and the pets do not**: like most games, they walk their routes (the nav
  lattice) and each has a solid capsule posed where it is, which she bumps
  into and which moves her out of its way when it walks into her
  (`movingSolid`; ~1 µs a body).
- **The park's edge is a solid leash all the way round** (`Garden.ts`
  `parkEdgeLeash`, undrawn, 3 m under the ground to 30 m over it; she flies
  to 12). Today's play bounds made physical — **tell Jim when the preview
  goes out** (an existing behaviour, not a new blocker). The drawn wall
  alone left the gate open (7 of 360 bearings) and, on seed 5, a stair onto
  its top where the railway fence runs beside it (13 more, 291-312°).
  `edge-walks.mts` walks, jumps and flies from 360 bearings, measured over
  the ground (`unplaceFromSphere`: up leans 25° out there): 0 of 1080 out;
  control 1079. She never needs to be outside: the bus brings her in on a
  ride and puts her down inside.
- **A step is held to what she lands on** (`CharacterBody.move`): the
  controller's step plus her rounded bottom riding up took her onto 0.75 m
  blocks, the ferris rail (0.745) and out of the fountain over its rim's
  round inside. Now a move that lifts her is held to the height of what
  holds her up after it, against the floor she walked from, measured where
  her body touches; a lift nothing holds up is not a step. Tallest step
  0.630 m at every speed and frame rate (body-lab).
- **Grounded means something under her.** Rapier calls a contact leaning up
  by 0.001 ground; a wall stood on its own up leans that far towards anyone
  further in (up turns with the planet), so she was grounded against outer
  walls and could jump up their faces. Now only when her footing sweep (her
  body 3 cm slimmer, so a wall's side is out of reach) finds a floor.
- **The live game batches the park before the first frame**; solids are
  built at the end of `World`'s constructor now (`physics.flush()`), before
  `batchParkStatics` takes meshes out of their groups
  (`batched-solids.mts`: 1295 before and after; control: 2 groups emptied,
  11 shrunk).
- **The built game loads Rapier's wasm as its own file** (vite.config.ts
  `rapierWasmAsFilePlugin`): the compat package's 4.33 MB chunk broke the
  precache limit, which is not to be raised. Verified in headless Chromium
  on `vite preview`.
- **Behaviour changes to list for Jim with the preview**: the edge leash;
  the fountain (drawn basin floor 0.16 m, rim crest 1.27 m: she gets out by
  jumping 24/24, in by jumping 6/24, never by walking — the old engine had
  an undrawn wading floor at 0.70 m); reptile beds 0.16 m high, walkable
  (were 3.1 m walls); hotel curved stairs' inner side is a curb with no
  balustrade (she steps off it 8/8; old engine had an undrawn wall); she
  climbs hotel furniture (chairs 0.45 → tables); the hotel rose arch's hoop
  is drawn across the lane (art bug: solid as drawn, blocks the middle);
  arcade south/east walls are undrawn and stay as two invisible cuboids;
  the train is solid (step into an open carriage, jump onto it; it waits
  for anyone on it); the lifts' doors are solid when shut (she calls the
  lift from in front and is drawn in, as before — she can no longer walk
  through the drawn shut doors); Noodle's head nudges her aside when she
  stands at its snout as it turns to look (30 of 47 spots within 2 m;
  never on her Say hi spot; never trapped); the owl, the tortoise and the
  keeper are solid; the ball pit is a real bowl she wades down into.
- Room leashes (`Collision.setPlayBounds`) do nothing on the body: walls
  hold her in a room. The camera still reads `playBounds` for its own leash.

## 8 Dec evening: step 6 done, steps 4 and 7 split four ways

- **Step 6 done** (1a17f09a on `feat/physics-891`): the slide is real
  sliding (`slide/SlideBody.ts`): gravity, rub μ 0.05, air 0.015/m, and she
  pushes herself along below 4 m/s (Jim: "self-propelled under a certain
  speed"; no remodel; bank only if she comes off on any park). Measured on
  all 16 parks (`scripts/physics/slide-ride.mts`, `LGP_SEED=n`): never comes
  off; top speeds 6.9-8.8 m/s; 10.8-19.6 s a ride. The chute is solid
  (`'smooth'` trimesh). Lamps/fairy poles stood through the chute on parks
  0 4 10 11 12 13 15: they now ask `slide/chuteClear.ts`; procgen invariant
  `nothingStandsInTheSlide`; `pnpm run build:parks` re-solving (bg, in the
  `physics-891` worktree) — commit `parks/` from there when it ends.
- **The grown-up is gone from the game** (Jim): his code is still in
  `Building.ts` but he stands on no floor (611, 0.4, 610). Not ours to fix
  unless Jim says.
- **Physics questions for everyone** (`feat/physics-891-step4`, 73c6c82e):
  `Physics.standsClear / floorBelow / standingSpot / groundBelow`, any body
  size, people optional (collision groups `PEOPLE_GROUPS`).
- **Four agents, one area each, phase 1 = every old-engine call gone from
  their files** (registrations, queries, the `WalkSurfaces` sampler); the
  builders may still reach `collision.physics` until phase 2:
  - `feat/physics-891-player`: Player, movement, standing, put-down, tap
    walk, the flag, Game, playerSim and every check that drives her.
  - `feat/physics-891-crowd`: NPCs, pets, parade, the route lattice
    (NavGrid), the park map; ≤10% of a frame for characters (Jim).
  - `feat/physics-891-rooms`: castle, hotel, library, arcade, reptile house,
    spaces, art models, the sampler's own files.
  - `feat/physics-891-park`: the park's builders, train, coaster, rail race,
    entrance, slide, minigames, procgen (no park re-solves: report).
- **Phase 2 (coordinator)**: merge, `CollisionWorld` → `Physics` in every
  signature, delete `Collision.ts`, `surfaces.ts`, `playerSim.mts`, the
  flag; ARCHITECTURE.md + CLAUDE.md; parse the check chain; gates; preview.

## 8 Dec night: the slide body (step4 branch, a3e68019)

- **Her body on the slide is jointed** (Jim: "not totally rigid … joints").
  `slide/SlideBody.ts`: legs / middle / head pieces made from her drawn
  meshes (round convex hulls, SKIN_OUT 3 cm), ball joints at hips and neck
  springing to straight (300/30; the spring is set via the joint set's
  `jointConfigureMotorPosition` because Rapier 0.21 types a ball joint as
  generic, without motor methods — proved by a control), weighed 7/10/4 kg.
  Drawn legs and head posed from their pieces, **pivots included**. She is
  laid in the chute on the ride's first frame (`Building.layInChute`) with
  her whole length on it (head hung off the top before), and steers her feet
  down the slide (damped against the slide's own turn). `t` = her toes.
- **Measured**: rides 13 of 15 parks clean, 10.9–19.7 s, top 6.3–9.0 m/s,
  all into the pit. Parks 10, 11, 15 **stick** ~70% down against a
  **fairy-light pole in the chute** — the known intrusion; fixed by
  re-solving those parks (placement + `nothingStandsInTheSlide` already in).
  She turns up to ~26° in the trough and rides up to 0.79 m across on bends.
- **Cameras** (`slide/cameras.ts`): trackside eyes must see the trough's
  middle *and* both sides she can reach (RIDES_ACROSS), are scored over her
  turned ±30°, and a view from behind her head counts as hiding her body
  (her chibi head covers it: 9.2% head / 0.3% body measured). Both sides of
  the chute are tried.
- **Checks' frame order fixed**: `slideRider.mts`/`petSlide.mts` now update
  her, then the castle, then step physics — as `Game.tick` does.
- `scripts/physics/slide-ride.mts` (`LGP_SEED=n`, `--control=no-chute`,
  tuning flags) is the slide probe; `slide-lab.mts` is gone.
- **Still to do for the slide**: confirm check:slide-rider + check:pet-slide
  on the parks without a pole in the chute (run in flight from the
  `physics-891-slidecheck` pinned worktree); re-solve parks (build:parks)
  **after** the area agents' procgen changes are merged, since their
  builders port can move placements.

**Agents** (all resumed after the rate limit, each told to cap at 2 heavy
runs — the machine hit load 138): player a6ccb10e3bd201e6f (+ fork
a47f0ea41c569a368, exits/nav/tap-dash checks), crowd a9623985ee5de1df0,
rooms a8533c32dca605636 (+ fork a8dc24468bb5c1b3a, hotel), park
a1cb465ba396c421e. Branches `feat/physics-891-{player,crowd,rooms,park}`.

## 8 Dec late: everything integrated; fleet cut for tokens

Jim, 8 Dec: fewer agents, **no forks**, **Sonnet for mechanical work, Opus only
for complex work that might go wrong** (memory `token-efficient-agents`).

- **All area branches are merged into `feat/physics-891`** (player, crowd,
  rooms + hotel/library/castle forks, park, exits, hops, solids, step4).
  Conflicts resolved: Physics.ts (both sides' new questions kept),
  collider-fit baseline (3-way per entry), wildKeebKerb test (crowd's
  3 cm-over-floor helper), check-reptile-house (rooms side + exits' body-clear
  floor clauses), standingCars (park's version; WEDGE_DEPTH now local),
  check-npc-hop (crowd's header), check-library (hunk by hunk), rooms-doorways
  (physics floor only; old sampler fallback removed).
- **5c32515a: a jump is not a step.** Autostep is off once she jumps
  (`hasSupport` false), so her running jump lands on 1.7 m tops, not 2.0
  (`scripts/physics/jump-reach.mts`, control first). Still open:
  `scripts/physics/step-walk.mts` — walking she gets onto 0.65/0.67/0.72/0.75 m
  but not 0.70/0.80 (step 0.62); traced in its header. → body agent.
- **Slide boarding**: her body is boarded and her companion seated in the
  boarding callback (behind the iris), not on the next frame — that frame
  jumped the pet 4.33 m (`check:pet-slide` seed 5). Verifying.
- Slide camera misses left (park 1: body 0.39% vs 0.40% at a trackside beat's
  first frame; park 5: 5 occluded frames at a beat start; park 13: stuck at a
  fairy pole in the chute). **Deferred until the parks are re-solved** (the nav
  agent does it): then run slide-ride + slide-rider + pet-slide on all 16.
- **Open question for Jim**: castle roof garden's 0.55 m ledge beside 1.60 m
  battlements — her jump clears them and she falls off the castle. Options put
  to him: raise them, move the ledge, or an invisible wall above. Do not change
  until he answers.

**Agents now** (branches off `feat/physics-891`; each keeps its own handoff):
- Opus `feat/physics-891-nav` — NavGrid/route map + procgen onto physics,
  revision counter in Physics, re-solve parks.
- Opus `feat/physics-891-body` — walking step, can't-walk-away-from-a-contact,
  pets' form-up spacing from body widths, the 2.0 m pen escape (probe 33).
- Sonnet `feat/physics-891-probes` — old probes deleted, test/collision rewritten
  or deleted (incl. hops' files).
- Sonnet `feat/physics-891-checks` — suite checks (benches, camera-framing,
  castle-floors, collider-fit, exhibit-camera, map-indoors, park, rail-race,
  walking, walk-reach, trace-ride-camera, lib/drawnTops).
- Sonnet `feat/physics-891-procgen` — park2 handoff: invariants, parkFacts,
  parkFindings, fountainHop (not NavGrid).
- Sonnet `feat/physics-891-roomchecks` — hotel, library, castle checks.
- Sonnet `feat/physics-891-herchecks` — removed-name grep in scripts,
  check:exits/nav-frame/tap-dash/solids.

**Phase-2 sweep list (after the five agents report; one Sonnet agent, no
one else editing):** `CollisionWorld` → `Physics` in every signature
(`new Player(collision…)`, `Building(collision…)`, check-rail-race's three
`new Player(new CollisionWorld(), …)` riders, check-exhibit-camera's and
measure-walk-reach's host worlds); `measure-collider-fit.mts` +
`lib/colliderFit.mts` still read old-engine registrations; then delete
Collision.ts, surfaces.ts, stepReach, floors, standing.ts, gravity.ts if
unused; `check:flat-primitives` exits 1 on 37 hits across agents' files.
- measure-walk-reach's honest-climb clause is red (her body rides an edge up
  over several frames, 0.075 m a frame): **kept strict on purpose** — it is
  the body agent's step bug and must go green when that lands, not be
  reworded.
- Merged so far: probes (98490b78), checks (aab62ea2); leash fix b9a31055.

**After nav + body land — one Sonnet round on what is still red** (merged:
procgen 4637e3f1, roomchecks 46286fd1):
- check:library 56 red lines, roomchecks' own unfinished restatements:
  armchair edges 0.107–0.114 vs 0.071; story-chair footprint box vs mesh;
  west-wall flier 3 cm; facade cella 0.347 / portico 0.295 / plinth 0.074;
  dragon and cat marches; stick walk 0.031 vs 0.03; climbs + landing clauses
  have no red run yet. Real: cell (15.00, −10.25) unreachable; aisle 'north'
  blocked at (1.5, −7.4) by cushion-1 (body bug 2?).
- check:hotel 10 (9 NavGrid/pets, 1 probe 33); probes 31/33 read the old
  sampler + playerNavGrid — blind until NavGrid is ported.
- check:doorframes: 6 of 156 castle jumps — frameless apex 1.40–1.45 m vs
  1.28 (edge ride).
- check:flat-primitives: 29 hits in files nobody owns now.
- From herchecks (db96f95a): check:exits 34 "inside something" walks —
  arrivals inside solids: planter at the castle mall arrival (599.13, -6.79,
  611.15); hotel lift door at the hotel.ocean arrival (78 frames) and the
  castle lift door (35); partition, bedside table, column, breakfast table and
  chairs; tree letGo. (keepOutsFor owns where she must stand.) Station canopy
  underside 2.73 m over the bench at (41.8, -44.5) vs a 2.97 m child on it.
  check-rail-race, measure-market-floor, probe-disembark broken on main too.
- 9 Dec: nav merged (e4aef205) — NavGrid on physics, check:park / nav-routes
  / nav-spaces / nav-warm green on seeds 5, 0, 12; trains left out of the map
  (static rail fence closes the corridor). Nav agent now on: way-out 1.7–1.9 cm
  put-down, bridge point standable (use floorUnderfoot), castle-towers control
  march on seeds 2/3/9/11/15, then build:parks re-solve. Body agent has
  pushed df6a2b89 (in-air landing: jump reach 1.3 m), still on pets/walls.
- 9 Dec later: nav merged again (a85d565e) — way-out put-down, bridge-point
  overlap (Physics.fitsAt measures contact distance), castle-towers controls all
  fixed. validate:parks still rejects all 16 on: bridge deck edge (bridgeDeform
  moves points in world y, she leans with the planet → nav agent makes bridges
  follow the planet's up, per Jim's 12 Sep "up = away from the sphere's centre"
  ruling); slide cameras (placer and parkFacts use two framing measures) + lamp
  posts in chute, ball-pit paving, seed 2 rival, seed 9 ball-pit entrance,
  unnamed "check" → Sonnet agent on feat/physics-891-rejects. Re-solve only
  after both report.
- 9 Dec eve: body merged (d87cfdbf): step-walk 0/342 wrong at 30/60/120 fps;
  jump reach 1.3 m; push-out swept (no shove through walls); Parade
  `solidRadius` owns member width; settleOnBody rewrites the frame path end.
  Left (geometry, not body): 5 reptile enclosures still reachable (635 places,
  via rim + hall wall, rock + palm trunk) — the 17 Oct ruling says enclosures
  stop her by height → asked Jim how; hotel garden toilet roofs 42; shop
  counter is a floating slab (collider with nothing under it); library slab
  lip pocket (-1.3, 13.9); 1.27 m frame on Player.letGo off the tortoise;
  sofa armrest 0.64 m (2 cm over her step).
- Sweep (delete the old engine) → Sonnet on feat/physics-891-sweep. Keep
  floors.ts (castle layout, not collision).
- 9 Dec night: OLD ENGINE DELETED (sweep acb0d284 + bridge boundary db80b495;
  −6.2k lines, tsc 0). Merged nav ea2f8281 (bridges follow the planet's up)
  and rejects 123b1e17. Jim's rulings: castle roof → invisible wall above the
  battlements; hotel balustrade + 5 reptile enclosures → let her climb (stderr
  only). Fleet: Opus nav agent = slide camera rule vs pixel gate, clearAt
  knife-edge, then re-solve parks; Sonnet roofwall (castle guard +
  flat-primitives); Sonnet reds (arrivals in solids, floating counter, canopy,
  library/hotel/exits reds). Then: one full check + test:procgen + build,
  slide checks on all 16, preview to Jim.
- Roof guard merged (376c087d, 9.44 m: the roof trampoline lifts her 8.5 m).
  Slide gap walk-off (x 17.6–18.1, falls forever) is a regression of main's
  play-bounds edge → guard extended across the gap (roofwall3), under Jim's
  castle ruling. Benches clause fixed (215e0a1b). Open finding, not red:
  check:solids hotel census counts move with UNRELATED colliders (five at
  x 90000 change lobby 4978/34 → 5025/81); deterministic run to run;
  first divergence at run-and-jump landings ~2 cm apart. Suspected
  broad-phase order tie-break in Rapier — a check verdict that can flip on an
  unrelated commit; look at it if it ever does.
- 10 Dec: slide-gap guard merged (aa588976). Reds merged (139882c1): VISIBLE
  changes to tell Jim with the preview — station canopy 0.41 m taller (a child
  on the bench back hit it), ocean bathroom partition moved (0.175 m smaller;
  a real wedge trap behind it). Round 2: Opus body agent (feat/physics-891-body2:
  pushOut skin, parade corners/trains, honest climbs, doorframes porch, solids
  core 2/7/armrest/lift one-ways); Sonnet reds agent (feat/physics-891-reds2:
  pet-bed run-up, garden bathroom wall-top escape, reptile SW pocket, suite
  cells, library/reptile-house remainder, map-indoors). Stash c3ad2d75 is
  someone's old entry — the reds agent's pop conflicted, so it is intact.
- 10 Dec pm: body2 merged (5bfe61bd): pushOut slides off solids not people;
  Rapier queries miss a body moved since the last step → Physics.flush takes a
  1 µs step after a put-down; walk-reach/doorframes/clause 7 restated green.
  VISIBLE (tell Jim): a pet in front of her while she is held hops into her
  backpack; pets no longer appear inside her after a teleport. REGRESSION on
  merge: test/collision radialFallBesideLean 120 fps downhill set-down 8.9 mm
  vs 5 mm → sent back to the body agent with flaky "pets didn't follow",
  train step-off, clause 2 wedges, home one-ways.
- Nav agent: camera rule now tracks pixels (floor = gate's 0.40%, 3040ce83,
  sight fix ffe8ee16); re-solve run D (14 seeds, 2 lanes) since ~12:20.
- 10 Dec eve: merged nav (camera score = pixel share held to the gate's
  0.40%; search until clear; BEATS 6 → 8 — VISIBLE, Jim to judge the pace;
  parks 0/1 committed) and body2 (companions step aside for any walker —
  VISIBLE; restOnSkin). Integration head 0868bc6c, collision 48+1, tsc 0.
  Jim 10 Dec: pet beds → pets hop over the other beds (body agent).
  Build F (nav worktree, PID 5251): 1 of 11 accepted in 69 min; check:coplanar
  rejects 9 of 18 → nav agent checking whether the switch broke the measure
  before brute-forcing. Sonnet reds3: clause 2, home one-ways, sofa, nudge.
- 10 Dec: network outage (ENOTFOUND) killed all three agents and build G had
  already stopped (Dec 9 17:43); all resumed. Jim: build:parks saves each park
  as it is accepted, but restarts each seed from attempt 0 — "for now let's
  just focus on getting a build working, but if it keeps breaking due to
  outages we should" make it skip attempts already rejected under the same
  source hash. Do that if the solve dies again.
- 10 Dec: Jim's rulings — every room gets an unrendered ceiling (merged
  6a2d5b44: 11 rooms, src/world/ceilings.ts; corridor one-way 88 → 0); pets
  hop over beds; the solver becomes check-at-placement + nudge-first
  ("small adjustments can fix it as it goes"), path-preference bar 85% → 75%,
  and a failing park gets paving along the most-walked unpaved routes. Nav
  agent on that (rung 0 in, 198b36bd; 75% in, ced69f52). Sonnet clause2 agent:
  reptile ceiling through the out-of-reach rib crowns, revert the garden
  planter (ceiling covers it), clause 2 residue (120).
- 10 Dec pm: merged petslide (e33530a73: lens hangs off eased ride distance,
  big pet's drawn centre kept in picture, backpack-waiting companions pop out
  on boarding) and pets (36d836123: pets hop over beds; exits/hotel/library
  green ×3 identical; tortoise drop inside the wall). VISIBLE for Jim's
  preview note: pets hop beds; companions wait in her backpack after a
  teleport/Next day until her line walks out. Nav agent: re-solve of the 10
  now unblocked. Clause2 agent also has clause 9's railway-fence misreading.
  Body agent finishing rideSeat waiting + ParadeMember.ts:737 flat-primitives.
- 10 Dec ~16:55: JIM STOPPED ALL WORK. State at stop:
  - Integration a3916e4a0 has all 16 parks (eab630a0a) + 8M slide cap (0 cap
    hits on shipped restarts). validate:parks --fresh was 5/16 accepted at
    fc92aaf25 when stopped (not finished). test:procgen there: 5 timeouts on
    "no bridge parapet can be seen through" (seeds 0,1,3,14,15; 476-655 s vs
    240 s, load avg ~70) — unresolved: re-run unloaded, and at 14407aae8.
  - Tall walls (Jim: walls drawn as now, invisible above, very high, NO
    ceilings, wall continues above doors): feat/physics-891-tallwalls,
    e7da1e5a9 + b21cb2d31 (tallWalls.ts replaces ceilings, addWallBox shared
    with castle roof guard) + d6ac50299 WIP check edits, unverified. NOT merged.
  - Still open after that: RiPika hull 2.4 mm over 0.15 m tolerance;
    check:solids park-part reds (roofs 2111, one-way 3, fairy pole x3, garden
    wall coping/wooden wall clause 9) to compare against main.
  - feat/physics-891-clause2b 223d310ac = superseded ceilings WIP; drop.
- Decided 9 Dec: the climb limit applies in the air too (no edge ride past
  her ballistic rise) — the 1.7 m reach put her in every reptile enclosure and
  5 one-way pockets. → body agent, with pets shoving her through a wall
  (exits pocket control) and settleOnBody moving her after the frame path.
- Finding for Jim, with the castle question: from a 0.4 m planter on the
  hotel landing's edge she steps onto the 0.9 m balustrade and off the
  landing (reported on stderr, not failed, per the climb ruling).

**Then (mine)**: merge each as it reports; delete Collision.ts, surfaces.ts,
stepReach, floors, standing.ts remnant, gravity.ts if unused; docs
(ARCHITECTURE.md, CLAUDE.md collider rules, slide docs) — a Sonnet job once
the code settles; check-chain step sets parsed vs main; full check +
test:procgen + build once; preview link to Jim; behaviour changes on #891.

## Target design

```
src/physics/
  rapier.ts         loads Rapier once (browser and Node)
  Physics.ts        the park's physics world: colliders, kinematic bodies,
                    the frame's step, queries
  solids.ts         colliders from drawn objects (box / hull / mesh), static
                    or following a moving object's own matrix
  CharacterBody.ts  the character controller: capsule along up, gravity,
                    jump, step up, snap to ground, ride on moving things,
                    pushed out of the way of moving things
```

- One Rapier `World` for the whole park. Every space is far from the others,
  so they never meet.
- **Statics**: one collider per drawn solid, built where the object is built,
  from its drawn geometry and its world matrix (the planet tilt included).
- **Movers** (train, owl, lifts, ride decks): kinematic bodies whose pose is
  copied from the drawn object's own matrix every frame. The transform that
  places a mesh is the one owner of where its collider is (#832).
- **Characters**: a kinematic capsule each. Hers moves by the character
  controller. NPCs and pets walk their routes (navigation, as most games do
  crowds) and are solid to her and to each other.
- **Invisible blockers** (the park's edge, anything else) are explicit, named
  and few.

## Steps (order of work)

1. [ ] `src/physics/`: loader, world, solids-from-drawn, `CharacterBody`, and
       the instrument suite with controls (marches, squeeze, crack, step-up,
       ride-along, push-out, interiors, determinism).
2. [ ] Colliders where things are built, in every builder (the old
       registrations stay until step 7). Prove drawn is solid by marches.
3. [ ] The player on `CharacterBody` behind `?physics=rapier`. **First
       preview to Jim.**
4. [ ] NPCs, pets, the parade, put-down, the route lattice and placement on
       physics queries.
5. [ ] Train, owl, lifts and ride decks as kinematic bodies; the train's
       look-ahead for anyone on the line.
6. [ ] The slide as real physics.
7. [ ] Checks drive the real mover; `playerSim.mts` deleted; the old engine
       and the flag deleted; ARCHITECTURE.md and CLAUDE.md rewritten as if
       it was always so.

## State

- Step 1: done (marches + control; player-walk). More instruments come with
  the checks in step 7.
- Step 2: **done — all five areas merged** (castle, stalls, park, hotel,
  rooms; worktrees removed). Their probes, all passing on the merged
  branch: `castle`, `stalls`, `open-park-ways`, `open-park-drawn`, `hotel`,
  `rooms-doorways`, `fountain`, `edge-walks`, `player-walk`; each has a
  control. Each area's own handoff is `HANDOFF-physics-891-<area>.md`.
  Left from it: the ball-pit terrain scoop (below), the slide legs'
  march numbers are the park's `open-park-drawn` (0 through).
- Step 4 (part): every child of the crowd and every companion has a posed
  capsule (f82f2d91); she stops 1.21 m from a child's middle. Left: their
  own movement, the put-down (`dismount.ts`) and the nav lattice on physics
  queries.
- Step 7's size, measured (parse of the 118-step chain): checks that drive
  her (`new Player`/`RealPlayer`) and the old engine: hop-clearance,
  radial-hop, walk-metric, npc-hop, deck-fallthrough, exits, solids,
  solids-park, hotel, reptile-house, library, labels, exhibit-camera,
  tap-dash, rail-race, undrawn-still, wall-tunnelling. The old engine
  alone: crowd, speech-bubbles(:wide), ride-camera, park, benches,
  hall-solid, nav-routes, doorframes, nav-spaces, collider-fit. A Player
  driven by `update` runs on the body once the old path is gone, as long as
  the check steps the physics after it; the direct `CollisionWorld` asks
  (`forEachSolid`, `resolve`, `deepestSolidOverlap`) need physics asks.
- **Castle merged** (c758a94d; its own `HANDOFF-physics-891-castle.md` and
  probe `scripts/physics/castle.mts`). Builders *mark* drawn objects solid
  (`building/solidMarks.ts`: `markSolid`, `markSolidInstances`) and
  `Building`/`castleInterior` register the marks; door frames are made solid
  once, in `art/models/doorFrames.ts`, for every building. After merge,
  marches on the castle: stopped 267, onto 276, through 49 — 16 slide legs
  (park's), 9 door frames (the doorway itself), 17 towers/curtain walls (the
  old footprints stand straight; the drawn castle leans), 4 roof-deck tiles,
  2 throne back (old box 0.41 m forward of the drawn back). Decisions:
  - **The lobby back wall behind the facade door stays gone.** It was an
    undrawn wall the old engine needed because it made the facade one solid
    block; the drawn facade is a walled courtyard with a floor, enterable
    and leavable, and the door's trigger takes her in regardless.
  - **Ball pit: the grass is drawn straight through the bowl**, hidden under
    the balls, so the ground's solid holds her at grass level over the pit
    floor. Fix after the park agent merges (Garden is the park's area):
    scoop the drawn terrain at the pit so drawing and solid agree, and look
    at it.
- **Step 5 (movers), on `feat/physics-891-movers`, not yet merged into
  `feat/physics-891`**: the train (`ParkTrain`, one `movingSolid` per car),
  the owl (`movingCapsule` on her drawn root; her flight already waits for
  anyone in the way, `wouldTouch`, and her capsule fits inside her old
  flying shape), the secret shelf's leaf, the tortoise ride, Noodle's head
  (`movingSolid`, via `LibraryProps.moving`/`ReptileProps.moving`), the
  keeper (static hull), and every lift's two sliding leaves (hotel:
  `fitLiftAlcove`; castle: `markMoving` in `solidMarks.ts`). Probes:
  `train.mts`, `movers.mts` (sections 1–5; controls `--control=sensor`,
  `=unposed`, `=shape`), and `rooms-doorways.mts` walks the library with the
  shelf shut (den + dragon must be sealed) and open. Findings:
  - **A disabled collider is still in queries until the next step**, so a
    body's own put-down excludes its collider by `filterExcludeCollider`
    rather than switching it off (`CharacterBody.dropOnto`, `clearAt`); and
    `dropOnto` lands her a skin clear (`castShape` target distance).
  - **The flood in rooms-doorways stops at each building's way out**: past
    the library's, round the outside of its space, it walked into the den
    from behind.
  - **Her body pushes out of whatever moves into her** (`afterStep` →
    `pushOut`), so a mover sweeping into her shoves her; the probes show
    nobody trapped by it. Everyone else's capsule is kinematic: movers pass
    through them with no effect, so only her body needs this.
  - The engine's cab eave is 1.71 m up; she is 2.12 m — it stops her head
    walking along the platform edge beside it (correct; `open-park-ways`
    leaves the train to `train.mts`).
  - The lifts' doorway walks in `hotel.mts`/`castle.mts` open the doors (as
    the lift does) and add a shut-doors control; the castle flood asserts
    the car is sealed.
  Not made solid, on purpose: the claw machine's moving parts (behind
  glass), the reptile tongue (a flick), the castle lift car's walls (only
  its floor was marked; `castle.mts` is clear).
- **Step 6 (the slide), measured, not started** — `scripts/physics/slide-lab.mts`
  on seed 5 (77.4 m, 7.6 → −2.1 m; scripted ride 11.9 s at 6.5 m/s):
  - **The first 24% (18.6 m) is dead level** (pitch against the planet's
    up 0.0°), then down to −16.8° at 58%, then flattening to −0.4° at the
    mouth. Real sliding stops on the level top unless she arrives with
    speed or pushes herself: **asking Jim** (a push from the grown-up behind
    her / she scoots with the stick / reshape every park's slide to fall
    from the top).
  - **Triangle seams brake a sliding body**: without
    `TriMeshFlags.FIX_INTERNAL_EDGES` a frictionless body pushed at 5.5 m/s
    stalls at 21.5%; with it, it gets down. Even with it, frictionless, it
    loses 5.5 → 2.8 m/s over the level top's bends (the chute is drawn at
    2.2 segments a metre; each facet in a bend costs a little).
  - **Rapier averages friction by default** (the chute's 0.5 with the
    body's): the body needs `CoefficientCombineRule.Min` for its own μ.
  - Frictionless from a 5.5 push: 11.1 m/s top speed (80%) — faster than
    the 12 m/s "much too fast" leaves room for; μ/drag must hold it near
    6.5–8, which makes the level top worse.
  - The chute is not solid today (only its legs): it needs to be, as drawn.
- Step 3: the player is on the body behind `?physics=rapier` (77217e68).
  Needs the solids from step 2 before it is worth a preview. Then open the
  draft PR and send Jim `/spawn?pos=…&physics=rapier`.

## Brief: making every solid from its drawing (step 2)

Five agents do this in parallel, one area each, each in its own worktree and
branch (`feat/physics-891-<area>`, from `feat/physics-891`). The coordinator
merges them. **Touch only your own area's files**: no edits to
`src/physics/*`, `Collision.ts`, `Player.ts` or another area's files. If you
need something from `src/physics/`, write it down for the coordinator and
work round it.

**The API** (`src/physics/Physics.ts`, reached as `collision.physics` from
any builder that holds the `CollisionWorld`):

- `collision.physics.solid(drawn, shape, what)`: `drawn` is the mesh or group
  as drawn, `shape` is `'box' | 'hull' | 'mesh'` (see `src/physics/solids.ts`),
  and `what` is the same label as the old `collision.kinded('…')`. The
  collider is built from the drawn geometry at its world matrix on the next
  flush, so registering before the group is finally placed is fine.
- `collision.physics.solidInstances(instancedMesh, shape, what, indices?)`
  gives one solid per instance. The returned `Solid` can be taken away with
  `physics.removeSolid(solid)`, for example when a tree is felled.
- `collision.ownedBy('owner', …)` labels the physics solids too.

**What is solid**: everything the old engine made solid in your area, and
every floor, deck, stair, ramp and platform she stands on in your area. The
old engine's walk surfaces are `WalkSurfaces` platforms and ramps, the castle
floor plates, and the terrain. **Make it solid from the drawn mesh that
shows it, not from the old footprint's numbers.** Leaves, flowers, water
surfaces, lights, signs' text, decals and anything she walks through today
stay not solid.

**Which shape**:
- `'box'` for box-like props: benches, tables, crates, counters, straight
  wall panels.
- `'hull'` for round or tapered props: trunks, posts, pots, statues, rocks,
  pillars. A hull fills hollows, so never use it for anything she should
  walk into, under or through.
- `'mesh'` for floors, stairs, ramps, arches, door frames, shells, rooms,
  anything with an opening, and anything concave she can step into.

Prefer one solid per drawn object (a bench is one `'box'` or one `'mesh'`),
not one per tiny sub-mesh. Leave trimmings (knobs, rivets, trim) out of a
`'box'`/`'hull'` if they would bloat it. You may pass a sub-group, or an
array of the meshes that matter.

**Keep the old registration exactly as it is.** The old engine still runs
everything until step 7. Add the new line next to it.

**Moving things** (`addMovingBox`, `addMovingDrawn`, `moveBox`, `moveDrawn`:
the train's carriages, the owl, the tortoise, anything animated) are left
alone. Step 5 does those. List them in your report.

**Proving it** (seed 5, the headless park):
- `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/physics/marches.mts --kind=<text> [--owner=<text>] [--per-kind=N] [--list]`
  walks her at each solid. Each of your kinds should end **stopped** or
  **onto**, never **through**, and **no floor** should be 0 for your spaces.
  `--control` must send every walk with a floor through; run it once to see
  the instrument can fail.
- `scripts/physics/park-solids.mts` lists every built solid by owner and
  kind, plus any drawing that had no volume (`unbuildable`). Yours must not
  appear there.
- **Doorways**: every doorway and opening in your area must still let her
  through. Write a small probe if you need one. Put it in
  `scripts/physics/` and name it after your area.
- `pnpm exec tsc --noEmit -p tsconfig.json` must stay at exit 0.
- If a walk goes through because the drawn object is genuinely somewhere
  other than the old footprint, say so with the numbers. Don't bend the
  solid to match the footprint.

**Commit after every builder you convert, and push.** At the end, report:
the files converted, the march numbers before and after for your kinds, any
`through` left and why, any moving things skipped, and anything drawn in
your area that looks solid but was never solid (report only, don't fix).
