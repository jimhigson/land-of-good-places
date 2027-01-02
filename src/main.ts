// First, before anything evaluates a Math function: see core/deterministicMath.ts.
import { loadPerfTools } from './core/perfTools';
import { loadFarShapes } from './boot/farShapesFile';
import { loadPhysics } from './physics/rapier';
import { START_PARTS } from './startParts';
import { fetchTheRest } from './world/laterParts';
import { GLASSES_GLB } from './art/models/glasses';
import { PET_CLOTHES, ownsPetClothes } from './art/models/petClothes';
import { squeezesFrom, type Squeezes } from './art/models/saucePlan';
import { FOOD_IDS, isFoodId } from './entities/food';
import { CAMERA_FACING_YAW } from './core/constants';
import { facePaintToCome } from './art/style/faces';
import type { PlanetariumPlace } from './world/planetarium/Planetarium';
import './core/installDeterministicMath';
import './style.css';
import { Vector3 } from 'three';
// **`import type`, not `import`** — this is the whole reason the ride can cover
// the load. A static import of `Game` pulls in `World`, `paths.ts` and every
// ride's plan module, and each of those solves its route in a top-level
// `const`: four seconds of generation paid before `boot()` runs its first line,
// in front of a blank screen. A type import is erased, so the park's code is
// now fetched and evaluated by {@link loadGame} at a moment of our choosing —
// which is while a bus is on screen. See `boot/parkGeneration.ts`.
import type { Game, GameOptions, Park } from './Game';
import { Engine } from './core/Engine';
import { Loop } from './core/Loop';
import { BusJourney, type JourneyRider } from './world/entrance/BusJourney';
// From `arrivalFlag`, not `ArrivalSequence`, for the same reason: importing the
// sequence drags in `terrain` and `boundary` and solves the park's outline.
import { arrivalIsDue } from './world/entrance/arrivalFlag';
import { JourneyDirector } from './world/entrance/journeyDirector';
import {
  GENERATION_BUDGET_MS,
  OVERRUN_GENERATION_BUDGET_MS,
  ParkGeneration,
} from './boot/parkGeneration';
import { loadingDone, loadingReached, loadingStep, nextFrame, nextTask, type LoadingStep } from './boot/loadingBar';
import { loadPrebuiltPark } from './boot/prebuiltPark';
import type { Slices } from './core/slices';
import { startRecording } from './core/blackBox';
import { showBootFailure } from './ui/bootFailure';
import { listenForFpsKey } from './ui/FpsCounter';
import { showProblem } from './ui/ProblemScreen';
import { OVERRUN_WARMUP_BUDGET_MS, ShaderWarmup, WARMUP_BUDGET_MS } from './boot/shaderWarmup';
import { prepareAudio } from './core/audio';
import { JourneySkip } from './ui/JourneySkip';
import { JourneyTitle } from './ui/JourneyTitle';
import { JourneyWait } from './ui/JourneyWait';
import { JourneyWords } from './ui/JourneyWords';
import { CharacterCreation, DevBadge, SlotPicker, defaultCharacterChoice } from './ui';
import { clothesOf } from './entities/kidLook';
import { FOOTBALL_KITS, isShirtNumber, SHIRT_KINDS, type PlayerState } from './state/types';
import { FLOWER_COLOURS, GLASSES_KINDS, HAIR_STYLES, SECRETS, SELFIES, discoverSecret, grantSelfie, gameStore, walksInParade, type CharacterCreationChoice } from './state';
import { markBookRead } from './world/library/readBooks';
import { giveLibraryCard } from './world/library/libraryCard';
import { DRAGON_FRIEND_SECRET } from './world/library/roomIds';
import { readingSpot } from './world/library/shelfBooks';
import { ALL_CATALOGUE_ITEMS, PENGUIN_SUIT_ITEM, DEX_ITEMS, ownedLazyBodies } from './world/building/shops/catalogue';
import { iconWarmPending, useRendererForIcons, warmIcons } from './ui/thingIcon';
// The number only — `Parade` itself reaches `three` and the whole scene graph,
// and this is the boot entry that lazy-loads `Game` on purpose.
import { MAX_PARADE_VISIBLE } from './entities/parade/paradeCap';
import { saveFlags } from './state/flags';
import {
  clearSave,
  loadSave,
  loadSlots,
  makeSessionUnsavable,
  playableSave,
  type SaveFile,
  type SavedPlace,
} from './state/save';
import { parseClockFraction, parseDegrees, parseSpawnPoint, parseUnitFraction, parseVector3 } from './boot/linkNumbers';
import { askPlaySetup, TWO_SCREENS } from './game/setup/askPlaySetup';
import { forgetSecondCharacter, resumeSecondCharacter } from './game/setup/secondCharacter';
import { forgetPlaySetup, resumePlaySetup } from './game/setup/chosenPlaySetup';
import { playersChosen } from './game/session/deviceSplit';
import { TWO_PLAYERS } from './game/session/twoPlayersPart';
import { guestLook } from './game/session/guestLook';
import { activeSlot, dropSlotIntent, leaveSlotIntent, reloadIntoSlot, setActiveSlot, takeSlotIntent, type SaveSlot, type SlotIntent } from './state/slots';
import { PARK_RESTART, PARK_SEED_ASKED } from './world/parkManifest';
import { forgetParkSeed, parkChangedUnderSave, parkSeedSlot, parkSeedSource } from './world/parkSeedPool';
import { SPACE_GARDEN, SPACE_LIBRARY } from './world/spaces';
import { askForOrientationOnFirstGesture } from './core/input/deviceOrientationLook';
import { BOOKS, bookById, bookCollectionId } from './world/library/books';
import { FOODS, interiorsToPreload } from './world/interiors';
import { ARCADE_CLAW_STAND } from './world/arcade/layout';
import { RIDE_DEEP_LINKS, SLOTS_PATH, isOtherDeepLinkPath, isParkRoot, type OtherDeepLinkPath } from './deepLinkPaths';
import { installChunkImporter } from './world/lazyChunks';
import { askForStory, isStoryName, STORY_NAMES } from './minigames/keebStories/names';
import { KEEB_KERB_ACCENT, KEEB_KERB_ID, KEEB_KERB_LEVEL_COUNT, loadKeebKerb } from './minigames/keebKerb/api';

/**
 * Entry point. Finds the canvas, offers to continue a saved park, shows the
 * character creator when there is nothing to continue, then builds the game
 * and hides the splash.
 *
 * The splash is dismissed on the first rendered frame rather than immediately,
 * so nobody ever sees an empty blue rectangle while the park is being built.
 *
 * **All of this runs before `Game` exists** — deliberately not `Game`-owned
 * overlays like `WhatsNew`. `Player`'s constructor reads
 * `gameStore.get().player` (name, hair colour and style, outfit colour) the
 * moment it builds the kid, so both the save and the character creator have to
 * have finished writing the store before that happens. It also guarantees both
 * finish before the cat-bus arrival sequence (`world/entrance/`) — nothing
 * downstream of `new Game(...)` can run before this does, so by the time the
 * bus is built she is already the character the child just made, and she rides
 * in as herself. (This comment said "whenever that gets wired up" from July
 * until 7 August 2026, which is exactly how long the arrival sat in the tree
 * as dead code — see `world/entrance/ArrivalSequence.ts`.) Her walk-in
 * wardrobe, which changes her clothes mid-session, does not run through here
 * — see `Game.applyClothes`, which rebuilds `Player`'s own model in place
 * instead of coming back through boot.
 *
 * **There are five saved games** (`state/slots.ts`), and the ways a load can
 * go:
 *
 * - **Every start a child makes** opens on "How many players?"
 *   (`ui/StartScreen.ts`), and for two on who has what (`ui/DeviceScreen.ts`).
 *   What follows is the same for one player or two.
 * - **Any slot has a game in it**: the welcome-back screen
 *   (`ui/SlotPicker.ts`) shows all five as picture cards — tap one to carry
 *   on, tap an empty one to start a new game there.
 * - **No slot has a game**: straight into the character creator, exactly as
 *   before slots.
 * - **An unreadable save** — corrupt, or a schema this build cannot migrate:
 *   `loadSave()` returns `null`, which is the same as an empty slot. A fresh
 *   start is always offered rather than a crash or a half-loaded park; see
 *   `state/save.ts`.
 * - **The picker reloaded itself** to play a slot whose park is not the one
 *   this page built: the note it left (`takeSlotIntent`) is carried out at
 *   once, without asking again.
 *
 * {@link DeepLink} below is a developer-only path — `RIDE_DEEP_LINKS`,
 * `/view`, `/spawn` and the rest: a URL typed by hand, not a button a child
 * presses, so it skips the welcome-back screen and plays the **last-played
 * slot** ({@link continueGame}) — there being nobody to *ask* "which game?" is
 * the entire point of pasting the link in the first place. `/slots` is the
 * one that does the opposite: it opens the picker, whatever is saved.
 */
function boot(): void {
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');
  const splash = document.getElementById('boot-splash');

  if (!(canvas instanceof HTMLCanvasElement) || !uiRoot) {
    throw new Error('Land of Good Places: expected #game-canvas and #ui-root in the document.');
  }

  // **Which park this is, said out loud.** A pool of seeds makes every child's
  // park different, which would make "the fence is broken near the ferris
  // wheel" an unreproducible bug report — so the boot names its seed, and
  // `?seed=` on any URL builds exactly that park again. Issue #426 asks for
  // this in as many words, and it is one line at boot.
  console.info(
    `Land of Good Places: park seed ${PARK_SEED_ASKED}, restart ${PARK_RESTART} (${parkSeedSource()}). ` +
      `Reproduce this park with ?seed=${PARK_SEED_ASKED}`,
  );

  // A lazy room retried after a failed fetch is imported again under a fresh
  // URL; the run-time `import()` that does it lives here, outside the park's
  // source closure (`world/lazyChunks.ts`).
  installChunkImporter((url) => import(/* @vite-ignore */ url));
  const intent = takeSlotIntent();
  // A page that opened itself again to play a saved game comes back with the
  // players it left with; any other start is one player until somebody says.
  if (intent) {
    resumePlaySetup();
    resumeSecondCharacter();
  } else {
    forgetPlaySetup();
    forgetSecondCharacter();
  }
  const save = playableSave(loadSave());
  const deepLink = parseDeepLink(location.pathname, location.search) ?? undefined;

  // The splash stays up until there is something else to see: the picker, the
  // creator, the bus or, last, the park (`boot/loadingBar.ts`).

  // The picker reloaded into this slot to play it, or to start a new game in
  // it: do what was asked rather than asking again. A deep link still rides
  // along — the reload keeps the URL.
  if (intent?.action === 'new') {
    startFresh(canvas, uiRoot, splash, deepLink, intent.made);
    return;
  }
  if (intent?.action === 'resume' && save) {
    continueGame(canvas, uiRoot, splash, save, deepLink);
    return;
  }

  // Any path but the park's own — a ride, `/view`, `/spawn`, one this build
  // does not know — goes straight past the welcome-back screen into the
  // last-played slot's game. One branch for all of them, because the reason
  // is the same for all of them: nobody asked "which game?" by pasting a link
  // (Jim, 21 Dec 2026: *"seems like a mistake for a url with a path"*).
  if (deepLink) {
    if (save) {
      continueGame(canvas, uiRoot, splash, save, deepLink);
      return;
    }
    // The last-played slot is empty — a new game started there and never
    // finished — but another holds a game: that one, rather than a stranger.
    // A different slot is a different park, so as the picker does, by a
    // reload that keeps the link (`openSlotPicker`).
    const other = loadSlots().find((entry) => entry.save !== null);
    if (other?.save) {
      if (parkSeedSource() === 'pinned') {
        setActiveSlot(other.slot);
        continueGame(canvas, uiRoot, splash, other.save, deepLink);
      } else {
        reloadIntoSlot({ slot: other.slot, action: 'resume' });
      }
      return;
    }
    startFresh(canvas, uiRoot, splash, deepLink);
    return;
  }

  // One player or two, and who has what, before anybody is chosen or made
  // (`game/setup/askPlaySetup.ts`); what was chosen is `playSetup()`'s.
  splash?.classList.add('hidden');
  const ask = (): void => {
    void askPlaySetup(uiRoot).then((setup) => {
      const slots = loadSlots();
      // Two players: a marker each on "Who's playing?", and nothing starts
      // until both have chosen (`game/setup/chooseTwoCharacters.ts`).
      if (setup.players === 2) {
        const here = activeSlot();
        TWO_SCREENS.loaded!.chooseTwoCharacters({
          container: uiRoot,
          setup,
          slots,
          lastPlayed: slots.some((entry) => entry.slot === here && entry.save) ? here : null,
          version: __APP_VERSION__,
          resume: (slot) => resumeSlot(canvas, uiRoot, splash, slot),
          startNew: (slot, choice) => {
            setActiveSlot(slot);
            startFresh(canvas, uiRoot, splash, undefined, { version: __APP_VERSION__, choice });
          },
          back: ask,
        });
        return;
      }
      if (location.pathname === SLOTS_PATH || slots.some((entry) => entry.save !== null)) {
        openSlotPicker(canvas, uiRoot, splash, slots);
        return;
      }
      // Nothing saved anywhere: straight into the character creator.
      startFresh(canvas, uiRoot, splash);
    });
  };
  ask();
}

/**
 * Carries on the game in `slot`. **In a different slot, by a reload**: see
 * {@link openSlotPicker}.
 */
function resumeSlot(canvas: HTMLCanvasElement, uiRoot: HTMLElement, splash: HTMLElement | null, slot: SaveSlot): void {
  const save = playableSave(loadSave(slot));
  if (!save) return;
  if (slot !== activeSlot() && (aheadInStore || parkSeedSource() !== 'pinned')) {
    reloadIntoSlot({ slot, action: 'resume' });
    return;
  }
  setActiveSlot(slot);
  continueGame(canvas, uiRoot, splash, save);
}

/**
 * The welcome-back screen (`ui/SlotPicker.ts`): carry on a slot, start a new
 * game in an empty one, or delete one.
 *
 * **Carrying on in a different slot reloads.** Every generator read the park
 * seed at module load, for the slot that was last played, so a game whose
 * park is another seed cannot be built on this page — the same reason "start
 * again" has always reloaded. The reload carries a note (`reloadIntoSlot`) so
 * it goes straight into that game rather than asking again. A `?seed=` pin
 * builds the pinned park whichever slot is chosen, so it reloads only if
 * another game is already begun ({@link beginAhead}).
 */
function openSlotPicker(
  canvas: HTMLCanvasElement,
  uiRoot: HTMLElement,
  splash: HTMLElement | null,
  slots: ReturnType<typeof loadSlots>,
): void {
  const here = activeSlot();
  let asking = true;
  new SlotPicker(uiRoot, slots, slots.some((entry) => entry.slot === here && entry.save) ? here : null, {
    onResume: (slot) => {
      asking = false;
      resumeSlot(canvas, uiRoot, splash, slot);
    },
    onNew: (slot) => {
      asking = false;
      setActiveSlot(slot);
      startFresh(canvas, uiRoot, splash);
    },
    onDelete: (slot) => deleteSlot(slot),
  });
  splash?.classList.add('hidden');
  const save = playableSave(loadSave());
  // The picker is drawn first.
  if (save) void nextFrame().then(nextFrame).then(() => asking && beginAhead(canvas, save));
}

