# HANDOFF: low-fps-move (on PR #896, branch fix/main-green-rapier)

Scope (Jim, 11 Dec, via coordinator): **no low-fps work** — "I don't care about 12fps nonsense".
Sub-stepping was built (66133ecdd) and reverted (8ee56f02b). The 12/15/20 fps cases are deleted from
check:radial-hop and check:deck-fallthrough (b70f998f6). Then: tap-dash.

## radial-hop: GREEN (exit 0) at 60/30 fps. Worst drift 4.0 mm (30 fps), tol 10 mm.

## deck-fallthrough: still RED at 30/60 fps — reported, not fixed (per scope). Two causes, neither low-fps:
1. **Steep decks (1.3/1.67/2.4), every frame rate, 16 of 32 runs (all the "up" runs).** Not a fall-through:
   up a deck steeper than her climb she slides back down and off its FOOT (the deck floats 6 m up), falls,
   and her stick walks her back UNDER the deck while falling. The check counts "under the deck within its
   span" as lost. Traced: scripts/zz-diag-deck.mts 1.3 60 0 0 1 (untracked). Proposed instrument fix
   (I was refused making it as "editing a check"): end a run when she leaves by an END (up run: m.a < a0;
   down run: m.a > a1) — going round the end is not going through. Also arrival should be the end line
   crossed on top (m.a past a1-0.5m with height ok OR past a1), else a sprint whose frame > 0.5 m skips
   the window (was the 12/15 fps "did not get to the top (100%)"; 20 fps sprint 0.555 m/frame would too).
2. **Rim 2.4 deck, sprinting DOWN at 60 fps, 4 runs leave by its side** (and so "not to the bottom").
   Real Player bug: Player.move turns the body's walk back into a plan walk by dropping its height and
   rescaling; the body laid it on the ground along her up, shortening the part along the lean, so every
   frame the part across the lean grows by 1/cos^2(lean) (2x at 45 deg). In the air off a steep deck at the
   rim she drifts 3 m sideways. Fix (tested: drift gone, she arrives; radial-hop + collision tests still
   pass) — undo the lay: plan = walked - up * (walked.y / up.y), rescaled to |walked|. Patch:

```diff
diff --git a/src/entities/Player.ts b/src/entities/Player.ts
index ebfd6a247..a9cd33c1b 100644
--- a/src/entities/Player.ts
+++ b/src/entities/Player.ts
@@ -1542,14 +1542,30 @@ export class Player implements GameSystem {
     // carried her and in the direction it went. A wall takes speed away and
     // never adds it. Mostly taken away is {@link blocked}: a dash
     // (`TapNavigator`) walks until it is past whatever she met.
+    //
+    // **Back to a plan walk by undoing how the body laid it**, not by dropping
+    // its height. The body lays her plan walk onto the ground along her up
+    // (`CharacterBody.move`), which shortens the part of it along the way up
+    // leans; dropping the height of what it moved did not lengthen that part
+    // back, so every frame the part *across* the lean grew against it — by
+    // 1/cos² of her lean a frame, double at 45°. Out at the rim, pushed
+    // straight down a steep deck, she flew off it and drifted 3 m sideways
+    // in the air, off its side (check:deck-fallthrough, 60 fps). The plan walk
+    // that lays onto what she moved is that move less as much of up as cancels
+    // its height: exactly the walk the body was given, when nothing turned it.
     this.blockedValue = false;
     if (dt > 0) {
-      const moved = body.velocity.length();
-      const across = Math.hypot(body.velocity.x, body.velocity.z);
+      const walked = body.velocity;
+      const moved = walked.length();
       this.blockedValue = speedBefore > 1 && moved < speedBefore * 0.5;
       if (moved <= speedBefore + 1e-6) {
+        const up = body.up;
+        const unlay = Math.abs(up.y) > 0.1 ? walked.y / up.y : 0;
+        const planX = walked.x - up.x * unlay;
+        const planZ = walked.z - up.z * unlay;
+        const across = Math.hypot(planX, planZ);
         const scale = across > 1e-9 ? moved / across : 0;
-        this.velocity.set(body.velocity.x * scale, 0, body.velocity.z * scale);
+        this.velocity.set(planX * scale, 0, planZ * scale);
       }
     }
 
```

