/**
 * **`RIDE_DEEP_LINKS` had zero test coverage — #308.**
 *
 * `/keychain-stall` read as correctly wired on a static trace of every hop
 * (`deepLinkPaths.ts`'s `RIDE_DEEP_LINKS` → `Game.ts`'s `boardRide` →
 * `KeychainShop.requestOpen`) and still "just started the game normally" for
 * Jim. Nothing short of driving a real browser at a real dev server would
 * have caught that class of bug — a static read-through cannot see a runtime
 * guard tripping, and this repo has already paid for exactly that lesson
 * once (`check-hotel.mts`'s probe 22, this file's own sibling). So this
 * drives the **actual boot paths** a deep link runs under, in a real
 * Chromium, and asserts the one fact the issue's own "Fix" section asks
 * for: **a deep link either does the thing it names, or the check goes red
 * — it never silently no-ops.**
 *
 * Covers both ways a deep link can be reached, because `main.ts` has two
 * separate code paths into `launchGame` and #308's own wiring notes
 * specifically flagged the untested one:
 *
 * 1. **`startFresh`** — a save-less profile, character creation skipped,
 *    straight to the deep link. This is the path every existing manual
 *    check exercised.
 * 2. **`continueGame`** — a *returning* profile (the shape a real player's
 *    browser is in), reached by actually creating a save first (via the same
 *    fast deep-link boot, so the bus is never sat through) and then
 *    reloading at the same URL. Nothing in the codebase had ever exercised
 *    this branch of `boot()` for a ride deep link before.
 *
 * Add a stall id to {@link CHECKS} to cover another deep link; each entry is
 * a URL plus an assertion of what "worked" means for that target, so a
 * future deep link that boards nothing (a typo, a ride renamed on one side
 * of the table, a stall not yet wired into `boardRide`/`MiniGameHost`) fails
 * loud here instead of shipping silent, the same way #308 did.
 *
 * ## Run it
 *
 *   npm run dev -- --port 5911 --strictPort   # in one terminal
 *   CHECK_DEEP_LINKS_URL=http://127.0.0.1:5911 npm run check:deep-links
 *
 * Needs a Chromium install (`channel: 'chromium'`, real GPU — see
 * `check-arrival-starts.mts`'s own doc comment for why headless SwiftShader
 * makes timing-sensitive reads meaningless; this check only reads booleans
 * off `window.game`, never a frame, so it does not need the GPU that
 * strictly — but a working compositor is still what makes the picker's own
 * `data-open` CSS transition resolve at all).
 */
import { tapEscapeWithinOneFrame } from './lib/keys.mts';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { worldX, worldZ } from '../src/world/building/layout.ts';
import {
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  REPTILE_LOG_CENTRE_X,
} from '../src/world/reptileHouse/layout.ts';
import { SPACE_ARCADE, SPACE_GARDEN, SPACE_LIBRARY, spaceAt } from '../src/world/spaces.ts';
import { ARCADE_ARRIVAL, ARCADE_KEEB_STAND, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z } from '../src/world/arcade/layout.ts';
import {
  LIBRARY_ARRIVAL,
  LIBRARY_DESK_STAND,
  LIBRARY_ORIGIN_X,
  LIBRARY_ORIGIN_Z,
  LIBRARY_PLAYER_SEATS,
  LIBRARY_SECRET_STAND,
  LIBRARY_CAT_STAND,
  LIBRARY_DEN_DOORWAY_STAND,
  libraryCushion,
  libraryFacingStoryChair,
} from '../src/world/library/layout.ts';
import { DRAGONS_BOOK } from '../src/world/library/longBooks/index.ts';
import { SHELF_BOOKS } from '../src/world/library/shelfBooks.ts';
import { ARRIVAL_BEATS } from '../src/world/entrance/ArrivalSequence.ts';
import { pictureShotAt } from '../src/world/fireworks/programme.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_DEEP_LINKS_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');

/**
 * **Which park, pinned — never the one the pool happens to draw** (#700).
 *
 * A fresh profile draws its park from `PARK_SEED_POOL`, so every run of this
 * check used to visit a different park and a red run could not be reproduced
 * from its own transcript (the one that failed was most likely seed 208,
 * judged only by matching the stall's coordinates against a probe). Every URL carries
 * `?seed=`, and every page is held to having reported that seed back.
 * `CHECK_DEEP_LINKS_SEED=n` visits another park.
 */
const SEED = Number(process.env.CHECK_DEEP_LINKS_SEED ?? CANONICAL_PARK_SEED);
const at = (path: string): string => `${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${SEED}`;
const SHOT_DIR = process.env.CHECK_DEEP_LINKS_SHOTS ?? '/tmp/check-deep-links';

/**
 * **Two parts, on two runners** (`DEEP_LINKS_PART=1` or `2`): every other link,
 * so a new one falls in one of them by itself. Whole, it took 22 minutes there
 * and ran out the clock (30 Dec 2026). With none given, every link.
 */
const PARTS = ['1', '2'];
const PART = process.env.DEEP_LINKS_PART ?? '';
if (PART !== '' && !PARTS.includes(PART)) {
  console.error(`check:deep-links: DEEP_LINKS_PART=${PART} is not one of ${PARTS.join(', ')}`);
  process.exit(1);
}

type CheckResult = { ok: boolean; detail: string };

/** One deep link, and what "it actually did the thing" means for it. */
type DeepLinkCheck = {
  /** The path, e.g. `/keychain-stall` — must match a `RIDE_DEEP_LINKS` key in `deepLinkPaths.ts`. */
  path: string;
  /** Reads game state and reports whether the deep link's effect actually happened. */
  assert: (page: Page) => Promise<CheckResult>;
  /**
   * **Stop the clock the instant `window.game` appears, before asserting.**
   *
   * For a link whose effect is a *moment* rather than a state — `/arrive?at=`
   * lands on a beat of a sequence that then keeps playing, so a read taken a
   * second later measures how busy the machine was. Off by default, and it
   * must stay off for `/castle`, whose `changeSpace` iris needs the clock to
   * run before the assertion can see anything at all.
   */
  freezeBeforeAssert?: boolean;
  /**
   * **A different URL to create the save with**, for the `continueGame` path.
   *
   * That path primes a save by booting the link once, pressing Escape and
   * waiting for the autosave. That works for a link that lands her in the park
   * immediately, and **cannot** work for `/arrive?at=`: the save is written
   * when she arrives, Escape opens the pause menu, the pause menu takes `dt`
   * to zero, and a paused arrival never arrives — so the wait times out having
   * proved nothing about the link under test. Measured: 15 s, every time.
   *
   * Defaults to the check's own path, which is right for every other link.
   */
  primerPath?: string;
};

// `uiOpen`/`.keychain-panel` were the 2D list picker (`ui/KeychainPanel.ts`),
// deleted when the rack itself became the picker (23 August 2026). The rack
// is now *entered* rather than walked up to keyring by keyring
// (`world/KeychainShop.ts`'s own header): `requestOpen` teleports to the
// stand point **and** opens the zoomed view in one motion, so `viewOpen` —
// and the on-screen ✕, `.keychain-view-close[data-show="true"]` — are what
// "the deep link actually did the thing" means now.
const keychainState = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as { game?: any }).game;
    return {
      hasGame: !!g,
      viewOpen: g?.world?.keychainShop?.viewOpen ?? null,
      closeShown: document.querySelector('.keychain-view-close')?.getAttribute('data-show') ?? null,
      playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
    };
  });