/** Begins {@link ahead}. */
function beginAhead(canvas: HTMLCanvasElement, save: SaveFile): void {
  // What a link asks for (`launchGame`) can change what the park is built from.
  if ([...new URLSearchParams(location.search).keys()].some((asked) => asked !== 'seed')) return;
  gameStore.hydrate(save);
  saveFlags.hydrate(save.flags);
  aheadInStore = true;
  // The bus has a park of its own to build.
  if (!arrivalIsDue()) ahead = openPark(new Engine(canvas), optionsFrom(save), true);
}

/**
 * Throws a slot's game away for good: its save, and the park it was played in,
 * so a new game there is a new park — exactly what "start again" did to the
 * single save before there were slots.
 */
function deleteSlot(slot: SaveSlot): void {
  clearSave(slot);
  forgetParkSeed(slot);
}

/**
 * The one developer-typed URL this load matched, if it matched any.
 *
 * **A union, not three optional parameters**, because the three are mutually
 * exclusive by construction: a pathname is one of `/rail-race`, `/view` or
 * `/spawn`, never two of them, and every function between {@link boot} and
 * {@link finishLaunch} only ever forwards whichever one it was handed. Written
 * this way round, "a ride deep link that is also a spawn point" is not a state
 * the boot can be in — where three optional arguments would have made it one
 * the code had to keep choosing not to enter.
 *
 * All three share the same two privileges, and for the same reason: somebody
 * typed the URL to be looking at the thing it names on the first frame, so all
 * three skip the welcome-back prompt (there is nobody to ask) and the cat-bus
 * arrival (`arriveByBus: false` in {@link launchGame}).
 */
type DeepLink =
  | { readonly kind: 'ride'; readonly stallId: string }
  | { readonly kind: 'view'; readonly view: DebugViewParams }
  /**
   * `spawn: null` is `/spawn` with a `pos` that could not be read — see
   * {@link parseDebugSpawn}. Still a deep link, because "skip the creator and
   * the bus and put me in the park" is most of what was asked for and is worth
   * honouring; she just starts wherever an ordinary game would.
   */
  | { readonly kind: 'spawn'; readonly spawn: DebugSpawnParams | null }
  /**
   * `/bridge` — stand on a humpback railway bridge, on whatever seed this is.
   * Its own kind rather than a `RIDE_DEEP_LINKS` entry because a bridge is not
   * a stall and there is nothing to board; and not a `/spawn?pos=` because a
   * deck's coordinates are a function of the seed, so a hard-coded pair would
   * be wrong on the next park. `Game.enterBridgeSpawn` asks the built world.
   */
  | { readonly kind: 'bridge' }
  /**
   * `/arrive` — **the cat bus arrival itself**, from the first frame, on any
   * profile.
   *
   * The one deep link that opts *into* the bus rather than out of it, and the
   * only reason it has to exist: the arrival plays **once per save** and then
   * never again, so without this the only way to watch it is to throw the
   * profile away and make a character. That is not a thing to ask of anybody
   * judging whether the camera reads right, and it is the whole of why the
   * three-beat sequence (#480's follow-on) had no URL to look at it with.
   *
   * Deliberately ignores `save.place` and `arrivedByBus` alike, exactly as
   * `/spawn` ignores `save.place`: a save that has already arrived would
   * otherwise refuse to show the thing the URL names.
   */
  | {
      readonly kind: 'arrive';
      /**
       * `?at=<beat>` — open on a beat of the arrival instead of at the kerb.
       *
       * Jim asked twice for two links in particular: **`/arrive?at=stepping-down`**,
       * which lands on her getting off the bus, and **`/arrive?at=park`**, which
       * lands on the end state after the arrival has handed her the controls.
       * Without them, judging either means sitting through the nine seconds
       * first — a cost paid again on every round of feedback.
       *
       * **Carried as the raw string, and resolved by `Game`.** The beats and
       * their times are `ArrivalSequence`'s `ARRIVAL_BEATS`, summed from
       * `ARRIVAL_TIMELINE` rather than typed — but this file may not import
       * that module at all: doing so pulls in `terrain`, `entrance/layout` and
       * `boundary`, solving `PARK_BOUNDARY` at module scope and paying for a
       * chunk of the very generation the bus ride exists to hide. That is the
       * whole reason `arrivalIsDue` was moved to `arrivalFlag.ts`, and
       * validating a beat name here would quietly undo it.
       *
       * So the name travels as typed and `Game.fastForwardArrival` — which
       * already has the module — both validates and resolves it. Omitted, the
       * beat is absent and `/arrive` behaves exactly as it always has.
       */
      readonly beat?: string;
    }
  /**
   * `/castle`, `/castle?deck=N` — inside the castle, on that storey (#363).
   *
   * Its own kind for the same reason `/bridge` is: there is nothing to board,
   * so it is not a `RIDE_DEEP_LINKS` entry. And it deliberately is **not** a
   * `/spawn?pos=`, which is the trap this link exists to close — the
   * interior's coordinates are fixed and perfectly typeable, but being inside
   * the castle is a *space*, not a position, and `/spawn` drops her at the
   * coordinate with the interior still switched off. CLAUDE.md already says
   * this about hotel rooms ("for an interior, use the `/hotel…` links"); the
   * castle simply had no such link until now.
   */
  | {
      readonly kind: 'castle';
      readonly deck: number;
      /**
       * `at=x,z` — where on that storey to stand, in the interior's own metres.
       *
       * The interior's coordinates are fixed rather than seeded, so they really
       * are typeable, and the great hall's furniture (#368) is 20 m from the
       * door. Without this, handing somebody a link to the throne means handing
       * them directions to walk, which CLAUDE.md's deep-link rule exists to
       * stop. It stays *inside* `/castle` rather than becoming a `/spawn?pos=`
       * for the reason above: the space has to be entered first.
       */
      readonly at?: { readonly x: number; readonly z: number };
      /** `stall=<shop id>` — looking into that stall in the mall (`toy`, `hat`, …), whatever `deck` says. */
      readonly stall?: string;
      /** `rainbow=1` — while the rainbow candy floss is on sale; `rainbow=0`, while it is not. */
      readonly rainbow?: boolean;
    }
  /**
   * `/reptile-house`, `/reptile-house?at=x,z&facing=deg` — inside the Reptile
   * House's hall, at that hall-local spot (#reptile-house). Its own kind for
   * the reason `/castle` is: the hall is a *space* 600 m from the park, and
   * `/spawn?pos=` would drop her at the coordinate with the hall switched off.
   * `at` is in the hall's own metres (`world/reptileHouse/layout.ts`), so
   * `?at=4.4,2.4&facing=267` is Noodle's stand spot and `?at=-13,0` is inside
   * the Hollow Log.
   */
  | {
      readonly kind: 'reptileHouse';
      readonly at?: { readonly x: number; readonly z: number; readonly facing?: number };
    }
  /**
   * `/library`, `/library?at=x,z&facing=deg` — inside the Library's reading
   * room (#716), at that room-local spot, or just in from the door (the
   * arrival, facing up the central aisle) without one. Its own kind for the
   * Reptile House's reason: the room is a *space* 849 m from the park, so
   * `/spawn?pos=` would drop her at the coordinate with the room switched off,
   * and finding the building on a layout different on every seed is the
   * hotel's QA problem again. `at` is in the room's own metres
   * (`world/library/layout.ts`: +X east, +Z towards the camera), so
   * `?at=-15.8,-4&facing=270` is in front of the secret shelf.
   * `&story=now` (#718) starts story time on her first frame inside, rather
   * than forty seconds in (`storyTime.ts`'s `STORY_FIRST_AFTER`):
   * `/library?at=2.1,-8&facing=150&story=now` stands her by her story cushion
   * as the owl calls everyone to the rug.
   * `&sit=1` (or `3`) has her arrive **sitting** on that story cushion,
   * facing the chair; `at` is not needed then. `/library?sit=1&story=now` is
   * story time from her cushion: the camera comes down over her shoulder the
   * moment she sits, and holds while the owl calls, flies, the children sit
   * and the owl reads (`storyCamera.ts`). Carried as typed and read by `Game.enterLibrarySpawn`
   * against `layout.ts`'s `LIBRARY_PLAYER_SEATS`, the one list of her
   * cushions — which this entry chunk does not load (the world is a lazy
   * import, `loadGame`).
   */
  | {
      readonly kind: 'library';
      readonly at?: { readonly x: number; readonly z: number; readonly facing?: number };
      readonly story?: true;
      readonly sit?: string;
    }
  /**
   * `/book?id=<bookId>` — **one of the library's books, open in the reader**
   * (#717), with her in the library behind it: stood at that book's place on
   * its shelf ({@link readingSpot}), so shutting the book leaves her there.
   *
   * She starts in the room the way a save written in it does
   * (`GameOptions.startPlace`), whatever place her own save has, and the book is
   * up from the first frame. A URL a developer types, never a button a child
   * presses, and it works against a production build too
   * (`landofgoodplaces.blockstack.ing/book?id=catBusDay`). The ids are
   * `world/library/books.ts`'s `BOOKS`, and the dragon's `LONG_BOOKS`.
   *
   * - **A bad or missing id never breaks the boot**: it warns, and she is in
   *   the library with no book open.
   * - **It leaves no durable mark** (`makeSessionUnsavable`): reading a book
   *   to its end files a bookmark in the Cute-o-dex, and a debug link typed on
   *   the machine holding Eleri's save must not hand her one — the `?pets=`
   *   rule. Everything still works in-session, bookmarks and prize included.
   */
  | { readonly kind: 'book'; readonly bookId: string | null }
  /** `/penguin-house`: into its hall. */
  | { readonly kind: 'penguinHouse'; readonly search: string }
  /** `/planetarium`: into its room; `/star-show`: sat down with the show on. */
  | { readonly kind: 'planetarium'; readonly seat: boolean; readonly at?: PlanetariumPlace; readonly from?: string }
  /**
   * `/arcade` (#791) — **into the arcade's room**, just in from the coin-door
   * and facing up the room at Keeb-Kerb's cabinet; `/arcade?at=x,z&facing=deg`
   * stands her at that room-local spot instead (`world/arcade/layout.ts`: +X
   * east, +Z towards the camera, the door in the south wall). Read by
   * `Game.enterArcadeSpawn`.
   *
   * `/claw-machine` (#825) is the same kind, standing her at the claw
   * machine's controls facing the glass (`ARCADE_CLAW_STAND`, the room's one
   * owner of that spot), where its "Play" chip is offered.
   */
  | { readonly kind: 'arcade'; readonly at?: { readonly x: number; readonly z: number; readonly facing?: number } }
  /**
   * `/keeb-kerb` — The Adventures of Keeb-Kerb, open over the park on the first
   * frame (#791), the way a `RIDE_DEEP_LINKS` entry opens a curtain game; and
   * `/keeb-kerb?level=N` starts straight into level N (counting from 1).
   * Its own kind only because of that `level`. It opens the game through
   * `MiniGameHost.openGame`, with no cabinet in between, and **leaves no
   * durable mark**: progress and completion are logged, never saved, and no
   * keychain is awarded — a debug link typed on Eleri's machine must not
   * finish her game for her.
   */
  | { readonly kind: 'keebKerb'; readonly level: number | null }
  /**
   * `/map` — **the park with the map already open beside it**, the screen
   * split in two (Jim, 16 December 2026). `/map?pos=x,z&facing=deg` stands her
   * there first, read exactly as `/spawn` reads them; with no `pos` she starts
   * where `/spawn` with none would. A `/spawn` in every other respect —
   * creator, bus and saved place all skipped — so the split always opens on
   * her in the park. `/map?list` opens it on its list.
   */
  | { readonly kind: 'map'; readonly spawn: DebugSpawnParams | null; readonly list: boolean }
  /** `/selfie` — the park, with her holding the phone up for a selfie as it opens (#1072), waiting for the shutter; `pos` and `facing` as `/map` has them. */
  | { readonly kind: 'selfie'; readonly spawn: DebugSpawnParams | null }
  /** `/eat?food=ice.rainbowTriple`, `/eat?food=chips&sauce=kms` — in the park, eating it, over and over; `pos` and `facing` as `/map` has them. */
  | { readonly kind: 'eat'; readonly food: string; readonly sauce: Squeezes; readonly spawn: DebugSpawnParams | null }
  /**
   * `/cute-o-dex` — the park, with the Cute-o-dex shelf open on the first
   * frame and a showcase of things on it (Jim, 16 Dec 2026: the shelf of square
   * spaces that replaced the backpack). Granted before the park is built, the
   * `?pets=` funnel: pets, toys, a balloon, hats (the crown worn), a sticker
   * sheet, what hatched from an egg, a keychain, two eaten treats, two
   * flowers, a book read, a secret and the library card. `/cute-o-dex?all` grants **everything** in
   * the book instead, to look at every model on the shelf.
   *
   * **It leaves no durable mark** (`makeSessionUnsavable`): a debug link typed
   * on the machine holding Eleri's save must not fill her collection for her.
   *
   * `?page=selfie` opens it at that page: a category of `SECTIONS`.
   *
   * `?collect=toy.teddy` collects that thing (or several, comma-separated)
   * once the park is up, the ordinary way, instead of opening the shelf: its
   * picture flies to the Cute-o-dex's button. Named twice, the second shows nothing
   * (Jim, 25 Dec 2026). Ids are the book's: a catalogue id,
   * `flower.<colour>`, a secret's id or `book.<id>`.
   *
   * `?show=pet.kitten` opens the shelf with that thing, left unfound, already
   * chosen: greyed out up front with its hint over it.
   */
  | { readonly kind: 'cuteODex'; readonly all: boolean; readonly collect: readonly string[]; readonly page: string | null; readonly show: string | null }
  /**
   * `/invite` — in front of a pet, ready to be asked to join her (#1085).
   * `?ask=` says which: `bunny`, `kitten`, `mouse`, `puff` or `ripika` on the
   * castle's roof (a bunny if it is left out), `keebKerb` in the arcade,
   * `axolotl` in the fountain, or `stall`, `toys` and `nursery` for the
   * counters that have pets. More wild pets after a comma
   * (`?ask=bunny,kitten,puff,ripika`) stand round the two of them.
   */
  | { readonly kind: 'invite'; readonly ask: string }
  /** `/statue?timeOfDay=HH:MM` — before one of the statue's spotlights, wherever this park has them; at ten at night unless said. */
  | { readonly kind: 'statue'; readonly timeOfDay: number }
  /**
   * **A path this build does not answer** — a link from a newer build than
   * this one, or a typo. The boot has already waited for any newer build and
   * taken it (`bootstrap.ts`, `updateGateSetup.ts`), so this is the build the
   * server has: she goes straight into her game, where she was, as any other
   * link would take her — never to "which game?" or the character creator.
   */
  | { readonly kind: 'unanswered'; readonly path: string };