## tap-dash (shard 19): still RED (15 failures locally before and after; numbers moved)
Tracer: scripts/zz-diag-dash.mts (untracked copy of the check; ZZ_TRACE=1 ZZ_WHICH=<journey idx>
ZZ_MODE=dash|walk LGP_TAP_DASH_CHILD=1 LGP_SEED=<seed>) prints every frame: her speed/boost/recovery,
leg waypoint, each pet's target and what is round it, and BLOCKED with the solids round her.

Causes found:
1. **FIXED (ParadeMember.stepAside): a companion she brushed stood aside for the whole ASIDE_SECONDS
   (1.2 s) while she dashed on at 70 m/s.** Now it follows again once its place in her line is more than
   ASIDE_PASSED (2 m) from its aside spot. Seed 9 longest: pets at arrival 21.6 m -> 3.7 m.
   check:library exit 0 with it; check:exits — see commit message / below.
2. **NOT FIXED: frozen NPC children on her route.** check:tap-dash never runs NpcSystem (no world.update /
   systems), so since #891 made people solid the crowd are statues standing where they spawned. Seed 9
   longest: 11 blocks, all people; 2.5 s circling child Iris who stands ~on route waypoint
   (-36.51,-44.18) — TapNavigator only retires a waypoint within WAYPOINT_RADIUS 0.7 m, and with a body
   on it she can never get within 1.0 m. Each brush also costs DASH_RECOVER_SECONDS at a walk.
   Options: (a) the check runs the crowd as Game.tick does (they then step aside); (b) game-side local
   avoidance in TapNavigator (look ahead along her way for people, steer past them) and/or retire a
   waypoint someone is standing on once she is held up beside it. Needs Jim/coordinator's call.
3. **FIXED (ParadeMember.update, stuck rule): a companion wedged and walking nowhere.** Seed 9 journey 1:
   Little Kitten (1.46 m tall) cut a corner at dash pace into the wedge between the ground and a railway
   bridge's underside; asked 200 m/s, its sweep moved 0 at every speed (KCC contacts at toi 0 with both),
   52 m behind at arrival. Now a companion asked >= 0.5 m/s that makes < 10% of it for 0.5 s hops into
   her backpack and pops out at its place in her line (waitForItsPlace, the existing mechanism).
   Seed 9 journey 1: 52.2 m -> 3.8 m. Full tap-dash with both fixes: pets furthest seed 9 136 -> 7.4 m,
   seed 13 passes, seed 5 100.6 -> 50.0 m (dt 1/12 runs only), seed 0 88.3 m unchanged (one 1/60 run 35.8 m).
   **check:exits went red with the aside fix (1)** — baseline (no ParadeMember change) exit 0; with it
   1 problem: "off the lattice, the Reptile House: inside something on 1 frame(s), first at
   (614.90, 0.42, -582.86) heading 45°, in reptile hall wall" — EXITS_TRACE=614.9,-582.86 shows her walk
   at 3.5 m/s beside companion Keeb-Kerb ending 1 frame inside the wall, next frame same feet not inside.
4. **NOT FIXED: seed 13 213 m and seed 9 7.7 m "gave up" runs** are not dash-specific: the walk control
   gets stuck at the same railway fence/post when run from a fresh start (seed 13 trace in walk mode:
   stuck at (68.5,-8.6) against "railway fence post" from the first leg). The check's "walk arrives"
   passes only on the prior run's leftover state. Looks like a route (NavGrid) clipping a fence post.

## Round 2 (11 Dec, after the coordinator's five items) — pushed 38030a09a
- tap-dash: 12 fps runs deleted (hitch at the clamp kept); the crowd runs every frame (`world.npcs.update`,
  where World.update runs it). Deterministic: two runs, identical failure lines. 13 failures, exit 1.