/**
 * Where `/castle?at=` is asked to stand, in the **interior's own metres** — the
 * frame `layout.ts` and every castle prop placer work in. This is the great
 * hall's throne end (#388), which is the link Jim was given.
 */
const CASTLE_AT = { x: 10, z: -15 };

/** How far from the asked-for spot still counts as having arrived. */
const CASTLE_TOLERANCE = 1.5;

/**
 * **How long to wait for `window.game`, and why it is not 30 s any more.**
 *
 * It was 30 s, and that made the check flaky in a way that had nothing to do
 * with deep links: `/keychain-stall (startFresh)` and `/arrive?at=stepping-down
 * (startFresh)` each timed out once in two runs, alternately, on a machine
 * where both were otherwise green. CLAUDE.md is explicit that flaky is failing
 * and that the fix is to remove the root non-determinism rather than retry.
 *
 * So the boot was measured rather than guessed — three fresh Chromium
 * processes per link against a warm dev server, timed from `goto` to
 * `window.game`:
 *
 * | link | runs |
 * |---|---|
 * | `/keychain-stall` | 8.3 s, 5.7 s, 8.6 s |
 * | `/castle?deck=0&at=10,-15` | 11.8 s, 12.8 s, 6.2 s |
 * | `/arrive?at=stepping-down` | 22.0 s, 22.0 s, 21.7 s |
 *
 * `/arrive` is slow **by design** — it is the one link that opts *into* the
 * bus, so the park builds while the ride plays and `window.game` cannot appear
 * until both are done. 22 s against a 30 s budget is not a margin, and a
 * machine running other agents' checks eats it. The check was therefore
 * asserting on dev-server latency as well as on the thing it names, which is
 * this repo's "a check reporting about something it is not describing" in its
 * mildest form.
 *
 * 120 s is far past the slowest observed boot and asserts nothing about speed,
 * which is correct: **this check's question is whether the link did the thing,
 * never how fast the machine is.** A link that genuinely never boots still
 * fails, two minutes later.
 */
const GAME_READY_TIMEOUT_MS = 120000;

/**
 * How long the `continueGame` path waits for the autosave it just primed.
 * Raised from 15 s for the reason above — it timed out on a run whose every
 * executed assertion was green, which is a flake in the harness rather than a
 * finding about a link.
 */
const AUTOSAVE_TIMEOUT_MS = 60000;

/** How far her facing may be from the one a link asked for, in radians: a link's facing is set, not steered to. */
const FACING_TOLERANCE = 0.05;

/**
 * **A `/library` link lands inside the reading room, on `spot`** (room-local),
 * converted back to world here from the layout's own constants. It waits for
 * the link's own end state — inside *and* on the spot — never for `inside`
 * alone: `requestEnter` teleports at the iris's midpoint, and a returning save
 * written inside has her inside from the first frame (the Reptile House's
 * race, 14 Oct 2026). A link that never moves her still fails: the wait times
 * out and the read says where she is.
 *
 * With `facing` (degrees, the URL's own number), she must also face that way —
 * `Player.facing` within {@link FACING_TOLERANCE} of it, as radians, whichever
 * way round the circle. A facing that equals the arrival's own (180) cannot
 * tell an honoured `facing=` from a dropped one, and the read says so.
 */