/** The time a link to something of the night opens at, unless it says: ten o'clock. */
const NIGHT_LINK = 22 / 24;

/**
 * The deep links that are not a stall's, each parsed by its own entry. Keyed
 * by `deepLinkPaths.ts`'s list, and TypeScript holds this table to exactly
 * that list — the list the boot asks "does this build answer the link?" of
 * (`bootstrap.ts`), so the two cannot disagree.
 */
const OTHER_DEEP_LINKS: { readonly [P in OtherDeepLinkPath]: (search: string) => DeepLink | null } = {
  '/view': (search) => {
    const view = parseDebugView('/view', search);
    return view ? { kind: 'view', view } : null;
  },
  '/spawn': (search) => ({ kind: 'spawn', spawn: parseDebugSpawn(search) }),
  '/bridge': () => ({ kind: 'bridge' }),
  '/arrive': parseArriveLink,
  '/castle': parseCastleLink,
  '/reptile-house': parseReptileLink,
  '/library': parseLibraryLink,
  '/book': parseBookLink,
  '/arcade': parseArcadeLink,
  '/penguin-house': (search) => ({ kind: 'penguinHouse', search }),
  '/planetarium': (search) => parsePlanetariumLink(search, false),
  '/star-show': (search) => parsePlanetariumLink(search, true),
  '/claw-machine': () => ({ kind: 'arcade', at: ARCADE_CLAW_STAND }),
  '/keeb-kerb': parseKeebKerbLink,
  // No `pos` is the ordinary `/map`, not a mistake to warn about.
  '/map': (search) => {
    const params = new URLSearchParams(search);
    return { kind: 'map', spawn: params.has('pos') ? parseDebugSpawn(search) : null, list: params.has('list') };
  },
  '/statue': (search) => ({ kind: 'statue', timeOfDay: parseClockFraction(new URLSearchParams(search).get('timeOfDay')) ?? NIGHT_LINK }),
  '/invite': (search) => ({ kind: 'invite', ask: new URLSearchParams(search).get('ask') ?? 'bunny' }),
  '/selfie': (search) => ({ kind: 'selfie', spawn: new URLSearchParams(search).has('pos') ? parseDebugSpawn(search) : null }),
  '/eat': (search) => {
    const params = new URLSearchParams(search);
    return { kind: 'eat', food: params.get('food') === 'chips' ? 'chips.plain' : (params.get('food') ?? 'floss.pink'), sauce: squeezesFrom(params.get('sauce') ?? ''), spawn: params.has('pos') ? parseDebugSpawn(search) : null };
  },
  '/cute-o-dex': (search) => {
    const params = new URLSearchParams(search);
    const collect = (params.get('collect') ?? '').split(',').filter((id) => id.length > 0);
    return { kind: 'cuteODex', all: params.has('all'), collect, show: params.get('show'), page: params.get('page') };
  },
};

/**
 * Matches this load's URL against every developer deep link. One place, so
 * {@link boot}'s branches cannot disagree about what the URL meant.
 *
 * Null only for the park itself (`/`) and the slot picker (`/slots`): **any
 * other path is a link**, and a link this build does not know is
 * `unanswered`, never null — so it skips "which game?" exactly as every other
 * link does (Jim, 21 Dec 2026: a link opened on an older build put the
 * character creator in front of him).
 */
function parseDeepLink(pathname: string, search: string): DeepLink | null {
  if (isParkRoot(pathname) || pathname === SLOTS_PATH) return null;
  const stallId = RIDE_DEEP_LINKS[pathname];
  if (stallId) return { kind: 'ride', stallId };
  if (isOtherDeepLinkPath(pathname)) return OTHER_DEEP_LINKS[pathname](search);
  return { kind: 'unanswered', path: pathname };
}

/** `/planetarium?at=x,z&facing=deg`, in the room's own metres; `/star-show`, sat down in it to choose a sky, or `?from=australia` with that one on. */
function parsePlanetariumLink(search: string, seat: boolean): DeepLink {
  const params = new URLSearchParams(search);
  const raw = params.get('at');
  const from = params.get('from');
  if (raw === null) return from ? { kind: 'planetarium', seat, from } : { kind: 'planetarium', seat };
  const [x, z] = raw.split(',').map(Number);
  if (x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z)) {
    console.warn(`Land of Good Places: /planetarium could not read at=${raw}; expected "x,z" in the room's own metres.`);
    return { kind: 'planetarium', seat };
  }
  const facing = params.has('facing') ? Number(params.get('facing')) : Number.NaN;
  return { kind: 'planetarium', seat, at: Number.isFinite(facing) ? { x, z, facing } : { x, z } };
}

/** `/arcade?at=x,z&facing=deg` — see the `DeepLink` kind. Built the way `parseReptileLink` is. */
function parseArcadeLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const raw = params.get('at');
  const at = parseSpawnPoint(raw);
  const facingRaw = params.get('facing');
  const link: { kind: 'arcade'; at?: { x: number; z: number; facing?: number } } = { kind: 'arcade' };
  if (at) {
    const spot: { x: number; z: number; facing?: number } = { x: at.x, z: at.z };
    const facing = facingRaw === null ? Number.NaN : Number(facingRaw);
    if (Number.isFinite(facing)) spot.facing = facing;
    link.at = spot;
  } else if (raw !== null) {
    console.warn(
      `Land of Good Places: /arcade could not read at=${raw} — expected "x,z" in the ` +
        "arcade room's own metres. Standing just in from the door instead.",
    );
  }
  return link;
}

/** `/keeb-kerb?level=N` — see the `DeepLink` kind. A bad `level` opens the title card, loudly. */
function parseKeebKerbLink(search: string): DeepLink {
  const raw = new URLSearchParams(search).get('level');
  if (raw === null) return { kind: 'keebKerb', level: null };
  const level = Number(raw);
  if (Number.isInteger(level) && level >= 1 && level <= KEEB_KERB_LEVEL_COUNT) {
    return { kind: 'keebKerb', level: level - 1 };
  }
  console.warn(`/keeb-kerb?level=${raw}: levels are 1 to ${KEEB_KERB_LEVEL_COUNT}; opening the title card instead`);
  return { kind: 'keebKerb', level: null };
}

/** `/library?at=x,z&facing=deg` — see the `DeepLink` kind. Built the way `parseReptileLink` is. */
function parseLibraryLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const raw = params.get('at');
  const at = parseSpawnPoint(raw);
  const facingRaw = params.get('facing');
  const link: { kind: 'library'; at?: { x: number; z: number; facing?: number }; story?: true; sit?: string } = { kind: 'library' };
  const story = params.get('story');
  if (story === 'now') link.story = true;
  else if (story !== null) console.warn(`Land of Good Places: /library story=${story} — only story=now is understood (story time from her first frame inside).`);
  const sit = params.get('sit');
  if (sit !== null) link.sit = sit;
  if (at) {
    const spot: { x: number; z: number; facing?: number } = { x: at.x, z: at.z };
    const facing = facingRaw === null ? Number.NaN : Number(facingRaw);
    if (Number.isFinite(facing)) spot.facing = facing;
    link.at = spot;
  } else if (raw !== null) {
    console.warn(
      `Land of Good Places: /library could not read at=${raw} — expected "x,z" in the ` +
        "reading room's own metres. Standing just in from the door instead.",
    );
  }
  return link;
}

/** Where `/book` starts her: in the library, at that book ({@link readingSpot}). */
function readingPlace(bookId: string | null): SavedPlace {
  const { x, z, facing } = readingSpot(bookId, gameStore.get().collection[DRAGON_FRIEND_SECRET]?.discovered === true);
  return { space: SPACE_LIBRARY, x, y: 0, z, facing: (facing * Math.PI) / 180 };
}

/** `/book?id=<bookId>` — see the `DeepLink` kind. An unknown id opens none, loudly. */
function parseBookLink(search: string): DeepLink {
  const raw = new URLSearchParams(search).get('id');
  if (raw !== null && bookById(raw)) return { kind: 'book', bookId: raw };
  console.warn(
    `Land of Good Places: /book ${raw === null ? 'has no ?id=' : `has no book called "${raw}"`} — ` +
      `the library, and no book. The ${BOOKS.length} books are: ${BOOKS.map((book) => book.id).join(', ')}.`,
  );
  return { kind: 'book', bookId: null };
}

/** `/reptile-house?at=x,z&facing=deg` — see the `DeepLink` kind. Built the way `parseCastleLink` is. */
function parseReptileLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const raw = params.get('at');
  const at = parseSpawnPoint(raw);
  const facingRaw = params.get('facing');
  const link: { kind: 'reptileHouse'; at?: { x: number; z: number; facing?: number } } = { kind: 'reptileHouse' };
  if (at) {
    const spot: { x: number; z: number; facing?: number } = { x: at.x, z: at.z };
    const facing = facingRaw === null ? Number.NaN : Number(facingRaw);
    if (Number.isFinite(facing)) spot.facing = facing;
    link.at = spot;
  } else if (raw !== null) {
    console.warn(
      `Land of Good Places: /reptile-house could not read at=${raw} — expected "x,z" in the ` +
        "hall's own metres. Standing at the arrival instead.",
    );
  }
  return link;
}

/**
 * `/arrive`, and `/arrive?at=<beat>` — which beat of the arrival to open on.
 *
 * Does **not** check the name against the list of beats, and that is
 * deliberate: the list lives in `ArrivalSequence.ts`, which this file may not
 * import (see the `beat` field's own note). `Game.fastForwardArrival` rejects
 * an unknown name and the caller warns, so a misspelt beat opens the arrival
 * at the kerb rather than failing the boot in front of whoever was sent the
 * link — the same way `parseDebugSpawn` treats a bad coordinate.
 */
function parseArriveLink(search: string): DeepLink {
  const raw = new URLSearchParams(search).get('at');
  // Assigned rather than spread — under `exactOptionalPropertyTypes` an
  // optional property may be missing but never explicitly `undefined`.
  if (raw === null || raw === '') return { kind: 'arrive' };
  return { kind: 'arrive', beat: raw };
}

/**
 * `/castle?deck=N`'s storey. Defaults to the ground floor, which is the great
 * hall and the thing anyone typing `/castle` wants to see.
 *
 * A number that will not parse falls back to 0 rather than failing the boot —
 * these are typed by hand, and the range check lives in
 * `Building.enterCastleSpawn`, which is the only thing that knows how many
 * storeys there are.
 */
function parseCastleLink(search: string): DeepLink {
  const deck = parseCastleDeck(search);
  const raw = new URLSearchParams(search).get('at');
  const at = parseSpawnPoint(raw);
  // Assigned rather than spread — under `exactOptionalPropertyTypes` an
  // optional property may be missing but never explicitly `undefined`. Same
  // shape as `parseDebugSpawn`.
  const stall = new URLSearchParams(search).get('stall');
  const rainbow = new URLSearchParams(search).get('rainbow');
  const link: { kind: 'castle'; deck: number; at?: { x: number; z: number }; stall?: string; rainbow?: boolean } = {
    kind: 'castle',
    deck,
    ...(stall === null ? {} : { stall }),
    ...(rainbow === null ? {} : { rainbow: rainbow !== '0' }),
  };
  if (at) link.at = { x: at.x, z: at.z };
  else if (raw !== null) {
    console.warn(
      `Land of Good Places: /castle could not read at=${raw} — expected "x,z" in the ` +
        "interior's own metres. Standing on the storey's default viewing spot instead.",
    );
  }
  return link;
}

function parseCastleDeck(search: string): number {
  const raw = new URLSearchParams(search).get('deck');
  if (raw === null) return 0;
  const deck = Number(raw);
  return Number.isFinite(deck) ? Math.trunc(deck) : 0;
}

/** What `/view` needs to drop a debug camera into the built park. See {@link parseDebugView}. */
interface DebugViewParams {
  readonly position: Vector3;
  readonly lookAt: Vector3;
  readonly timeOfDay?: number;
  /** 0..1 towards space — see `DayNight.setSpaceFactor`. */
  readonly space?: number;
}

/**
 * `/view?camPos=x,y,z&camDir=x,y,z&timeOfDay=HH:MM` — a debug-only way to look
 * at any point in the built park, from any angle, at any time of day, without
 * boarding a ride or walking there. A URL a developer types, never a button a
 * child presses — same spirit as {@link RIDE_DEEP_LINKS}, and it reuses the
 * same "skip the welcome-back prompt" wiring below.
 *
 * `camPos` defaults to a wide establishing view rather than the origin, which
 * sits inside the ball pit; `camDir` defaults to looking back at the origin
 * from wherever `camPos` is, so leaving it off (as in the family's own example
 * URL) still points the camera at the park rather than off into empty sky.
 * `timeOfDay` is genuinely optional — omit it and the clock runs normally.
 */
function parseDebugView(pathname: string, search: string): DebugViewParams | null {
  if (pathname !== '/view') return null;
  const params = new URLSearchParams(search);
  const position = parseVector3(params.get('camPos')) ?? new Vector3(40, 30, 40);
  const direction = parseVector3(params.get('camDir'));
  const lookAt =
    direction && direction.lengthSq() > 0
      ? position.clone().add(direction.normalize())
      : new Vector3(0, 0, 0);
  const timeOfDay = parseClockFraction(params.get('timeOfDay'));
  const space = parseUnitFraction(params.get('space'));
  // Assigned rather than spread, so an absent param stays *absent* — under
  // `exactOptionalPropertyTypes` an optional property may be missing but never
  // explicitly `undefined`.
  const view: {
    position: Vector3;
    lookAt: Vector3;
    timeOfDay?: number;
    space?: number;
  } = { position, lookAt };
  if (timeOfDay !== undefined) view.timeOfDay = timeOfDay;
  if (space !== undefined) view.space = space;
  return view;
}

/** What `/spawn` needs to stand the real player somewhere. See {@link parseDebugSpawn}. */
interface DebugSpawnParams {
  readonly x: number;
  readonly z: number;
  /** Omitted means "stand on whatever the ground is" — `Game.enterDebugSpawn`. */
  readonly y?: number;
  /** Radians, already converted from the URL's degrees. Omitted faces the park's middle. */
  readonly facing?: number;
  /** Fraction of a day the clock starts at. It goes on running, unlike `/view`'s. */
  readonly timeOfDay?: number;
}