- Player.move un-lay fix committed (dab4e207f): deck-fallthrough 6 -> 4 problems (rim side drift gone; the 4
  left are the steep-deck arrival rule, left alone pending Jim). radial-hop, exits, solids, hop-clearance,
  test/collision all exit 0.
- **Railway-fence give-ups, cause:** both journeys START INSIDE a closed railway stretch (between the fence and
  the track: seed 9 (-77.19,-27.51) 0.74 m on the track side of the fence; seed 13 (68.53,-9.36) 1.5 m on it).
  She can stand there (the fence is knee-high and hoppable, the closure is a sensor). The router seals the
  stretch (fence.ts closures), so `NavGrid.startNodeNear` starts the route from the nearest open cell — across
  the fence — and her first leg walks into it. Not placement, and not a post clipped by a chord. The "walk
  arrives" control in the check is luck of run order: run alone, the walk sticks at the same fence.
  Fix needs a call: (a) tap-to-move hops her out over the fence when the route's start is across it, or
  (b) her own lattice opens a closed stretch she is standing in, so she walks along the line to a platform
  gap. Choosing a "walkable" start node alone changes nothing: inside a sealed stretch there is none.
- Live crowd, new slow dashes: she meets a walking child at dash speed (seed 0 longest: hits Kiko at 71 m/s,
  is knocked 0.2 m off her route, and the straight line to the next waypoint then runs into the railway
  bridge; stuck at a walk 1.8 s until the navigator's rescue re-plans).

## Round 3 (11 Dec) — worktree .claude/worktrees/round3-move, pushed to fix/main-green-rapier
1. **deck-fallthrough (b249b1c0f, f60d28918):** up a deck steeper than her climb, the run ends the frame she is
   back past its foot ("slid back" column; Jim: "Yes, accept sliding back"). Exit 0: 0 lost, deepest 0.0000 m,
   every up run on 1.3/1.67/2.4 (and 2.4 at the rim) slid back. The old 12 fps mutation no longer reaches any
   case (green at 30/60 fps). New proof, in the header: her sweep ignores meshes while her move goes down
   (`computeColliderMovement(..., falling ? c => c.shape.type !== TriMesh : undefined)`): exit 1, 34 problems,
   lost on 14 of 16 decks, incl. through the 1.3 deck before she slid back.
2. **Railway fence (237ed8246):** TapNavigator.hopOntoTheMap — held up 0.25 s (HOP_SECONDS) on a route's first
   leg from a spot NavGrid.canStandAt refuses, she presses jump (input.pressVirtual('jump')) once per stall.
   Stall clock paused while airborne (a re-plan at the top of the hop ended her route at her feet). Both
   give-ups gone. check:tap-dash and check:nav-frame input fakes honour pressVirtual (edge next frame).
3. **Re-plan sooner (255a46cc7):** REPLAN_SECONDS 0.4 — once per stall, re-plan from where she is; not a
   rescue (stall clock runs on, dash kept; a scheduler-answered route keeps them too via `replanAsked`).
   Seed 0 273.6 m @60: 7.33 s -> 5.53 s (held at the bridge 0.4 s, not 1.8 s).
4. **stepUp faults:** face 1 (-32.3, 53.0, 120 fps sprint) was already fixed by the Player un-lay (dab4e207f):
   with the old Player.ts she stops at x -33.173, with the current she gets over on every clock.
   Face 2 (52.4, 52.8): NOT a stepUp fault. She is radius 0.62; her rounded bottom on the coping's edge needs
   0.177 m more along (the edge nudge) to stand, and a finial (x 52.77..53.15, z 52.90..53.27, y -12.41..-11.98)
   sits on the coping's end 0.26 m to her side: lifted, her body is clear at 0 and 5 cm on (clause 9's
   'crowded' probe) but inside the finial from 10 cm on (0.011, 0.059 @15, 0.155 @25 cm). No room on the top
   there. A nudge that slides along the finial was tried and still lands nowhere standable; reverted.
   Clause 9's crowded probe (5 cm on) is shorter than the room a 0.62 m body needs on a top.

