# Handoff: ferris kiosk beside the wheel (fix/ferris-booth)

Jim, 16 Dec 2026: "the entrance booth for the space ferris wheel should be right
up next to it, not a few meters away".

## Done (commit b4b1e3b5a)
- `src/minigames/ferrisWheel/wheelPlan.ts`: the wheel's ground plan (deck, feet,
  yaw, local<->world), data only. `wheelProp.ts` builds from it.
- `stallPlacement.ts` `ferrisKiosk()`: nearest-first ring search round the deck's
  mouth, kiosk side as before (so `procgen/world/ferrisExit.ts` stays opposite).
  Body a WALKABLE_GAP off deck + base rect, off the doormat->mouth lane, stand
  clear, path lead (DOORMAT_LEAD, moved to src/core/constants.ts) clear of the
  wheel and walkable from the lane. Fallback: the old 5 m-beside-doormat spot.
- Result: 14 seeds ~1.3 m from the wheel. Seeds 3 and 11: the camera-facing
  counter looks INTO the wheel, so the head-on path lead would run under it;
  the search backs off to ~5 m from the feet (only ~1.4 m closer than before).

## Done since
- Invariant `theFerrisKioskStandsBesideTheWheel` in test/procgen/invariants.ts
  (b3ad96202). Seed 5: 1.61 m from the wheel, walk 2.22 m clear. Control
  (kiosk forced onto the deck mouth): red, -0.66 m / -1.57 m.
- `build:parks -- --from-recorded` (a4b5eb6e1): try each seed's manifest
  restart first; only a seed rejected there is searched from restart 0.
  Coordinator's order: keep the recorded restarts, don't hand Jim 16 new parks.
- Stale comments fixed (60f4f6c4d).

## State (17 Dec)
- Coordinator's rule: one solve on the machine at a time, under
  `lockf /private/tmp/claude-501/s/721454580087/scratchpad/park-solve.lock`;
  recorded restarts only (`build:parks -- --force --recorded-only`), 15 min cap;
  stop at the first seed accepted. All 16 get re-solved once on a combined
  branch after Jim approves the layout changes, so CI red on the other seeds is
  expected here.
- Seed 5 rejected at recorded restart 7 (bridge/tunnel + paving measures).
  Seed 3 rejected at recorded restart 2 (poi.stranded) in an earlier run.
- Seed 4 ACCEPTED at its recorded restart 0 (143 measures, 227 s), proven, control
  saw the perturbation; parks/4.json + manifest line committed.
- PR #935 (draft). No Cloudflare preview while any park is stale; local dev
  server on port 5977 (pnpm PID 93341, node 93354) left running for review.
- CI on da273fe5a: Park 4 accepted; parks 0-3, 5-15 + procgen shards red (stale
  parks: kiosk drawn at its new spot, claims/paths/paving from the old file).
  Two real findings, both in `check`:
  1. check:flat-primitives flagged the invariant's Box3.max.y. FIXED (48070660d):
     altitudeAt + unplaceFromSphere + instance-aware vertex walk. Control red.
  2. check:collider-fit: `WORSE top|railway bridge: 1.430 m, baseline 0.11 m —
     seed 4 (-39.4, 15.7)`. The restart-0 re-solve is NOT the same park: layout
     entry 13 moved 0.27 m, the train route was re-searched near x=-40 z=15..55,
     cruiser + slide changed; the footbridge at (-38, 18) now spans different track.
     Acceptance (143 measures) does not include collider-fit. NOT fixed: a
     railway-bridge collider bug or a different seed-4 restart; coordinator's call.


## NEW DIRECTION (Jim via coordinator, 17 Dec)
"build the booth into the model of the ferris wheel, looks like an afterthought
now, plus has nobody manning it and looks like a games stall - needs a new model".
Coordinator's corrections: window must be a real opening (keeper visible);
kiosk must be structurally part of the wheel (shares deck/base, railing runs
into it, roof line/trim match).

DONE (pushed, 24f0d2fb4):
- Kiosk = Sculta model (`pnpm run sculpt:ferris-kiosk`, sculta-3d@0.4.7 only;
  the wheel is procedural). Source `art/sculta/ferris_kiosk.sculta`; sizes
  injected from `wheelPlan.ts`, colours (render only) from
  `src/art/models/ferrisKioskStyles.ts`; window cut right through, dark wood
  lining inside; wooden plinth at deck height; deep-pink eave; lilac hip roof.
  Sculta is Z-up; glTF = (x, z, -y), so the window faces Sculta -y.