function libraryCheck(
  path: string,
  spot: { readonly x: number; readonly z: number },
  what: string,
  facing?: number,
  /** With it, the secret shelf must be open (true) or shut (false) once she is there (#719). */
  den?: boolean,
): DeepLinkCheck {
  return {
    path,
    assert: async (page) => {
      const want = { x: LIBRARY_ORIGIN_X + spot.x, z: LIBRARY_ORIGIN_Z + spot.z };
      await page
        .waitForFunction(
          ({ x, z, tolerance }) => {
            const g = (window as unknown as { game?: any }).game;
            const p = g?.player?.position;
            return g?.world?.library?.playerIsInside === true && !!p && Math.hypot(p.x - x, p.z - z) <= tolerance;
          },
          { x: want.x, z: want.z, tolerance: CASTLE_TOLERANCE },
          { timeout: 10000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        return {
          hasGame: !!g,
          inside: g?.world?.library?.playerIsInside ?? null,
          playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
          facing: typeof g?.player?.facing === 'number' ? (g.player.facing as number) : null,
          denOpen: typeof g?.world?.library?.denOpen === 'boolean' ? (g.world.library.denOpen as boolean) : null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true) return { ok: false, detail: `the Library was not entered (inside=${s.inside})` };
      if (!s.playerPos) return { ok: false, detail: 'the player had no position' };
      const space = spaceAt(s.playerPos.x, s.playerPos.z);
      const off = Math.hypot(s.playerPos.x - want.x, s.playerPos.z - want.z);
      if (space !== SPACE_LIBRARY || off > CASTLE_TOLERANCE) {
        return { ok: false, detail: `asked for ${what}, room (${spot.x}, ${spot.z}) = world (${want.x}, ${want.z}); she is in '${space}' at (${s.playerPos.x.toFixed(1)}, ${s.playerPos.z.toFixed(1)}), ${off.toFixed(1)} m off` };
      }
      const shelf = den === undefined ? '' : `, the secret shelf ${s.denOpen ? 'open' : 'shut'}`;
      if (den !== undefined && s.denOpen !== den) {
        return { ok: false, detail: `on ${what}, but the secret shelf is ${s.denOpen === null ? 'unreadable' : s.denOpen ? 'open' : 'shut'} where it should be ${den ? 'open' : 'shut'}` };
      }
      if (facing === undefined) return { ok: true, detail: `inside the Library, ${off.toFixed(2)} m from ${what}${shelf}` };
      const asked = (facing * Math.PI) / 180;
      if (s.facing === null) return { ok: false, detail: `on ${what}, but the player reported no facing to read` };
      const turn = Math.abs(Math.atan2(Math.sin(s.facing - asked), Math.cos(s.facing - asked)));
      const blind = facing === LIBRARY_ARRIVAL.facing ? ' (the arrival faces this way too, so this read cannot tell an honoured facing= from a dropped one)' : '';
      if (turn > FACING_TOLERANCE) {
        return { ok: false, detail: `on ${what}, ${off.toFixed(2)} m off, but facing ${s.facing.toFixed(3)} rad where the link asked ${asked.toFixed(3)} (${facing}°): ${turn.toFixed(3)} rad round` };
      }
      return { ok: true, detail: `inside the Library, ${off.toFixed(2)} m from ${what}${shelf}, facing ${s.facing.toFixed(3)} rad (asked ${facing}°, ${turn.toFixed(3)} rad round)${blind}` };
    },
  };
}

/**
 * **An `/arcade` link lands inside the arcade's room, on `spot`** (room-local,
 * converted to world from `world/arcade/layout.ts`'s own origin), facing the
 * way the spot faces — `libraryCheck`'s shape, for the same race: it waits for
 * inside *and* on the spot, never `inside` alone.
 *
 * With `gameOpen`, Keeb-Kerb's game must also be what the screen shows
 * (`MiniGameHost.hidesPark`): `/keeb-kerb` is the arcade's cabinet, opened.
 */
function arcadeCheck(path: string, spot: { readonly x: number; readonly z: number; readonly facing: number }, what: string, gameOpen = false): DeepLinkCheck {
  return {
    path,
    assert: async (page) => {
      const want = { x: ARCADE_ORIGIN_X + spot.x, z: ARCADE_ORIGIN_Z + spot.z };
      await page
        .waitForFunction(
          ({ x, z, tolerance, gameOpen }) => {
            const g = (window as unknown as { game?: any }).game;
            const p = g?.player?.position;
            const here = g?.world?.arcade?.playerIsInside === true && !!p && Math.hypot(p.x - x, p.z - z) <= tolerance;
            return here && (!gameOpen || g?.miniGames?.hidesPark === true);
          },
          { x: want.x, z: want.z, tolerance: CASTLE_TOLERANCE, gameOpen },
          // As long as the boot itself gets, and for its reason: the shaders
          // behind the door are built under the iris, and software drawing took
          // 9 to 29 s over it (26 Dec 2026). The question is whether it opens.
          { timeout: GAME_READY_TIMEOUT_MS },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        return {
          hasGame: !!g,
          inside: g?.world?.arcade?.playerIsInside ?? null,
          playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
          facing: typeof g?.player?.facing === 'number' ? (g.player.facing as number) : null,
          showing: g?.miniGames?.hidesPark ?? null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true) return { ok: false, detail: `the arcade was not entered (inside=${s.inside})` };
      if (!s.playerPos) return { ok: false, detail: 'the player had no position' };
      const space = spaceAt(s.playerPos.x, s.playerPos.z);
      const off = Math.hypot(s.playerPos.x - want.x, s.playerPos.z - want.z);
      if (space !== SPACE_ARCADE || off > CASTLE_TOLERANCE) {
        return { ok: false, detail: `asked for ${what}, room (${spot.x}, ${spot.z}) = world (${want.x}, ${want.z}); she is in '${space}' at (${s.playerPos.x.toFixed(1)}, ${s.playerPos.z.toFixed(1)}), ${off.toFixed(1)} m off` };
      }
      if (gameOpen && s.showing !== true) return { ok: false, detail: `at ${what}, ${off.toFixed(2)} m off, but Keeb-Kerb's game is not on screen (hidesPark=${s.showing})` };
      if (s.facing === null) return { ok: false, detail: `on ${what}, but the player reported no facing to read` };
      const asked = (spot.facing * Math.PI) / 180;
      const turn = Math.abs(Math.atan2(Math.sin(s.facing - asked), Math.cos(s.facing - asked)));
      if (turn > FACING_TOLERANCE) {
        return { ok: false, detail: `on ${what}, ${off.toFixed(2)} m off, but facing ${s.facing.toFixed(3)} rad where it should be ${asked.toFixed(3)} (${spot.facing}°)` };
      }
      return { ok: true, detail: `inside the arcade, ${off.toFixed(2)} m from ${what}, facing ${s.facing.toFixed(3)} rad${gameOpen ? ", Keeb-Kerb's game on screen" : ''}` };
    },
  };
}

/** Where `/library?at=` is asked to stand: the secret shelf's stand spot, to the centimetre a URL carries. */
const LIBRARY_AT = { x: Number(LIBRARY_SECRET_STAND.x.toFixed(2)), z: Number(LIBRARY_SECRET_STAND.z.toFixed(2)) };

/** And in front of the library cat (#719). */
const LIBRARY_CAT_AT = { x: Number(LIBRARY_CAT_STAND.x.toFixed(2)), z: Number(LIBRARY_CAT_STAND.z.toFixed(2)) };

/** And at the desk's front, where she talks to the owl (#718) — the link the owl's preview is sent with. */
const LIBRARY_DESK_AT = { x: Number(LIBRARY_DESK_STAND.x.toFixed(2)), z: Number(LIBRARY_DESK_STAND.z.toFixed(2)) };

/**
 * And by her first story cushion, turned to the storyteller's chair, with
 * `&story=now` (#718, plan Step 9) — the story-time link: she is inside and
 * story time is under way (not `'idle'`) within five seconds. Where exactly she
 * stands is the put-down rule's (the cushion is a solid), so this asks the
 * room and the story, not a spot.
 */
const LIBRARY_STORY_SEAT = libraryCushion(LIBRARY_PLAYER_SEATS[0]).at;
const LIBRARY_STORY_FACING = Math.round(libraryFacingStoryChair(LIBRARY_STORY_SEAT));
const LIBRARY_STORY_PATH = `/library?at=${LIBRARY_STORY_SEAT.x},${LIBRARY_STORY_SEAT.z}&facing=${LIBRARY_STORY_FACING}&story=now`;

/**
 * And `&sit=1` with it — story time **from her cushion** (the link Jim is sent for story time's camera,
 * `storyCamera.ts`): inside, sitting on her first cushion (`playerIsSeated`, on its spot), and story time under
 * way within five seconds. The cushion's number is the layout's own (`LIBRARY_PLAYER_SEATS`).
 */
const LIBRARY_SIT_NUMBER = LIBRARY_PLAYER_SEATS[0].replace('cushion-', '');
const LIBRARY_SIT_PATH = `/library?sit=${LIBRARY_SIT_NUMBER}&story=now`;

/** Where `/reptile-house?at=` is asked to stand, in the hall's own metres — inside the Hollow Log. */
const REPTILE_AT = { x: REPTILE_LOG_CENTRE_X, z: 0 };

const FIRST_SHELF_BOOK = SHELF_BOOKS[3]!;

/** `/book?id=`: {@link libraryCheck}'s spot, the reader up with that book from the start (or not, `opens`), and her still there once it is shut. */
function bookCheck(id: string, spot: { readonly x: number; readonly z: number; readonly facing: number }, what: string, opens: boolean): DeepLinkCheck {
  const stands = libraryCheck(`/book?id=${id}`, spot, what, spot.facing, false);
  return {
    path: stands.path,
    assert: async (page) => {
      const up = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        return { open: g?.bookReader?.isOpen as boolean, id: g?.bookReader?.bookId as string | null };
      });
      if (up.open !== opens || (opens && up.id !== id)) return { ok: false, detail: `the reader is ${up.open ? `up with '${up.id}'` : 'not up'}, where it should ${opens ? `be, with '${id}'` : 'not be'}` };
      const first = await stands.assert(page);
      if (!first.ok || !opens) return first;
      await page.evaluate(() => (window as unknown as { game: any }).game.bookReader.leave());
      await page.waitForFunction(() => (window as unknown as { game: any }).game.bookReader.isOpen === false, undefined, { timeout: GAME_READY_TIMEOUT_MS });
      const after = await stands.assert(page);
      return after.ok ? { ok: true, detail: `'${id}' is up; shut, she is ${after.detail}` } : { ok: false, detail: `with the book shut: ${after.detail}` };
    },
  };
}

/** `/fireworks?show=`: the show is on, from just before that picture's shot and not from its beginning, and its button says so. */
const FIREWORKS_PICTURE = 'train';
const fireworksCheck: DeepLinkCheck = {
  path: `/fireworks?show=${FIREWORKS_PICTURE}`,
  // Escape, which primes the save, would end the show.
  primerPath: '/keychain-stall',
  assert: async (page) => {
    const wanted = pictureShotAt(FIREWORKS_PICTURE)!;
    await page
      .waitForFunction(() => (window as unknown as { game?: any }).game?.world?.fireworks?.progress?.shot != null, undefined, { timeout: GAME_READY_TIMEOUT_MS })
      .catch(() => {});
    const s = await page.evaluate(() => (window as unknown as { game?: any }).game?.world?.fireworks?.progress as { seconds: number; shot: string | null } | undefined);
    if (!s?.shot) return { ok: false, detail: 'the fireworks never started' };
    const ok = s.seconds > wanted - 3;
    return { ok, detail: `the show is on, ${s.seconds.toFixed(1)} s in; the ${FIREWORKS_PICTURE}'s shot starts at ${wanted}` };
  },
};

const CHECKS: DeepLinkCheck[] = [
  fireworksCheck,
  // The arcade (#791): in at the door, at a spot in the room (Keeb-Kerb's
  // controls — which face 180°, the arrival's own bearing, so there the
  // position is what tells an honoured at= from a dropped one), and the game
  // opened at its cabinet. Primed inside, so the returning-save run must move her.
  arcadeCheck('/arcade', ARCADE_ARRIVAL, 'the arrival'),
  {
    ...arcadeCheck(`/arcade?at=${ARCADE_KEEB_STAND.x},${ARCADE_KEEB_STAND.z}&facing=${ARCADE_KEEB_STAND.facing}`, ARCADE_KEEB_STAND, ARCADE_KEEB_STAND.what),
    primerPath: '/arcade',
  },
  { ...arcadeCheck('/keeb-kerb', ARCADE_KEEB_STAND, ARCADE_KEEB_STAND.what, true), primerPath: '/arcade' },
  libraryCheck('/library', LIBRARY_ARRIVAL, 'the arrival'),
  // At a spot in the reading room: in front of the secret shelf, turned to it —
  // the room-local point converted back to world from the layout's own table.
  // Primed inside the room (the plain link lands at the arrival), so the
  // returning-save run is the case that must still move her: restored inside,
  // then asked for a spot in it.
  {
    ...libraryCheck(`/library?at=${LIBRARY_AT.x},${LIBRARY_AT.z}&facing=${LIBRARY_SECRET_STAND.facing}`, LIBRARY_AT, LIBRARY_SECRET_STAND.what, LIBRARY_SECRET_STAND.facing, false),
    primerPath: '/library',
  },
  // `/library-den` (#719): just inside the secret den's doorway, the shelf
  // open because she is in the den — a ride-table link, `requestEnterDen`.
  {
    ...libraryCheck('/library-den', LIBRARY_DEN_DOORWAY_STAND, LIBRARY_DEN_DOORWAY_STAND.what, LIBRARY_DEN_DOORWAY_STAND.facing, true),
    primerPath: '/library',
  },
  // In front of the library cat's pile, turned to her (#719).
  {
    ...libraryCheck(`/library?at=${LIBRARY_CAT_AT.x},${LIBRARY_CAT_AT.z}&facing=${LIBRARY_CAT_STAND.facing}`, LIBRARY_CAT_AT, LIBRARY_CAT_STAND.what, LIBRARY_CAT_STAND.facing),
    primerPath: '/library',
  },
  // At the desk's front, turned to the owl's desk (plan Step 4): the parsed
  // `/library` link — at, facing — every number read from the layout.
  {
    ...libraryCheck(`/library?at=${LIBRARY_DESK_AT.x},${LIBRARY_DESK_AT.z}&facing=${LIBRARY_DESK_STAND.facing}`, LIBRARY_DESK_AT, LIBRARY_DESK_STAND.what, LIBRARY_DESK_STAND.facing),
    primerPath: '/library',
  },
  // `/book` (#717): in the library, at that book's place on its shelf, with the
  // book up; shut, it leaves her there. The dragon's own book does not say where
  // the den is, and one the library has not got opens none. The returning run's
  // save is of somewhere else in the room, and the link must still move her.
  { ...bookCheck(FIRST_SHELF_BOOK.book.id, FIRST_SHELF_BOOK.slot.stand, 'in front of its shelf', true), primerPath: '/library' },
  { ...bookCheck(DRAGONS_BOOK.id, LIBRARY_ARRIVAL, 'the arrival', true), primerPath: '/library-door' },
  { ...bookCheck('noSuchBook', LIBRARY_ARRIVAL, 'the arrival', false), primerPath: '/library-door' },
  {
    path: LIBRARY_STORY_PATH,
    primerPath: '/library',
    assert: async (page) => {
      await page
        .waitForFunction(
          () => {
            const g = (window as unknown as { game?: any }).game;
            return g?.world?.library?.playerIsInside === true && typeof g.world.library.storyPhase === 'string' && g.world.library.storyPhase !== 'idle';
          },
          undefined,
          { timeout: 5000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        return {
          hasGame: !!g,
          inside: g?.world?.library?.playerIsInside ?? null,
          phase: g?.world?.library?.storyPhase ?? null,
          owlFlying: g?.world?.library?.owl?.flying ?? null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true) return { ok: false, detail: `the Library was not entered (inside=${s.inside})` };
      if (s.phase === null || s.phase === 'idle') return { ok: false, detail: `inside, but story time did not start within 5 s (phase ${s.phase})` };
      return { ok: true, detail: `inside the Library by ${LIBRARY_PLAYER_SEATS[0]}, story time '${s.phase}' within 5 s (the owl on the wing: ${s.owlFlying})` };
    },
  },
  {
    path: LIBRARY_SIT_PATH,
    primerPath: '/library',
    assert: async (page) => {
      const want = { x: LIBRARY_ORIGIN_X + LIBRARY_STORY_SEAT.x, z: LIBRARY_ORIGIN_Z + LIBRARY_STORY_SEAT.z };
      await page
        .waitForFunction(
          () => {
            const g = (window as unknown as { game?: any }).game;
            const library = g?.world?.library;
            return library?.playerIsInside === true && library.playerIsSeated === true && typeof library.storyPhase === 'string' && library.storyPhase !== 'idle';
          },
          undefined,
          { timeout: 5000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const library = g?.world?.library;
        return {
          hasGame: !!g,
          inside: library?.playerIsInside ?? null,
          seated: library?.playerIsSeated ?? null,
          phase: library?.storyPhase ?? null,
          playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true) return { ok: false, detail: `the Library was not entered (inside=${s.inside})` };
      if (s.seated !== true) return { ok: false, detail: `inside, but not sitting on ${LIBRARY_PLAYER_SEATS[0]} (seated=${s.seated})` };
      const off = s.playerPos ? Math.hypot(s.playerPos.x - want.x, s.playerPos.z - want.z) : Infinity;
      if (off > 0.05) return { ok: false, detail: `sitting, but ${off.toFixed(2)} m from ${LIBRARY_PLAYER_SEATS[0]}'s middle` };
      if (s.phase === null || s.phase === 'idle') return { ok: false, detail: `sitting on ${LIBRARY_PLAYER_SEATS[0]}, but story time did not start within 5 s (phase ${s.phase})` };
      return { ok: true, detail: `sitting on ${LIBRARY_PLAYER_SEATS[0]} (${off.toFixed(3)} m from its middle), story time '${s.phase}' within 5 s` };
    },
  },
  {
    // Outside the Library's door, in the park, on the plot's own doormat.
    path: '/library-door',
    // Primed inside the room: the door link must put a restored-inside player back out.
    primerPath: '/library',
    assert: async (page) => {
      await page
        .waitForFunction(
          () => {
            const g = (window as unknown as { game?: any }).game;
            const mat = g?.world?.library?.doormat;
            return !!g && !!mat && g.world.library.playerIsInside === false && !!g.player?.position &&
              Math.hypot(g.player.position.x - mat.x, g.player.position.z - mat.z) < 1;
          },
          undefined,
          { timeout: 10000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const mat = g?.world?.library?.doormat;
        return {
          hasGame: !!g,
          inside: g?.world?.library?.playerIsInside ?? null,
          mat: mat ? { x: mat.x, z: mat.z } : null,
          playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (!s.playerPos || !s.mat) return { ok: false, detail: 'the player or the doormat had no position' };
      const space = spaceAt(s.playerPos.x, s.playerPos.z);
      if (space !== SPACE_GARDEN || s.inside !== false) {
        return { ok: false, detail: `expected to stand in the park outside the door; she is in '${space}' (inside=${s.inside})` };
      }
      const off = Math.hypot(s.playerPos.x - s.mat.x, s.playerPos.z - s.mat.z);
      if (off > CASTLE_TOLERANCE) return { ok: false, detail: `in the park but ${off.toFixed(1)} m from the doormat at (${s.mat.x.toFixed(1)}, ${s.mat.z.toFixed(1)})` };
      return { ok: true, detail: `on the Library's doormat, ${off.toFixed(2)} m from (${s.mat.x.toFixed(1)}, ${s.mat.z.toFixed(1)})` };
    },
  },
  {
    // The Reptile House's hall, at a spot: `inside` must flip and the player
    // must be at the asked-for hall-local point, converted back here from the
    // same constants the building uses — a conversion that cannot pass by
    // agreeing with itself, exactly as `/castle?at=` below.
    path: `/reptile-house?at=${REPTILE_AT.x},${REPTILE_AT.z}&facing=90`,
    // The returning-save case primes a save *inside the hall* (the plain
    // link lands at the arrival), so `continueGame` measures the case that
    // once refused: restored into the hall, then asked for a spot in it.
    primerPath: '/reptile-house',
    assert: async (page) => {
      const want = { x: REPTILE_HOUSE_ORIGIN_X + REPTILE_AT.x, z: REPTILE_HOUSE_ORIGIN_Z + REPTILE_AT.z };
      // **Wait for the link's own end state: inside, the change of space
      // finished, *and* on the spot. Never for `inside` alone.** On the
      // `continueGame` path the restored save has her inside the hall from the
      // first frame, on the primer's arrival spot, while the link's own change
      // of space is still running: `requestEnter` returns before it has run, and
      // the teleport is the iris's midpoint. Measured 14 Oct 2026, seed 5, local
      // Chromium, on `main` and on the library branches alike: the read gave
      // (606.0, -584.2), 24.71 m off, with the change still running, and she
      // stood on (587.0, -600.0) with it done about 350 ms later. CI passed the
      // same read on frame timing, so the old wait raced the iris instead of
      // measuring the link. Both halves are kept: on the spot proves the link
      // moved her, whenever its change began; `isChanging === false` proves the
      // change is over. `isChanging` must be a real boolean, so a renamed field
      // times the wait out and fails below rather than passing with nothing
      // waited for; and a link that never moves her still fails, because the
      // wait times out and the read below says where she is. No retry: the
      // wait is for the end state, and the read after it is the measurement.
      await page
        .waitForFunction(
          ({ x, z, tolerance }) => {
            const g = (window as unknown as { game?: any }).game;
            const house = g?.world?.reptileHouse;
            const p = g?.player?.position;
            return (
              house?.playerIsInside === true &&
              house?.spaces?.isChanging === false &&
              !!p &&
              Math.hypot(p.x - x, p.z - z) <= tolerance
            );
          },
          { x: want.x, z: want.z, tolerance: CASTLE_TOLERANCE },
          { timeout: 10000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const changing = g?.world?.reptileHouse?.spaces?.isChanging;
        return {
          hasGame: !!g,
          inside: g?.world?.reptileHouse?.playerIsInside ?? null,
          changing: typeof changing === 'boolean' ? changing : 'missing',
          playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true) return { ok: false, detail: `the Reptile House was not entered (inside=${s.inside})` };
      if (s.changing !== false) {
        return { ok: false, detail: `the change of space into the hall never finished (isChanging=${s.changing})` };
      }
      if (!s.playerPos) return { ok: false, detail: 'the player had no position' };
      const off = Math.hypot(s.playerPos.x - want.x, s.playerPos.z - want.z);
      if (off > CASTLE_TOLERANCE) {
        return { ok: false, detail: `asked to stand at hall (${REPTILE_AT.x}, ${REPTILE_AT.z}) = world (${want.x}, ${want.z}), but the player is at (${s.playerPos.x.toFixed(1)}, ${s.playerPos.z.toFixed(1)}) — ${off.toFixed(1)} m off` };
      }
      return { ok: true, detail: `inside the Reptile House, ${off.toFixed(2)} m from the asked-for spot` };
    },
  },
  {
    // The Tortoise Ride, boarded: inside the hall, riding, on the shell.
    path: '/tortoise-ride',
    primerPath: '/reptile-house',
    assert: async (page) => {
      await page
        .waitForFunction(
          () => {
            const g = (window as unknown as { game?: any }).game;
            return !!g && g.world?.reptileHouse?.playerOnTortoise === true && g.player?.riding === true;
          },
          undefined,
          { timeout: 10000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        return {
          hasGame: !!g,
          inside: g?.world?.reptileHouse?.playerIsInside ?? null,
          onTortoise: g?.world?.reptileHouse?.playerOnTortoise ?? null,
          riding: g?.player?.riding ?? null,
          y: g?.player?.position?.y ?? null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true || s.onTortoise !== true || s.riding !== true) {
        return { ok: false, detail: `expected to be riding the tortoise in the hall; inside=${s.inside} onTortoise=${s.onTortoise} riding=${s.riding}` };
      }
      return { ok: true, detail: `on the tortoise's shell, ${Number(s.y).toFixed(2)} m up, riding` };
    },
  },
  {
    // The Skyride from just short of the castle: aboard, let go, and in there with what is on show drawn.
    path: '/skyride-castle',
    assert: async (page) => {
      const inThere = await page
        .waitForFunction(
          () => {
            const g = (window as unknown as { game?: any }).game;
            const span = g?.world?.coaster?.route?.castleSpan;
            const at = g?.world?.coaster?.herCar?.distance;
            return g?.player?.riding === true && !!span && at > span.from && at < span.to && g.world.castleShow.root.visible === true;
          },
          undefined,
          // She is some seven seconds of the park's own time short of it, and drawing in software one frame there took 6.5 s of the clock and counts for a fraction (CI, 30 Dec).
          { timeout: 45000 },
        )
        .then(() => true, () => false);
      return { ok: inThere, detail: inThere ? 'riding through the castle, the show drawn' : 'never seen riding inside the castle with the show drawn' };
    },
  },
  {
    // The Skyride coming home with another car stood in the station: that one goes, and she is let off.
    path: '/skyride-queue',
    assert: async (page) => {
      const seen = async (what: string): Promise<boolean> =>
        page
          .waitForFunction(
            (what) => {
              const g = (window as unknown as { game?: any }).game;
              const ride = g?.world?.coaster;
              const hers = ride?.herCar;
              if (what === 'off') return ride?.isRiding === false && g.player.riding === false;
              return !!hers && hers.phase !== 'station' && ride.cars.some((car: any) => car !== hers && car.phase === 'station');
            },
            what,
            { timeout: 45000 },
          )
          .then(() => true, () => false);
      const queued = await seen('queued');
      const off = queued && (await seen('off'));
      return { ok: off, detail: off ? 'the car in front went, and she got off' : queued ? 'still aboard behind the other car' : 'never seen riding with another car in the station' };
    },
  },
  {
    // Stood at the bottom door of the lift up to the Skyride's platform, on foot or in her wheelchair.
    path: '/skyride-lift',
    assert: async (page) => {
      const read = () =>
        page.evaluate(() => {
          const g = (window as unknown as { game?: any }).game;
          const lift = g?.world?.coaster?.lifts?.entry;
          const at = g?.player?.position;
          return { hasGame: !!g, atDoor: !!lift && !!at && lift.isAtDoors(0, at.x, at.y, at.z), phase: lift?.phase ?? null };
        });
      let s = await read();
      for (let i = 0; i < 40 && !(s.atDoor && s.phase === 'waiting'); i += 1) {
        await page.waitForTimeout(250);
        s = await read();
      }
      return { ok: s.hasGame && s.atDoor && s.phase === 'waiting', detail: JSON.stringify(s) };
    },
  },
  {
    // Stood at the bottom door of the lift up to the Rail Race's, on foot or in her wheelchair.
    path: '/rail-race-lift',
    assert: async (page) => {
      const read = () =>
        page.evaluate(() => {
          const g = (window as unknown as { game?: any }).game;
          const lift = g?.world?.railRaceLift;
          const at = g?.player?.position;
          return { hasGame: !!g, atDoor: !!lift && !!at && lift.isAtDoors(0, at.x, at.y, at.z), phase: lift?.phase ?? null };
        });
      let s = await read();
      for (let i = 0; i < 40 && !(s.atDoor && s.phase === 'waiting'); i += 1) {
        await page.waitForTimeout(250);
        s = await read();
      }
      return { ok: s.hasGame && s.atDoor && s.phase === 'waiting', detail: JSON.stringify(s) };
    },
  },
  {
    // Outside the Reptile House's door, in the park: not inside, standing on
    // the plot's own doormat (`ReptileHouse.doormat`, the spot the paths reach).
    path: '/reptile-house-door',
    // Primed inside the hall too: the door link must put a restored-inside
    // player back out on the doormat.
    primerPath: '/reptile-house',
    assert: async (page) => {
      await page
        .waitForFunction(
          () => {
            const g = (window as unknown as { game?: any }).game;
            const mat = g?.world?.reptileHouse?.doormat;
            return !!g && !!mat && g.world.reptileHouse.playerIsInside === false && !!g.player?.position &&
              Math.hypot(g.player.position.x - mat.x, g.player.position.z - mat.z) < 1;
          },
          undefined,
          { timeout: 10000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const mat = g?.world?.reptileHouse?.doormat;
        return {
          hasGame: !!g,
          inside: g?.world?.reptileHouse?.playerIsInside ?? null,
          mat: mat ? { x: mat.x, z: mat.z } : null,
          playerPos: g?.player?.position ? { x: g.player.position.x, z: g.player.position.z } : null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (!s.playerPos || !s.mat) return { ok: false, detail: 'the player or the doormat had no position' };
      const space = spaceAt(s.playerPos.x, s.playerPos.z);
      if (space !== SPACE_GARDEN || s.inside !== false) {
        return { ok: false, detail: `expected to stand in the park outside the door; she is in '${space}' (inside=${s.inside}) at (${s.playerPos.x.toFixed(1)}, ${s.playerPos.z.toFixed(1)})` };
      }
      const off = Math.hypot(s.playerPos.x - s.mat.x, s.playerPos.z - s.mat.z);
      if (off > CASTLE_TOLERANCE) return { ok: false, detail: `in the park but ${off.toFixed(1)} m from the doormat at (${s.mat.x.toFixed(1)}, ${s.mat.z.toFixed(1)})` };
      return { ok: true, detail: `on the Reptile House's park doormat, ${off.toFixed(2)} m from (${s.mat.x.toFixed(1)}, ${s.mat.z.toFixed(1)})` };
    },
  },
  {
    // **This target exists because of a bug it would have caught.** `at` is in
    // the interior's own metres and `teleportTo` takes world coordinates, so
    // the first cut of this link teleported to (10, −15) *in the park* — six
    // hundred metres from the castle — and the screenshot came back a picture
    // of grass. Nothing could see it: `/castle` returned true, the game booted
    // clean, `enterInterior` really had run, and no check measured where she
    // actually ended up. It was found by looking at the first screenshot.
    //
    // So the assertion re-does the conversion independently: `worldX`/`worldZ`
    // are imported from the game's own module and compared against the player's
    // real position, which is a check that cannot pass by agreeing with itself.
    path: `/castle?deck=0&at=${CASTLE_AT.x},${CASTLE_AT.z}`,
    assert: async (page) => {
      const want = { x: worldX(CASTLE_AT.x), z: worldZ(CASTLE_AT.z) };
      // `changeSpace` irises: `enterCastleSpawn` is called after `window.game`
      // exists and the teleport lands inside a transition, so the state has to
      // be waited for rather than read in the same tick the keychain check can
      // use. Ten seconds is the transition plus a wide margin.
      await page
        .waitForFunction(
          () => ((window as unknown as { game?: any }).game)?.world?.building?.inside === true,
          undefined,
          { timeout: 10000 },
        )
        .catch(() => {});
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        return {
          hasGame: !!g,
          inside: g?.world?.building?.inside ?? null,
          playerPos: g?.player?.position
            ? { x: g.player.position.x, z: g.player.position.z }
            : null,
        };
      });
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.inside !== true) {
        return { ok: false, detail: `the castle interior was not entered (inside=${s.inside})` };
      }
      if (!s.playerPos) return { ok: false, detail: 'the player had no position' };
      const off = Math.hypot(s.playerPos.x - want.x, s.playerPos.z - want.z);
      if (off > CASTLE_TOLERANCE) {
        return {
          ok: false,
          detail:
            `asked to stand at interior (${CASTLE_AT.x}, ${CASTLE_AT.z}) = world ` +
            `(${want.x.toFixed(1)}, ${want.z.toFixed(1)}), but the player is at ` +
            `(${s.playerPos.x.toFixed(1)}, ${s.playerPos.z.toFixed(1)}) — ${off.toFixed(1)} m off. ` +
            `If that distance is about the interior origin's own, 'at' is being used as a world ` +
            `coordinate instead of an interior one.`,
        };
      }
      return { ok: true, detail: `inside the castle, ${off.toFixed(2)} m from the asked-for spot` };
    },
  },
  {
    path: '/keychain-stall',
    assert: async (page) => {
      const s = await keychainState(page);
      if (!s.hasGame) return { ok: false, detail: 'window.game never appeared' };
      if (s.viewOpen !== true || s.closeShown !== 'true') {
        return {
          ok: false,
          detail: `zoomed view did not open (viewOpen=${s.viewOpen}, close button shown=${s.closeShown})`,
        };
      }
      return { ok: true, detail: `zoomed view open, player at ${JSON.stringify(s.playerPos)}` };
    },
  },
  {
    path: '/draw-shirt',
    assert: async (page) => {
      const open = await page.waitForSelector('.draw-shirt .draw-canvas', { timeout: 60000 }).then(() => true, () => false);
      return open ? { ok: true, detail: 'her T-shirt is on the screen, to draw on' } : { ok: false, detail: 'the drawing screen did not open' };
    },
  },
  {
    // Inside the mall, in front of its T-shirt stall, whose press is offered.
    path: '/shirt-stall',
    assert: async (page) => {
      await page
        .waitForFunction(() => (window as unknown as { game?: any }).game?.world?.building?.playerIsInside === true, undefined, { timeout: 60000 })
        .catch(() => {});
      const away = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const { x, z } = g.world.building.shops.shirts.stand;
        return Math.hypot(g.player.position.x - x, g.player.position.z - z);
      });
      return { ok: away < CASTLE_TOLERANCE, detail: `${away.toFixed(2)} m from the front of the T-shirt stall` };
    },
  },
  ...['/chips', '/chip-sauces'].map((path): DeepLinkCheck => ({
    path,
    assert: async (page) => {
      // When they are up, not 6 s on: the boot's cover comes off once the shaders are made, which took 10 s of
      // the processor drawing (28 Dec 2026), and only then is the stall open.
      const sauces = (): string[] => ((window as unknown as { game?: any }).game?.world?.chipStall?.view?.zones() ?? []).map((zone: { id: string }) => zone.id);
      await page.waitForFunction(() => (window as unknown as { game?: any }).game?.world?.chipStall?.view?.zones().length === 5, undefined, { timeout: GAME_READY_TIMEOUT_MS }).catch(() => {});
      const ids = await page.evaluate(sauces);
      return { ok: ids.length === 5, detail: `sauces, salt and the chips to choose from: ${ids.join(', ') || 'none'}` };
    },
  })),
  {
    // Eli, who is always in the park, put in front of her and facing her, and nobody else of that name.
    path: '/spawn?pos=-2,9&facing=270&timeOfDay=12:00&meet=eli',
    freezeBeforeAssert: true,
    primerPath: '/spawn?pos=0,0',
    assert: async (page) => {
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const found = g.world.npcs.children.filter((child: { name: string }) => child.name === 'Eli');
        const eli = found[0];
        const her = g.player;
        if (!eli) return { count: 0, away: Infinity, ahead: 0, turned: 0 };
        const dx = eli.position.x - her.position.x;
        const dz = eli.position.z - her.position.z;
        const away = Math.hypot(dx, dz);
        return {
          count: found.length as number,
          away,
          ahead: (dx * Math.sin(her.facing) + dz * Math.cos(her.facing)) / away,
          turned: -(dx * Math.sin(eli.facingAngle) + dz * Math.cos(eli.facingAngle)) / away,
        };
      });
      const ok = s.count === 1 && s.away > 1 && s.away < 4 && s.ahead > 0.9 && s.turned > 0.9;
      return { ok, detail: `${s.count} Eli, ${s.away.toFixed(2)} m off, ahead of her ${s.ahead.toFixed(2)}, turned to her ${s.turned.toFixed(2)} (1 is exactly)` };
    },
  },
  {
    // **`/arrive?at=` — that it really runs the sequence, and really stops.**
    //
    // `stepping-down` rather than `park` deliberately: it is the stricter of
    // the two, because it is the only one that can catch an overshoot. A
    // `runTo` that ran the whole timeline regardless would still satisfy
    // `?at=park`, and the link would look perfect while being wrong about
    // every other beat.
    //
    // **The clock is stopped the instant `window.game` appears**, in the wait
    // itself. The deep-link switch in `main.ts` runs *before* that assignment,
    // so the fast-forward is already done by then and the beat is still where
    // `runTo` left it. Reading it a second later instead would measure
    // whatever the sequence had walked on to, which is a check that passes or
    // fails on how busy the machine is.
    path: '/arrive?at=stepping-down',
    freezeBeforeAssert: true,
    // `/spawn` puts her in the park on the first frame, so the autosave lands
    // at once — see `primerPath`. `/arrive` deliberately ignores the
    // already-arrived flag, so a primed save does not stop it replaying.
    primerPath: '/spawn?pos=0,0',
    assert: async (page) => {
      const s = await page.evaluate(() => {
        const g = (window as unknown as { game?: any }).game;
        const a = g?.world?.entrance?.arrival;
        return a ? { elapsed: a.elapsed as number, phase: a.phase as string } : null;
      });
      if (!s) return { ok: false, detail: 'no arrival on the world — /arrive did not opt into the bus' };
      if (s.phase !== 'stepping-down') {
        return {
          ok: false,
          detail:
            `the arrival is in "${s.phase}" at ${s.elapsed.toFixed(2)}s, not "stepping-down". ` +
            `?at= should have run it to ${ARRIVAL_BEATS['stepping-down'].toFixed(2)}s and stopped: ` +
            'a phase before that means it never ran, one after means it overshot the beat.',
        };
      }
      return { ok: true, detail: `stopped in stepping-down at ${s.elapsed.toFixed(2)}s` };
    },
  },
];

/**
 * `/arrive?at=`'s wait doubles as the freeze — see that check's own note. It
 * is a separate function rather than a flag on {@link waitForGame} because the
 * side effect is the point, and a boolean parameter would hide it.
 */
async function waitForGameReady(
  check: DeepLinkCheck,
  page: Page,
  timeoutMs: number,
): Promise<void> {
  if (check.freezeBeforeAssert !== true) {
    await waitForGame(page, timeoutMs);
    return;
  }
  await page.waitForFunction(
    () => {
      const g = (window as unknown as { game?: { timeScale: number } }).game;
      if (!g) return false;
      g.timeScale = 0;
      return true;
    },
    undefined,
    { timeout: timeoutMs },
  );
}

async function waitForGame(page: Page, timeoutMs: number): Promise<void> {
  await page.waitForFunction(() => !!(window as unknown as { game?: unknown }).game, undefined, {
    timeout: timeoutMs,
  });
}

const fouls: string[] = [];
const said: string[] = [];

/**
 * Each sub-check gets its own browser process, not just its own context.
 * Two full 3D park instances sharing one Chromium under a software renderer
 * starve each other badly enough to turn a 500ms autosave wait into a flaky
 * 8s timeout — closing the *context* alone left the first park's renderer
 * process still winding down. A fresh process per sub-check costs a few
 * seconds of launch time and buys back determinism.
 */
async function runInFreshBrowser(run: (page: Page) => Promise<void>): Promise<string[]> {
  const pageErrors: string[] = [];
  const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String((e as Error)?.stack ?? e)));
    const seedsSeen: number[] = [];
    page.on('console', (message) => {
      const said = /park seed (\d+)/.exec(message.text());
      if (said) seedsSeen.push(Number(said[1]));
    });
    await run(page);
    const wrong = seedsSeen.filter((seed) => seed !== SEED);
    if (seedsSeen.length === 0) pageErrors.push(`the page never reported its park seed, so the pin to ${SEED} is unproven`);
    else if (wrong.length > 0) pageErrors.push(`asked for park seed ${SEED}, the page built ${wrong.join(', ')}`);
  } finally {
    await browser.close().catch(() => {});
  }
  return pageErrors;
}

/**
 * **Is anything actually serving `BASE`?** — asked once, before any deep link.
 *
 * Without this the whole run reports `ERR_CONNECTION_REFUSED` **per deep link**,
 * which reads as "these deep links are broken" and is a genuinely misleading
 * way to say "your dev server is somewhere else". It cost a real half-hour: the
 * author of #388 read it as a failure of the link they had just added, on a run
 * where every link was fine and the server was on another port.
 *
 * CLAUDE.md requires every agent to run its dev server on **its own** port, so
 * reaching this check on the default is the *expected* case for anybody
 * following the rules, not an exotic one. The fix is to say which of the two
 * things went wrong, and how to point it at the right place.
 */
try {
  const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true });
  try {
    const page = await browser.newPage();
    // At the pinned seed: a page with none draws one from the pool, and on a source the dev server has no
    // park for yet that draw starts a build of some other seed (seed 12 on 26 Oct 2026, 675 s) beside ours.
    await page.goto(at('/'), { waitUntil: 'domcontentloaded', timeout: 15000 });
  } finally {
    await browser.close().catch(() => {});
  }
} catch (error) {
  console.error(
    `check:deep-links: nothing is serving ${BASE} — so this run tested no deep link at all.\n\n` +
      `  ${String((error as Error)?.message ?? error).split('\n')[0]}\n\n` +
      `This is a reachability failure, not a deep-link failure. Start a dev server on your own\n` +
      `port (CLAUDE.md: never assume a default port is free) and point the check at it:\n\n` +
      `  npm run dev -- --port 5911 --strictPort\n` +
      `  CHECK_DEEP_LINKS_URL=http://127.0.0.1:5911 npm run check:deep-links\n`,
  );
  process.exit(1);
}

for (const check of CHECKS.filter((_, i) => PART === '' || i % PARTS.length === PARTS.indexOf(PART))) {
  said.push(`--- ${check.path} ---`);

  // ---- path 1: startFresh (save-less profile) ----
  try {
    const pageErrors = await runInFreshBrowser(async (page) => {
      await page.goto(at(check.path), { waitUntil: 'domcontentloaded' });
      await waitForGameReady(check, page, GAME_READY_TIMEOUT_MS);
      // Both `boardRide`/`open` and the panel's own `openWith` run synchronously
      // inside the same tick that produces `window.game` — no further wait needed
      // for the *state* (the CSS transition settling visually is a separate,
      // slower concern this check does not depend on).
      const result = await check.assert(page);
      said.push(`  [startFresh] ${result.ok ? 'OK' : 'FAILED'}: ${result.detail}`);
      if (!result.ok) fouls.push(`${check.path} (startFresh): ${result.detail}`);
      await page.screenshot({ path: `${SHOT_DIR}/${check.path.slice(1)}-fresh.png` }).catch(() => {});
    });
    if (pageErrors.length > 0) {
      fouls.push(`${check.path} (startFresh): page errors — ${pageErrors[0]?.split('\n')[0]}`);
    }
  } catch (e) {
    fouls.push(`${check.path} (startFresh): threw — ${String(e).slice(0, 300)}`);
  }

  // ---- path 2: continueGame (returning profile, a save already on disk) ----
  try {
    const pageErrors = await runInFreshBrowser(async (page) => {
      // Create the save fast, through the deep link itself (skips the bus),
      // then close whatever it opened and let the autosave land.
      await page.goto(at(check.primerPath ?? check.path), { waitUntil: 'domcontentloaded' });
      await waitForGame(page, GAME_READY_TIMEOUT_MS);
      await tapEscapeWithinOneFrame(page);
      // **The likely reason this once timed out on `/keychain-stall` (#700).**
      // The autosave refuses while she is `riding`, and the keychain view keeps
      // her riding until it closes. Until the fix, `InputSystem` never saw a
      // key pressed and released inside one frame, so an Escape that short left
      // the view open and no save could land. That is the mechanism, measured
      // in isolation; the #700 failure itself has not been reproduced, so it
      // is the likely cause rather than a proven one.
      //
      // Said here, not left to the timeout: if the view is still open after
      // the Escape, that is the finding.
      if (check.path === '/keychain-stall') {
        const closed = await page
          .waitForFunction(() => (window as unknown as { game?: any }).game?.player?.riding === false, undefined, {
            timeout: 10000,
          })
          .then(() => true)
          .catch(() => false);
        if (!closed) {
          throw new Error(
            'Escape did not close the keychain view (she is still riding), so no autosave can land — ' +
              'a key pressed and released inside one frame is being dropped',
          );
        }
      }
      await page.waitForFunction(() => !!localStorage.getItem('lgp:save'), undefined, {
        timeout: AUTOSAVE_TIMEOUT_MS,
      });

      // Now the actual case under test: reload at the same deep link with a
      // save already present — this is `continueGame`, not `startFresh`.
      await page.goto(at(check.path), { waitUntil: 'domcontentloaded' });
      await waitForGameReady(check, page, GAME_READY_TIMEOUT_MS);
      const result = await check.assert(page);
      said.push(`  [continueGame] ${result.ok ? 'OK' : 'FAILED'}: ${result.detail}`);
      if (!result.ok) fouls.push(`${check.path} (continueGame): ${result.detail}`);
      await page.screenshot({ path: `${SHOT_DIR}/${check.path.slice(1)}-continue.png` }).catch(() => {});
    });
    if (pageErrors.length > 0) {
      fouls.push(`${check.path} (continueGame): page errors — ${pageErrors[0]?.split('\n')[0]}`);
    }
  } catch (e) {
    fouls.push(`${check.path} (continueGame): threw — ${String(e).slice(0, 300)}`);
  }
}

for (const line of said) console.log(line);
console.log(`(park seed ${SEED}, pinned on every URL; CHECK_DEEP_LINKS_SEED=n for another)`);
if (fouls.length > 0) {
  console.error('\ncheck:deep-links FAILED');
  for (const foul of fouls) console.error(`  - ${foul}`);
  process.exit(1);
}
console.log(`\ncheck:deep-links passed${PART === '' ? '' : ` — part ${PART} of ${PARTS.length}: the links between are the other's`}`);