## Slide top -> castle top floor (11 Dec) — worktree .claude/worktrees/slide-top-castle, 4c3433615
Jim: "climb up the slide, but then on reaching the top, it transitions like walking into the castle, to the
top floor of the castle, with the player positioned near the top of the lift as if just walked off it".
`slideTopBand` (Building.ts): band across the chute's top end, 1.5 m back down it to 1 m past, half-width the
chute's (0.95). Crossed going UP (bandWalkedThrough + direction + within 1.6 m of the chute floor) ->
`changeToInterior(arriveFromTheSlide)` -> `stepThroughDoor(CASTLE_ROOF, LIFT_STAND_X, LIFT_DOOR_Z,
LIFT_OUT_YAW)`. In `doorBands()` (third), so census/exits/tap-spacing see it as a door.
Lift step-out is 41 m from the slide's boarding spot on the roof floor: no re-board loop.
Headless seed 5: from 4/12/30 m down she arrives 0.06-0.38 m from the step-out, both pets behind her.
Browser (vite, headless Chromium): /spawn?pos=-31.18,9.6,-16.96&facing=-131&seed=5 lands on the chute
(-31.16, 9.55, -16.96); W held 8 s -> roof garden (1179.89, 605.00) facing 90, inside.
**12 Dec, Jim on the preview: "you appear near the lift, not near the slide".** 7423065c0: arriveFromTheSlide
now lands her at (SLIDE_PLAN.entryX, entryZ - 2.5) on CASTLE_ROOF facing pi (-Z; the roof mouth runs +Z out over
the parapet, Shell.ts buildSlideMouth). 2.5 = SLIDE_BOARD_RADIUS 1.9 (now one constant with checkRideTriggers)
+ SLIDE_CLIMB_OUT_CLEAR 0.6, so she can't board on arrival. Browser, same /spawn link, W until inside: (1220.00,
612.06) facing 180, inside, not riding; pet beside her; mouth behind her (partly hidden by a turret cone).

## tap-dash: nobody else in the park (11 Dec), 391f91e81
Jim: "this is a test right? for determinism, run this test with nobody else in the park". Crowd colliders
('child: *', 'pet of *') disabled before any run, crowd never stepped; no parade until the pets run, which
re-runs every dash of PET_ROUTE_METRES+ with her two pets and asserts only petsAtArrival.
Result (11 Dec run): every dash clause green on all 4 seeds (no give-ups, slowest 4.27 s). Exit 1 on the pets
clause only: seed 5 183.3 m route (-65.5,-39.0)->(38.5,-59.5) one pet 36.3 m (1/60) / 47.3 m (1/30) behind;
seed 9 248.0 m @1/30 54.0 m. Seed 5 trace: she goes up over the railway bridge (x 23-25, z -14..-46, deck ~1.3);
one pet stays below at the bridge's foot, stuck at (25.0, -2.6, -25.4) by the railway fence there.

