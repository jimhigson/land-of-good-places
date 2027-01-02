/**
 * **Which runner runs which file of the procgen invariant suite.** The one
 * owner: `vitest.config.ts` reads it for `LGP_PROCGEN_SHARD=N`,
 * `procgen-invariants.yml`'s matrix must list exactly `1..PROCGEN_SHARDS.length`,
 * and `check:seed-coverage` proves both by parsing — every `test/**\/*.test.ts`
 * in exactly one shard, every shard in the matrix.
 *
 * ## Why an explicit list and not `vitest --shard`
 *
 * `--shard=i/n` splits by file *count*, in an order nobody chooses. That was
 * fine while every heavy file cost about the same; it stopped being fine when
 * one file cost twenty minutes. On `main` at 7c8faaf0 shard 1 drew
 * `scatterDecoupling.test.ts` (five park builds back to back, 17-23 min on a
 * runner) and ran out of its 22m30s watchdog while shards 2-4 finished in two
 * minutes. So the files are placed by **measured** time.
 *
 * ## The measurements this placement is from
 *
 * CI runs 50546438701, 50552776057 and 50567621313 (19-20 Dec 2026, sixteen
 * seeds over six shards), each file alongside its shard-mates:
 *
 * - each `seed-N` 2.5-5 min, about three at a time per runner; a shard of
 *   four seeds and every small file took 4m50s-7m50s;
 * - `scatterDecoupling-canonical` beside two seeds: 5m20s-6m50s for the shard;
 * - `scatterDecoupling-seed15` beside two seeds: 4m13s-5m13s for the shard;
 * - `railRaceRoadBounded`, `railRaceRefusals` 35-70 s each, and under 10 s
 *   together since they read a shipped park (25 Dec); the rest 11 s or less
 *   (`store/wild-pets-catch`, once ~11 min, is under 2 s now).
 *
 * One park since 25 Dec 2026, until the others are solved again
 * (`SUPPORTED_PARK_SEEDS`), so two shards. **Nothing here shows that the
 * scatter's digest can tell two parks apart meanwhile**: that control is
 * `scatterDecoupling-seed15`'s, which needs park 15 and park 10. It and each
 * `seed-N.test.ts` come back from git with their parks. **When a file gets slow, move it here and say
 * what you measured** — the shard job's log prints each file's time.
 */
