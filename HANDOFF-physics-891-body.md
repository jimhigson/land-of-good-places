# HANDOFF — #891, her body: step, touching, the 2 m pen

Branch `feat/physics-891-body` (from `origin/feat/physics-891` at 5c32515a),
worktree `.claude/worktrees/physics-891-body`. Run scripts with Node 26 and
`node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs`.

Three bugs, in order: (1) walking step inconsistent, (2) a body touching
something cannot walk away, + parade spacing, (3) escaping a 2.0 m pen
(check-hotel probe 33 control).

## Findings

- **Bug 1 root cause (traced 8 Dec):** Rapier's own autostep, at 0.72 m,
  frame 54: her move (autostep on) went from x 0.3688 to 0.4242 at the floor,
  i.e. 0.044 m *into* the block's face (autostep's nudge, then snap-to-ground
  dropping her back past the edge). Her ground probe, cast from inside the
  block, hit the block at toi 0, so `support` became the block's corner
  (0.72). `pushOut` put her back. Next frame autostep lifted her 0.61 m and
  the "a step is only a step" check measured from that support: 0.72 - 0.72 =
  0 → accepted, and she rode the edge up. The controller with autostep OFF
  stops her correctly (moved 0.0013 m), so the fix is to own the step.
- Rapier `castShape` hit: `witness1` = world point on the collider hit,
  `normal1` = its outward normal, world space.
- Queries see a static only after `physics.step` (flush is not enough).

## Done (8 Dec)

- Bug 1 fixed (626e9fab): own stepUp, Rapier autostep off. step-walk.mts
  20/342 wrong before, 0 after (mutant 108).
- Merged origin/feat/physics-891 (fc575120); dc453871's up copy kept, its
  gate on Rapier's snap replaced by an own snapDown (0dbfbb1d) because
  Rapier's snap jittered a standing body 1.8 mm into the ground..+1 cm
  (stand-still.mts). Rapier on the bench's planet ball also: footing cast
  misses at exact poses (groundHit retries 1 mm short), controller refuses a
  rise (retaken by own sweep), calls her grounded 7 cm up (grounded now =
  footing within 2 skins + 3 cm; controller-grounded bodies are put down).
- Stairs/slopes (31a5647c): stairs-slopes.mts 16/126 on fc575120 -> 6/126,
  all on a 55deg 0.5 m-riser stair. Ledge rule: edge over a floor within a
  step = grounded.
- test/collision: 48 pass + plumbBesideRadialHop `it.fails` still fails.

- Grounded never while rising (e0fdf439): clause 3's 1.0 m control was red
  at base 31e9b326 too (she counted as landed mid-rise riding the corner).
- Nudged step lands within maxClimb (161598d9): woodpile consistent.
- check:solids seed 5 (core): base 31e9b326 21 failed, clause 9 20 faces with
  two answers; now 18 failed, 10 faces. Remaining clause 9 'stopped' = shop
  counter top is a FLOATING slab 0.92-1.04 m up (collider has no body under
  it); 'walked up' = door frame trimesh she walks through the doorway of.
  New: library census pocket (-1.3,13.9) 7 places, 3 tries — not looked at.
- Bug 2 (8da3b2b2): check:library door sprint with companions IN: 0.73 s
  (was 1.2 m/s, never arrived). Parade: solidRadius one owner; form-up body
  = widest member; spaceOut >= radii + 0.1. Get-up walk: 2/6 runs 0.18 m —
  clause now says what is in her way (rerun pending).
- Bug 3 lab (scripts/physics/zz-pen.mts, scratch): from inside a 2.0 m pen
  0/112 hop-runs escape, on base body too; 1.7 m pen 112/112 (control).
  From the block she hops in 35/54 (base 18/54). check:hotel rerun pending.

- 9 Dec later: deck bench (clause 9) fixed 7f278f78 — on an edge her step
  measures from the floor under her feet. Hotel sofa faces: an armrest at
  0.64 m (2 cm over her step) near the face the clause calls 0.16-0.24 m.