- Sits ON the deck's corner at its mouth: wheel-local x [-4.2, -3.0],
  z [1.98, 3.18] on `ferrisKioskSide` (same side as before, so the exit
  stays opposite). W 1.4, D 1.2 (1.4 clipped the leg with the eave), walls to
  PLINTH+2.25 (2.0 put the knee brace through the eave). The kiosk-side
  railing and knee brace end 4 cm into its back wall (FERRIS_KIOSK_RAILS_END_X).
- `StallDefinition.prop` (kiosk = `ferrisWheel/kioskProp.ts`, keeper inside);
  `StallProp.addSolids(physics)` replaced `solids`; kiosk solid = one box round
  plinth+walls+posts. `FERRIS_KIOSK_BOOTH_BOX` in boothFootprint.ts.
- Ring search gone; `ferrisKiosk()` is a fixed relation.
- Invariant `theFerrisKioskIsBuiltIntoTheWheel`: floor within 0.15 m of
  `ferris-deck`; lines across every kiosk part's faces meet no wheel mesh
  (deck + turning wheel excluded); doormat->mouth walk clear. Controls red:
  brace through walls (pierced at (-0.09, 2.38, -0.55) kiosk frame), and
  kiosk +0.5 m off the deck's side (0.29 m > 0.15). Seed 4 green: floor 0.00,
  0 pierced, walk 1.68 m. Kiosk (-22.95,-44.26), served at (-22.25,-42.71).
- Dev look: `/spawn?pos=-20.9,-39.7&facing=204&seed=4` on :5977.

