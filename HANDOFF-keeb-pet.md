# HANDOFF — Keeb-Kerb as a pet (#799)

Branch `feat/keeb-kerb-pet-799`, worktree `.claude/worktrees/keeb-pet`. Engineer (Opus).
Based on `origin/main` + `origin/feat/keeb-kerb-791` (merged for `look.ts`; re-merge when it changes).
Dev server: port 5861 `--strictPort`, kill by PID. Headless playwright-core only.

## Scope rules
- Touch nothing under `src/minigames/keebKerb/` — ask "main" via SendMessage.
- Every colour/shape from `KEEB_KERB_LOOK` (`src/minigames/keebKerb/look.ts`). None of our own.
- Asked main (2 Dec) for a shared boot-safe checked-ball builder in `src/minigames/keebKerb/`
  (`keebKerbBallGeometry()` + `keebKerbBallMaterial()`); a local stand-in until it lands.

## How pets work (findings)
- Species = tail of the catalogue id (`pet.<species>`). `PetKind`/`PET_KINDS` in
  `art/models/pets.ts` = bodies `createPet` can build. Parade/rides/beds/backpack are
  species-agnostic: driven by `CreatureHandle` + catalogue `model()`.
- Per-species lists found:
  - `pets.ts`: `PetKind`, `PET_KINDS`, `RecipeKind` exclusion, `createPet` dispatch.
  - `WildPets.ts`: `CATALOGUE_FOR_KIND` (Record<PetKind>), `emerge` picks from `PET_KINDS`.
  - `catalogue.ts`: `SHOP_ITEMS` entries; `petKindsForShop` (derived).
  - `CharacterCreation.ts` `PET_OPTIONS` (= pet.ripika + stickerPet pets, derived).
  - `fitouts.ts` sticker & pet shop pen (derived; pen sized for four!).
  - `hotel/interior.ts` corridor statue row (PET_KINDS, fitted span) + `paradePetKind`.
  - `ferrisWheel/gondola.ts` neighbour pets cycle PET_KINDS.
  - `hotel/petBedFit.ts` measures every walksInParade catalogue item (bed size/pitch!).
  - checks: `check:assets` (PET_KINDS, height parity), `check:backpack-peek` (catalogue),
    `checkGondolaSightline.mjs` RIDERS (hand-copied table!), hand-picked lists in
    `lib/petSlide.mts`, `check-exits`, `check-solids`, `check-hotel`, `check-library`.
- Warm-up: whatever is in the scene graph (`boot/shaderWarmup.ts`). Toon+vertexColors
  programs exist via `world/staticBatch.ts` folded batches.

## Decisions / state
- PR #801 (draft). Pet = `createKeebKerbFigure()` (figure.ts, owned by game engineer) wrapped in
  `createKeebKerbPet()` in `art/models/pets.ts`: sizer to PET_RENDER_HEIGHT, `head` is a proxy whose
  rotation x -> figure `nod`, y -> turn group; expressions -> `blink`/`grin`; walk -> `walk`+`stride`.
- Switch: `KEEB_KERB_PET_UNLOCK` in `src/world/building/shops/keebKerbPet.ts` ('likeTheOtherPets' |
  'byFinishingTheGame'); `awardKeebKerbPet()` there must be called by the arcade's finish (feat/arcade-791).
- Deep link: `?pet=<species>` on any deep link (main.ts `grantDebugPet`), e.g. `/spawn?pos=0,30&pet=keebKerb`.
- Merged figure pose fields: blink/nod/grin (2c7b07e9), stride (c80cd331, branch feat/keeb-kerb-791-stride).

## Width: fixed with `earDroop` 0.6 (77c116c1, merged)
- `KEEB_KERB_PET_EAR_DROOP = 0.6` in pets.ts, applied ALWAYS (bed pose is measured once as built).
- Width 1.606 -> 1.317 loose / 1.259 precise. Asleep x 1.091 y 1.317 z 1.491: no ear through canopy.
- Ferris outer chair 1.708 / 1.8 (was 1.853). Main said: never go to droop 1 (ears vanish into ball).

## Checks changed (all green locally)
- check:assets: new `checkPetKindsCoverTheCatalogue` — every catalogue createPet() body's species in
  PET_KINDS. RED: drop 'keebKerb' from PET_KINDS -> exit 1 "pet.keebKerb: its model is createPet('keebKerb'),
  but PET_KINDS ... does not list 'keebKerb'". GREEN: exit 0, 6 asked.
- check:gondola-sightline: keebKerb row (1.46/1.317/1.091). RED at 1.606 -> 1.853 past 1.8.
- check:pet-slide: PET_IDS kitten, bunny, keebKerb (keeb rides). OK canonical; biggest pet 23% vs 25%
  ceiling ('nothing in the lens' is a park DECISION clause -> Parks CI validates all 16 seeds; watch it).
- check:exits: bunny, kitten, keebKerb. OK, all 18 exits, beds, cat bus.
- GL programs: mid-session grant of Keeb-Kerb + walk = 0 new programs (103 -> 103); control (new
  material define) = +1. Phone: webkit 390x844 follows, 6.3 ms/frame on M-series.

## Screenshots (qa-screenshots branch, keeb-kerb-pet/)
following-her, riding-the-slide, asleep-in-its-bed, phone-390x844-webkit, ferris-wheel-seat-view, sticker-pet-shop-pen