- check:library (seed 5, after): door sprint WITH companions 0.73 s; get-up
  walk fails 2/6: in her way child Lark / her kitten / cushion-2 (everyone
  solid; the line forms behind her and the clause walks her backwards).
- Bug 3 SOLVED (4a719848): check-hotel's surfaceAt was the castle's
  WalkSurfaces = terrain = y -220 at the hotel; pen built 220 m under the
  lobby. Now feetAt (physics): control green (3/168 trapped), rooms 0 traps.
- check:hotel (after) 66 ✗ incl. hotel tower march 'not solid' (Walker,
  12 fps) and 4 park children 'falling through the world' at 81 m out:
  base 31e9b326 check:hotel run pending in ../physics-891-body-base to tell
  whether those are mine.
- Base (31e9b326) seed 5: exits 47 ✗, jitter 0, npc-hop 0, npc-separation 0,
  reptile-house 10 ✗ (incl. its 1.2 m ring-wall CONTROL). After-runs pending.

- c60552c8: her step's floor must be under her feet (footing hit no higher
  than r(1-cos maxClimb)+skin over her feet, else the ray under her feet).
  Pressed into the gallery's east balustrade the footing met the rail's side
  at toi 0 and she was stepped up onto the 0.9 m rail, 5.44 m up. Both
  balustrade walk-offs now hold.
- 11a77922: merged origin/feat/physics-891 (4637e3f1), clean, none of my files.
  tsc 0, typecheck:test 0. Final-state checks running (scratchpad
  after-check:*.txt, solids-s5-after4.txt, hotel-s5-after3.txt).
- check:hotel base vs mine: base 71 ✗ / mine 66 (pre-merge). Tower march
  'not solid' and 4 park children 'falling' are on base too. Pet beds: base 4
  nap failures, mine 6 (+RiPika b0, kitten b0) — pets are CharacterBody via
  CrowdBody; recheck on the final state.

- FINAL-STATE (11a77922+, seed 5) vs base 31e9b326:
  check:solids 21 → 18 ✗; clause 9 two-answer faces 20 → 8 (6 hotel.sofa:
  an armrest 0.64 m, 2 cm over her step, beside the face; shop counter is a
  floating slab). New in mine: library census pocket (-1.3, 13.9) = the floor
  slab's lip past the front door frame (void beyond). She hangs on a slab's
  lip ungrounded and never slides off, and from 0.44 m down cannot climb back:
  SAME on 31e9b326 (bare-world lip test), not mine; the door band takes her
  out in the game before she gets there.
  check:hotel 71 → 64 ✗ (fixed: 3 beds unsteppable, probe 33 control, landing
  balustrade). Pet naps 4 → 6 not asleep: pets STUCK (moved 0.03-0.37 m in
  130 frames, starting 3.9-6.1 m from beds), bunny stuck on base too.
  check:exits 47 → 48 ✗: + 'Next day: her pets did not get up and follow her'
  ×3 (great hall, mall, hotel lobby; pets 6.5-9.2 m back); − the park-floor
  walk-out CONTROL. Bisect running: base body + my Parade (exits, hotel).
  check:reptile-house 10 → 10 ✗: noodle marches 14 → 28 = she steps onto the
  0.45-0.6 m kerb of Noodle's 3.6 m disc (step rule working; the clause
  predates it); jumping runs inside 33 → 38 of 120.
  check:jitter, npc-hop, npc-separation: 0 ✗ both.

