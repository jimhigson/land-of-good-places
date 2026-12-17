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
Plan (in progress):
- Kiosk = Sculta model (`pnpm dlx sculta-3d@0.4.7` only; wheel is procedural).
  Source `art/sculta/ferris_kiosk.sculta`; `scripts/sculpt-ferris-kiosk.mts`
  injects sizes from `wheelPlan.ts` + colours (render pass only) from
  `src/art/models/ferrisKioskStyles.ts`, exports `src/art/assets/ferrisKiosk.glb`,
  renders `art/renders/ferris-kiosk.png`, packs `ferrisKioskGlb.ts`.
  Sculta is Z-up; glTF = (x, z, -y), so the window faces Sculta -y.
- Flush against the deck's side at its mouth: wheel-local x in [-5.2, -3.6],
  z in [2.1, 3.5] (side as before), window facing the entrance (local -x).
  Clears feet pads (z>=3.78), legs and the knee brace (x>=-3.2).
- Still the `spaceFerrisWheel` stall (interact, stand, spur, /ferris), but with
  a custom prop: `StallDefinition.prop`; `StallProp.addSolids(physics)` replaces
  `solids`. Keeper (`createKeeper`) inside the window. Box = FERRIS_KIOSK_BOOTH_BOX.
- Ring search in stallPlacement.ts goes; fixed relation in the wheel frame.
- Invariant: kiosk touches the deck, not built through anything; walk clear.
- Then seed 4 under park-solve.lock (`--recorded-only`), screenshot, link.