PATH (Jim, 17 Dec: "the path needs to go right up to it, not stop a few
meters before"), pushed bcf1de738: the wheel's doormat is 8 m short of the
deck. `spur()` in procgen/world/paths.ts takes an optional `tail`; the
ferrisWheel anchor passes `ferrisApproachTail` (wheelPlan.ts): straight for the
last 2.5 m along the wheel axis, ending 3 cm before the mouth, offset 1.45 m to
the kiosk side so one 2.6 m ribbon covers the serving spot + near half of the
mouth (kiosk spur then "already" on paving, unpaved). Ledge now 0.12 proud and
flush with the mouth (kiosk set back), ledge in the kiosk's solid. Invariant
clause 4 (drawn paving 0.15 m out: whole window, >= 2 m of mouth, serving spot
on paving): red on the stale park (0/21, 0.00 m, OFF) as the control.

REWORK (263696ca1): seed 4 r0 rejected the tail-to-3cm version (paving within
the router's booth reach: wall 0.25 + BUILT_SOLID_MARGIN 0.25). Now
`ferrisWheel/approach.ts` owns it: route tail stops 0.6 m short of the mouth
(serving spot still on it), and pathGraph's doorAprons() draws an
`approach-ferrisWheel` apron on to 3 cm short of the mouth (walkable, exempt
from the solver's route screen like door aprons). A doormat already on the
network still gets its tail paved (`tailOnly` in procgen paths.ts spur()).

Seed 4 r0 then rejected again by budget (train searching, 24M steps); the 7
paving refusals (logged with a temporary stderr line, reverted) were all
elsewhere: spur-reptileHouse (-36.7,-16.0), spur-stall.waterFight (64,62),
spur-station-0 (-13.9,56.6). Not the ferris. Told coordinator; running
scratch sweep2.zsh: seeds 14 8 9 13 1 11 6 7 10 12 2 15 0 5 3 at recorded
restarts, stop at first accept (logs sweep2-<seed>.log).

SWEEP RESULT: seeds 14 8 9 13 1 11 all rejected (then stopped). Common trio,
all ours: (1) noPathEndsNowhere — spur-ferrisWheel ran 7.74 m past its doormat
node; (2) kiosk clause 4 — approach laid at centre+local, but the plot frame
leans (standOnSphere), drawn mouth 0.12 m nearer the centre in plan (seed 14),
paving ended ON the measuring line; (3) check:coplanar — 3 pairs inside the
kiosk model (ledge top = sill, ledge ends = walls' outline shell at x 0.6,
post feet = wall feet). Others per seed: 8 paving-under + slide, 9 Sky Cruiser,
11 bridge sides, 13 build.

FIX (6cf82ff55): spur reverted to main. paths.ts adds edge
`approach-ferrisWheel` (ferrisWheel -> stall.spaceFerrisWheel, paved, width
FERRIS_APPROACH_WIDTH 2.6) after the anchor spurs: doormat, bend to z 1.55,
stop abreast of the serving spot (FERRIS_APPROACH_STOP_X = LOCAL_X - STAND),
end 1.13 m from the stall node (< ARRIVAL 1.24). pathGraph apron
`apron-ferrisWheel` stop -> mouth-0.03. `ferrisGroundPoint` (approach.ts) maps
wheel-local through `solidInFrame`; used by the approach AND the kiosk
placement. Kiosk .sculta: ledge WIN_W+0.1 wide, top SILL+0.02, 2 cm in past
the wall; post feet 4 cm under wall feet. Instrument: scratch/kiosk-coplanar.mts
(untracked; kiosk+wheel placed as the park does, sweepCoplanar) — 3 pairs
before (control), 0 after on seeds 14 and 4.

Seed 14 re-solve after 6cf82ff55: rejected by the kiosk invariant only (132
others green; paving clause green 21/21, 2.15 m). Rail pierced the back
corner post (rail ran 4 cm into the back wall along INNER_Z, through the post).

FIX (aa7047ab2): kiosk stands in the wheel's frame (StallProp.stand in
stalls.ts both sites; kioskProp.stand = frame tilt + ferrisDeckBase from
wheelProp). FERRIS_KIOSK_RAIL_END_X = 2 cm into the post; BRACE_END_X = 4 cm
into the wall; POST_R and PLINTH_PROUD in wheelPlan, injected into sculta.
Plinth top DECK-0.02, front PROUD 0.02 past the mouth, sunk 15 cm; booth box
front + PROUD. Invariant: posts measured as 4 boxes. Control red (old rail
end, 'posts +x-z'), green after (0/2156) on probe14-b.json.
Scripts: scratchpad run-inv.zsh <seed> <park.json> <pattern> <log> (under
check.lock, installs the park only for the run).

SEED 14 ACCEPTED at restart 0 (495f59718, 143 measures). Kiosk (-49.48,-5.13),
served (-47.81,-4.87); floor 0.00; 0/2156 pierced; walk 1.68 m; paving 21/21 of
the window, 2.15 m of the mouth; serving spot on paving. Screenshots + link
`http://127.0.0.1:5977/spawn?pos=-43.4,-5.5&facing=261&seed=14` sent to the
coordinator; vite :5977 left running (pnpm 93341, node 93354). PR body updated.
568be5763: flat-primitives fix (upAt / INDOOR_UP in kioskProp).

check (on 568be5763) stopped at check:collider-fit, two findings:
- NEW top|ferris kiosk 0.127 m (seed 15; 0.124 on 4 and 14): the box round the
  walls topped out under the eave. FIX aafcf19dc: one HULL round plinth, walls,
  posts, ledge, eave and roof. Re-measured: top -0.007 m (seeds 14, 15),
  sides <= 0.025 m.
- WORSE top|railway bridge 1.430 m (seed 4, footbridge at (-38, 18)): only on
  this branch's own seed-4 park (da273fe5a, stale now). Same code with main's
  park-4 recording: 0.000 m. FIX fe3366e25: parks/4.json + its manifest line
  back to main's. Only seed 14 is re-solved on this branch.

test:procgen on 568be5763: rc=1, 58 failures, all on the 15 stale seeds; seed
14 clean.

validate:parks seed 14 at aafcf19dc+: accepted (143 measures). Coordinator
killed the full local check (lock hog); ruling: targeted checks locally, CI is
the full gate.

CI on e58cd8092 found two more of ours:
- check:boot-chunk: boot set 5153 KB > 5120 (#939: 5106). FIX 2142b502a: the
  kiosk model is a chunkPart of its own (minigames/ferrisWheel/kioskModel.ts),
  loaded in main.ts loadGame() with the Game chunk + Rapier (both boot paths),
  provided in scripts/lib/eagerInteriors.mts for Node; model + glb in
  LAZY_MODULES. Local boot-chunk rc 0, kiosk chunk 44 KB lazy. Browser shot on
  :5977 seed 14: kiosk drawn, no page errors.
- collider-fit BASELINE LOOSE top|stall booth 0.51 vs 0.75. FIX 96535b3db: that
  one entry -> 0.52 (coordinator: tightening only; the rest of a
  --print-baseline on stale parks NOT adopted).
Targeted on 96535b3db: tsc, typecheck:test, check:park, seed-14 vitest
133/133, test/lazy 13/13 all rc 0. Earlier: coplanar 0.

NEXT: CI on 96535b3db — tell coordinator when the only reds are stale parks
(Park N still accepted x15, Procgen invariants shards).