/**
 * `/spawn?pos=x,z&facing=deg` — a debug-only way to start playing at any point
 * in the park, as the **real character**, without walking there.
 *
 * The third of this file's developer URLs, and the gap between the other two.
 * {@link RIDE_DEEP_LINKS} puts her somewhere real and controllable but only at
 * a fixed stand point somebody wired up in advance; `/view` reaches any
 * coordinate at all but arrives as a free camera, with nothing to walk with
 * and nothing to walk into. Showing Jim a moved prop, a fixed collider or a
 * bug's own square metre needs both halves at once: *this exact spot*, and
 * *her actually standing in it* (issue #320).
 *
 * - **`pos`** is `x,z` — plain metres, comma-separated, no encoding, the same
 *   style as `/view`'s `camPos`. Two numbers is the normal form and the one to
 *   reach for: the height is then sampled from the ground under her, which is
 *   the answer anybody reading a coordinate off a top-down view wants and
 *   cannot supply. `x,y,z` is accepted too, for the places where the ground is
 *   not a function of the terrain — a deck, a bridge, a castle floor.
 * - **`facing`** is degrees of the same yaw `Player.facing` keeps: `0` looks
 *   along +Z, `90` along +X, and so on round. Optional; omitted turns her to
 *   look at the middle of the park, so a URL with no bearing in it still opens
 *   on something.
 * - **`timeOfDay`** is `HH:MM`, the hour it opens at. Optional.
 * - **`meet`** is a child of the crowd by name, put in front of her and facing
 *   her: `/spawn?pos=-2,9&facing=270&timeOfDay=12:00&meet=eli` (`Game.meetChild`). Optional.
 *
 * **Nothing here throws on a hand-typed URL** — the same promise
 * {@link parseVector3} makes, and for the same reason: these are typed by
 * hand, often from a screenshot, and a missed comma should cost a warning and
 * an ordinary spawn, never a boot failure in front of whoever was sent the
 * link. An unreadable `pos` returns `null`, which {@link parseDeepLink} keeps
 * as a `/spawn` link with no point: the creator and the bus are still skipped
 * and the park still opens, she simply starts where she otherwise would.
 *
 * For an *interior* — the hotel's lobby, a guest floor, the castle — use the
 * `/hotel…` links instead. Those bind the play bounds to the room they land
 * in; this one drops her at a world coordinate and does not, so a coordinate
 * inside a building gets the geometry without the space.
 */
function parseDebugSpawn(search: string): DebugSpawnParams | null {
  const params = new URLSearchParams(search);
  const pos = params.get('pos');
  const point = parseSpawnPoint(pos);
  if (!point) {
    console.warn(
      `Land of Good Places: /spawn could not read pos=${pos ?? '(missing)'} — ` +
        'expected "x,z" or "x,y,z" in metres. Starting where a normal game would.',
    );
    return null;
  }
  const facing = parseDegrees(params.get('facing'));
  // Assigned rather than spread, so an absent param stays *absent* — under
  // `exactOptionalPropertyTypes` an optional property may be missing but never
  // explicitly `undefined`. Same shape as `parseDebugView` above.
  const spawn: { x: number; z: number; y?: number; facing?: number; timeOfDay?: number } = {
    x: point.x,
    z: point.z,
  };
  if (point.y !== undefined) spawn.y = point.y;
  if (facing !== undefined) spawn.facing = facing;
  const timeOfDay = parseClockFraction(params.get('timeOfDay'));
  if (timeOfDay !== undefined) spawn.timeOfDay = timeOfDay;
  return spawn;
}

/**
 * Makes sure a ride deep link has somebody to ride with.
 *
 * `/ferris` boards on the first frame, and the gondola seats whatever is
 * following her at the instant it is built — so a continued
 * profile whose pets are all on her shelf arrives in an empty car, and
 * "your parade rides with you" is the half of that ride a developer typing the
 * URL most often wants to see. Does nothing at all if anything is already out,
 * so it can never overrule a child who put her pets away on purpose.
 */
function grantRideCompanion(): void {
  const pet = defaultCharacterChoice().pet;
  if (pet) gameStore.ensureSomethingToParade(pet);
}

/**
 * Loads the park back exactly as it was left.
 *
 * **Any {@link DeepLink} drops `save.place`.** The link names where she is to
 * be, so where she last stood is moot, and keeping it breaks the link:
 *
 * - A save written inside the hotel restores by *position plus adoption*
 *   (`Hotel.adoptRestoredPlayer`): the room is entered and the play bounds are
 *   bound to it. Teleporting out to a park coordinate afterwards moves the
 *   character and leaves the binding, so she would stand in the park inside a
 *   hotel room's walls (`/spawn`, `/map`, `/arrive`).
 * - Every hotel link goes through `Hotel.canEnter`, which refuses while she is
 *   already inside. So a save left in the suite made `/wardrobe`, `/hotel-tv`
 *   and the rest silently do nothing, and she opened wherever she had stopped.
 *   Jim, 21 Dec 2026, on his own Chrome: *"it just loads wherever the player
 *   was when they exited"*.
 *
 * Starting the park at its ordinary spawn instead means there is no room to be
 * adopted into, and everything else the save carries — her look, her name, her
 * pets, her flags, her shopping — is untouched.
 */
function continueGame(
  canvas: HTMLCanvasElement,
  uiRoot: HTMLElement,
  splash: HTMLElement | null,
  save: SaveFile,
  deepLink?: DeepLink,
): void {
  gameStore.hydrate(save);
  saveFlags.hydrate(save.flags);
  if (deepLink?.kind === 'ride') grantRideCompanion();
  if (!deepLink) leaveSlotIntent({ slot: activeSlot(), action: 'resume' });
  const options = deepLink === undefined ? optionsFrom(save) : {};
  launchGame(canvas, uiRoot, splash, options, deepLink);
}

/** A game carried on from `save`, where she left it. */
function optionsFrom(save: SaveFile): GameOptions {
  // Omitted rather than passed as undefined — `exactOptionalPropertyTypes`.
  return save.place && placeIsInThisPark(save.place) ? { startPlace: save.place } : {};
}

/**
 * **Is the place she saved at somewhere in the park this page builds?**
 *
 * Indoors, always: a hotel room, a castle deck, the library, the arcade and
 * the Reptile House are the same rooms in every park, at the same far-off
 * origins (`spaceOrigins.ts`), so a save written in one comes back to it
 * whatever else changed. Out in the garden, only in the same seed's park — a
 * retired seed's profile has moved to the default park (`parkChangedUnderSave`),
 * and a `?seed=` pin can build a different one; a position from another park is
 * somewhere else entirely, so she starts at the gate there, everything else in
 * her save intact. A place with no `seed` predates it and was measured in this
 * profile's own park (`SavedPlace.seed`).
 *
 * **Not "the same park file".** This used to ask the park stamp, which hashes
 * the whole park source closure and so changed on almost every deploy — an
 * update put her back at the gate nearly every time (Jim, 20 Dec 2026). A spot
 * that the new build's geometry now covers is the put-down rule's to move her
 * off (`Game.restorePlace`), never a reason to forget where she was.
 */
function placeIsInThisPark(place: SavedPlace): boolean {
  if (place.space !== SPACE_GARDEN) return true;
  if (parkChangedUnderSave()) return false;
  return place.seed === undefined || place.seed === PARK_SEED_ASKED;
}

/**
 * Starts a new game in this page's slot (`activeSlot`) — throws away whatever
 * was saved there and makes a brand-new character.
 *
 * The save is cleared *first*, before the creator opens, so that closing the
 * tab halfway through making a new character cannot leave the old park behind
 * to be offered again — the child already said goodbye to it, and being asked
 * a second time would be worse than either answer.
 *
 * A {@link DeepLink} means a developer's URL brought us here with nobody to
 * ask — "goes straight into the ride" (or straight to the coordinate) has to
 * be true even from a completely empty profile, not only a returning one, so
 * this skips the form itself and hands `defaultCharacterChoice()`
 * (`ui/CharacterCreation.ts` — the exact defaults the form would otherwise
 * have started on) straight to `completeCharacterCreation`, same as the form's
 * own "Let's go!" would.
 */
function startFresh(
  canvas: HTMLCanvasElement,
  uiRoot: HTMLElement,
  splash: HTMLElement | null,
  deepLink?: DeepLink,
  made?: SlotIntent['made'],
): void {
  clearSave();

  // **A new game is a new park** (issue #426). The seed is read once, at
  // module load, by every generator — `parkManifest.ts` is already on
  // `main.ts`'s static import graph, so by the time she presses "start again"
  // this page has long since fixed which park it is building. Forgetting the
  // remembered seed and reloading is what actually gives her a different one;
  // anything short of that would hand her the same park she just said goodbye
  // to.
  //
  // Only a *remembered* seed is thrown away, and that is what stops this
  // looping: after the reload the seed is `drawn` (or, under `?seed=`,
  // `pinned`), and neither is redrawn. The reload keeps the URL, so a deep
  // link survives it, and it carries a note so the page after it goes
  // straight into the creator rather than back to the slot picker.
  //
  // A park *drawn* on this page is the new game's own — unless it was drawn
  // for a different slot (the picker opened on an empty last-played slot, and
  // the new game is in another one): then this slot draws its own, so two
  // slots never share a park by accident.
  const source = parkSeedSource();
  if (source === 'remembered' || (source === 'drawn' && parkSeedSlot() !== activeSlot())) {
    forgetParkSeed();
    reloadIntoSlot({ slot: activeSlot(), action: 'new', ...(made ? { made } : {}) });
    return;
  }
  // Another game is in this page already.
  if (aheadInStore) {
    reloadIntoSlot({ slot: activeSlot(), action: 'new' });
    return;
  }
  if (deepLink) {
    // `defaultCharacterChoice` includes the default pet and
    // `completeCharacterCreation` grants it following her, so a brand-new profile
    // already has something to ride with. The belt-and-braces call is for the
    // *continued* profile above, which may have none.
    gameStore.completeCharacterCreation(defaultCharacterChoice());
    saveFlags.markCharacterCreated();
    launchGame(canvas, uiRoot, splash, {}, deepLink);
    return;
  }
  const setOff = (choice: CharacterCreationChoice): void => {
    leaveSlotIntent({ slot: activeSlot(), action: 'new', made: { version: __APP_VERSION__, choice } });
    gameStore.completeCharacterCreation(choice);
    saveFlags.markCharacterCreated();
    launchGame(canvas, uiRoot, splash, {});
  };
  // She made her on the page before this one, and a file of the park's did not come.
  if (made?.version === __APP_VERSION__) setOff(made.choice);
  else {
    new CharacterCreation(uiRoot, { onComplete: setOff });
    splash?.classList.add('hidden');
    // What the creator needs is what the page asked for itself.
    if (document.readyState === 'complete') fetchTheRest();
    else window.addEventListener('load', fetchTheRest, { once: true });
  }
}

/**
 * Fetches and evaluates the park's own code, and hands back its constructor.
 *
 * **One place, so both boot paths load the same module the same way.** Awaiting
 * this is what runs every module-scope `const` that has not been run already —
 * so when the ride has pre-warmed them (`boot/parkGeneration.ts`) this settles
 * in a frame, and when nothing has (a continued save, a ride deep link, `/view` or `/spawn`)
 * it pays the full cost here exactly as the old static import did.
 *
 * The module cache makes it idempotent, so calling it twice is free.
 */
async function loadGame(options: GameOptions): Promise<typeof import('./Game').Game> {
  // Rapier (`physics/rapier.ts`) is fetched alongside the game: the world's
  // solids are built in `new Game(...)`, so both must be in hand first. So is
  // everything the park is built with (`startParts.ts`), and what two players need if two play.
  const [module] = await Promise.all([
    import('./Game'),
    loadPerfTools(),
    loadPhysics(),
    loadFarShapes(),
    ...[...START_PARTS, ...(playersChosen(options.players) ? [TWO_PLAYERS] : [])].map((part) => part.load()),
  ]);
  window.lgpAllHere?.();
  fetchTheRest();
  dropSlotIntent();
  return module.Game;
}

/**
 * `?pets=N` on any deep link: own `N` companions before the park is built —
 * or with `?pets=0`, have none of them out.
 *
 * For looking at issue #582 — a child's pets all having somewhere to sleep —
 * which cannot be judged on the one companion a default save owns. Grants
 * from the catalogue's own `walksInParade` items, so what turns up is real
 * animals the shop sells rather than a stand-in cast written out here; it
 * cycles the list if asked for more than exist.
 *
 * **Deliberately forgiving, like `/spawn`'s coordinate.** A missing, unreadable
 * or non-positive `pets` grants nothing at all and leaves the boot exactly as
 * it was — these are typed by hand, often off a message, and a typo must not
 * fail in front of whoever was sent the link. It is clamped because the URL is
 * an integer somebody can slip a zero onto, and building a thousand animals
 * would hang the tab rather than answer anything.
 */
function grantDebugPets(search: string): void {
  const raw = new URLSearchParams(search).get('pets');
  if (raw === null) return;
  const asked = Number(raw);
  // `?pets=0`: none out — every companion she owns back on her shelf, for
  // the session only, so a ride can be seen as she rides it with no pet (the
  // Skyride then seats a child of the crowd behind her).
  if (raw.trim() !== '' && asked === 0) {
    makeSessionUnsavable();
    for (const item of gameStore.get().inventory) if (walksInParade(item.kind)) gameStore.setFollowing(item.uid, false);
    return;
  }
  if (!Number.isFinite(asked) || asked < 1) {
    // Say so, exactly as `parseDebugSpawn` does for an unreadable `pos`. These
    // are typed by hand off a message, so the boot must survive it — but
    // opening the ordinary park in silence looks like the link simply does not
    // work, and the next thing anyone does is retype the same typo.
    console.warn(
      `?pets=${raw}: not a whole number of companions, so none were granted. ` +
        `Expected something like ?pets=5. Opening normally.`,
    );
    return;
  }
  const wanted = Math.min(Math.floor(asked), MAX_DEBUG_PETS);
  const companions = ALL_CATALOGUE_ITEMS.filter((item) => walksInParade(item.kind));
  if (companions.length === 0) return;

  // **Nothing this session does may ever reach the real save.** Called before
  // the first grant, not after, so an exception midway cannot leave granted
  // pets in a still-savable session. See `makeSessionUnsavable` for why this
  // link needs it when `/spawn` does not: `continueGame` hydrates the **real
  // profile** before `launchGame` runs, `givePetOnce` bumps the revision
  // the autosave is gated on, and the inventory is part of `SaveFile` — so
  // without this, `…/hotel-suite?pets=12` typed against production on the
  // machine holding Eleri's save would give her twelve companions for ever,
  // with no inverse.
  makeSessionUnsavable();
  // `givePetOnce` is what `/slide-with-pets` grants through — the store's
  // own "already got one" test, so pasting the link twice does not double the
  // line. Past the catalogue's length that stops adding, which is the honest
  // answer: there are only so many different companions to own. Quietly, as
  // the showcase stocks: a link that hands her pets is setting a scene, not
  // her asking them, so none flies to the Cute-o-dex.
  gameStore.quietly(() => {
    for (let i = 0; i < wanted; i += 1) {
      const spec = companions[i % companions.length];
      if (spec !== undefined) gameStore.givePetOnce(spec);
    }
  });
  gameStore.setCarried(null);

  // **Say when the number asked for cannot all be shown**, because the
  // shortfall is in a different system and looks like this link is broken.
  //
  // Only `MAX_PARADE_VISIBLE` companions have a body in the park at once, and
  // `Parade.sendPetToBed` is a no-op for one that has none — so past that
  // count some animals never walk to a bed however many beds were built. That
  // cap predates `?pets=` and is a deliberate design limit ("more than this
  // and the park disappears"), not something this link should quietly raise;
  // the honest thing is to let the URL grant what was asked and announce what
  // will not be visible. The beds themselves are all dressed either way —
  // `Hotel.dressPetBeds` reads the inventory, not the line — so a large `N`
  // still answers "is there a bed for every pet?", just not "does every pet
  // walk to one".
  const owned = gameStore.get().inventory.filter((item) => walksInParade(item.kind)).length;
  if (owned > MAX_PARADE_VISIBLE) {
    console.warn(
      `?pets=${String(wanted)}: ${String(owned)} companions are owned and their beds are all ` +
        `built, but only ${String(MAX_PARADE_VISIBLE)} walk behind the player at once, so at ` +
        `most ${String(MAX_PARADE_VISIBLE)} can be seen going to bed. This is the parade's own ` +
        `pre-existing cap, not the pet-bed code. Use ?pets=5 to watch every pet reach a bed.`,
    );
  }
}