## Not changed, on purpose
- Shop pen (fitouts.ts): five pets in a pen "sized for four" crowd at close range; tried count-scaled
  pets, reverted: at play distance the pen is tiny and smaller pets are worse for her. Jim's call.

## Blender remodel coming (coordinator, 2 Dec; CLAUDE.md 8d60b834)
- Characters are modelled in Blender now. A 3D Artist is making Keeb-Kerb one glb (hero, pet, keychain); the
  game engineer swaps it in behind `createKeebKerbFigure` + `KeebKerbPose`. Our code should not change, but
  RE-MEASURE when it lands: pet width (earDroop 0.6 -> 1.317), bed fit, ferris outer chair (1.708/1.8),
  the gondola RIDERS row (1.46/1.317/1.091), and the slide frame share (#803 PR).

## Gotcha
- NEVER `git stash` here: refs/stash is shared by every worktree. An empty `git stash` + `pop` popped
  another agent's stash (restored with `git stash store` c3ad2d75, 2 Dec).

## Todo
- [x] model  - [x] catalogue + switch  - [x] deep link  - [x] pen (left)  - [ ] check:hotel (statues)
- [x] checks + red proof  - [x] GL programs  - [x] phone  - [x] screenshots  - [x] gondola table
- [ ] CI green on head  - [ ] preview verified + sent to main
- [x] merged fix/slide-lens-companions (#806) into this branch (b4fe63c2): petSlide.mts taken whole from #806
  (Keeb-Kerb rides automatically, it walksInParade); main.ts keeps ONE grantDebugPet (#806's wording).  - [x] told main: arcade calls awardKeebKerbPet()

## #806 dependency (slide lens, 2 Dec)
- The 25% "nothing in the lens" failure at park 1 was the lens sizing every companion as a kitten. #806 sizes the
  rider actually riding; check:pet-slide now rides EVERY parade body (9 on main, 10 here with Keeb-Kerb).
- #801 must merge AFTER #806. Re-merge origin/fix/slide-lens-companions if #806 moves.

## CI on de35a1a7 (run 46865068179)
- Checks shard 1 red: check:flat-primitives — game branch code (told main 2 Dec). Re-merge 791 when fixed.
- Park 1 REJECTED: check:pet-slide "nothing in the lens: Keeb-Kerb fills 25% of the chase frame on
  ridden frame 250". Decision clause -> park validation. Measuring seed 1 with keebKerb/puff/mouse riding
  (scratch: scripts/lib/zz-scratch-petSlide.mts — UNTRACKED, NEVER COMMIT, delete when done).
- Merged feat/keeb-kerb-791 d0ccd1bc (expressive layer; pet on defaults, width unchanged, check:assets 0).

## /spawn showed no pet (coordinator, 2 Dec) — ROOT CAUSE + FIX
- Not the link, not off-frame: after a teleport (or the first crumb) the trail is one crumb long, and every
  companion sampled that crumb = her feet (0.0 m from her, hidden inside her) until she walked. All pets, main too.
- Fix 5f0efb77: `catchUpAfterTeleport` calls `formUpBehind()` first (the ride-exit run, one owner); `followStride`
  also treats the first crumb (`PlayerTrail.empty`) as a put-down. Keeb-Kerb 1.35-1.4 m, RiPika 2.8 m.
- check:exits 2d (b9a08b6e): every space entered, nearest companion >= 0.84 m. Green 12/12 at 1.35 m; red exit 1,
  0.00 m in all 12. check:hotel/tap-dash/nav-frame/solids/library green with the fix.
- Link for the coordinator: `/spawn?pos=0,30&facing=180&pet=keebKerb&seed=1` (facing 180 puts her line on the camera side).
- Re-measured after merging 791 ed2a47e2 (ragdoll ears): box 1.259 x 1.460 x 1.086, ferris side 1.708/1.8 — unchanged.

## RULING (Jim via coordinator, 2 Dec): caught wandering in the arcade
- NOT owned at start; not in the shop/creator/roof grass. One wild Keeb-Kerb wanders the arcade room (#792,
  feat/arcade-791, engineer ae3f4be863d0d5a6c); caught with the existing wild-pet flow (WildPets: tap, "Catch it!",
  gameStore.catchWildPet); joins her line; never respawns once owned. DROP awardKeebKerbPet (game awards keychain).
- Keeps out of cabinets + doorway, never on a stand spot. Check: fresh profile, walk into arcade, find it, catch,
  assert in line + gone from room; red first. Preview deep link /arcade. Heavy work under nice -n 15.
- Plan: generalise WildPets with a habitat (roof = burrows+meadow; arcade = free floor cells, no burrows,
  population 1 until owned, kinds [keebKerb]); wire from World with Arcade's public API (no Arcade.ts edits).
- DONE (94e0d8a8, d5266a56, 08d26599, pushed):
  - `WildPets(habitat, camera)`: `WildHabitat` = cells, burrows|null, sinkDepth, kinds, population(), clearRun?.
    Roof habitat moved to `building/roofWildlife.ts` (ROOF_POPULATION 4) so WildPets no longer loads the park.
  - `arcade/layout.ts`: `arcadeFloorKeepOuts()` / `arcadeFloorClear(x,z,r)` (arcade engineer asked me to own it on
    #801): cabinets (rotated boxes), doorway apron (ARCADE_DOOR_APRON_DEPTH 1.6), every arcadeStandSpots disc.
  - `arcade/wildKeebKerb.ts`: `arcadeHabitat(collision)`; runs checked at radius+0.02 vs plan and live collision.
  - World: `arcadeWildlife` under `arcade.roomRoot`; update when inside else passUnseen; zones when inside.
  - `test/arcade/wildKeebKerb.test.ts` (shard 5): 0.0 cm inside anything over a minute's chase; control 121.7 cm;
    red proved with population ignoring ownership ("expected 1 to be +0").
  - `check:keeb-kerb-pet-browser` / `check:served-keeb-kerb-pet` in shard 9. Gotcha: the "Catch it!" chip rides
    on the moving creature, so Playwright's click() waits 30 s for "stable" — click its boundingBox centre.
- TODO: prove the browser check red (population ignoring ownership), CI, preview `/arcade?seed=<n>` headless,
  screenshots to qa-screenshots keeb-kerb-pet/, PR body (ruling, no shop pen, new check, link).
- Browser-check flake found (first red attempt failed for the WRONG reason: 132 clicks, 4 chips, never caught):
  the chase stalled whenever Keeb-Kerb was off the bottom of the screen (south of the room is below the viewport
  while she stands north) — the check just waited, she stood still. Also near the Keeb-Kerb cabinet she is offered
  "Play", not "Catch it!". Fix: press an offered "Catch it!" first; else click it; else click the floor 3 m towards
  it (WALK_TOWARDS_M) so the camera brings it back. CHASE_MS 240 s.
- 2 Dec evening (head 5f111e33 + this):
  - CI on 9d1387e4 red: seed 11 "no entry 'arcade' in the manifest" (fixed on #792 by d9c1a894, now merged in, with
    90d53cc5's flat-ok markers) and shard 9 out of watchdog budget (book-reader+menu-reach 14.5 min; keeb-kerb-browser
    killed). Moved check:served-keeb-kerb-pet to SHARD 12 (1m40s last green). Step sets parsed: none lost or duplicated.
  - That merge also brought #795's figure.ts ear change (+104 lines): the pet still builds from figure.ts (not the glb),
    but its ears changed — CI's gondola-sightline / exits / pet-slide re-measure it.
  - Coordinator: load avg 252 — ONE heavy job at a time, nice -n 15, full sweeps left to CI. My dev server (5861) is
    killed. Browser-check RED proof still owed (first attempt went red for the wrong reason: chase stalled off screen).
  - Screenshots: qa-screenshots keeb-kerb-pet/arcade-wild-keeb-kerb-appears.png, arcade-caught-in-her-line.png.
  - PR body rewritten for the ruling. Next: CI green on the head, the red proof on a quiet machine, preview /arcade.
- Browser check RED PROVED (load 13): population ignoring ownership -> exit 1, "room grew another keebKerb 0.3 s
  after she caught hers" + "after a reload the room has a Keeb-Kerb again"; restored; GREEN exit 0 (caught 30.9 s).
- NEXT (coordinator): pet onto the glb — loadKeebKerbAsset('pet') via createKeebKerbGlbFigure, ragdoll ears
  (earPhysics: TUNING) + outlines; keychain stays on figure.ts byte-identical; lazy (glbFigure/glbAsset/keebKerbLowGlb
  in LAZY_MODULES — import them dynamically from pets.ts); dispose clones' skeletons. createPet is sync, the asset is
  async: measure-once consumers (petBedFit.measureLargestSleeper, WildPets planRadius, HotelGuests avatar, Node checks)
  need the body ready first.

## glb swap (coordinator order step 2) — done in 7c128131..da69f44e
- Body: pets.ts `KEEB_KERB_PET_BODY` = LazyPart over chunkPart('src/art/models/keebKerbPetFigure.ts') ->
  loadKeebKerbAsset('pet') -> createKeebKerbGlbFigure(asset, {outlines:true, earPhysics:TUNING}). No ear droop (hero's ears).
  createPet('keebKerb') THROWS if the body is not loaded (never a stand-in: measured-once consumers).
- Gates: ShopItem.body + modelReady/ownedLazyBodies/LAZY_BODIES (catalogue); Parade.joinOnceLoaded; BackpackPeek;
  CarriedItem; Hotel HOTEL_PARTS (furnish/furnishIfLoaded/prefetch); interiorsToPreload adds bodies for hotel/arcade;
  main.ts preloads owned bodies; arcade population 0 until loaded + askForWildKeebKerb (World, when ARCADE_ROOM loaded).
- Node: scripts/lib/keebKerbPetBody.mts provides (images:false); eagerInteriors imports it; check:assets,
  check:backpack-peek, test/arcade/wildKeebKerb.test.ts import it directly.
- measure.ts visiblePoints now getVertexPosition (skin+morph aware); no prior park mesh was skinned/morphed.
- Dispose frees skeletons (pets.ts disposeSkeletons) — independent of #795's figure fix.
- SIZE (visible, Jim's call — flagged to coordinator): glb at standard 1.46 h is 1.70 w (arms alone 1.36 file units):
  wider than her, through its bed canopy asleep. sizeKeebKerb caps at widest OTHER companion (puff 1.234):
  Keeb-Kerb 1.234 w x 1.033 h x 0.833 d. Asleep 0.833x1.234x0.999 inside puff's 1.284x1.234x1.530; bed fit unchanged.
  check:assets parity rule restated (standard height OR exactly widest-other width), stderr note; RED proved
  (0.9x cap -> "builds 0.930 m tall and 1.111 m wide ... widest other 1.234", exit 1).
  Gondola row re-measured: top 1.033 w 1.234 d 0.833 -> PASS (side reach 1.667/1.8).
- Local green: tsc, typecheck:test, check:assets, check:backpack-peek, check:hotel, check:exits,
  check:gondola-sightline, vitest arcade test. Pending: check:pet-slide, build + check:boot-chunk, served browser check.
- Gap (not fixed, pre-existing): no check naps every companion against its canopy (check:hotel naps 2 casts only).
- check:pet-slide GREEN (Keeb-Kerb 10.9% of chase frame). Served browser check GREEN on the glb (appears 3.1 s,
  caught 6.8 s, 73 looks clear). Screenshots: qa-screenshots keeb-kerb-pet/glb/{arcade-wild-glb-keeb-kerb,
  arcade-glb-keeb-kerb-in-her-line}.png (HTTP 200).
- BLOCKED: check:boot-chunk RED — clause 4: lazy chunks KeebKerb-*.js and keebKerbPetFigure-*.js both import the
  shared tuning-*.js (63 KB: glbAsset+glbFigure+tuning). Fix needs a decision (asked coordinator):
  (1) re-export createKeebKerbGlbFigure/loadKeebKerbAsset/TUNING from minigames/keebKerb/KeebKerb.ts and load the pet
  via the game's chunk (chunkPart on src/minigames/keebKerb/KeebKerb.ts; delete keebKerbPetFigure.ts) — RECOMMENDED,
  touches #795's dir; (2) boot them (contradicts #795 LAZY_MODULES); (3) vite chunk groups (fragile).

## CI root cause, 3 Dec (run 46974691011 on 8001acee)
- PR was CONFLICTING with main (package.json), so no CI ran after 8001acee. Fixed: merged #792's head ff9ff98c
  (already contains main b0bb1b8a) -> ec22720c, conflict-free. Check chain parsed: no step lost from ours/#792/main.
- shard 10 check:render-budget arcade 119 > 103: MINE. Cause: wild Keeb-Kerb surfaced after FIRST_EMERGENCE 1.5 s,
  so GPU sampled without it (93) and CI's SwiftShader with it. Fix d8d209a1: burrowless habitat -> nextEmergence 0
  (WildPets ctor); arcade baseline re-measured 112 / 66,196 (Metal == SwiftShader, 20/20 frames). +19 draws, +3,216 tris.
- shard 3 check:solids (suite-room jump wedge at (-613.14,1373.19); station bench march 0.31 m): NOT MINE.
  SOLIDS_SPACES=suite reproduces both identically on #792's head ff9ff98c (scratch worktree, removed).
  Only diff between heads: +1 solid = 6th corridor statue plinth (Keeb-Kerb in PET_KINDS; row step 3.75 -> 3.0 m).
  Bed fit unchanged (Keeb-Kerb asleep 0.833 x 0.999; snakes 1.712 / puff 1.530 set it).
- shard 4 check:library plinth march: #792's, fixed on #792 (fafd69d0/f1ec99d1), now merged in.
- shard 11 check:cull-audit + procgen shards 3/4/5 (seed-10 solve budget, railRaceRoadBounded): same shards red
  on #792's own CI (a9372d3) -> #792's; its engineer asked the coordinator about cull-audit ceilings.
- check:boot-chunk still RED (mine, decision pending). #795 head 75375ef7 still imports tuning/glbAsset statically
  from KeebKerb.ts, so the shared chunk persists after both merge.
- CI on ec22720c (run 47022356238): red shards 3, 4, 6, 11. Shard 6 = boot-chunk (mine, decision pending). Shards 3
  (solids), 4 (tap-dash seed 0, 4.77 s > 4.35 s), 11 (cull-audit) are byte-identical to #792's run on ff9ff98c
  (jobs 143833698491/799/742). Shard 10 render-budget now green. Procgen shards green.
- Preview 88a50ea /arcade loaded headless: HTTP 200, 0 console errors, 0 failed requests; pet chunk + glb fetched;
  wild Keeb-Kerb wandering (qa-screenshots keeb-kerb-pet/preview-88a50ea/arcade-wild-keeb-kerb-{15,40}s.png).
- Served browser check re-run after the emergence change: GREEN (in room 2.5 s, caught 11.6 s, 61 looks clear).
- Waiting on: coordinator's boot-chunk decision (option 1 needs KeebKerb.ts re-exports, #795's dir).

## boot-chunk FIXED via #795's figure kit (coordinator decision, 3 Dec)
- Merged #795 ddaf8e45 (1ea7fc50). Pet now: pets.ts FIGURE_KIT = chunkPart('src/minigames/keebKerb/figureKit.ts');
  keebKerbPetFigures(kit, asset) takes the kit as an argument (Node passes `import * as figureKit`).
  art/models/keebKerbPetFigure.ts deleted + its LAZY_MODULES entry (2e2dbad7).
- check:boot-chunk exit 0 ("1 lazy kit(s) each one chunk"). RED proof: value import of TUNING from tuning.ts in
  pets.ts -> exit 1 "tuning.ts is in the boot set" (clause 1). Restored.
- Green after: tsc, typecheck:test, check:assets, check:backpack-peek, vitest arcade (22).
- NEVER value-import glbAsset/glbFigure/tuning/personas JSON outside the kit: it splits them out again.
- STOPPED 3 Dec (Jim halted all agents). State at stop: head pushed; boot-chunk fixed locally via #795's figureKit
  (open until CI confirms on this head). Served browser check through the kit GREEN locally (catch 155.7 s / 68 presses
  on a loaded Mac; CI shard 12 on ec22720c caught in 8.9 s; budget CHASE_MS 240 s — watch for slowness, not seen in CI).
- Next on resume: wait for CI on this head; expect only #792's reds (solids shard 3, tap-dash shard 4, cull-audit
  shard 11); send the coordinator the head sha once boot-chunk is green in CI.

## Resumed 4 Dec: merged #795 e9d597ab and #792 8c25a28e + 54ad4795 (all contain main 893e23ca), rerere OFF
- 307b2d49: #795 merge. package.json rebuilt three-way from parsed step lists (tool:
  scratchpad/pet-801/tools/mergescripts.mjs, controlled on ec22720c: good=exit 0, dropped step=exit 1).
  shard-12 = static-freeze, dom-churn, keeb-kerb-pet, map-indoors-rooms, tap-open-ground-1.
  World.ts: main's wayOut loop; Hotel.ts: both imports; invariants.ts: both new invariants + list entries.
- 638c1f93: #792 8c25a28e (arcade gained wayOut; took theirs, dropped my interim doormat push).
- 1445d237: #792 54ad4795 (suite crystal cluster fix), clean.
- Local green on 1445d237: tsc, typecheck:test, check:boot-chunk ("1 lazy kit(s) each one chunk").
- #792-owned reds to expect: station bench march (#807/#826), tap-dash seed 0 (decision pending). Suite wedge and
  cull-audit should now be fixed by #792's 54ad4795 / 1e275092 — confirm on CI.
- 94cdcbaa: #792 b3a4f4b5 (routes round the ferris deck) merged, clean. All of main 893e23ca, #795 e9d597ab,
  #792 b3a4f4b5 are in #801.
- CI on d5e6e082 (superseded): green shards 1,4 (tap-dash now passes),5,6 (boot-chunk),10,11 (cull-audit), all
  procgen; red shard 3 = check:exits only (chain stops there, so solids never ran in CI).
- #792-owned reds, each reproduced IDENTICALLY on #792's own head b3a4f4b5 (scratch worktree, removed):
  1. check:exits: hotel.suite exit (-610.75, 1372.25) put down at (-610.02, 1372.93), walks at most 1.48 m
     (new with #792's 54ad4795 crystal-cluster move; same on 54ad4795 alone).
  2. check:solids: station bench (40.6, -44.4), 68° at 0.05 m: 0.31 m into it (#807/#826).
  3. check:solids-park: park wedge, run-and-jump from (22.18, -3.34, -31.97) lands at /spawn?pos=23.6,-3.44,-31.7.
  4. check:solids-park: station canopy (41.8, -44.5): least room 2.74 m vs tallest child 2.97 m.
  5. check:solids-park: station bench (40.6, -44.4) step-up, 1 of 5 walks.
  Suite jump wedge (old shard 3) is FIXED by #792's 54ad4795.

## Review round 1 (4 Dec, comment 7413715631): changes requested, QA passed
- 800e3e4e FIX 1 DONE: WIDTH_CAPPED_PETS (pets.ts) is the cap's owner; checkPetHeightParity fails a capped pet wider
  than the widest uncapped one, and any uncapped pet off PET_RENDER_HEIGHT. Gondola measures Keeb-Kerb's row off
  createPet (script now needs the TS resolver --import). Red with cap removed: assets exit 1 (1.744 m, 0.510 over
  the puff's 1.234); gondola exit 1 (side reach 1.922 / 1.8). Green restored.
- 0e92f482 FIX 2 DONE + nits: test clause 4 asks arcadeFloorClear about stand spots (centre + 16-ring at 0.99 r),
  doorway centre, doorway mouth (31 x 1.21 m) from their own owners; control 984/1053 open. Red: cabinets-only
  454 allowed; no doorway box 282; no stand discs 31. planRadius = radial reach over rest + 16 phases of full bolt,
  cached per kind (keebKerb 0.698, was 0.617). WildPets.out carries height; test reads it. CREATURE_HEIGHT comment.
- FIX 3 IN PROGRESS: petStatue (interior.ts, module-level) owns a statue = Group 'hotel.petStatue.<kind>' with
  plinth disc (0.95, top 0.4) + pet disc (visibleReachXZ, floor to 0.4 + measurePosedTop top, topHalf measured,
  all < FOOT_HALF_WIDTH). measurePosedTop added to measuredTop.ts (skin + instances; measureTop untouched).
  check-hotel: probe 34 (walk from 2.5 m + hop from 1.75 m, 5 bearings, every frame; control = open floor 3 m out);
  retired the 'Floor 50 pet plinth' mustBeMountable entry (nobody fits beside a pet on its plinth).
  73df2ff4 FIX 3 DONE: check:hotel exit 0 (60 marches, closest 1.286 vs 0.666+0.62; control 0.058 m; corridor 374
  cells reachable, 0 pockets, 230 doorway marches 0 short). Red without the pet disc: 60/60 inside. Marches zero
  trapBody.velocity first (standBody keeps speed: slid 0.83 m). Local: check:solids/check:exits only #792's known
  reds (station bench 0.31 m; suite exit 1.48 m); wild-pets-catch 18/18; check:boot-chunk ok; tsc + typecheck:test 0.
  PR body draft: scratchpad/pet-801/pr-body-draft.md (needs the CI section for the new head).
- Then: PR body nits (roof seeded order changed; sleeping 0.83 x 1.234 x 0.999 in the table; radius 0.70;
  appears on frame one), push, CI (expect only #792's reds above), load preview /arcade, hand back sha + preview.
- f8cc85b9: merged #792's 6dee7aa3 (rerere off; one conflict in check-exits.mts' sweep note: theirs + my 2d stderr).
  check:exits now GREEN locally and in CI. CI on f8cc85b9: all green except shard 3 = check:solids station bench
  (40.6, -44.4) 0.31 m (#792's, #807/#826/#832). Preview pr-801-f8cc85b /arcade loaded headless: 200, 0 errors,
  0 failed requests; shots on qa-screenshots keeb-kerb-pet/preview-f8cc85b/. PR body updated (all review nits).
  Handed back to the coordinator. NOTE zsh: "$C:refs/..." eats ':r' — write "${C}:refs/...".

## Review round 2 (4 Dec, comment 7416967350): changes requested — a hop strands her between statues
- 109037b9 DETECTOR, red on f8cc85b9's geometry (plinth r 0.95, pitch 3.0, 1.11 m between solids):
  probe 34 hops into every gap from its mouth (0/±15°) + after every statue hop, walkOutOf must succeed -> 15/45
  stranded, e.g. ripika|keebKerb /spawn?pos=-594.00,0.00,1116.92 (the reviewer's spot). probe 33 now hops from
  every 'out' cell toward each non-out neighbour (edge hops) -> corridor 80 ways in, e.g. local (-5.99,0,-3.08).
  KEY: walkOutOf was 16 even world headings; at 67.5° she slid out over a plinth step, which no key does. It is now
  the 8 arrow-key ways along trapCamera.right/forward (driveBody's own mapping). Control pen still traps 17.
  standBody now zeroes velocity itself.
- 3cddf1ae FIX: STATUE_GAP = 2*PLAYER_RADIUS + 0.16; pitch = 2*plinth + gap = 3.3 m (row ±8.25, doorways pass).
  footprint = max(plinth, reach) by construction; probe 34 asserts reach <= registered keep-out (red with 0.6 m:
  kitten .664 mouse .642 puff .642 ripika .671 keebKerb .666; bunny .460 not flagged). mustBeSolid finds the
  statue by name (was a typed -7.5). Green: narrowest 1.40 m, 0/45 stranded, corridor 364 edge hops 0 trapped.
- 8554b9e4: measurePosedTop folded into measureTop (getVertexPosition + instances). Library's 4 builders identical.
- 0a652226: merged #795 5f3f1447 (= main b4b8b4be #834 'colliders that lean'), clean, script/check sets intact.
- e0e39b6d: #834's triangleSoup refused skinned meshes -> check:collider-fit threw on the Keeb-Kerb glb. Taught it
  getVertexPosition. collider-fit then: 30 kinds over baseline, ALL #792's arcade — identical list on #792 6dee7aa3
  + main b4b8b4be without this branch (scratch worktree, removed). This branch adds 112 solids, none over.
- Local on e0e39b6d: tsc 0, typecheck:test 0, check:hotel 0, check:library 0, check:exits 0, arcade test 5/5;
  check:solids only the station bench (#792's). Next: PR body, CI, preview, hand back.
- #792 MERGED to main as squash 1b411321 (tree == #792's final 1205ca04, 0 diff lines). PR base is now main.
  A direct merge of the squash conflicts on 36 files (AA: #792 carried #795 only up to 63fff181; #795's head has
  ~25 commits since, incl. ddaf8e45 the figure kit #801 needs) — so instead: 6e5399e9 merged 1205ca04 WITH history
  (clean, changed nothing), then 4d5a79c7 merged main -s ours (its tree is 1205ca04's). Tree == 538884ee (0 lines).
  Audit: every file in `git diff origin/main...HEAD` (66, 0 deleted) has a non-merge commit in 1205ca04..HEAD;
  parsed scripts: none lost vs ours/main/#795, all 34 && chains' steps present (check: 18).
  Main's shard 3 is red on four station/bridge traps until an exemption PR lands (coordinator, 4 Dec).
- 18:22Z CI on 68623c8f was cancelled mid-run (with other PRs' runs; queue management, not a newer push of mine).
  Meanwhile main -> 6c92ac0d (#826 train/Player) and #795 -> 96b65be8 (merged main 1b411321). Merged #795 96b65be8
  (clean; only change: dedupe of #792's 2nd KeebKerb.ts in boot-chunk's LAZY_MODULES, still listed at line 97) then
  main 6c92ac0d (clean). Scripts/chains intact; 3-dot audit clean (66 files, 0 deleted, all explained).
  On the merged head: tsc 0, typecheck:test 0, check:hotel 0, check:exits 0. Detector re-proved red on the new Player
  with the old 3.0 m pitch (STATUE_GAP = 3.0 - 2*plinth): probe 34 15/45 stranded, probe 33 corridor 80 ways in.
- bed8e0c0: CI run 47399593564 CANCELLED BY THE COORDINATOR to let #841 (turns main green) through first.
  WAIT for the coordinator to say #841 merged; then merge main (rerere off, parse scripts, 3-dot audit), push
  -> fresh CI. Local on bed8e0c0: tsc, typecheck:test, check:hotel, check:exits, check:library all 0;
  collider-fit = main's own 30 arcade kinds (identical to #792+main), none of ours. PR body round 2 published
  (scratchpad/pet-801/pr-body-r2.md has @@SHA@@/@@CI@@ placeholders for the CI section).
  Preview: none newer than 518ef02 (preview job never ran on cancelled heads). Corridor evidence: /hotel-suite,
  hold ArrowUp+ArrowLeft ~2.3 s -> mid-row; scratchpad/pet-801/preview-r2/walk.mjs (headless, swiftshader).
- #841 merged (main 8ba10e08: check:solids exemptions + re-taken collider-fit baseline). Merged main (clean, rerere
  off, scripts intact, 3-dot audit clean). Local: check:collider-fit OK (728 kinds, all within baseline, 0 loose;
  statues measured under kind `hotel`, corridor side 0.059 m); check:solids OK (station bench exempt by #841).
  Pushed for the fresh CI run the coordinator asked for. Next: CI green -> preview -> hand back sha + preview.

## STOPPED 4 Dec on Jim's order (all agents halted for his Keeb-Kerb feedback) — where #801 stands
- Code head 531ae71f = round-2 fixes + main 8ba10e08 (#841) + #795 96b65be8. Base: main. Draft PR, never merge.
- Review round 2 (comment 7416967350) is ADDRESSED in code, all proven red then green (details above):
  detector (probe 34 gap hops + walk-away, probe 33 edge hops, walkOutOf = 8 arrow-key ways), STATUE_GAP pitch
  3.3 m, footprint = max(plinth, reach) asserted, measurePosedTop folded into measureTop, triangleSoup reads
  skinned meshes (collider-fit no longer dies on the Keeb-Kerb glb).
- Local on 531ae71f's tree: tsc, typecheck:test, check:hotel, check:exits, check:library, check:collider-fit,
  check:solids all exit 0.
- CI: run 47411412612 on 531ae71f was still QUEUED (0/46) when stopped; this handoff push supersedes it. NO CI
  result yet on any round-2 head, and NO preview newer than 518ef02 (the preview job never ran).
- PR body: round 2 published; its CI section still says "held for #841" — replace it from
  scratchpad/pet-801/pr-body-r2.md (@@SHA@@ / @@CI@@ placeholders) once CI reports.
- Nothing of mine running: no dev server (5861 free), no browser, no background job, scratch worktree removed.

## Next steps on resume
1. git fetch; merge main and #795's head if they moved (rerere OFF; parse package.json scripts + every && chain
   vs ours/main/#795; `git diff origin/main...HEAD` audit: every file explained by a non-merge commit, none
   deleted). If #795 merged into main as a squash, merge #795's final head WITH HISTORY first, then main.
2. Push; let CI run (dispatch `gh workflow run ci.yml --ref feat/keeb-kerb-pet-799` only if no pull_request
   run appears). Expect green: #841 exempts the station bench; collider-fit baseline holds all 728 kinds.
3. Pull the preview URL from the PR's newest "Deploy PR preview" comment; load headless (playwright-core,
   swiftshader): `/arcade` (wild Keeb-Kerb) and `/hotel-suite` + ArrowUp+ArrowLeft ~2.3 s (corridor statues; hop
   into a gap and walk out). Script: scratchpad/pet-801/preview-r2/walk.mjs. Upload shots to qa-screenshots
   (`"${C}:refs/heads/qa-screenshots"` in zsh).
4. Fill the PR body's CI section; hand the coordinator the sha + preview deep links (/arcade, /hotel-suite).

## Resumed 5 Dec: main db6a2536 (#795 squashed as 6cea631d; #844 gamepad, #845, #846 pause menu)
- Merged #795's final head 8463221a WITH history (0 lines changed; its tree == squash 6cea631d), recorded 6cea631d
  with -s ours, then merged main db6a2536 (clean). rerere off throughout.
- Both sides kept: all 12 files #844-#846 touched are byte-identical to main (MiniGameHost ownsPadStartAndBack,
  InputSystem, Hud, keebKerb controls/hud/sim); this branch touches none of them and nothing under
  src/minigames/keebKerb/. PR is now 35 files, all ours. Scripts + 34 chains intact; 3-dot audit clean.
- Local on the merged head: tsc 0, typecheck:test 0, check:boot-chunk ok, check:hotel 0, check:exits 0.
- Next: CI green -> newest preview (/arcade, /hotel-suite + ArrowUp+ArrowLeft) -> PR body CI section -> hand back.

## 5 Dec: Jim said yes; review approved. Merged main 5bbe78e5 (#829 claw machine), rerere off
- Conflicts: package.json (rebuilt from parsed sides; no script changed by both; 4 lines off main's file; every
  script + step of ours/main present), arcade/layout.ts (claw section FIRST, then floor keep-outs — module-load
  order: arcadeFloorKeepOuts() reads ARCADE_CLAW_STAND/ARCADE_CLAW_MACHINE; the machine's footprint added as a
  keep-out; its stand spot already in arcadeStandSpots), check-render-budget (arcade 114 / 106,836 with both,
  = 95/103,620 + 19/3,216; 3 GPU + 3 SwiftShader runs incl. CPU_THROTTLE=4; tris exact, red at 106,835),
  procgenShards (both tests).
- Test clause 4 asks the claw footprint from its own owners, 1 % inside its edge: 0/761 allowed; red with the
  keep-out removed: 289/289.
- Local: tsc, typecheck:test, arcade tests (wildKeebKerb 5, clawGame, arcadeRoom), check:boot-chunk, check:hotel,
  check:served-claw-machine (desktop + phone), check:render-budget ONLY=arcade, test:procgen 62 files / 2299 tests:
  all exit 0. Pushed; the coordinator merges on green CI on this head.

## CI on 5688e7b0 (run 47554999283): red in shards 12 and 4 — 5 Dec evening
**Shard 12 (`check:keeb-kerb-pet-browser`), ROOT CAUSE (in the instrument), FIXED in 59067aa2 + 7801d68a:**
the check's clicks reached chips it never meant, and put her in a game that holds her for the rest of the 240 s.
- Creature hidden behind the claw machine: a click on its middle selects the machine (the ray hits its pick box
  first). The machine's "Play" chip hangs above its top, where the hidden creature is drawn, so the next click
  lands on Play and starts the claw game. Repro: `scratchpad/pet-801/freeze-repro.mts` (creature held at room
  (1.25, -2.75), her at the arrival).
- A "Catch it!" found by the locator turned into the cabinet's "Play" under the pointer as she walked into its stand;
  the press opened the Keeb-Kerb mini-game.
- Fix: `guardAim` (capture-phase guard: a click reaches only the canvas, or a "Catch it!" chip; withheld presses printed
  by aim and target); she clicks the creature only where `Selection.pickRay` would pick it; the walk fans round
  obstacles to open floor; fail at once if she is ever playing the claw machine or a mini-game. Steps 5 and 6 now run
  only after a catch, because CI's "caught, yet still in the room" lines were follow-ons of the timeout.
- Mutation proof: start the claw game at the beginning of the chase. Result: "FAIL she ended up playing the claw machine mid-chase".
- a4bcabae: "Catch it!" is offered only when the chip is pressable (row shown, elementFromPoint is the chip). A put-away
  row (`.action-chips[data-show='false']`: opacity 0, pointer-events none) keeps stale buttons that Playwright calls
  visible. The old check "pressed" those by tapping the park through them. With the guard they were withheld 98 times
  in CI on 7801d68a, and 251 times in one local run. After the fix: 6/6 local runs caught it in 4.5 to 5.3 s, with 0 withheld.
**Shard 4 (tap-dash seed 0, 4.37 s against 4.35 s): ROOT CAUSE (engine, latent on main), FIXED in c3d245ac.**
- No dash got slower. The routes are drawn from Math.random seeded BEFORE `buildHeadlessPark`, and three.js spends
  that stream on UUIDs (167,592 draws for seed 0), so the combination drew a new 271.8 m route,
  (59.54,-49.64) to (-11.34,50.40).
- That route crosses a 0.33 m kerb at (25.5, -38.35), up a slope. A dash stride began 0.81 m from the kerb's face, and
  STEP_LOOKAHEAD (0.72) did not see it. She ran into it: `Player.blocked`, then a walk for DASH_RECOVER_SECONDS, +0.29 s.
- Fix: `stepLookahead(stride)` in standing.ts. Player passes it, and playerSim mirrors it. tap-dash pins the journey.
  Now 4.03 s. tap-dash is green on all 4 seeds. Red proof: the old lookahead with the stream shifted gives 4.37 s.
- Scratch tools: `scratchpad/pet-801/tapdash-trace.mts` (ONLY=x,z TRACE=fps COUNT=1).
- Locally on c3d245ac: `pnpm run check` exit 0 (on Node 26: `PATH=/opt/homebrew/opt/node@26/bin:$PATH`, because the default
  node is 25.6.1 and check:node fails on it), `test:procgen` exit 0 (2299 passed), tsc and typecheck:test exit 0.
- CI on a4bcabae: shard 12 is green (caught, 1 withheld). Shard 4 was the old tap-dash, as expected. Shard 11 was
  `check:claw-machine-browser` "phone: worst 25.7 ms" against 25.0, with p99 21.4 ms (other runs: 10-13 ms worst). It is
  runner noise: game code is identical to 7801d68a's (12.4 ms there), and the shard took 13m22s, against 7-9.5 min on
  the other runs. The cause is #829's wall-clock frame limit on a shared runner. Reported to the coordinator; not loosened.
