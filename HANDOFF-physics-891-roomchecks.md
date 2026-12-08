# HANDOFF — #891 room checks (hotel, library, castle)

Branch `feat/physics-891-roomchecks` (from `origin/feat/physics-891`, merged again at fc575120).
Scratch: `.cache/rc/` (gitignored), logs in the session scratchpad `rc/`.

## check:hotel — 114 s, exit 1, 10 problems left (was 72)
Fixed (all pushed):
- `scripts/lib/hotelTower.mts`: "inside the tower" is nearer the axis than the nearest drawn vertex at her height
  (2.00 m), not the old undrawn 6.65 m octagon; control (solid off) puts 46 marches inside.
- falls: the column ray was started 60 m up in world y but looks down along the planet's tilted up (21° at 81 m out) so it
  landed on a hill 22 m away: now started along her own up, past movers (`staticBelow`).
- beds: hopped onto (8 Dec ruling), restated; walking at them only said.
- rails: deck-level walks (start with room for her at deck height); starts on a prop (planter 0.4 m) are walked and said as a
  FINDING (planter + 0.9 m rail = a step onto the rail top and off the landing). Not failed.
- doorways: the five west gaps are lift alcoves, shut to her: held shut, control = leaves off lets 15 of 25 lanes through.
- `CHECK_HOTEL_REMOVE='part,part'` red-run hook.
Left (not mine): pets nap/#602/#605/pet-bed probes (NavGrid/pets), probe 33 pen control (pen escape: body agent; also
probes 31/33 read `world.building.surfaces.sample` and `playerNavGrid` — blind to the hotel's floors: NavGrid port).

## check:doorframes (98 s)
Castle edge lanes: not a missing wall — the castle's posts are 0.62 m wide (= her radius) and the drawn wall is drawn
back by that width, so "frame out" left nothing between the gap edge and the wall (lanes to the gap edge pass). The
baseline now stands each post's drawn box where the wall's end was (all four rooms; 206/207/253/940 lanes kept, 0 lost;
control narrower frame still loses 38/30/38/46). Remaining red: castle 6 of 156 jumps change (lane 0.4 only): framed
apex is capped at 1.37 m = lintel 3.50 − KID_HEIGHT 2.12, frameless reaches 1.40–1.45 > the formula's 1.28 m: engine
bug (1) residual (airborne step at the porch sill), NOT worked around.

## Library: check:library runs to a throw at 48 s (not 59 min)
The 59 min was the old-engine Player/kids; now 48 s to `settle` throwing (owl waits for a pet). 40 clauses red; triage in report.

## castle.mts §3
Retargeted on physics colliders (castlePieces/boundsOf), 32 bearings (turret teeth), coverage on stderr.