/**
 * `?bagpets=N` on any deep link: own `N` companions and have every one of them
 * in her backpack — what the pets button at the top left opens. Granted by
 * {@link grantDebugPets}, then all put away by its `?pets=0`, so it is as
 * unsavable and as forgiving as they are.
 */
function grantDebugBagPets(search: string): void {
  const asked = new URLSearchParams(search).get('bagpets');
  if (asked === null) return;
  grantDebugPets(`pets=${asked}`);
  grantDebugPets('pets=0');
}

/**
 * The most companions `?pets=` will grant. Not a rule about the game — the
 * store puts no ceiling on ownership — purely a guard on a hand-typed URL.
 */
const MAX_DEBUG_PETS = 40;

/**
 * `?pet=<species>` on any deep link: own that companion, at the front of her
 * line, before the park is built — any species by the tail of its catalogue id
 * (`pet.<species>`): `bunny`, `puff`, `ripikaWild`, `snakeMint`… A comma list
 * grants several, the last one at the front.
 *
 * `?pets=N` grants N in catalogue order, so it cannot ask for one animal in
 * particular, and that is what judging the slide's chase camera needs (#803):
 * the front of her line is the one that rides, and a puff frames nothing like
 * a mouse. `/slide?seed=1&pet=puff` puts the biggest companion there is on
 * park 1's slide, straight away. Granted the same way as `?pets=` (the store's
 * own `givePetOnce`, newest at the front of the line), and the session is
 * made unsavable for the same reason: a link typed on the machine holding
 * Eleri's save must not hand her a pet for ever.
 *
 * Forgiving like the rest: a species the catalogue does not sell as a
 * companion grants nothing, and says so.
 */
function grantDebugPet(search: string): void {
  const raw = new URLSearchParams(search).get('pet');
  if (raw === null) return;
  const species = raw.split(',').map((name) => name.trim()).filter((name) => name.length > 0);
  const specs = species.map((name) => ({
    name,
    spec: ALL_CATALOGUE_ITEMS.find((item) => item.id === `pet.${name}` && walksInParade(item.kind)) ?? null,
  }));
  for (const { name, spec } of specs) {
    if (spec === null) {
      console.warn(
        `?pet=${name}: no companion 'pet.${name}' in the catalogue, so it was not granted. ` +
          `Expected something like ?pet=puff.`,
      );
    }
  }
  const found = specs.flatMap(({ spec }) => (spec === null ? [] : [spec]));
  if (found.length === 0) return;
  makeSessionUnsavable();
  // Quietly, like `?pets=`: setting a scene, not a find.
  gameStore.quietly(() => {
    for (const spec of found) gameStore.givePetOnce(spec);
  });
  gameStore.setCarried(null);
}

/**
 * `?wheelchair=1` (or `=0`) — her in a wheelchair, or out of one, on any boot
 * path, before the park is built (her model is built from
 * `PlayerState.wheelchair`). `/spawn?pos=x,z&wheelchair=1` rolls her about;
 * `/rail-race?wheelchair=1` boards the flat-bed cart.
 *
 * The session is made unsavable, as `?pets=` makes it: a link typed on the
 * machine holding Eleri's save must not change who she made, for ever.
 */
function seatDebugWheelchair(search: string): void {
  const value = new URLSearchParams(search).get('wheelchair');
  if (value === null) return;
  const on = value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : null;
  if (on === null) {
    console.warn(`Land of Good Places: ?wheelchair=${value} not understood — expected 1 or 0.`);
    return;
  }
  makeSessionUnsavable();
  gameStore.setWheelchair(on);
}

/**
 * `?shirt=castle` and `?skirt=1` (or `=0`) — her in that shirt or skirt on any
 * boot path, and in her wardrobe: `/wardrobe?shirt=football&kit=greenWhiteHoops`,
 * and with `&number=7` on her number. The session is made
 * unsavable, as {@link seatDebugWheelchair} makes it.
 */
function dressDebugClothes(search: string): void {
  const params = new URLSearchParams(search);
  // `arsenal` is what the football shirt was called in its first previews.
  // The Lionesses' was once a shirt of its own, and is asked for as one still.
  const asked = params.get('shirt');
  const shirt = asked === 'arsenal' || asked === 'lionesses' ? 'football' : asked;
  const kit = asked === 'lionesses' ? asked : params.get('kit');
  const number = params.get('number');
  const skirt = params.get('skirt');
  if (shirt === null && skirt === null && kit === null && number === null) return;
  const shirtKind = SHIRT_KINDS.find((kind) => kind === shirt);
  if (shirt !== null && !shirtKind) {
    console.warn(`Land of Good Places: ?shirt=${shirt} not understood — expected one of ${SHIRT_KINDS.join(', ')}.`);
  }
  const footballKit = FOOTBALL_KITS.find((one) => one === kit);
  if (kit !== null && !footballKit) {
    console.warn(`Land of Good Places: ?kit=${kit} not understood — expected one of ${FOOTBALL_KITS.join(', ')}.`);
  }
  const footballNumber = Number(number);
  if (number !== null && !isShirtNumber(footballNumber)) {
    console.warn(`Land of Good Places: ?number=${number} not understood — expected 1 to 99.`);
  }
  makeSessionUnsavable();
  gameStore.setClothes({
    ...(isShirtNumber(footballNumber) ? { footballNumber } : {}),
    ...(footballKit ? { footballKit } : {}),
    ...(shirtKind ? { shirtKind } : {}),
    ...(skirt === null ? {} : { bottomKind: skirt === '0' ? ('plain' as const) : ('skirt' as const) }),
  });
}

/**
 * `?glasses=sunglasses` (or `star`, or `heart`): her in a pair on any boot path,
 * and in her wardrobe: `/wardrobe?glasses=sunglasses`. The session is made
 * unsavable, as {@link seatDebugWheelchair} makes it.
 */
function wearDebugGlasses(search: string): void {
  const value = new URLSearchParams(search).get('glasses');
  if (value === null) return;
  const kind = GLASSES_KINDS.find((one) => one === value);
  if (!kind) {
    console.warn(`Land of Good Places: ?glasses=${value} not understood — expected one of ${GLASSES_KINDS.join(', ')}.`);
    return;
  }
  makeSessionUnsavable();
  gameStore.setGlasses(kind);
}

/** `?hair=long`: her with that hairstyle on any boot path, `/selfie?hair=messy` say; never saved, as {@link seatDebugWheelchair}'s. */
function wearDebugHair(search: string): void {
  const value = new URLSearchParams(search).get('hair');
  if (value === null) return;
  const style = HAIR_STYLES.find((one) => one === value);
  if (!style) {
    console.warn(`Land of Good Places: ?hair=${value} not understood — expected one of ${HAIR_STYLES.join(', ')}.`);
    return;
  }
  makeSessionUnsavable();
  gameStore.setHairStyle(style);
}

/** `?penguin`: her in the penguin suit and the penguin face paint, on any boot path; never saved, as {@link seatDebugWheelchair}'s. */
function dressDebugPenguin(search: string): void {
  if (!new URLSearchParams(search).has('penguin')) return;
  makeSessionUnsavable();
  gameStore.quietly(() => gameStore.buy(PENGUIN_SUIT_ITEM));
  gameStore.setWornHat(gameStore.get().inventory.find(({ id }) => id === PENGUIN_SUIT_ITEM.id)?.uid ?? null);
  gameStore.setFacePaint('penguin');
}

/** What `?balloons=` hands her, in turn: every kind the shops sell. */
const DEBUG_BALLOONS: readonly string[] = ['balloon.dalmatian', 'balloon.corgi', 'balloon.chicken', 'balloon.snake', 'balloon.keebKerb'];

/**
 * `?balloons=3` — that many balloons (one to six) in her hand, on any deep
 * link: `/spawn?pos=0,30&balloons=3`; or these ones: `&balloons=snake,corgi`. Bought through the store's own door, and
 * never saved, as `?pets=` is not. With this link she has these and no others.
 */
function grantDebugBalloons(search: string): void {
  const value = new URLSearchParams(search).get('balloons');
  if (value === null) return;
  const named = /^[a-z]/i.test(value) ? value.split(',').map((kind) => `balloon.${kind}`) : null;
  const count = named ? named.length : Number(value);
  if (!Number.isInteger(count) || count < 0 || count > 6 || named?.some((id) => !DEBUG_BALLOONS.includes(id))) {
    console.warn(`Land of Good Places: ?balloons=${value} not understood — expected 0 to 6, or up to six of ${DEBUG_BALLOONS.map((id) => id.slice('balloon.'.length)).join(', ')}.`);
    return;
  }
  makeSessionUnsavable();
  gameStore.quietly(() => {
    for (const owned of gameStore.get().inventory) if (owned.kind === 'balloon' && owned.following) gameStore.setFollowing(owned.uid, false);
    for (let i = 0; i < count; i += 1) {
      const id = (named ?? DEBUG_BALLOONS)[i % (named ?? DEBUG_BALLOONS).length]!;
      const item = DEX_ITEMS.find((one) => one.id === id);
      if (!item) continue;
      gameStore.buy({
        id: item.id,
        kind: item.kind,
        displayName: item.displayName,
        icon: item.icon,
        category: item.category,
        shopId: item.shopId,
        price: 0,
        carryable: item.carryable,
      });
    }
  });
}

/** `?jetpack=1` — a jet pack on her back, on any deep link. Never saved, as `?pets=` is not. */
function grantDebugJetpack(search: string): void {
  if (new URLSearchParams(search).get('jetpack') !== '1') return;
  const item = DEX_ITEMS.find((one) => one.kind === 'jetpack');
  if (!item) return;
  makeSessionUnsavable();
  gameStore.quietly(() => {
    gameStore.buy({
      id: item.id,
      kind: item.kind,
      displayName: item.displayName,
      icon: item.icon,
      category: item.category,
      shopId: item.shopId,
      price: 0,
      carryable: item.carryable,
    });
  });
}

/** What `/cute-o-dex` puts on the shelf — one or two of each kind of thing, so every kind of cubby shows. */
const DEX_SHOWCASE: readonly string[] = [
  'pet.ripika',
  'pet.bunny',
  'pet.puff',
  'toy.biscuit',
  'toy.star',
  'balloon.corgi',
  'hat.crown',
  'hat.party',
  'sticker.hearts',
  // What hatched, not the egg: an egg has no space on the shelf (`DEX_ITEMS`).
  'egg.prize.ripika',
  'keychain.star',
  'ice.rainbowTriple',
  'floss.pink',
];

/**
 * Stocks the Cute-o-dex for `/cute-o-dex` — see its `DeepLink` kind. Through
 * the store's own doors (`buy`, which is free in normal mode, `collectFlower`,
 * `markBookRead`, `discoverSecret`, `giveLibraryCard`), so what is on the shelf
 * is exactly what a child would have put there.
 */
function grantDexShowcase(all: boolean, except: readonly string[]): void {
  makeSessionUnsavable();
  // Stocking the shelf is not finding anything: nothing flies.
  gameStore.quietly(() => stockDexShowcase(all, except));
}

/** `except`: what `?collect=` is about to collect, so it is new and is shown off, and what `?show=` shows unfound. */
function stockDexShowcase(all: boolean, except: readonly string[]): void {
  const items = DEX_ITEMS.filter((item) => (all || DEX_SHOWCASE.includes(item.id)) && !except.includes(item.id));
  for (const item of items) {
    gameStore.buy({
      id: item.id,
      kind: item.kind,
      displayName: item.displayName,
      icon: item.icon,
      category: item.category,
      shopId: item.shopId,
      price: 0,
      carryable: item.carryable,
    });
  }
  const crown = gameStore.get().inventory.find((owned) => owned.id === 'hat.crown');
  if (crown) gameStore.setWornHat(crown.uid);
  // A jet pack goes straight on when bought; a shelf to look at wants her on her feet.
  gameStore.setWornJetpack(null);
  gameStore.setCarried(null);
  for (const colour of all ? FLOWER_COLOURS : (['pink', 'yellow'] as const)) {
    if (!except.includes(`flower.${colour}`)) gameStore.collectFlower(colour);
  }
  for (const book of all ? BOOKS : BOOKS.slice(0, 1)) if (!except.includes(bookCollectionId(book.id))) markBookRead(book);
  for (const secret of all ? SECRETS : SECRETS.slice(0, 1)) if (!except.includes(secret.id)) discoverSecret(secret.id);
  for (const selfie of all ? SELFIES : SELFIES.slice(0, 2)) if (!except.includes(selfie.id)) grantSelfie(selfie.id);
  giveLibraryCard();
}

/**
 * `/cute-o-dex?collect=` — collects each id through the door a child would
 * have used, so it flies to the Cute-o-dex exactly as it would in play.
 * Loud about an id it does not know, like the other deep links.
 */
function collectForDeepLink(ids: readonly string[]): void {
  for (const id of ids) {
    const item = DEX_ITEMS.find((candidate) => candidate.id === id);
    const colour = FLOWER_COLOURS.find((candidate) => `flower.${candidate}` === id);
    const book = BOOKS.find((candidate) => bookCollectionId(candidate.id) === id);
    if (item) {
      gameStore.buy({
        id: item.id,
        kind: item.kind,
        displayName: item.displayName,
        icon: item.icon,
        category: item.category,
        shopId: item.shopId,
        price: 0,
        carryable: item.carryable,
      });
    } else if (colour) gameStore.collectFlower(colour);
    else if (book) markBookRead(book);
    else if (SECRETS.some((secret) => secret.id === id)) discoverSecret(id);
    else if (SELFIES.some((selfie) => selfie.id === id)) grantSelfie(id);
    else console.warn(`/cute-o-dex?collect=${id}: nothing in the Cute-o-dex has that id, so nothing was collected.`);
  }
}