## check:solids-park with the slide-top door (12 Dec, on 7423065c0): exit 1, 3 clauses
The slide-top door does NOT clear clause 4: no roof reached 2149 -> 2122. The census reaches the whole castle
by jump only (walk 0): castle roof deck 1320, courtyard floor 1194, the ginormous slide 1060, castle tower 829,
curtain wall 479. She jumps onto the chute (slide legs / low end), walks up it, and drops out of its SIDE over
the castle (the chute's first metres run over the curtain wall, courtyard and past a tower) — the end band
only takes the last 2.5 m. Fairy-light-pole tops: still 3 (clause 2, e.g. /spawn?pos=-19.4,3.56,-6.5&seed=5),
off the chute's side further down. Clearing either needs a blocker along the chute's sides (a design call:
"ask before any blocker").
check:exits 0, check:tap-spacing 0.

## tap-dash pets clause (12 Dec) — ee8538ef3
Why the stuck rule never fired on seed 5's 183.3 m route (bridge at x 23-25, z -14..-47):
- 1/30: kitten stuck at the bridge foot (rule counting, 0.33 s), then crossed onto her trail -> "on the line" ->
  spring aimed straight at its place 25 m on round the bend: asked 700 m/s; CrowdBody.quickStep (unswept,
  end-spot only) took all 23 m in one frame through the bridge side onto the embankment. Fix: quick step only
  when speed*dt <= body radius; longer = swept controller move.
- 1/60: bunny stood aside (step-aside) 1.2 s while she ran 40 m: the gone-by test (ASIDE_PASSED 2 m) compared
  the aside spot with `target`, which off the line is the next route waypoint (a step away). Fix: compare with
  member.linePlace (written by Parade.aimAtLine); bed/bowl keep target.
- Then, beside the bridge, routed at a deck waypoint overhead, it was shunted cm along the fence every few
  frames -> stuck clock reset. Fix: leash, LOST_METRES 8 from linePlace for STUCK_SECONDS -> backpack, out at
  its place; only while followsLine (Parade sets it: aimAt hit the line and offset <= trail length).
Route alone after: 3.82 m (1/60), 3.70 m (1/30).

## Slide sides / clause 4 (12 Dec, evening)

- Roof line of clause 4 is now a stderr note (Jim: "if somewhere is physically reachable, let her reach it"); roof proofs retired (6ea2b55b4).
- Fairy-pole clause 2: root cause was `DRAWN_IGNORE`'s `fairy-` matching the `fairy-lights` group, so poles/knobs were "never drawn". Narrowed to strings/bulbs (714685ffc). Pole+knob also split into two hulls (the merged hull flared 0.11 m past the drawn post).
- The 5 "one-way" castle spots: the castle's outside is a hollow (walls 8.8 m, roof deck on top, side windows with sills 3.9 m up, the front closed by the undrawn `castle lobby back wall`). NOT a trap in play: from the centre spot she walks round the right end of that wall into the door band and is taken into the castle mall (headless, verified). The census misses it because `Flood.restAt` gets `standsClear` = false on every lattice cell of the hollow floor (cause not pinned; up there is 14.4° off plumb), so each landing there is an isolated node. Waiting on the coordinator before building anything.
- Pinned: on the hollow floor `floorBelow` leaves her body 0.0100 m off the `castle courtyard floor` cuboid (measured with contactShape), yet `standsClear`'s yes/no overlap says the 0.9-skin-fatter capsule meets it — the same Rapier millimetre imprecision `fitsAt` documents (#891 bridge ramp). So `Flood.restAt` refuses every lattice cell there. Second reason: walking out of the hollow means walking into the door band, which the census treats as leaving its space.

## 12 Dec late: gets-back retired (#899), tap-dash on CI

- Clause 4's gets-back assertion is retired (165ea970c, #899). Removed with it: the trap, stranded and jump-doors proofs. Every run prints a stderr line naming #899.
- tap-dash, CI run 49028648542 (feat/ballpit-rapier 66ab7f6a): **it is deterministic, and CI matches local.** The same commit run locally gives 4.40 s (seed 9, 235.8 m at 1/30), 4.73 s (seed 13, 213.4 m) and 37.43 m (seed 5 pets) — identical to CI. fix/main-green-rapier alone (165ea970c) fails seeds 9 and 13 identically; seed 5's pets pass there, because that route is drawn only on the ball-pit branch.
- The real cross-branch instability: `child()` replaces Math.random with one seeded stream, and three.js UUIDs and the build draw from it before the routes are drawn (check-tap-dash.mts ~263 and ~427). Any added material redraws every route. Fix plan:
  1. Pin seed 9's 235.8 m and seed 13's 213.4 m journeys, and seed 5's 191.5 m pets route, in PINNED_JOURNEYS. Their from/to are not printed yet; add them to the FAIL lines.
  2. Give the route draws their own stream.
  3. Find in the game why those dashes are slow (`LGP_TAP_DASH_DEBUG=x,z` prints strides near a point; the precedent is the kerb/stepLookahead entry in PINNED_JOURNEYS).
- Seed 5 pets fling (leash puts the pet back at (24.1,-14.4), then 29 m back in 0.25 s to (21.4,-21.2)): not started.