- Coordinator round 2 (A/B/C), 9 Dec:
  (A) 79f01465 air climb limit: in the air a sweep that lifted her past her
      rise via a contact steeper than maxClimb, or onto nothing under her
      middle, is redone (rise, then a flat sweep that slides but never lifts).
      jump-reach 1.7 → 1.5 m. The last 0.22 m = r(1−cos50°): from the air she
      is grounded on a top's edge within 50° on her rounded side (the KCC
      calls it ground and will not slide her off it: minSlopeSlide = climb).
      Tried: landing only on ground under her middle + minSlopeSlide 0 in the
      air — still 1.5 (supported/snap path re-grounds her next frame) and it
      risks a new trap (straddling a gap, nothing under her middle, cannot
      slide, cannot jump). Reverted; it is a decision for the coordinator.
  (B) d9d553d9 push-out swept with her own body: EXITS_PROVE=companions-in
      control was red (12.98 m out) and is green. Clause 13 train: pending.
  (C) d9d553d9 settleOnBody writes the frame path's end: tap-dash contract
      red on 31e9→79f0 (1 frame on each of 4 seeds) → ok on all 4.
- Pet naps: all 6 stuck pets end against a 'hotel partition' (pets steer
  straight at the bed through a wall: routing, not body).
- tap-dash other FAILs (dash timing, 'GAVE UP' in the lobby) are routing.

- df6a2b89 (A, finished): out of the air she is on her feet only on ground
  under her middle, an edge within 25° of straight down her bottom, or
  wedged between opposite supports; otherwise she slides off (minSlopeSlide
  0 in the air). jump-reach 1.3 m (apex 1.28). Probe 33 pen = apex + 0.2
  (1.48 m). Instrument: scripts/physics/edge-landing.mts (control first).
- Clause 13 train: step-off blocked by her own companions on the carriage
  roof (kitten touching, mouse 0.35 m ahead); slot walk-out now 6/6.
- bb4e5960: edge + wall beyond it = wedged (probe 33 garden/corridor/suite
  slots hung her). Too generous: reptile enclosure rim + hall wall, rock +
  palm trunk -> 14 enclosures again (1369 places).
- 76ac22e9: wedged = no way down within 2° of level (straight down, down a
  face, down the line two contacts meet). Where a way down is open and her
  fall was refused, she slides down it herself (>= 1 m/s, gaining g*drop).
  Reptile census back to 635 (5 enclosures). edge-landing has 10°/30° slots.
- Remaining reptile enclosures (5) and hotel toilet roofs are geometry, not
  body: see check:solids census lines.
- Final checks on 76ac22e9: scratchpad fin3/*.txt. check:solids 21 ✗ (base)
  -> 14; reptile census 1366 -> 635; toilet roofs reached: lobby 76,
  breakfast 52, suite 130 -> 0 (garden 42 unchanged); clause 2 places off
  the drawn top 2737 -> 1660. npc-separation/npc-hop/jitter exit 0.
  solids-park: slot drop passes; 7 ✗ as on round 2 (stations, canopy, bench).
- Doorframes' 1.40-1.45 m "frameless apex": every such jump took off 0.10-
  0.38 m up (the castle doorway's step); rise above takeoff max 1.281 m.
- Probe 33's last pocket: corridor, between a hotel wall and hotel.crystals
  at 0.30 m, reached only by dropping from a 3 m top (base body: 6 ways in
  from the floor). Geometry crevice.

## Next

check:solids seed 5 clause 9; bug 2 (repro in game: library get-up/door
sprint; parade spacing from real body radii, minimal Parade.ts edit); bug 3
(check-hotel probe 33 control); the seed-5 check list; tsc + typecheck:test.

- 9 Dec 03:00: merged origin/feat/physics-891 (e3b0c96f) as 1e837ffb (Parade
  conflict: kept solidRadius, took upstream's this.world rename). On the
  merged head: tsc/typecheck:test 0; test/collision 48 + 1 expected fail;
  jump-reach 1.3 (control ok); edge-landing ok (control ok); step-walk
  0/342; stand-still 0/15; stairs-slopes 5/126; walk-away 0/126;
  pen-escape ok; npc-separation/npc-hop/jitter exit 0.
- check:exits (76ac22e9): 47 ✗ base -> 43; both instrument controls pass.
  Left: a 1.27 m frame on letting go of the reptile tortoise (Player.letGo
  put-down), suite door walk-out blocked by companions + lift door, chair/
  cushion get-ups 'router has no lattice', Next day reptile pets.
- DONE. Reported to coordinator.