function launchGame(
  canvas: HTMLCanvasElement,
  uiRoot: HTMLElement,
  splash: HTMLElement | null,
  options: GameOptions,
  deepLink?: DeepLink,
): void {
  // A developer deep link — a ride, `/view` or `/spawn` — is the only thing
  // that skips the cat-bus arrival, and all three for the same reason: the
  // entire point of typing one of those URLs is to be looking at the thing it
  // names on the first frame, not sitting through an arrival first. Everything
  // else leaves the decision to the save flag, so the arrival is what happens
  // unless something says otherwise — forgetting to wire an opt-out shows up
  // as a bus that should not be there, which somebody notices, rather than as
  // no bus at all, which nobody did for twelve days. Asking the union once,
  // rather than testing each kind, is what means a fourth link added later
  // cannot forget to opt out. See `world/entrance/ArrivalSequence.ts`.
  //
  // **`/arrive` is the single exception, and it is an exception to the value,
  // not to the rule.** The union is still asked exactly once — a fifth link
  // added tomorrow still cannot forget to opt out, because the default arm is
  // still "any deep link means no bus". `/arrive` names the bus, so for it the
  // answer is `true` rather than absent: absent would defer to
  // `arrivalIsDue()`, and on a profile that has already arrived that is
  // `false`, so the one URL whose entire purpose is to show the arrival would
  // silently show a park instead.
  startRecording();
  // The phone took the graphics away: nothing will be drawn again on this page.
  canvas.addEventListener('webglcontextlost', () => showProblem('the graphics context was lost'), { once: true });
  const wantsTheBus = deepLink?.kind === 'arrive';
  const gameOptions: GameOptions =
    deepLink !== undefined
      ? { ...options, arriveByBus: wantsTheBus, ...(deepLink.kind === 'book' ? { startPlace: readingPlace(deepLink.bookId) } : {}) }
      : options;

  // **`?pets=N` — arrive already owning N companions (#582).** Here, and
  // nowhere else, because this is the one funnel every boot path reaches
  // *before* `new GameClass(...)`, and the hotel reads the inventory **once**,
  // in its own constructor (`Hotel.ownedCompanions`). Granting after the park
  // exists dresses the bedrooms against the old inventory and proves nothing —
  // an earlier round of browser QA on this very feature lost an afternoon to
  // exactly that, and `check:hotel`'s own casts carry the same warning.
  //
  // It exists because `/hotel-suite` alone cannot show what #582 changed: a
  // default save owns one companion, one bed is all anyone sees, and the whole
  // question — *where do my other pets sleep?* — needs more than one pet to
  // ask. A URL a developer types, never a button a child presses, exactly as
  // `/view` and `/spawn` are.
  grantDebugPets(location.search);
  grantDebugBagPets(location.search);
  // `?pet=puff` — the same funnel, for one species in particular (#803).
  grantDebugPet(location.search);
  // `?wheelchair=1` (or `=0`) — the same funnel, for the same reason: her
  // model is built from `PlayerState.wheelchair` in `new GameClass(...)`, so it
  // has to be set before that. Works on any deep link —
  // `/spawn?pos=x,z&wheelchair=1` to roll her about, `/rail-race?wheelchair=1`
  // for the flat-bed cart.
  seatDebugWheelchair(location.search);
  dressDebugClothes(location.search);
  wearDebugGlasses(location.search);
  wearDebugHair(location.search);
  dressDebugPenguin(location.search);
  grantDebugBalloons(location.search);
  grantDebugJetpack(location.search);
  // `/book` files a bookmark when a book is read to the end — see its
  // `DeepLink` kind for why that must never reach a real save.
  if (deepLink?.kind === 'book') makeSessionUnsavable();
  // `/cute-o-dex` stocks the shelf here, before the park is built, for the
  // reason `?pets=` does: the hotel reads the inventory once, in its own
  // constructor.
  if (deepLink?.kind === 'cuteODex') {
    grantDexShowcase(deepLink.all, deepLink.show === null ? deepLink.collect : [...deepLink.collect, deepLink.show]);
  }

  const engine = ahead?.engine ?? new Engine(canvas);
  // Icons of things (`ui/thingIcon.ts`) draw on the park's own renderer from
  // here on, rather than holding a WebGL context of their own.
  useRendererForIcons(engine.renderer);

  // **The ride comes first, and the park is built while it plays.**
  //
  // Only for a genuine arrival: a ride deep link, `/view` or `/spawn` has already said
  // `arriveByBus: false`, and a continued save has already arrived, so both go
  // straight to the park exactly as before. `arrivalIsDue()` is the same one
  // question `Entrance` asks — asked here too rather than answered a second
  // way, so a journey without an arrival behind it is not expressible.
  // `/arrive` forces the journey outright: `arrivalIsDue()` reads the save flag,
  // which is false for everyone who has already arrived once — i.e. for nearly
  // every profile this link will ever be typed on.
  if (gameOptions.arriveByBus === true || (gameOptions.arriveByBus !== false && arrivalIsDue())) {
    // **`/arrive?at=<beat>` does not take the ride at all.** Jim, 11 September
    // 2026: *"it just shouldn't show that part at all."*
    //
    // **The bus he was sitting through is not the arrival.** There are two
    // cat-bus sequences here and four rounds of feedback conflated them: the
    // *arrival* (`ArrivalSequence`, the bus pulling up at the gate — the thing
    // `?at=` names, which `runTo` has always landed on instantly), and the
    // *ride* (`BusJourney`, the loading screen: an interior shot of a bus full
    // of children that runs `JOURNEY_SECONDS`, three quarters of a minute, whatever
    // the machine). Every "close-up of her face between seat backs" reported on
    // this workstream was the ride, not a camera anybody had aimed.
    //
    // So a beat link takes the same route `/spawn` does: build the park behind
    // the ordinary boot splash and hand straight over, with `arriveByBus` still
    // true so `Entrance` builds the arrival for `fastForwardArrival` to run
    // forward.
    //
    // **Why not simply shorten the ride.** That was built and measured first:
    // dropping its two minimum waits and drawing none of it still took **14.8 s**
    // to reach the park on this machine, against **4.4 s** this way, because the
    // ride's import ladder loads one module per frame by design and no frame
    // budget can make that quick. A mechanism that is three times slower than
    // the route already in the file is not worth keeping for the loading card
    // it would show.
    if (deepLink?.kind === 'arrive' && deepLink.beat !== undefined) {
      finishLaunch(engine, uiRoot, gameOptions, deepLink).catch(showBootFailure);
      return;
    }
    rideInThenPlay(engine, uiRoot, splash, gameOptions, () => {
      finishLaunch(engine, uiRoot, gameOptions, deepLink).catch(showBootFailure);
    });
    return;
  }
  finishLaunch(engine, uiRoot, gameOptions, deepLink).catch(showBootFailure);
}

/**
 * Plays the cat bus's journey, **generating the park during it**, then hands
 * over.
 *
 * > *"this is the time when the procgen should actually run, amortised over
 * > many small tasks over many frames, so it acts as a kind of loading screen
 * > for the park generation"* — Jim, 7 August 2026
 *
 * Which is now what happens, and the ordering below is the whole feature:
 *
 * 1. **Draw the bus.** Nothing else may happen on frame one.
 * 2. **Generate, eight milliseconds at a time** (`ParkGeneration`), from frame
 *    two onwards. This is the ~4 s of module-scope solving that used to sit in
 *    front of the first pixel — five ride plans one per frame, then the
 *    ginormous slide's 3.46 s search sliced at every joint.
 * 3. **Build the `World`** once, and only once generation says it is finished.
 * 4. **Offer the skip**, and only once there is a park to skip to.
 *
 * **The skip is gated on `game` existing**, which is the generator's own
 * completion signal and not a timer that hopes to match it. There is no way to
 * offer the skip early here without also having somewhere to skip *to*, which
 * is the property Jim asked for: *"make it skippable only once the park has
 * generated"*.
 *
 * The one thing still unamortised is `new Game(...)` itself — 442 ms of `World`
 * construction in a single synchronous constructor. It was always hidden by the
 * ride, it is 10% of what the boot costs, and slicing a constructor is a much
 * larger job than slicing a search; `JourneyDirector.overrunning` covers the
 * case where even that does not fit.
 */
function rideInThenPlay(
  engine: Engine,
  uiRoot: HTMLElement,
  splash: HTMLElement | null,
  options: GameOptions,
  handOver: () => void,
): void {
  const rider = (player: PlayerState): JourneyRider => ({
    skin: player.skinColour,
    hair: player.hairColour,
    outfit: player.outfitColour,
    outfitArms: player.outfitArmsColour,
    clothes: clothesOf(player),
    hairStyle: player.hairStyle,
  });
  // With two players both ride in, in one film: the second child in the seat
  // beside player one's. She is the guest `secondPlayer.ts` makes her until
  // she can choose a character of her own.
  const journey = new BusJourney(rider(gameStore.get().player), playersChosen(options.players) ? rider(guestLook()) : undefined);

  const director = new JourneyDirector();
  const generation = new ParkGeneration();
  const skip = new JourneySkip();
  // The opening credit, over the whole ride. Mounted on `document.body` for the
  // same reason the skip button is — `Hud` empties `#ui-root` from `new Game()`,
  // which happens mid-ride — and disposed everywhere the ride tears down, of
  // which there are two: `finish()` and the generation-failure path below.
  const title = new JourneyTitle();
  // The loading caption, shown only while the bus is parked at the gate waiting
  // for a slow device to finish the park (`director.overrunning`). Idle and
  // invisible for the whole of an on-time ride. Mounted and torn down alongside
  // the title, for the same `#ui-root`-is-emptied reason.
  const wait = new JourneyWait();
  // What the game is and what it is for, a message at a time over the ride.
  const words = new JourneyWords();
  // Same spirit as `window.game` below: something to poke from a console, and
  // the only practical way to drive a capture. Headless WebGL runs the park at
  // one or two frames a second and `Loop` clamps `dt` to `MAX_FRAME_DELTA`, so
  // ride time and wall-clock time are an order of magnitude apart — a capture
  // script that sleeps is measuring the wrong clock.
  if (import.meta.env.DEV) {
    (
      window as unknown as {
        journey: {
          ride: BusJourney;
          skipOffered: () => boolean;
          // The generation's own view of itself, for a capture to watch the
          // loading screen actually loading. Read-only questions; nothing here
          // can drive the boot.
          stage: () => string;
          generationReady: () => boolean;
          framesWorked: () => number;
          parkReady: () => boolean;
          /** Which shot the ride's own director is cutting to — see `BusJourney`. */
          view: () => string;
          // The shader warm-up's own view of itself, same spirit as the
          // generation's above: a capture has to be able to see whether the
          // programs really were compiled before hand-over, rather than infer
          // it from how smooth the park felt afterwards.
          warmReady: () => boolean;
          warmRemaining: () => number;
          warmSpentMs: () => number;
          warmWorstMs: () => number;
          warmFrames: () => number;
        };
      }
    ).journey = {
      ride: journey,
      view: () => journey.view,
      skipOffered: () => director.skipOffered,
      stage: () => generation.stage,
      generationReady: () => generation.ready,
      framesWorked: () => generation.framesWorked,
      parkReady: () => director.parkReady,
      warmReady: () => director.warmupReady,
      warmRemaining: () => warmup?.progress.remaining ?? -1,
      warmSpentMs: () => warmup?.spentMs ?? 0,
      warmWorstMs: () => warmup?.worstMs ?? 0,
      warmFrames: () => warmup?.framesWorked ?? 0,
    };
  }
  let done = false;
  // Built the moment the park is, because it needs that park's scene and
  // camera. Null until then, which is also `shouldWarmShaders`'s answer.
  let warmup: ShaderWarmup | null = null;
  let GameClass: Awaited<ReturnType<typeof loadGame>> | null = null;
  /** The park while it is being built. */
  let building: Slices<Park> | null = null;

  const leave = (): void => {
    loop.stop();
    skip.dispose();
    title.dispose();
    wait.dispose();
    words.dispose();
    journey.dispose();
  };
  const finish = (): void => {
    if (done) return;
    done = true;
    leave();
    handOver();
  };
  const failed = (error: unknown): void => {
    leave();
    showBootFailure(error);
  };

  skip.onPress(() => {
    // Only ever reachable once the skip is offered — `JourneySkip` is not shown
    // before then — but asked rather than assumed, because "the button is
    // hidden" and "the button does nothing" are two different guarantees and
    // only one of them survives a stray tap on a touchscreen.
    if (!director.skipOffered) return;
    finish();
  });

  const loop = new Loop((tick) => {
    director.advance(tick.dt);
    // **The bus keeps driving rather than parking.** The drive is an infinitely
    // repeating world; it only stops looping and cuts to the park once the
    // director says the park is ready *and* the minimum ride has been seen
    // (`readyToArrive`). Until then a slow device simply loops for longer — the
    // bus is always moving, so there is never a parked wait.
    journey.update(tick.dt, director.readyToArrive);
    // **`animationTime`, not `elapsed`.** `elapsed` is a distance down the lane
    // dressed as a clock: it once clamped at the ride's end and stops dead while the
    // bus waits. Feeding it to the title froze the letters mid-jump for the
    // whole of an overrun — which QA measured at one title layout in 51 samples
    // over 6.4 s, against 262 during the ride, and read as a crash rather than
    // as a wait. Anything drawn that must keep moving reads the clock that
    // never stops. See `ui/JourneyTitle.ts` and `BusJourney.animationTime`.
    title.update(journey.animationTime);
    words.update(journey.elapsed, journey.arrivingNow);
    // **The loading caption.** Shown only while the drive is looping past its
    // nominal length waiting for a slow device to finish the park (`overrunning`),
    // and told which part is being built so the wait reads as progress. The bus is
    // moving throughout now, so this reassures rather than rescues; idle and
    // invisible for the whole of an on-time ride.
    wait.update(director.overrunning, generation.stage);
    const renderer = engine.renderer;
    renderer.clear(true, true, true);
    journey.render(renderer, engine.width, engine.height);

    // **The park's generation, a slice at a time, behind a moving bus.**
    //
    // From frame two onwards, and never more than a few milliseconds of it, so
    // the orbit does not stutter. `ParkGeneration` owns what runs in what order;
    // all that is decided here is *when* it may have the CPU, which is: after
    // the bus has been drawn, and before anything downstream of it.
    if (director.shouldAdvanceGeneration()) {
      // Eight milliseconds while the bus is rolling and the orbit must not
      // stutter; most of the frame once it has parked at the gate and the only
      // thing left to do is finish. `JourneyDirector` owns which it is — see
      // `overrunAwareBudgetMs`, and the measured minutes-long wait it removes.
      generation.advance(
        director.overrunAwareBudgetMs(GENERATION_BUDGET_MS, OVERRUN_GENERATION_BUDGET_MS),
      );
      if (generation.ready) director.noteGenerationReady();
      // A park that cannot be generated is not something to keep driving a bus
      // in front of. Without this the ride idles at the kerb for ever waiting
      // for a `ready` that will never come — see `showBootFailure`.
      const problem = generation.failed;
      if (problem) {
        failed(problem);
        return;
      }
    }

    // The `World`, once — and only once every route it reads has been solved.
    // `Game`'s constructor is synchronous, so this is one hitch in a
    // long ride rather than a wait in front of a blank screen.
    if (director.shouldBuildPark()) {
      director.noteParkBuildStarted();
      // The park's HUD belongs to the park. `Game`'s constructor mounts the
      // whole of it, and without this the pills, the buttons and the backpack
      // would appear over a bus in a lane a mile from anywhere the controls
      // mean anything. Put back at hand-over, below.
      uiRoot.style.visibility = 'hidden';
      // Already fetched and evaluated by the generation above, so this settles
      // on the next frame rather than going to the network.
      void loadGame(options)
        .then((module) => {
          GameClass = module;
          building = GameClass.parkInSlices(engine, options);
        })
        // **Without this the ride has no bottom.** The generation-failure path
        // above covers a park that cannot be *solved*; this covers the chunk
        // failing to load, and {@link failed} is the constructor throwing too.
        // Neither of those sets `generation.failed`. Every escape route is downstream of
        // `noteParkReady()`: the skip is only shown there, `skipOffered` reads
        // `parkReady`, and `shouldBuildPark()` will not fire twice because
        // `parkStartedOnFrame` is already set. So a rejection here left the bus
        // idling at the gate for ever with no skip, no error and no retry —
        // the one way a first-run player could genuinely be stuck, and the
        // exact shape of the thing Jim reported seeing.
        .catch(failed);
    }

    // The park itself, a share of a frame at a time: built in one go, the bus
    // stood still for it, 2 s on a Mac and 9 s on one four times slower.
    if (building && GameClass) {
      const until = performance.now() + director.overrunAwareBudgetMs(BUILD_BUDGET_MS, OVERRUN_BUILD_BUDGET_MS);
      try {
        while (building && performance.now() < until) {
          const part = building.next();
          if (!part.done) continue;
          building = null;
          handOverGame = new GameClass(engine, uiRoot, options, part.value);
          // **The completion signal, and there is only one.** A park object in
          // hand — not a timer that hopes to match how long one takes to build.
          director.noteParkReady();
          // **The park, and only the park** — the game's own warm-up, the one
          // a boot without this ride finishes behind its first cover instead
          // (`Game.parkWarmup`): every slice under both the park's lightings,
          // every caster's depth program, linked and used once. Every room is
          // compiled behind its own door's iris, against its own lights, the
          // first time she goes in (`core/viewWarmup.ts`): compiled here,
          // against the park's, it was a program no room ever draws with — a
          // room hides the sun's rig (`DayNight.setIndoors`) and the park's own
          // lamps leave the graph with the park (`World.update`), and the light
          // counts are part of every program's key.
          warmup = handOverGame.parkWarmup;
          skip.show();
        }
      } catch (error) {
        failed(error);
        return;
      }
    }

    // **The park's shader programs, a few milliseconds at a time.**
    //
    // Same loop, same budget, same reason as the generation slicing above: the
    // work has to happen somewhere, and behind a moving bus is the one place it
    // costs a child nothing. Without this, 64 of the park's 116 programs
    // compiled while she was walking about, one of them freezing a frame for
    // 1.29 s. See `boot/shaderWarmup.ts`.
    //
    // Then the library's book reader (#717), behind the same bus and on the
    // same budget: it draws in its own scene, under its own lamp, and its
    // pictures into render targets under their own light rigs, so not one of
    // the park's programs serves it — a first book opened cold would link a
    // dozen mid-frame. Whole steps only, like the park's slices.
    // Her route lattice, a slice a ride frame, for the same reason as the
    // shaders below (step 1b of the 120 fps plan — `Game.warmNavigation`).
    handOverGame?.warmNavigation();
    if (warmup && director.shouldWarmShaders()) {
      const budget = director.overrunAwareBudgetMs(WARMUP_BUDGET_MS, OVERRUN_WARMUP_BUDGET_MS);
      // Everything a share at a time behind the bus; its last step — drawing
      // the whole park once — is the hand-over's cover's (`Game.parkWarmup`).
      if (!warmup.readyToDraw) {
        warmup.advance(budget);
      } else if (handOverGame) {
        const reader = handOverGame.bookReader;
        const started = performance.now();
        let more = true;
        while (more && performance.now() - started < budget) more = reader.warmStep();
        // …then the action chips' pictures (`ui/thingIcon.ts`), in what is left
        // of the share: their own lights, so none of the park's programs either.
        if (!more) more = warmIcons(budget - (performance.now() - started));
        if (!more) director.noteWarmupReady();
      }
    }

    if (director.readyToHandOver) finish();
  });
  // The splash goes the moment the ride is on screen, not when the park is.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => splash?.classList.add('hidden'));
  });
  loop.start();
}

