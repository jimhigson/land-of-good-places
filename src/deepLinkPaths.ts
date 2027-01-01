/**
 * **Every path this build answers, in one place** — the deep links
 * (`main.ts`'s `parseDeepLink`, which parses each), the slot picker's own
 * `/slots`, and the park itself at `/`.
 *
 * A leaf, imported by `bootstrap.ts` before the park or the game is loaded, so
 * it may import nothing. That is the point of it: the boot has to know, before
 * it decides whether to start the build it has, whether that build can answer
 * the link it was opened on ({@link pathThisBuildAnswers}).
 *
 * Jim, 21 Dec 2026, on Mac Safari with an older build cached: *"even if I had
 * an older version, it should still work"*. A link that names something newer
 * than the running build — `/balloon` opened on a build from before the
 * balloon — is a link to the newer build, so the boot waits for that build
 * (`updateGateSetup.ts`) rather than starting one that cannot answer it, and
 * never asks "which game?" on the way (`main.ts`).
 */

/**
 * `/slots` — the save-slot picker, on any profile: all five games, or five
 * empty "+" cards on a fresh one. The ordinary welcome-back screen opens by
 * itself whenever there is a game to come back to; this is for reaching it on
 * purpose — with nothing saved, or to look at it after a deep link has played
 * the last slot. A developer's URL like the others, and like them it works
 * against a production build too.
 */
export const SLOTS_PATH = '/slots';

/** `/snowballs` — on the snowy grass with children round her; it snows for it (`world/weather/weather.ts`). */
export const SNOWBALLS_PATH = '/snowballs';

/**
 * `/rail-race` and friends: a URL a developer types to reach a ride under
 * test without walking there.
 *
 * Every entry maps straight to a **stall id**, and that is deliberately the
 * only thing it knows about the ride. Two quite different things can sit
 * behind one: a world ride that `MiniGameHost.boardRide` boards in the park
 * (the Rail Race, the Sky Cruiser — see `Game.ts`'s own wiring of it), or a
 * stall with a curtain mini-game behind it (the Space Ferris Wheel, until it
 * becomes a world ride too). {@link launchGame} tries the ride first and falls
 * back to opening the stall, so adding one here is one line either way — and a
 * ride that later changes from one kind to the other needs no change at all.
 */