export const PROCGEN_SHARDS: readonly (readonly string[])[] = [
  // 1 — the canonical park, built twice at once
  [
    'test/procgen/scatterDecoupling-canonical.test.ts',
    'test/railRaceRoadBounded.test.ts',
    'test/railRaceRefusals.test.ts',
  ],
  // 2 — the park, and everything that takes seconds or less
  [
    'test/procgen/seed-5.test.ts',
    'test/store/wild-pets-catch.test.ts',
    // Who plays with what, and the device screen's state: milliseconds.
    'test/setup/playSetup.test.ts',
    'test/setup/deviceBoard.test.ts',
    'test/setup/presence.test.ts',
    // Two markers on "Who's playing?", and player two's own saved character: milliseconds.
    'test/setup/slotMarkers.test.ts',
    'test/setup/secondCharacter.test.ts',
    // The view scopes (the seam the four tracks below build on): milliseconds.
    'test/multiplayer/viewScope.test.ts',
    // mp/s1-views: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/occupied.test.ts',
    'test/multiplayer/crowdTwoPlayers.test.ts',
    'test/multiplayer/dayNightGolden.test.ts',
    'test/multiplayer/viewRig.test.ts',
    // mp/s1-doors: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/occupancy.test.ts',
    // The headless park, built once: about ten seconds.
    'test/multiplayer/twoInARoom.test.ts',
    // mp/s1-doors-big: its new test files go under this line, and nowhere else in this list.
    // The headless park again, about ten seconds each.
    'test/multiplayer/twoInTheCastle.test.ts',
    'test/multiplayer/twoInTheHotel.test.ts',
    // mp/s1-halves: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/findArrow.test.ts',
    'test/multiplayer/findTarget.test.ts',
    'test/multiplayer/doorToward.test.ts',
    'test/multiplayer/paneBoxes.test.ts',
    'test/multiplayer/labelsPerView.test.ts',
    'test/multiplayer/viewOnly.test.ts',
    'test/multiplayer/rainbowPerView.test.ts',
    'test/multiplayer/sessionWipe.test.ts',
    'test/multiplayer/chipsInHalf.test.ts',
    // mp/s1-together: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/togetherRule.test.ts',
    'test/multiplayer/together.test.ts',
    // mp/s2-seam: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/parkPlayers.test.ts',
    // The headless park again, about ten seconds.
    'test/multiplayer/actionsForEach.test.ts',
    // mp/s2-park: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/parkForEach.test.ts',
    'test/multiplayer/chipsTogether.test.ts',
    'test/multiplayer/stageFloors.test.ts',
    // mp/s2-rides: its new test files go under this line, and nowhere else in this list.
    // The headless park again.
    'test/multiplayer/ridesForEach.test.ts',
    // mp/s2-stalls: its new test files go under this line, and nowhere else in this list.
    // The headless park again, about ten seconds.
    // No park: milliseconds.
    'test/multiplayer/booths.test.ts',
    'test/multiplayer/hintWords.test.ts',
    'test/multiplayer/paneMouse.test.ts',
    'test/multiplayer/stallsForEach.test.ts',
    // mp/s2-menus: its new test files go under this line, and nowhere else in this list.
    'test/multiplayer/menusForEach.test.ts',
    // mp/s2-castle: its new test files go under this line, and nowhere else in this list.
    // The headless park again, about fifteen seconds.
    'test/multiplayer/castleForEach.test.ts',
    // Castle's own chips-in-one-picture cases: named apart from the park's file of the same name at the join.
    'test/multiplayer/chipsShare.test.ts',
    'test/multiplayer/rideLookMouse.test.ts',
    // mp/s2-hotel: its new test files go under this line, and nowhere else in this list.
    // The headless park again, about ten seconds.
    'test/multiplayer/bothInTheHotel.test.ts',
    // Pure: her wardrobe's doors with two children in the suite. Milliseconds.
    'test/multiplayer/wardrobeForBoth.test.ts',
    // mp/s2-houses: its new test files go under this line, and nowhere else in this list.
    // The headless park again, about ten seconds.
    'test/multiplayer/housesForEach.test.ts',
    // Pure: the mouse kept out of a panel in another child's half.
    'test/ui/mouseIsHers.test.ts',
    // mp/s2-touch: its new test files go under this line, and nowhere else in this list.
    // Whose a finger is with two players, and whose pause: milliseconds.
    'test/multiplayer/touchHalves.test.ts',
    // A controller that goes away in play and comes back, over the two-player input rig: milliseconds.
    'test/multiplayer/padsInPlay.test.ts',
    // Player one's own part of the screen, for what is still the page's (the stall keeper's talk): milliseconds.
    'test/multiplayer/ownPart.test.ts',
    'test/attemptError.test.ts',
    'test/attemptStages.test.ts',
    'test/coplanar/sweepControls.test.ts',
    'test/coSolve.test.ts',
    'test/joinedWalls.test.ts',
    // Balloons on their strings, on their own: milliseconds.
    'test/entities/balloonBunch.test.ts',
    // Her smooth shapes for a close-up, in everything she can wear: a second or two.
    'test/closeUp.test.ts',
    // The wind, an hour of it, and balloons out in it: a second.
    'test/wind.test.ts',
    // Every food eaten through, on its own.
    'test/entities/chipHeap.test.ts',
    'test/entities/chipStallRoom.test.ts',
    'test/entities/chipSauces.test.ts',
    'test/entities/eating.test.ts',
    // Her face after spicy sauce, a dozen meals at thirty frames a second: seconds.
    'test/entities/spicyFace.test.ts',
    'test/deterministicMath.test.ts',
    'test/core/rayMeets.test.ts',
    'test/core/outOfSight.test.ts',
    'test/core/tooSmall.test.ts',
    'test/core/carryLevels.test.ts',
    'test/core/instancePack.test.ts',
    'test/modelFile.test.ts',
    'test/geo/claimSurface.test.ts',
    'test/stars/stars.test.ts',
    'test/stars/show.test.ts',
    'test/stars/places.test.ts',
    'test/stars/room.test.ts',
    'test/weather.test.ts',
    'test/snowballs/snowballs.test.ts',
    'test/input/held-zoom.test.ts',
    'test/parade/personality.test.ts',
    'test/parade/trail.test.ts',
    'test/geo/core.test.ts',
    'test/geo/types.test.ts',
    // The one outdoor park coordinate on the sphere (stage 0): pure maths, milliseconds.
    'test/geo/parkPoint.test.ts',
    'test/groundClaims.test.ts',
    'test/input/sub-frame-tap.test.ts',
    // A selfie's file name, the way it is saved on each device, and its light: milliseconds.
    'test/selfie/selfie.test.ts',
    // Her arm and the phone in her hand, both arms, standing and in the wheelchair, on a slope: milliseconds.
    'test/selfie/phoneArm.test.ts',
    // The ways a selfie's camera can come in: milliseconds.
    'test/selfie/clearSwing.test.ts',
    // The black bands of a selfie on an upright phone, and how long her arm looks all the way in: under a second.
    'test/selfie/bands.test.ts',
    // The Selfies page: what each photo is, and what an old save keeps: milliseconds.
    'test/selfie/selfiePage.test.ts',
    // Any press skips a found baby snake's close-up, and none of it reaches her: milliseconds.
    'test/input/any-press.test.ts',
    // The sauces' keys, claimed and given back: milliseconds.
    'test/input/claimed-keys.test.ts',
    // One player's controls answer a long script as they did before they were split for two: under a second.
    'test/input/no-argument-same.test.ts',
    // Two players' controls over one machine's devices, a pad each by index, and a player fed by frames: milliseconds.
    'test/input/two-players.test.ts',
    'test/input/pad-assignment.test.ts',
    'test/input/remote-source.test.ts',
    'test/store/drawn-spaces.test.ts',
    // Her way ahead as her line reads it (pets give way): pure geometry, milliseconds.
    'test/parade/herWay.test.ts',
    // A pet with nothing to do stands still, whatever the frame rate: a second or so.
    'test/parade/petsStandStill.test.ts',
    'test/parade/offTheStage.test.ts',
    'test/input/text-entry-guard.test.ts',
    'test/input/tilt-permission.test.ts',
    'test/input/wheel-zoom.test.ts',
    // A second finger steers while the first holds the jetpack's button: milliseconds.
    'test/input/steer-while-holding.test.ts',
    // A resting finger does not lose her the tap, and two that move still zoom: milliseconds.
    'test/input/smart-multi-tap.test.ts',
    // Each finger belongs to the view it came down in: milliseconds.
    'test/input/pointer-views.test.ts',
    // The mouse's cursor and a click are one decision: milliseconds.
    'test/input/click-intent.test.ts',
    'test/adaptiveResolution.test.ts',
    // Where two players' pictures go on the one canvas: arithmetic, milliseconds.
    'test/multiplayer/viewLayout.test.ts',
    // A view aimed at its own pixels, and the screen shared out and given back: milliseconds.
    'test/multiplayer/renderView.test.ts',
    'test/multiplayer/playerSessions.test.ts',
    'test/multiplayer/deviceSplit.test.ts',
    'test/multiplayer/busArrival.test.ts',
    'test/lazy/lazyRooms.test.ts',
    // The castle's door on a real `Building` over the checked-in park: ~4 s.
    'test/lazy/castleDoor.test.ts',
    // The banquet's crowd shares the park crowd's far levels: milliseconds.
    'test/lazy/crowdLodTwins.test.ts',
    'test/lazy/hotelKitSplit.test.ts',
    'test/bridgeJoints.test.ts',
    'test/needlessRibbons.test.ts',
    'test/parkChangingSwitches.test.ts',
    'test/season.test.ts',
    'test/parkSolveBounded.test.ts',
    'test/parkSolveNudge.test.ts',
    'test/geo/boundaryDistance.test.ts',
    'test/procgen/acceptedPark.test.ts',
    'test/procgen/pooledAttempts.test.ts',
    'test/procgen/gridAxes.test.ts',
    'test/procgen/pavingLegibility.test.ts',
    'test/spookyJumpscare.test.ts',
    'test/keebDinner.test.ts',
    'test/keebDinnerFits.test.ts',
    'test/keebPie.test.ts',
    'test/keebStories.test.ts',
    'test/pickBox.test.ts',
    // A drawn solid is where its mesh is, on the physics world and the bare planet: milliseconds.
    'test/collision/drawnSolids.test.ts',
    // The plate a drawn floor is read through, no world at all: milliseconds.
    'test/collision/drawnPlate.test.ts',
    // A hop beside a box leaning with the planet, a few hops of her body on the bare planet: milliseconds.
    'test/collision/radialFallBesideLean.test.ts',
    // A hop beside a plumb box is set down where it took off (#842): a few hops of her body, milliseconds.
    'test/collision/plumbBesideRadialHop.test.ts',
    // A step is a step wherever on the planet she walks at it (#842): her body on the bare planet, milliseconds.
    'test/collision/stepAnywhere.test.ts',
    // Off a carriage's far side 68 m out into a slot she does not fit (#842): her body on the bare planet, milliseconds.
    'test/collision/dropCarried.test.ts',
    // A hop walking down a ramp comes down (the fall stop's other half): milliseconds.
    'test/collision/hopDownhill.test.ts',
    // A gap or ledge she does not fit is never somewhere she is left (#840's review): her body on the bare planet, milliseconds.
    'test/collision/refusedDrop.test.ts',
    'test/store/library-card.test.ts',
    // The fountain's axolotl caught, saved and loaded again (#1070): milliseconds.
    'test/store/fountain-axolotl.test.ts',
    'test/store/pool-waves.test.ts',
    'test/store/keeb-kerb-keychain.test.ts',
    'test/arcade/arcadeRoom.test.ts',
    'test/arcade/wildKeebKerb.test.ts',
    // The claw machine's own game, pure state: milliseconds.
    'test/arcade/clawGame.test.ts',
    'test/viewWarmup.test.ts',
    'test/shadowBox.test.ts',
    'test/shadowJoin.test.ts',
    // Keeb-Kerb's card moments on browser-shaped frames (#855): milliseconds.
    'test/arcade/keebKerbCards.test.ts',
    'test/store/live-look.test.ts',
    'test/store/shirts-save.test.ts',
    'test/store/shirt-number.test.ts',
    'test/store/bag-off-the-number.test.ts',
    // Her own T-shirt: the drawing, how it is packed, and the save it is in: milliseconds.
    'test/drawShirt/sketch.test.ts',
    'test/drawShirt/drawing-save.test.ts',
    'test/drawShirt/true-shape.test.ts',
    'test/drawShirt/shirt-button.test.ts',
    'test/drawShirt/shirt-shot.test.ts',
    'test/entities/crowdClothes.test.ts',
    'test/entities/eli.test.ts',
    'test/entities/skirt.test.ts',
    'test/entities/shirtRim.test.ts',
    'test/entities/hatColours.test.ts',
    'test/store/overlay-pause.test.ts',
    'test/store/save-flags-round-trip.test.ts',
    'test/store/save-migration-ripika.test.ts',
    'test/store/save-place-carries-forward.test.ts',
    // A repeat is told to nobody, so no card: milliseconds.
    'test/store/collect-repeat.test.ts',
    // A backpack-days save loads with nothing lost and everything usable from the Cute-o-dex: milliseconds.
    'test/store/dex-shelf-migration.test.ts',
    // The 3D Cute-o-dex shelf's layout and its scrolling, pure arithmetic: milliseconds.
    'test/ui/dexHints.test.ts',
    'test/ui/dexShelfLayout.test.ts',
    'test/ui/dexShelfScroll.test.ts',
    // Where the telly, its remote and its subtitles go on the screen, pure arithmetic: milliseconds.
    'test/ui/tvLayout.test.ts',
    // The action button's priorities, on the real router, selection and chips (#1058): milliseconds.
    'test/ui/actionPriority.test.ts',
    // The menu of pets in her backpack, by key, pad and press: milliseconds.
    'test/ui/petMenu.test.ts',
    'test/ui/parkMapGlide.test.ts',
    // What the mouse points at, and what a click on it does: milliseconds.
    'test/ui/mousePointing.test.ts',
    'test/ui/keepersTalk.test.ts',
    // Her wheelchair survives a save round trip, and an older save loads without one: milliseconds.
    'test/store/wheelchair-save.test.ts',
    // Five save slots, and a real pre-slots save is slot 1 with nothing lost: milliseconds.
    'test/store/save-slots.test.ts',
    // Two children, a store and a save each, and one park's clock between them: under two seconds.
    'test/store/character-stores.test.ts',
    'test/store/two-players-save.test.ts',
    // What is drawn on a child is from her own store: milliseconds.
    'test/entities/wornByWhom.test.ts',
    // Nothing handed to a character as her store that cannot be one, scripts/ included: six seconds, reading 2,000 files.
    'test/store/store-argument.test.ts',
    // Her glasses' frame and lens colours ride the save, and older saves still load (#1027): milliseconds.
    'test/store/glasses-colours.test.ts',
    'test/library/pageCurl.test.ts',
    'test/library/binding.test.ts',
    'test/library/owlBook.test.ts',
    'test/library/long-book.test.ts',
    'test/library/big-reader.test.ts',
    'test/library/chapter-books.test.ts',
    'test/library/faces-on-heads.test.ts',
    // Every path a build answers, the list the boot asks before it waits for a newer build: milliseconds.
    'test/deepLinkPaths.test.ts',
    // The pets' wardrobe keeps every authored garment it shows inside its own sides: under a second.
    'test/hotel/pet-wardrobe-holds-its-clothes.test.ts',
    // Her own wardrobe holds the game's clothes as they are now, made again and compared: about a second.
    'test/hotel/wardrobe-holds-her-clothes.test.ts',
    // What the eye in the balloon basket sees, raycast on the model, portrait and landscape: about a second.
    'test/balloonEye.test.ts',
    'test/world/skyline.test.ts',
    // mp/s3-pause: each child's own pause, the controllers and the screens before the park. Milliseconds each.
    'test/multiplayer/pausePresses.test.ts',
    'test/input/every-pad.test.ts',
    'test/multiplayer/otherDevice.test.ts',
    'test/multiplayer/fingerSides.test.ts',
    'test/multiplayer/parkPress.test.ts',
  ],
];

/** The suite's files, as `vitest.config.ts`'s `include` matches them. */
export const PROCGEN_SUITE_GLOB = 'test/**/*.test.ts';

/**
 * Every way the shard map can disagree with the files on disk: a file in no
 * shard (it would never run in CI), in two (it would run twice), or a listed
 * file that does not exist. Empty when the map is a partition of `files`.
 */
export function shardMapProblems(files: readonly string[]): string[] {
  const problems: string[] = [];
  const owners = new Map<string, number[]>();
  PROCGEN_SHARDS.forEach((shard, i) => {
    for (const file of shard) owners.set(file, [...(owners.get(file) ?? []), i + 1]);
  });
  for (const file of files) {
    const at = owners.get(file) ?? [];
    if (at.length === 0) problems.push(`${file} is in no procgen shard, so CI never runs it — add it to test/procgenShards.ts`);
    if (at.length > 1) problems.push(`${file} is in procgen shards ${at.join(', ')} — each file belongs to exactly one`);
  }
  for (const file of owners.keys()) {
    if (!files.includes(file)) problems.push(`test/procgenShards.ts lists ${file}, which is not a test file`);
  }
  return problems;
}