/** The park, once there is one — built by {@link rideInThenPlay} or here. */
let handOverGame: Game | null = null;

/** How many parts {@link Game.parkInSlices} comes in, near enough, for the bar. */
const PARK_PARTS = 55;
/** The rest of the bar's share for the park is for the game made with it. */
const PARK_AT_MOST = 0.85;
/** Of a frame, for building the park behind something else: the bus or the slot picker; and once the bus only waits for it. */
const BUILD_BUDGET_MS = 12;
const OVERRUN_BUILD_BUDGET_MS = 24;
/** The park is built for this long at a time behind the loading bar. */
const BUILD_AT_A_TIME_MS = 40;

/** Fetches the game and all that the park is built with, for a game with `options`. */
async function loadForPark(options: GameOptions): Promise<Awaited<ReturnType<typeof loadGame>>> {
  // The prebuilt park first (`boot/prebuiltPark.ts`): `new Game` forces the
  // plan, and the plan's driver reads the offered file once, when it starts.
  // Already settled when the ride built the park; on a continued save, a deep
  // link, `/view` or `/spawn` this is where the whole search is saved.
  await loadPrebuiltPark();
  // A room she starts inside — a save that restores in one, a deep link that
  // opens in one — is fetched now, alongside the game, so the building finds
  // it here and furnishes it in its constructor (`world/interiors.ts`). Every
  // other room waits for its door. A room that will not load (offline on a
  // first visit) is not fatal: its building says so and fetches it again.
  // So too the body of any companion she owns that is a lazy file (Keeb-Kerb's,
  // #799), so her line is whole on the first frame; one that will not load
  // joins her line when it does (`Parade.joinOnceLoaded`).
  const preload = new Set([
    ...interiorsToPreload(options.startPlace?.space, location.pathname),
    ...ownedLazyBodies(gameStore.get()),
    // The pets' clothes, if one of hers has chosen any, so it is dressed on
    // the first frame wherever it is (`art/models/petClothes.ts`' `PET_CLOTHES`).
    ...(ownsPetClothes(gameStore.get().inventory) ? [PET_CLOTHES] : []),
    ...(gameStore.get().player.glassesKind ? [GLASSES_GLB] : []),
    ...[facePaintToCome(gameStore.get().player.facePaint)].filter((part) => part !== null),
  ]);
  const [GameClass] = await Promise.all([
    loadGame(options),
    ...[...preload].map((part) =>
      part.load().catch((error: unknown) => console.error(`Land of Good Places: ${part.name} failed to load`, error)),
    ),
  ]);
  return GameClass;
}

/** A park on its way, and what a game is made of it with. */
interface Opening {
  readonly engine: Engine;
  readonly park: Promise<readonly [GameClass: Awaited<ReturnType<typeof loadGame>>, park: Park]>;
  /** Behind something she is using, a little each frame, until this is called: then the loading bar is up, and all the time is its. */
  hurry(): Promise<void>;
}

/**
 * The game she most likely carries on, begun while she is asked which: the wait
 * after she presses is what is left of it. Only its park: her own game makes the
 * page anew, and she is still using it.
 */
let ahead: Opening | null = null;
/** Whether the game asked about is already in this page's store, for {@link ahead}. */
let aheadInStore = false;

/** Fetches what the park is built with and builds it a part at a time. `quietly`: see {@link Opening.hurry}. */
function openPark(engine: Engine, options: GameOptions, quietly: boolean): Opening {
  let step: LoadingStep = 'game';
  let built = 0;
  /** How much of the park was built before the bar was up. */
  let before = 0;
  const next = async (to: LoadingStep): Promise<void> => {
    step = to;
    if (!quietly) await loadingStep(to);
  };
  const open = async (): Promise<readonly [Awaited<ReturnType<typeof loadGame>>, Park]> => {
    await next('game');
    const GameClass = await loadForPark(options);
    await next('park');
    const work = GameClass.parkInSlices(engine, options);
    let from = performance.now();
    for (let parts = 1; ; parts += 1) {
      const part = work.next();
      if (part.done) return [GameClass, part.value];
      built = Math.min(parts / PARK_PARTS, PARK_AT_MOST);
      if (!quietly) loadingReached((built - before) / (1 - before));
      if (performance.now() - from < (quietly ? BUILD_BUDGET_MS : BUILD_AT_A_TIME_MS)) continue;
      await (quietly ? nextFrame() : nextTask());
      from = performance.now();
    }
  };
  const park = open();
  // Said when it is waited for.
  park.catch(() => undefined);
  return {
    engine,
    park,
    hurry: () => {
      quietly = false;
      before = built;
      return loadingStep(step, built);
    },
  };
}

/** Shows the bar how far the first frames have got, each frame until they are drawn. */
function countFrames(game: Game): void {
  if (!game.revealHold.holding) return;
  loadingReached(game.madeReady);
  requestAnimationFrame(() => countFrames(game));
}