export const RIDE_DEEP_LINKS: Readonly<Record<string, string>> = {
  '/rail-race': 'railRacer',
  '/sky-cruiser': 'skyCruiser',
  // The same ride by the name a child reads on it (Jim, 18 Dec 2026: "always
  // call it Skyride"); `/sky-cruiser` stays, for every link already out there.
  '/skyride': 'skyCruiser',
  // …and put just short of the castle as it sets off, to look at what is inside it.
  '/skyride-castle': 'skyCruiserCastle',
  // …or coming home with another car stood in the station, to see it go and let her in.
  '/skyride-queue': 'skyCruiserQueue',
  // `?car=rocket` (or `saucer`, `planet`, `moon`) boards that kind of car.
  '/ferris': 'spaceFerrisWheel',
  // …and stood in front of it, with the whole wheel in view: `FerrisWheelRide.requestStand`.
  '/ferris-wheel': 'spaceFerrisWheelStand',
  // The hot air balloon (Jim, 19 Dec 2026): stood beside its basket on the
  // launch deck and straight in — `BalloonRide.requestBoard`.
  '/balloon': 'hotAirBalloon',
  // …and jumping out of it under a parachute (Jim, 21 Dec 2026): boarded the
  // same way, then out she jumps on her own once it is up over the park.
  '/parachute': 'hotAirBalloonJump',
  // The fireworks (issue #1043): straight into the show, and stood in the
  // picnic area it is watched from — `FireworksShow.requestWatch`, `requestStand`.
  // `?show=keeb` (or `ripika`, `train`) starts it just before that picture in the sky.
  '/fireworks': 'fireworks',
  '/picnic': 'fireworksPicnic',
  // The rollercoaster (#1073): stood on its platform and straight into the train.
  '/rollercoaster': 'fastCoaster',
  // The log flume, the same way.
  '/log-flume': 'logFlume',
  // The fountain, with the axolotl swimming in it to be asked home (#1070): stood
  // beside it — `FountainAxolotlHome.requestStand`.
  '/axolotl': 'fountainAxolotl',
  // Two children with jet packs going up in front of her, for a flight round the
  // park and back; and two setting off on a walk side by side.
  '/jetpacks': 'jetpacks',
  // The same, with one on her own back: hold jump.
  '/my-jetpack': 'myJetpack',
  '/together': 'together',
  // In the snow with some children, to throw snowballs at them.
  [SNOWBALLS_PATH]: 'snowballs',
  // The ginormous slide, whose entrance is on the castle roof — the one ride
  // you otherwise have to climb a building to reach. The second link brings the
  // grown-up along, so the "in front, lying down" half of it can be seen
  // without walking up to invite them first.
  '/slide': 'ginormousSlide',
  '/slide-with-grownup': 'ginormousSlideWithGrownUp',
  // The same ride with a line of companions already hers, so the "everybody
  // down the slide behind her" half (#468, and #507's spacing fix) can be seen
  // without first going and asking animals in the roof garden. Three are
  // granted and four ride — she starts with one from the character creator.
  '/slide-with-pets': 'ginormousSlideWithPets',
  // The steps up to the slide's start, on the castle's roof garden (#1045):
  // stood beside their foot, to look at and walk up. `Building.requestSlideSteps`.
  '/slide-steps': 'slideSteps',
  // The Land Hotel's lobby (#236) — not a ride at all, but exactly the same
  // QA problem the slide had: reaching it means a walk across the park on a
  // layout that is different on every seed. Drops her just inside the front
  // door, key not yet given, so the whole check-in flow is testable.
  '/hotel': 'hotelLobby',
  // The keychain stall (#119/#225) — a garden cart on a layout that
  // reshuffles per seed, the same QA problem the hotel and the slide have.
  // Teleports her to the stand point; the rack itself is the picker, so
  // standing there is all "opening" it ever takes — see
  // `KeychainShop.requestOpen`.
  '/keychain-stall': 'keychainStall',
  // The chips stall's counter.
  '/chips': 'chipStall',
  // …the same, as it was first shared.
  '/chip-sauces': 'chipStall',
  // The face-painting stall's picker, open, with her at the counter — the
  // same per-seed hunt as the keychain stall. Shows the designs as pictures of
  // a painted face (`ui/thingIcon.ts`).
  '/face-paint': 'facePaintStall',
  // Drawing her own T-shirt (`drawShirt/DrawShirt.ts`), over the park; done, she has it on.
  '/draw-shirt': 'drawShirt',
  // …and in front of the stall in the mall where she can.
  '/shirt-stall': 'shirtStall',
  // A guest-floor bathroom (#281, every floor gets one) — same QA problem
  // again, and worse: reaching one on foot means the lobby, the stairs *and*
  // the corridor first. Drops her at the floor's own "Use" stand spot,
  // facing the pan, so the fixtures and the privacy roof are on screen
  // immediately. `/hotel-bathroom` alone keeps its original Floor 1 target;
  // the own-room rewrite (each bathroom is now a real room, not a nook that
  // always looked the same) adds one link per remaining floor so each can
  // be reached — and QA'd — on its own.
  '/hotel-bathroom': 'hotelBathroom',
  '/hotel-bathroom-lobby': 'hotelBathroomLobby',
  '/hotel-bathroom-garden': 'hotelBathroomGarden',
  '/hotel-bathroom-ocean': 'hotelBathroomOcean',
  // The hotel's breakfast room (#276) — the clipped `.action-chip-row` this
  // was added for lives here and nowhere else. Drops her already seated at a
  // free chair, so the chip row is on screen the instant the park exists
  // rather than after a walk across the hotel and a tap to sit down.
  '/hotel-breakfast': 'hotelBreakfast',
  // The lobby café, sat at the chair "Leave breakfast" used to strand her
  // behind, between the tables and the west wall (Jim, 17 Oct 2026) — the
  // breakfast room above is a different room, and could never show it.
  '/hotel-cafe': 'hotelCafe',
  // The guest suite, fifty storeys up (#273/#278's doorway-clearance fix and
  // #279's bigger bedrooms and pet beds) — same problem again, and worse: the
  // normal way in is a walk across the park *and* the lift *and* reception
  // handing over the key first. Drops her just inside the suite's own
  // corridor door, key check skipped, facing down the hall so the bedroom
  // doors and the lounge doorway are both in view — see `Hotel.enterSuite`.
  '/hotel-suite': 'hotelSuite',
  // Her walk-in wardrobe (Jim, 16 Dec 2026), in her own bedroom in the suite:
  // stood a step in front of it, facing it, the room's bounds hers — one step
  // forward and her clothes open. See `Hotel.requestEnterWardrobe`.
  '/hotel-wardrobe': 'hotelWardrobe',
  // …and already in it, being dressed (Jim, 21 Dec 2026): stood inside it
  // facing out, the view sweeping in to her and her clothes' buttons along the
  // bottom — see `Hotel.requestEnterDressing` and `ui/DressUpScene.ts`.
  '/wardrobe': 'hotelDressing',
  // The suite's big telly (Jim, 20 Dec 2026): sat on its sofa in the lounge,
  // the telly on and the remote up — see `Hotel.requestEnterTv`.
  '/hotel-tv': 'hotelTv',
  // The pets' wardrobe (Jim, 20 Dec 2026), behind her bed in the same room:
  // stood beside it, turned to it, and the first of her pets sent to choose
  // its clothes the moment the line catches up. `?pet=kitten` or
  // `?pets=4` for more than the one a fresh profile starts with.
  '/hotel-pet-wardrobe': 'hotelPetWardrobe',
  // The Spooky House's jump-scare cycle (#293) — same QA problem as every
  // other deep link, and the stall QA had no way to reach without walking a
  // seed-different park first. `spookyHouse` is a curtain mini-game, not a
  // world ride, so this falls to `MiniGameHost.open` the same way `/ferris`
  // does.
  '/spooky-house': 'spookyHouse',
  // The other two curtain games (#749): each is a lazy chunk fetched behind
  // its curtain, and a link straight to it is how that is seen working.
  // Keeb-Kerb's stories: dinner, `/keeb-story?story=tidy` for any one of them
  // (`minigames/keebStories/names.ts`; none named, the next she has to see),
  // and the doormat of his house (Jim, 26 and 29 Dec 2026).
  // `/keeb-dinner?mouth`: only him, large, his mouth opening and shutting slowly.
  '/keeb-dinner': 'keebHouse',
  '/keeb-story': 'keebHouse',
  '/keeb-house': 'keebHouseDoor',
  '/dodgems': 'dodgems',
  '/water-fight': 'waterFight',
  // The Reptile House's front door from outside (issue: Jim, 2 Oct 2026): she
  // stands on its park plot's doormat, the tongue, facing the mouth —
  // `ReptileHouse.requestEnterDoor` / `ReptileHouse.doormat`.
  // The hall itself is `/reptile-house`, its own `DeepLink` kind below.
  '/reptile-house-door': 'reptileHouseDoor',
  // The Reptile House's Tortoise Ride, boarded: into the hall at its stand
  // spot and straight onto the shell — `ReptileHouse.requestTortoiseRide`.
  '/tortoise-ride': 'reptileTortoiseRide',
  // The Library's building from outside (#716): on the plot's doormat at the
  // foot of the steps, facing the door — `Library.requestEnterDoor`. The
  // reading room itself is `/library`, its own `DeepLink` kind below.
  '/library-door': 'libraryDoor',
  // The Library's secret den (#719): just inside its doorway, the bookcase
  // swung open, the baby dragon ahead — `Library.requestEnterDen`. It skips
  // the find (pulling the gold book), so the session is never saved.
  '/library-den': 'libraryDen',
  // The arcade's building from outside (#791): on the plot's doormat, facing
  // the coin-door — `Arcade.requestEnterDoor`. The room itself is `/arcade`,
  // its own `DeepLink` kind below.
  '/arcade-door': 'arcadeDoor',
  // The planetarium from outside. Its room is `/planetarium`, and the show `/star-show`.
  '/planetarium-door': 'planetariumDoor',
  // The Penguin House from outside. Its hall is `/penguin-house`.
  '/penguin-house-door': 'penguinHouseDoor',
  // The castle from outside, at its front door. With `?jetpack=1`, hold jump and
  // fly up onto its roof: `/castle-door?jetpack=1&pets=2`.
  '/castle-door': 'castleDoor',
  // The lift up to each ride's deck (Jim, 25 Dec 2026): stood at its bottom
  // door, facing it — `RideLifts.requestAtLift`. `?wheelchair=1` for her in
  // her wheelchair, who is taken up and down by it on her own.
  '/skyride-lift': 'skyrideLift',
  '/rail-race-lift': 'railRaceLift',
};