async function finishLaunch(
  engine: Engine,
  uiRoot: HTMLElement,
  gameOptions: GameOptions,
  deepLink?: DeepLink,
): Promise<void> {
  // Built behind the bus — and its programs compiled there (`ShaderWarmup`),
  // and her route lattice laid there — or built just now, with nothing
  // compiled or laid at all.
  const rodeIn = handOverGame !== null;
  let game: Game;
  if (handOverGame) {
    await loadForPark(gameOptions);
    game = handOverGame;
  } else {
    const opening = ahead ?? openPark(engine, gameOptions, false);
    if (ahead) await ahead.hurry();
    const [GameClass, park] = await opening.park;
    // Its note of which game this is was left after it had loaded.
    dropSlotIntent();
    game = new GameClass(engine, uiRoot, gameOptions, park);
  }
  handOverGame = ahead = null;
  // **No finished bus ride, so the first frames are held back until the view
  // she starts in is warm — and, in the park, the whole park**
  // (`core/viewWarmup.ts`, `Game.parkWarmup`). A continued save or a deep
  // link used to link thirty-odd programs and upload forty megabytes of
  // textures in its first frame — 174 ms on the M4 Pro — and then warm the
  // rest of the park while she walked, which on a phone is the stutter: 247 ms
  // frames within five seconds of walking (Jim, 15 Nov 2026). A ride whose
  // skip was pressed before its warm-up finished is the same boot. Held, the
  // canvas keeps nothing drawn, and the HUD waits with it, so the park and its
  // buttons still arrive together, just without the stall.
  // After the bus too, now: the warm-up's last step is a draw of the whole
  // park, which needs a frame that paints the real picture over it.
  const held = !(rodeIn && game.parkWarmup.ready && iconWarmPending() === 0);
  // Got off the bus before all but that draw was done: the splash again, not a bus that stands still.
  if (rodeIn && !(game.parkWarmup.readyToDraw && iconWarmPending() === 0)) await loadingStep('frames');
  const firstFramesWarm = held ? game.holdFirstFrames() : Promise.resolve();
  // Whether or not a ride hid it (see `rideInThenPlay`), the park's HUD is the
  // park's, and the park is what is about to be on screen.
  if (!held) uiRoot.style.visibility = '';
  else {
    uiRoot.style.visibility = 'hidden';
    void firstFramesWarm.then(() => {
      uiRoot.style.visibility = '';
    });
  }

  // **Nothing stands in front of the arrival.** `WhatsNew` opens itself from
  // `Game`'s constructor when there is unseen content, and it pauses the park
  // behind it — so the whole ride handed over to a modal, with the bus
  // frozen mid-roll behind it, which is what a capture of the first end-to-end
  // run showed. It is doubly wrong for this player in particular: she made her
  // character sixty seconds ago, so there is nothing that is *new* to her.
  //
  // A continued save has no arrival and still gets the panel, which is the case
  // it was written for.
  if (game.world.entrance.arrival) game.whatsNew.close();

  game.start();

  if (deepLink) {
    // Every deep link means somebody typed a URL to look at one thing. The
    // "what's new" panel standing in front of it is exactly as wrong here as
    // it was in front of the arrival, so it is closed once, above the switch,
    // rather than in each arm. Everything the arms reach for is wired
    // synchronously inside `Game`'s own constructor, which has already
    // returned by this point — nothing here waits a frame.
    game.whatsNew.close();
    switch (deepLink.kind) {
      case 'ride': {
        // A world ride boards through `boardRide`; a stall with a curtain
        // mini-game behind it opens through `open()`. Trying the ride first and
        // falling back is what lets one deep-link table serve both kinds — and
        // what means a stall that graduates from mini-game to world ride is
        // already wired the day it does. `boardRide` returns false for an id it
        // does not know, which is exactly the signal needed here.
        //
        // **If neither succeeds, that must not be quiet.** #308: `/keychain-stall`
        // read as correctly wired end to end on a static read-through and still
        // "just started the game normally" — a deep link silently no-op'ing is
        // indistinguishable from a working park unless something says otherwise.
        // A `RIDE_DEEP_LINKS` entry pointing at an id nothing recognises (a typo,
        // a ride renamed on one side of the table only, a stall not yet wired
        // into either `boardRide` or `MiniGameHost`) now shouts in the console
        // instead of handing back a normal-looking boot.
        // His stories end on Keeb-Kerb's doorstep, so that is where they are gone to from.
        if (deepLink.stallId === 'keebHouse') {
          game.miniGames.boardRide?.('keebHouseDoor');
          const story = location.pathname === '/keeb-dinner' ? 'dinner' : new URLSearchParams(location.search).get('story');
          askForStory(isStoryName(story) ? story : null);
          if (story !== null && !isStoryName(story)) console.error(`Land of Good Places: /keeb-story?story=${story}: he has no such story. There are ${STORY_NAMES.join(', ')}.`);
        }
        // `/ferris?car=rocket`: the car she gets into, by its kind.
        const car = new URLSearchParams(location.search).get('car');
        if (deepLink.stallId === 'spaceFerrisWheel' && car !== null && !game.world.ferrisWheel.askForCar(car)) {
          console.error(`Land of Good Places: /ferris?car=${car}: the wheel has no such car.`);
        }
        // `/ferris?see=alien`: the ride from just before that friend in space comes up.
        const see = new URLSearchParams(location.search).get('see');
        if (deepLink.stallId === 'spaceFerrisWheel' && see !== null && !game.world.ferrisWheel.askToSee(see)) {
          console.error(`Land of Good Places: /ferris?see=${see}: nobody of that name is in space.`);
        }
        // `/ferris?talk=full` or `short`: all the keeper has to say, or only the question.
        const talk = new URLSearchParams(location.search).get('talk');
        if (game.boothTalk && (talk === 'full' || talk === 'short')) game.boothTalk.only = talk;
        // The keeper tells her about it first; with a car or a friend in space asked for, she is by the wheel.
        if (deepLink.stallId === 'spaceFerrisWheel') {
          if (car === null && see === null) game.world.ferrisWheel.requestWalkUp();
          else game.world.ferrisWheel.requestStand();
        }
        // `/fireworks` and `/picnic` are at ten at night unless `?timeOfDay=14:00` says otherwise: by day
        // she is told to come back. `?show=keeb` (or `ripika`, `train`): from just before that picture.
        if (deepLink.stallId === 'fireworks' || deepLink.stallId === 'fireworksPicnic') {
          const params = new URLSearchParams(location.search);
          game.world.dayNight.setTimeOfDay(parseClockFraction(params.get('timeOfDay')) ?? NIGHT_LINK);
          const show = params.get('show');
          if (deepLink.stallId === 'fireworks' && show !== null) game.world.fireworks?.startAtPicture(show);
        }
        // `/rollercoaster?selfie=1`, or any other ride: once she is well on it, she holds the phone up for a selfie, and waits for the shutter.
        if (new URLSearchParams(location.search).get('selfie') === '1') game.selfieSoon(3);
        const boarded = game.miniGames.boardRide?.(deepLink.stallId) ?? false;
        const opened = boarded || game.miniGames.open(deepLink.stallId);
        if (!opened) {
          console.error(
            `Land of Good Places: deep-link stall id "${deepLink.stallId}" did not board a ride ` +
              '(miniGames.boardRide) or open a mini-game (miniGames.open) — the deep link silently ' +
              'did nothing. Check RIDE_DEEP_LINKS in main.ts against Game.ts\'s boardRide table and ' +
              'MiniGameHost\'s own stall list.',
          );
        }
        break;
      }
      case 'view':
        game.enterDebugView(
          deepLink.view.position,
          deepLink.view.lookAt,
          deepLink.view.timeOfDay,
          deepLink.view.space,
        );
        break;
      case 'spawn':
        // `null` is `/spawn` with an unreadable `pos` — the park still opens,
        // she just starts where an ordinary game would. See
        // {@link parseDebugSpawn}.
        if (deepLink.spawn) {
          game.enterDebugSpawn(
            deepLink.spawn.x,
            deepLink.spawn.z,
            deepLink.spawn.y,
            deepLink.spawn.facing,
            deepLink.spawn.timeOfDay,
          );
        }
        {
          const meet = new URLSearchParams(location.search).get('meet');
          if (meet !== null && !game.meetChild(meet)) {
            console.warn(`Land of Good Places: /spawn?meet=${meet}: no child of that name is in this park.`);
          }
        }
        break;
      case 'map':
        if (deepLink.spawn) {
          game.enterDebugSpawn(deepLink.spawn.x, deepLink.spawn.z, deepLink.spawn.y, deepLink.spawn.facing, deepLink.spawn.timeOfDay);
        }
        // Loud, like `/bridge`: a `/map` that opens no map is a link that
        // silently shows an ordinary park.
        game.parkMap.openMap(false, deepLink.list ? 'list' : 'map');
        if (!game.parkMap.isOpen) {
          console.error(
            'Land of Good Places: /map did not open the map — ParkMap.openMap refuses while the ' +
              'park is paused or something has her (ParkMapDeps.blocked).',
          );
        }
        break;
      case 'statue': {
        const spot = game.world.statueLights.beforeIt();
        if (spot) game.enterDebugSpawn(spot.x, spot.z, undefined, spot.facing, deepLink.timeOfDay);
        else console.warn('Land of Good Places: /statue: this park has no room for a spotlight at the statue. Opening normally.');
        break;
      }
      case 'selfie':
        if (deepLink.spawn) {
          game.enterDebugSpawn(deepLink.spawn.x, deepLink.spawn.z, deepLink.spawn.y, deepLink.spawn.facing, deepLink.spawn.timeOfDay);
        }
        // Once the park is on screen: the camera's move to her is the start of it.
        void firstFramesWarm.then(() => {
          if (!game.takeSelfie()) console.error('Land of Good Places: /selfie took no selfie — Game.takeSelfie refuses while something has her or the screen.');
        });
        break;
      case 'eat': {
        const { food, sauce, spawn } = deepLink;
        if (!isFoodId(food)) console.error(`Land of Good Places: /eat has no food=${food}; it knows ${FOOD_IDS.join(', ')}.`);
        if (spawn) game.enterDebugSpawn(spawn.x, spawn.z, spawn.y, spawn.facing, spawn.timeOfDay);
        const { eating, position } = game.player;
        if (!spawn) game.enterDebugSpawn(position.x, position.z, undefined, CAMERA_FACING_YAW);
        const again = (): void => {
          if (!eating.active) eating.start(food, undefined, sauce);
          requestAnimationFrame(again);
        };
        void Promise.all([FOODS.load(), firstFramesWarm]).then(again);
        break;
      }
      case 'bridge':
        // Fails *loud*, like `/rail-race` above and for the same reason (PR
        // #314): a park with no bridges is exactly the thing this link exists
        // to check, and silently opening at the ordinary spawn is how "I
        // opened and no bridges" became a bug report nobody could reproduce.
        if (!game.enterBridgeSpawn()) {
          console.error(
            'Land of Good Places: /bridge found no railway bridge in this park — the crossing ' +
              'plan built none, so there is nothing to stand on. This is the failure issue #339 ' +
              'was about; check world.train.bridges and test/procgen/invariants.ts\'s ' +
              '"every crossing on a site the planner proved bridgeable still carries its bridge".',
          );
        }
        break;
      case 'reptileHouse':
        // Fails loud, like `/castle`: a hall that will not open is the thing
        // this link exists to check.
        if (!game.enterReptileSpawn(deepLink.at)) {
          console.error(
            'Land of Good Places: /reptile-house did not enter the Reptile House — see ' +
              'ReptileHouse.requestEnter (she may be riding, or a change of space is already running).',
          );
        }
        break;
      case 'library':
        // Fails loud, like `/reptile-house`: a reading room that will not open
        // is the thing this link exists to check.
        if (!game.enterLibrarySpawn(deepLink.at, deepLink.story === true, deepLink.sit)) {
          console.error(
            'Land of Good Places: /library did not enter the Library — see Library.requestEnter ' +
              '(she may be riding, or a change of space is already running).',
          );
        }
        break;
      case 'arcade':
        // Fails loud, like `/library`: a room that will not open is the thing
        // this link exists to check.
        if (!game.enterArcadeSpawn(deepLink.at)) {
          console.error(
            'Land of Good Places: /arcade did not enter the arcade — see Arcade.requestEnter ' +
              '(she may be riding, or a change of space is already running).',
          );
        }
        break;
      case 'penguinHouse':
        if (!game.enterPenguinHouseSpawn(deepLink.search)) {
          console.error('Land of Good Places: the Penguin House was not entered: she may be riding, or a change of space is already running.');
        }
        break;
      case 'planetarium':
        if (!game.enterPlanetariumSpawn(deepLink.at, deepLink.seat, deepLink.from)) {
          console.error('Land of Good Places: the planetarium was not entered: she may be riding, or a change of space is already running.');
        }
        break;
      case 'arrive':
        // **`?at=` is the one thing this arm does.** It runs the sequence
        // forward to the named beat by *playing* it — see
        // `ArrivalSequence.runTo` — so the frame he opens on is the frame a
        // child gets, not a pose built to resemble it.
        if (deepLink.beat !== undefined && !game.fastForwardArrival(deepLink.beat)) {
          console.error(
            `Land of Good Places: /arrive?at=${deepLink.beat} did nothing — either it names no ` +
              'beat of the arrival (see ARRIVAL_BEATS in world/entrance/ArrivalSequence.ts), or ' +
              'there was no arrival to run forward. `launchGame` opted into the bus, so ' +
              '`Entrance` should have built one for `arriveByBus: true`; if it did not, that is ' +
              'its own bug. The arrival opens at the kerb instead.',
          );
        }
        // **Otherwise nothing to do, and that is the whole arm.** Every other link has to
        // put her somewhere once the park exists; this one's subject is the
        // thing that was already playing before the park was handed over —
        // `launchGame` opted into the bus, so by here she is aboard it and the
        // sequence is running. Written out rather than left to fall through, so
        // that "this link does nothing here" is a decision on the page instead
        // of a gap somebody later reads as an oversight and fills in.
        //
        // It deliberately does **not** verify anything: `arrivalIsDue` was
        // bypassed on purpose, so there is no failure mode of the `/bridge`
        // kind to shout about. If no bus appears, the fault is in `Entrance`
        // building no arrival for `arriveByBus: true`, which is its own bug.
        break;
      case 'keebKerb': {
        // **At the cabinet** (#791): into the arcade, standing at Keeb-Kerb's
        // controls, and the game opened there once the door's iris has
        // cleared — so closing it lands her in the arcade, not wherever the
        // park happened to spawn her. The game itself is opened exactly as
        // before: no durable mark, progress and completion logged, never saved.
        const level = deepLink.level;
        const queued = game.enterKeebKerbSpawn(() =>
          game.miniGames.openGame({
            id: KEEB_KERB_ID,
            accent: KEEB_KERB_ACCENT,
            create: () =>
              loadKeebKerb({
                reachedLevel: level ?? 0,
                finished: false,
                ...(level === null ? {} : { startLevel: level }),
                onProgress: (reached) => console.info(`/keeb-kerb: onProgress(${reached}) — a deep link saves nothing`),
                onComplete: () => console.info('/keeb-kerb: onComplete() — a deep link awards nothing'),
              }),
          }),
        );
        if (!queued) console.error('Land of Good Places: /keeb-kerb did not enter the arcade — see Arcade.requestEnter (she may be riding, or a change of space is already running).');
        break;
      }
      case 'invite':
        if (!game.enterInviteSpawn(deepLink.ask)) {
          console.error(`Land of Good Places: /invite?ask=${deepLink.ask} put her nowhere: there is no such pet to ask, or she could not be taken there. See Game.enterInviteSpawn.`);
        }
        break;
      case 'cuteODex':
        if (deepLink.collect.length > 0) collectForDeepLink(deepLink.collect);
        else if (deepLink.page !== null) {
          if (!game.cuteODex.openAt(deepLink.page)) console.error(`Land of Good Places: /cute-o-dex?page=${deepLink.page} — the Cute-o-dex has no such page.`);
        } else if (deepLink.show === null) game.cuteODex.openBook();
        else if (!game.cuteODex.showThing(deepLink.show)) {
          console.error(`Land of Good Places: /cute-o-dex?show=${deepLink.show} — nothing in the Cute-o-dex has that id.`);
        }
        break;
      case 'book':
        // Loud, like `/castle`: a reader that will not open is the thing this
        // link exists to check.
        if (deepLink.bookId !== null && !game.bookReader.openBook(deepLink.bookId)) {
          console.error(
            `Land of Good Places: /book?id=${deepLink.bookId} did not open the reader — see ` +
              'BookReader.openBook and world/library/books.ts.',
          );
        }
        break;
      case 'castle':
        // Loud, like `/bridge` and `/rail-race`: a deck that does not exist
        // must not quietly show the ground floor, or "floor 9 looks the same
        // as floor 0" becomes a bug report about decoration.
        if (deepLink.rainbow !== undefined) game.whileRainbowFloss(deepLink.rainbow);
        if (deepLink.stall !== undefined) {
          if (!game.enterMallStall(deepLink.stall)) console.error(`Land of Good Places: the mall has no stall '${deepLink.stall}'.`);
        } else if (!game.enterCastleSpawn(deepLink.deck, deepLink.at)) {
          console.error(
            `Land of Good Places: /castle?deck=${deepLink.deck} could not be entered — the ` +
              'castle has no such storey (there are BUILDING_FLOOR_COUNT of them, 0 up), or the ' +
              'player did not exist yet. See Building.enterCastleSpawn.',
          );
        }
        break;
      case 'unanswered':
        // Loud too: she is in her game, where she was, but not at what the
        // link named — and the boot already waited for any newer build that
        // might have known it (`deepLinkPaths.ts`).
        console.warn(
          `Land of Good Places: ${deepLink.path} is not a link this build knows, and the server has no newer ` +
            'build that might — opening her game where she was. See deepLinkPaths.ts.',
        );
        break;
      default: {
        const unhandled: never = deepLink;
        void unhandled;
      }
    }
  }

  // **Her route lattice, laid now, when no bus ride laid it.** A continued
  // save or a deep link goes straight into play. Laid a slice a frame from
  // there, her park's lattice took about 1 s on an M4 Pro and about 10 s on
  // the 4× phone stand-in, and until it was done every tap walked straight at
  // the spot instead of routing round things. Here it is one task inside the
  // boot, after she has been put where she starts (the deep-link arms above
  // move her) and before the first frame. That is before the held frames
  // above draw anything, so nothing on screen waits on it. The bus ride lays
  // it behind the bus a slice a frame and is left exactly as it was. See
  // `Game.layNavigationNow`.
  if (!rodeIn) {
    game.layNavigationNow();
    void loadingStep('frames');
  }
  if (held) countFrames(game);

  // Unmissable red "DEV" watermark — never present in a production build.
  DevBadge.mountIfDev(uiRoot);

  // Give the first frame a moment to land before revealing the park — the
  // first *warm* frame, on a boot with no bus (`holdFirstFrames` above).
  void firstFramesWarm.then(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        loadingDone();
        markPlaying(game);
      });
    });
  });

  // Handy for poking at the world from the browser console during development.
  if (import.meta.env.DEV) {
    (window as unknown as { game: Game }).game = game;
  }
}

/**
 * Tells the browser's own timeline that she can play: the park is on screen,
 * and a new child is off the bus with the controls hers. Where the download
 * measured on every PR ends (`.github/workflows/start-size.yml`).
 */
function markPlaying(game: Game): void {
  const arrival = game.world.entrance.arrival;
  if (arrival && !arrival.finished) requestAnimationFrame(() => markPlaying(game));
  else performance.mark('playing');
}

listenForFpsKey();

try {
  boot();
} catch (error) {
  showBootFailure(error);
}

// The park's one AudioContext, built now — behind the splash, before any park
// frame exists — because constructing one blocks the main thread for ~150 ms
// wherever it happens. It starts suspended until her first tap or key press,
// which resumes it (the iOS rule). After `boot()`, which has by now asked for
// everything the park is made of: it comes while this runs. See `core/audio.ts`.
prepareAudio();
// After the sound, which the same tap starts.
askForOrientationOnFirstGesture();

// The update gate is set up by `bootstrap.ts`, before this module (and the
// park it loads) is imported — so it keeps working on the day this one fails.