/**
 * The deep links that are not a stall's: each its own `DeepLink` kind, parsed
 * by its own entry in `main.ts`'s table — which TypeScript holds to exactly
 * this list, so a path cannot be added to one and not the other.
 */
export const OTHER_DEEP_LINK_PATHS = [
  '/view',
  '/spawn',
  '/bridge',
  '/arrive',
  '/castle',
  '/reptile-house',
  '/library',
  '/book',
  '/arcade',
  '/penguin-house',
  '/planetarium',
  '/star-show',
  '/claw-machine',
  '/keeb-kerb',
  '/map',
  '/selfie',
  '/eat',
  '/cute-o-dex',
  '/invite',
  '/statue',
] as const;
export type OtherDeepLinkPath = (typeof OTHER_DEEP_LINK_PATHS)[number];

/** The park itself, with no path: the one URL that asks "which game?". */
export function isParkRoot(pathname: string): boolean {
  return pathname === '/' || pathname === '';
}

export function isOtherDeepLinkPath(pathname: string): pathname is OtherDeepLinkPath {
  return (OTHER_DEEP_LINK_PATHS as readonly string[]).includes(pathname);
}

/**
 * **Whether this build knows what `pathname` is.** False only for a path that
 * is none of the park, `/slots`, a ride's link or another deep link: a link
 * from a newer build, or a typo.
 */
export function pathThisBuildAnswers(pathname: string): boolean {
  return isParkRoot(pathname) || pathname === SLOTS_PATH || Object.hasOwn(RIDE_DEEP_LINKS, pathname) || isOtherDeepLinkPath(pathname);
}
