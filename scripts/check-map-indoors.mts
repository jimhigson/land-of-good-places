/**
 * **The map works from inside every building: a pick puts her outside that
 * building's door, and she walks there.** Issue #789.
 *
 * ```
 * pnpm run check:served-map-indoors                    # serves the game itself
 * CHECK_MAP_INDOORS_URL=http://127.0.0.1:5811 pnpm run check:map-indoors
 * MAP_INDOORS_PROVE=no-space-switch pnpm run check:served-map-indoors   # must go red
 * MAP_INDOORS_PROVE=wrong-door …                                        # must go red
 * MAP_INDOORS_PROVE=no-walk …                                           # must go red
 * MAP_INDOORS_PROVE=midwalk-program …                                   # must go red
 * MAP_INDOORS_PROVE=no-building-ground …                                # must go red
 * MAP_INDOORS_PROVE=chip-over-iris …                                    # must go red
 * MAP_INDOORS_PROVE=attraction-walk-only …                              # must go red
 * MAP_INDOORS_PROVE=walk-behind-iris …                                  # must go red
 * MAP_INDOORS_ONLY=hotel.corridor …         # one case alone, from a fresh page (never green)
 * pnpm run check:served-map-indoors-rooms   # CI shard 12: the castle floors and the hotel rooms
 * pnpm run check:served-map-indoors-rest    # CI shard 17: everything else, and the taps from the park
 * ```
 *
 * **Two parts, on two runners** (`MAP_INDOORS_PART`). Whole, the check took
 * 20m49s on a hosted runner under the software renderer (run 46944720307), and
 * no runner had room for it with ten minutes to spare against its watchdog:
 * the lightest shard on `main` was 12 at 2m31s, and alone it would leave under
 * five. Each part is a fixed list of cases (`Case.part`), every case in exactly
 * one, so the two runs together are the whole check; locally, with no part
 * given, it runs everything.
 *
 * Jim, 2 December 2026: *"the map should work when inside a building, meaning
 * when selecting from the map the player is instantly outside the building they
 * were in (at the door) and walks to the chosen destination."* Before #789 a
 * pick on the park map from a hotel room asked the tap navigator to walk from
 * one space to another 600 m away, and nothing happened.
 *
 * ## What it does
 *
 * One real Chromium, one park ({@link CANONICAL_PARK_SEED}, pinned on the URL
 * and held to it), with three companions out (`?pets=3`) and the world on the
 * check clock (`?clock=0`, `core/checkClock.ts`) so a walk costs world seconds,
 * not a software renderer's minutes. Then, for **every space a building owns**
 * — each castle floor, each hotel room, the Library's reading room and its den,
 * the Reptile House's hall, the arcade's room — in turn:
 *
 * 1. she is put inside by the game's own way in (the deep links' own
 *    `enterCastleSpawn` / `enterArcadeSpawn` / `requestEnter…`, or for the hotel corridor, which has
 *    no link, the hotel's own restore-a-save adoption), and is asserted to be
 *    there: the space, and the building's root drawn;
 * 2. the map is opened **with the `M` key** and a far destination — the park's
 *    arrival at the gate, open ground — is **clicked** on its canvas, at the
 *    pixel the map itself draws it at (`ParkMap.clientPointOf`);
 * 3. **the first frame anyone sees her on is the door**: the moment the iris
 *    starts to open onto the park she stands on the way out and **her walk has
 *    not started** — it starts once the iris is open (#794 QA: started behind
 *    the iris, she was metres down the path on the first visible frame). Read
 *    by a `MutationObserver` on the iris's own `data-closed`, which runs before
 *    any frame can move her; the world being held cannot hide a walk already
 *    started, because the navigator's state is read, not her position alone;
 * 4. once the iris has opened, with the world still held at that moment:
 *    - she stands on **the spot that building's `wayOut()` names**
 *      (`LeavableBuilding.wayOut`, read from the page before the pick), facing
 *      its way, within 1 cm. **If a park child is standing on it**, the
 *      put-down rule sets her beside it instead (people count), and then she
 *      is held to the rule's own answer, asked just before the pick, while the
 *      door spot itself is held to the rule with nobody about. The crowd does
 *      not move while she is indoors, so a child caught there as she went in
 *      is still there (`putDownAtDoor`). And the physics world, asked whether a body of her
 *      size stands clear there, says yes (she is not inside a collider; the same
 *      body half a metre under her floor must say no, or the question asserts
 *      nothing). This pins
 *      her to `wayOut()`, **not to the door**: a `wayOut()` that drifted off its
 *      door would move her with it and stay green here. Whether each `wayOut()`
 *      is at its door — out of its walk-in trigger, in front of the doorway, at
 *      the foot of its steps, facing out — is the procgen invariant's, measured
 *      against the door's own trigger band and drawn front on every seed;
 *    - she is in the garden, the **play bounds are the park's own** (the very
 *      object the park had at boot — `playBoundsAt`, which is positional now,
 *      so a room's edge is a different object, checked as a control), the
 *      save would record the garden;
 *    - every one of her companions out of her backpack is beside her, in the
 *      park;
 *    - the map is **still open** beside her (Jim, 16 Dec 2026: *"clicking on
 *      the map shouldn't close it any more"*; only going into a building
 *      shuts it, and she has just come out of one);
 * 5. one held frame later (`World.update` runs on a drawn frame), **the
 *    interior is undrawn** — no root of any building in the scene graph
 *    (`DrawnSpaces.census`) — and the park is;
 * 6. the world is run until her walk ends, and she must be **at the
 *    destination** (within `ARRIVE_RADIUS` and a hand's breadth), having
 *    walked rather than jumped (no half second covers more than a dash can),
 *    and **no shader program may be made during the walk** — every one the
 *    park needs was made before, and the exit's own (behind its iris, the
 *    cost of a normal exit) are reported.
 *
 * Three more picks, each from inside a building:
 *
 * - **an attraction** — the keyring rack, from the hotel lobby: out of the door,
 *   walked to its stand spot, and **used** there (its view opens), which
 *   `Selection` does only once she is within the rack's reach;
 * - **the building she is in** — the castle, tapped from its own roof, inside
 *   the reach its door zone has from outside: **refused** ("Can't walk
 *   there!"), nothing moves, the map stays open — as the hotel, the library and
 *   the Reptile House already did. It used to take her out, walk her to the door
 *   and in again onto the mall;
 * - **two picks, the later winning** — the keyring rack from the hotel lobby,
 *   then, while that door's iris is still opening (so before the rack pick's
 *   walk is let go), the gate from the park: she must walk to the gate and the
 *   rack must not be used. The check fails rather than passes if its second
 *   pick lands after the iris has opened, since it would then assert nothing.
 *
 * It also asserts that it covered **every space a building owns**, read from the
 * owners (`CASTLE_FLOORS`, `HOTEL_ROOM_Z`, `spaces.ts`), so a space added later
 * without a case here fails rather than going unmeasured.
 *
 * ## What it does not cover, said on every run
 *
 * Every *seed's* door spot is the procgen invariant's job ("every building's way
 * out is a spot she can stand on and walk away from", `test/procgen`): this
 * drives the whole UI path on one park, that measures every park's door.
 *
 * ## Proving it can fail
 *
 * `MAP_INDOORS_PROVE` breaks the behaviour in the page, deliberately, before
 * the run:
 *
 * - `no-space-switch` — the map's way out teleports her to the door and starts
 *   the walk *without* the building's own change of space: the interior stays
 *   drawn and the play bounds stay the room's. 3/4 must fail.
 * - `wrong-door` — she is put down 3 m from the door spot. 3 must fail.
 * - `no-walk` — out of the door, but the walk is never started. 5 must fail.
 * - `midwalk-program` — half a second into the walk, something is put beside
 *   her whose shader program nothing has made. The walk's program count must fail.
 * - `no-building-ground` — the map no longer knows where a building stands
 *   (its footprint and its picture both answer "nothing here"): the map before
 *   #794's re-QA. Every case's first tap on her own building, and the sweep of
 *   taps on the buildings from the park, must fail.
 * - `chip-over-iris` — the rule hiding the action chips behind a shut iris is
 *   overridden. Every case with a chip up as the iris shuts must fail.
 * - `attraction-walk-only` — a picked attraction is walked to but never used
 *   (`Selection.commitZone` reduced to the walk). The keyring pick must fail.
 * - `walk-behind-iris` — the iris's `opened` callback is run at its midpoint,
 *   behind the shut iris (the behaviour before #794's QA). Every case that
 *   leaves a building must fail "her walk had already started".
 *
 * After any case fails, the next one gets a fresh page, so one broken case
 * cannot hide the next one's result behind the state it left.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { withoutInk } from './lib/withoutInk.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { CASTLE_FLOORS } from '../src/world/building/floors.ts';
import { HOTEL_ROOM_Z, SPACE_ARCADE, SPACE_LIBRARY, SPACE_PLANETARIUM, SPACE_REPTILE_HOUSE } from '../src/world/spaces.ts';
import { HOTEL_ORIGIN_X, PLAYER_RADIUS } from '../src/core/constants.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { dashCruiseSpeed } from '../src/entities/tapDash.ts';
import { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z } from '../src/world/library/layout.ts';

const BASE = (process.env.CHECK_MAP_INDOORS_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_MAP_INDOORS_SEED ?? CANONICAL_PARK_SEED);
const PROVE = process.env.MAP_INDOORS_PROVE ?? '';
const SHOT_DIR = process.env.CHECK_MAP_INDOORS_SHOTS ?? '/tmp/check-map-indoors';
/** A cold dev server builds every chunk on first ask; a hosted runner's software renderer is slow. */
const BOOT_TIMEOUT_MS = 300_000;
/** Wall-clock allowance for one change of space (an iris, a room's chunk, its warm-up). */
const SPACE_TIMEOUT_MS = 180_000;
/** World seconds a walk across the park may take before it is a failure. */
const WALK_WORLD_SECONDS = 150;
/** `TapNavigator.ARRIVE_RADIUS` (0.55 m), plus a hand's breadth for the stride she finishes on. */
const ARRIVED_WITHIN = 0.55 + 0.15;
/** How exactly she must stand on the door spot: the put-down rule leaves a standable spot exactly where it is. */
const ON_THE_DOOR = 0.01;
/** A companion further than this from her, or not in the park, did not come out with her. */
const PET_WITHIN = 8;
/** "Far": the destination must be at least this far from the door, or the walk proves little. */
const FAR_METRES = 20;
/** World seconds between samples of her walk. */
const WALK_SAMPLE_SECONDS = 0.5;
/**
 * The most a half second of a walk of `metres` may cover: the game's own dash
 * speed for a route that long (`tapDash.ts`, which runs the faster the further
 * she has to go), and a fifth over: the sixteen walks of a run measured 0.99 to
 * 1.10 of it. Anything over that is a jump, not a walk. It was a flat 25 m, worked out for a park 200 m across;
 * the hotel's 143 m walk to the gate runs at 24.7 to 25.0 m (main's CI, 26 Dec
 * 2026), so on the bigger planet it was a coin toss.
 */
const mostInHalfSecond = (metres: number): number => dashCruiseSpeed(metres) * WALK_SAMPLE_SECONDS * 1.2;
/** A comma list of space ids to run alone, for working on one case. Never green: the rest go unmeasured. */
const ONLY = (process.env.MAP_INDOORS_ONLY ?? '').split(',').filter(Boolean);
/** Which part runs — see "Two parts" above. Empty: both. */
const PART = process.env.MAP_INDOORS_PART ?? '';
type Part = 'rooms' | 'rest';
const PARTS: readonly Part[] = ['rooms', 'rest'];
if (PART !== '' && !(PARTS as readonly string[]).includes(PART)) {
  console.error(`check:map-indoors: MAP_INDOORS_PART=${PART} is not one of ${PARTS.join(', ')}`);
  process.exit(2);
}
/** True when this run measures `part`. */
const runsPart = (part: Part): boolean => PART === '' || PART === part;
const KNOWN_PROVES = ['', 'no-space-switch', 'wrong-door', 'no-walk', 'midwalk-program', 'no-building-ground', 'chip-over-iris', 'attraction-walk-only', 'walk-behind-iris'];

if (!KNOWN_PROVES.includes(PROVE)) {
  console.error(`check:map-indoors: MAP_INDOORS_PROVE=${PROVE} is not one of ${KNOWN_PROVES.filter(Boolean).join(', ')}`);
  process.exit(2);
}

/** How she is put inside — the game's own ways in, run in the page. */
type Entry =
  | { readonly kind: 'castle'; readonly deck: number }
  | { readonly kind: 'ride'; readonly stallId: string }
  | { readonly kind: 'adopt'; readonly originX: number; readonly originZ: number }
  | { readonly kind: 'library' }
  | { readonly kind: 'reptileHouse' }
  | { readonly kind: 'arcade' }
  | { readonly kind: 'planetarium' };

/**
 * What she picks on the map: open ground (the gate's arrival), an attraction
 * (the keyring rack — a stall, so the map's attraction path and the zone's own
 * action), or the door of the very building she is in (which must never take
 * her out and back in again). `repick`: the keyring rack, and then — as the
 * door's iris is opening, before that pick's walk has started — the gate; the
 * later pick must win.
 */
type Pick = 'gate' | 'keyring-rack' | 'own-door' | 'repick';

interface Case {
  readonly name: string;
  readonly space: string;
  readonly stem: string;
  readonly entry: Entry;
  readonly pick?: Pick;
  /** The part it runs in (see "Two parts" above): the castle floors and the hotel rooms, or the rest. */
  readonly part: Part;
  /**
   * Stand her at the nearest thing in the room with an action first, so its
   * chip is up when the map is picked from — the hotel desk's "Check in
   * here!", the tortoise's "Hop on!" (#794's re-QA: shown over the shut iris).
   */
  readonly chipUp?: boolean;
}

const HOTEL_ENTRY: Readonly<Record<string, string>> = {
  'hotel.lobby': 'hotelLobby',
  'hotel.breakfast': 'hotelBathroom',
  'hotel.garden': 'hotelBathroomGarden',
  'hotel.ocean': 'hotelBathroomOcean',
  'hotel.suite': 'hotelSuite',
};

const CASES: Case[] = [
  ...CASTLE_FLOORS.map((floor): Case => ({
    name: `castle: ${floor.name}`,
    space: floor.space,
    stem: 'castle',
    entry: { kind: 'castle', deck: floor.index },
    part: 'rooms',
  })),
  ...HOTEL_ROOM_Z.map(([space, z]): Case => {
    const stallId = HOTEL_ENTRY[space];
    return {
      name: `hotel: ${space}`,
      space,
      stem: 'hotel',
      part: 'rooms',
      ...(space === 'hotel.lobby' ? { chipUp: true } : {}),
      entry: stallId ? { kind: 'ride', stallId } : { kind: 'adopt', originX: HOTEL_ORIGIN_X, originZ: z },
    };
  }),
  { name: 'the Library reading room', space: SPACE_LIBRARY, stem: 'library', entry: { kind: 'library' }, part: 'rest' },
  { name: 'the Reptile House hall', space: SPACE_REPTILE_HOUSE, stem: 'reptileHouse', entry: { kind: 'reptileHouse' }, chipUp: true, part: 'rest' },
  // The arcade's room (#791), by its own link's way in (`/arcade`), just in from its door.
  { name: 'the arcade', space: SPACE_ARCADE, stem: 'arcade', entry: { kind: 'arcade' }, part: 'rest' },
  { name: 'the planetarium', space: SPACE_PLANETARIUM, stem: 'planetarium', entry: { kind: 'planetarium' }, part: 'rest' },
  // A tap on the castle itself, from its own roof, inside its door zone's
  // reach. Before #794's review the castle's door zone was still offered from
  // inside, so this took her out, walked her to the door and in again onto the
  // mall. Every case also taps across the whole of her own building first
  // (`refusedAcrossHerOwnBuilding`): this spot sits on the front wall, which
  // was the only part refused before #794's re-QA.
  {
    name: "the castle's roof, picking the castle itself",
    space: CASTLE_FLOORS[CASTLE_FLOORS.length - 1]!.space,
    stem: 'castle',
    entry: { kind: 'castle', deck: CASTLE_FLOORS[CASTLE_FLOORS.length - 1]!.index },
    pick: 'own-door',
    part: 'rest',
  },
  // An attraction, not open ground: the pick walks her to its stand spot and
  // uses it there (`attractionNear` → `Selection.commitZone`), out of a door.
  { name: 'the hotel lobby, picking the keyring rack', space: 'hotel.lobby', stem: 'hotel', entry: { kind: 'ride', stallId: 'hotelLobby' }, pick: 'keyring-rack', part: 'rest' },
  // Two picks, the second made from the park while the first's iris is still
  // opening: the second must win (the first's walk is held for the iris, and
  // used to arrive after the second and replace it).
  { name: 'the hotel lobby, picking the keyring rack, then the gate as the iris opens', space: 'hotel.lobby', stem: 'hotel', entry: { kind: 'ride', stallId: 'hotelLobby' }, pick: 'repick', part: 'rest' },
  // Last: its link leaves no durable mark (`makeSessionUnsavable`), and it is the same space as the reading room.
  { name: "the Library's secret den", space: SPACE_LIBRARY, stem: 'library', entry: { kind: 'ride', stallId: 'libraryDen' }, part: 'rest' },
];

/** How far into the castle, from its door zone's own point, the own-door case taps: inside that zone's reach, on the castle's front wall. */
const INTO_THE_CASTLE = 2.5;

const failures: string[] = [];
const notes: string[] = [];
const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};
const fail = (line: string): void => {
  failures.push(line);
  say(`  FAIL  ${line}`);
};

try {
  const answer = await fetch(BASE);
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
} catch (error) {
  console.error(
    `check:map-indoors — nothing is serving ${BASE} (${String(error)}). Run \`pnpm run check:served-map-indoors\`, ` +
      'which serves the game itself, or point CHECK_MAP_INDOORS_URL at your own dev server.',
  );
  process.exit(1);
}
mkdirSync(SHOT_DIR, { recursive: true });

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the page's `window.game` is untyped from here
type Any = any;

/** Runs `seconds` of world time and waits for the clock to stop there. */
async function runWorld(page: Page, seconds: number): Promise<void> {
  await page.evaluate((s) => (window as unknown as { __checkClock: Any }).__checkClock.extend(s), seconds);
  await page.waitForFunction(() => (window as unknown as { __checkClock: Any }).__checkClock.state().stopped, undefined, {
    timeout: SPACE_TIMEOUT_MS,
  });
}

/**
 * **Where the put-down rule sets her down at a door spot, asked in the page.**
 * The rule counts people (`world/dismount.ts`: people unless said), so a park
 * child standing at the door has her put down beside it, as it must (that
 * rule is `check:exits`'). While she is indoors the park's crowd is not
 * simulated: it stands exactly where it was when she went in, through the
 * pick and the iris (the clock is held until the pick, and the iris holds it
 * until she is out). So the answer asked here, just before the pick, is the
 * answer the game gets at the put-down.
 *
 * Found by #967: a long walk fast-forwards the park, the crowd had moved on by
 * the next case, and Bodhi, caught mid-run 1.1 m from the castle's door spot
 * as she went into the great hall, had her put down 0.25 m aside: right by
 * the rule, red by a check that took the door spot for the answer.
 *
 * `crowd` is the rule's answer as the game asks it (her own body left out);
 * `still` is the same question with people left out too: the door spot itself,
 * in the still world. Read through the dev server's own modules (`window.game`
 * is dev-only, so this check already is).
 */
async function putDownAtDoor(page: Page, spot: { readonly x: number; readonly y: number; readonly z: number; readonly facing: number }): Promise<{ crowd: { x: number; z: number; found: boolean }; still: { x: number; z: number; found: boolean } }> {
  return page.evaluate(async (at) => {
    const g = (window as unknown as { game: Any }).game;
    const dismountUrl = '/src/world/dismount.ts';
    const playerUrl = '/src/entities/Player.ts';
    const { putDown } = await import(dismountUrl);
    const { PLAYER_PUT_DOWN } = await import(playerUrl);
    const exclude = g.player.body.collider;
    const crowd = putDown(g.world.physics, at, PLAYER_PUT_DOWN, { exclude });
    const still = putDown(g.world.physics, at, PLAYER_PUT_DOWN, { exclude, people: false });
    return { crowd: { x: crowd.x, z: crowd.z, found: crowd.found }, still: { x: still.x, z: still.z, found: still.found } };
  }, spot);
}

/** Waits until no change of space is under way and she is in `space` (or anywhere but the garden, for `'indoors'`). */
async function settleIn(page: Page, space: string): Promise<void> {
  await page.waitForFunction(
    (want) => {
      const g = (window as unknown as { game: Any }).game;
      if (g.transitions.wiping) return false;
      const here = (window as unknown as Any).__here();
      return want === 'indoors' ? here !== 'garden' : here === want;
    },
    space,
    { timeout: SPACE_TIMEOUT_MS },
  );
}

const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true });
let covered = 0;
const pageErrors: string[] = [];
const seedsSeen: number[] = [];

interface Park {
  readonly page: Page;
  readonly gate: { readonly x: number; readonly z: number };
  /** Companions out beside her at boot: every one must come out of each door with her. */
  readonly pets: number;
  /** The castle's door zone and the keyring rack's, as the park offers them from outside. */
  readonly zones: Readonly<Record<'castleDoor' | 'keyringRack', ZoneSeen | null>>;
}

interface ZoneSeen {
  readonly x: number;
  readonly z: number;
  readonly pickRadius: number;
  readonly standX: number;
  readonly standZ: number;
}

/**
 * A fresh page on the park, her companions out, the world held — and, when
 * proving red, the deliberate break put in. Run once at the start and again
 * after any case that failed, so one broken case cannot hide the next one's
 * result behind the state it left.
 */
async function openPark(first: boolean): Promise<Park> {
  // `reducedMotion`: the map slides in and out over 0.3 s (`style.css`'s
  // `.parkmap`), and these cases open it and tap it inside one evaluate — on
  // the opening frame it is still off the screen's edge. With reduced motion
  // it is where it settles the moment it opens, which is the map this check is
  // about: where a tap on it sends her, not how it arrives.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    const said = /park seed (\d+)/.exec(message.text());
    if (said) seedsSeen.push(Number(said[1]));
    if (message.type() === 'error') pageErrors.push(`console.error: ${message.text().slice(0, 400)}`);
  });

  // In the park first, to know the park's own play bounds and the destination.
  await page.goto(`${BASE}/spawn?seed=${SEED}&pets=3&clock=0`);
  await page.waitForFunction(
    () => {
      const g = (window as unknown as { game: Any }).game;
      return g?.player && document.querySelector('.pill--map') && !g.transitions.wiping && !g.revealHold.holding;
    },
    undefined,
    { timeout: BOOT_TIMEOUT_MS },
  );
  // Nothing here looks at the park's drawing, only at the map's own canvas.
  await withoutInk(page);
  // `spaceAt` — the one owner of which space a point is in — from the module
  // the game itself runs (the dev server serves it at this path).
  await page.evaluate(async () => {
    const w = window as unknown as Any;
    w.__spaces = await import(/* @vite-ignore */ '/src/world/spaces.ts');
    w.__here = () => w.__spaces.spaceAt(w.game.player.position.x, w.game.player.position.z);
    // **The edge of the space she is in** — `playBoundsAt`, the one owner of
    // which edge a point is inside (purely positional: nothing swaps it on a
    // change of space, so nothing can be left holding the last room's).
    w.__bounds = await import(/* @vite-ignore */ '/src/world/spaceBounds.ts');
    w.__playBoundsHere = () => w.__bounds.playBoundsAt(w.game.player.position.x, w.game.player.position.z);
    // **Points across a building's ground, as the map draws it** — read here
    // from the owners the map itself draws from (`anchors.ts`'s footprint, at
    // the plot; the castle's at its facade centre, `building/layout.ts`, as
    // `parkMapContent.ts` places it), not from the game's own "is this the
    // building?" answer under test. The middle, depths along the door's axis
    // from just inside the front to near the back, the four corners and the
    // two sides — never just the wall line (#794 re-QA: only the wall line was
    // refused, and the one spot this check tapped sat on it).
    const anchors = await import(/* @vite-ignore */ '/src/world/anchors.ts');
    const castle = await import(/* @vite-ignore */ '/src/world/building/layout.ts');
    w.__footprintPoints = (id: string) => {
      const g = w.game;
      // The building behind an anchor, from its one owner (`World.leavableBuildings`).
      const building = g.world.leavableBuildings.find((each: Any) => each.anchor === id)?.building;
      if (!building) return [];
      const anchor = anchors.ANCHORS_BY_ID[id as 'building'];
      const out = building.wayOut();
      if (!anchor || !out) return [];
      const [cx, cz] = id === 'building' ? [castle.BUILDING_CENTRE_X, castle.BUILDING_CENTRE_Z] : anchor.position;
      const fp = anchor.footprint;
      // Along the door's axis (`u`, towards the way out) and across it (`v`).
      const toDoor = Math.hypot(out.x - cx, out.z - cz) || 1;
      const ux = (out.x - cx) / toDoor;
      const uz = (out.z - cz) / toDoor;
      const points: { name: string; x: number; z: number }[] = [];
      const at = (name: string, along: number, across: number) =>
        points.push({ name, x: cx + ux * along - uz * across, z: cz + uz * along + ux * across });
      if (fp.kind === 'circle') {
        const r = fp.radius;
        at('middle', 0, 0);
        at('just inside the front', 0.75 * r, 0);
        at('a third in', 0.35 * r, 0);
        at('two thirds in', -0.35 * r, 0);
        at('near the back', -0.75 * r, 0);
        for (const [name, a, b] of [['front-left', 1, 1], ['front-right', 1, -1], ['back-left', -1, 1], ['back-right', -1, -1]] as const) {
          at(`${name} corner`, (a * 0.7 * r) / Math.SQRT2, (b * 0.7 * r) / Math.SQRT2);
        }
        at('left side', 0, 0.75 * r);
        at('right side', 0, -0.75 * r);
        return points;
      }
      // A rect is drawn square to the map; its door faces one of its sides.
      const alongX = Math.abs(ux) > Math.abs(uz);
      const halfAlong = alongX ? fp.halfX : fp.halfZ;
      const halfAcross = alongX ? fp.halfZ : fp.halfX;
      const sx = alongX ? Math.sign(ux) : 0;
      const sz = alongX ? 0 : Math.sign(uz);
      const rect = (name: string, along: number, across: number) =>
        points.push({ name, x: cx + sx * along - sz * across, z: cz + sz * along + sx * across });
      rect('middle', 0, 0);
      rect('just inside the front', 0.8 * halfAlong, 0);
      rect('a third in', 0.4 * halfAlong, 0);
      rect('two thirds in', -0.4 * halfAlong, 0);
      rect('near the back', -0.8 * halfAlong, 0);
      for (const [name, a, b] of [['front-left', 1, 1], ['front-right', 1, -1], ['back-left', -1, 1], ['back-right', -1, -1]] as const) {
        rect(`${name} corner`, a * 0.85 * halfAlong, b * 0.85 * halfAcross);
      }
      rect('left side', 0, 0.8 * halfAcross);
      rect('right side', 0, -0.8 * halfAcross);
      return points;
    };
    // **A tap on the map at a park point**, through the canvas's own pointer
    // handlers — the ones a finger drives — down and up in one task. A
    // Playwright click is two input events with a frame between them, and a
    // frame of a heavy room under load ran past `TAP_MAX_MILLISECONDS`
    // (600 ms), so the "tap" was a considered press and nothing happened:
    // hotel rooms and the Reptile House hall, a few taps a run. The finger's
    // one other question — what is under it — is asked too: it must be the
    // map. Answers the refusal it raised, read in the same task, so a chip
    // timed out in between cannot hide one.
    w.__tapAt = (clientX: number, clientY: number) => {
      const canvas: HTMLCanvasElement = w.game.parkMap.canvas;
      const under = document.elementFromPoint(clientX, clientY);
      if (under !== canvas) {
        return { taken: false, problem: `under the finger is ${under ? `${under.tagName.toLowerCase()}.${under.className}` : 'nothing'}, not the map`, refusal: null };
      }
      const before = document.querySelectorAll('.parkmap-refuse').length;
      const init = { pointerId: 81, pointerType: 'mouse', isPrimary: true, clientX, clientY, bubbles: true };
      canvas.dispatchEvent(new PointerEvent('pointerdown', init));
      canvas.dispatchEvent(new PointerEvent('pointerup', init));
      const chips = document.querySelectorAll('.parkmap-refuse');
      return { taken: true, problem: null, refusal: chips.length > before ? (chips[chips.length - 1]!.textContent ?? '') : null };
    };
    w.__tapMap = (x: number, z: number) => {
      const at = w.game.parkMap.clientPointOf(x, z);
      if (!at) return { taken: false, problem: 'the map draws no point there — is it open?', refusal: null };
      return w.__tapAt(at.x, at.y);
    };
    // A point to tap: on the park (`x`, `z`), or — `cx`, `cy` — a point on the
    // screen, with the park point under it for the messages.
    w.__tapPoint = (p: { x: number; z: number; cx?: number; cy?: number }) =>
      p.cx !== undefined && p.cy !== undefined ? w.__tapAt(p.cx, p.cy) : w.__tapMap(p.x, p.z);
    // **Points on a building's picture, read off its own pixels** (#794's
    // third QA round: taps on the castle's tower roofs and the hotel's canopy
    // and flag walked her round behind the building — a hit box kept by hand
    // beside the drawing left them out). The picture is painted alone, by the
    // map's own painter (`ParkMap.paintFeature`: the picture made from the
    // building's real model) at the map's own place and size, into a canvas
    // the size of the map's; every other picture into a second one. A point is
    // the building's where its picture's paint is solid under the finger, no
    // other picture (or shadow) touches, and the map on screen shows exactly
    // the picture's colour — nothing, name or marker, drawn over it. From
    // those: the top and bottom of eight strips across it (the roof
    // tips, the flag), the left and right of six bands down it, and its
    // middle. Screen points, at whole pixels, as a finger gives them. Asked of
    // the map as it is open now.
    w.__picturePoints = (id: string) => {
      const m = w.game.parkMap;
      const canvas: HTMLCanvasElement = m.canvas;
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / rect.width;
      const W = canvas.width;
      const H = canvas.height;
      const features: Any[] = m.features();
      const feature = features.find((each) => each.id === id);
      if (!feature || W === 0 || H === 0) return [];
      const paint = (draw: (ctx: CanvasRenderingContext2D) => void) => {
        const layer = document.createElement('canvas');
        layer.width = W;
        layer.height = H;
        const ctx = layer.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw(ctx);
        return ctx.getImageData(0, 0, W, H).data;
      };
      const mine = paint((ctx) => m.paintFeature(ctx, feature, false));
      const others = paint((ctx) => {
        for (const each of features) if (each !== feature) m.paintFeature(ctx, each, true);
      });
      const onScreen = (canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, W, H).data;
      // The picture's extent, from its paint.
      let top = H, bottom = -1, left = W, right = -1;
      for (let iy = 0; iy < H; iy += 1) {
        for (let ix = 0; ix < W; ix += 1) {
          if (mine[(iy * W + ix) * 4 + 3] === 0) continue;
          if (iy < top) top = iy;
          if (iy > bottom) bottom = iy;
          if (ix < left) left = ix;
          if (ix > right) right = ix;
        }
      }
      if (bottom < 0) return [];
      // A finger lands on a whole screen pixel's corner, so a point is the
      // picture's where every canvas pixel touching that corner is wholly
      // painted by it — the corner is then inside the shape, not on its
      // anti-aliased edge — no other picture's paint touches them, and the
      // map on screen shows those pixels in the picture's own colour.
      const reach = Math.max(1, Math.round(dpr));
      const solidAndAlone = (cx: number, cy: number) => {
        const ix = Math.round((cx - rect.left) * dpr);
        const iy = Math.round((cy - rect.top) * dpr);
        for (let y = iy - reach; y < iy + reach; y += 1) {
          for (let x = ix - reach; x < ix + reach; x += 1) {
            if (x < 0 || y < 0 || x >= W || y >= H) return false;
            const i = (y * W + x) * 4;
            if (mine[i + 3] !== 255 || others[i + 3] !== 0 || onScreen[i + 3] !== 255) return false;
            if (![0, 1, 2].every((c) => Math.abs(onScreen[i + c]! - mine[i + c]!) <= 2)) return false;
          }
        }
        return true;
      };
      const found: { cx: number; cy: number }[] = [];
      for (let cy = Math.floor(rect.top + top / dpr); cy <= Math.ceil(rect.top + (bottom + 1) / dpr); cy += 1) {
        for (let cx = Math.floor(rect.left + left / dpr); cx <= Math.ceil(rect.left + (right + 1) / dpr); cx += 1) {
          if (solidAndAlone(cx, cy)) found.push({ cx, cy });
        }
      }
      if (found.length === 0) return [];
      const x0 = Math.min(...found.map((p) => p.cx));
      const x1 = Math.max(...found.map((p) => p.cx));
      const y0 = Math.min(...found.map((p) => p.cy));
      const y1 = Math.max(...found.map((p) => p.cy));
      const chosen: { name: string; x: number; z: number; cx: number; cy: number }[] = [];
      const take = (name: string, p: { cx: number; cy: number } | undefined) => {
        if (!p || chosen.some((q) => Math.hypot(q.cx - p.cx, q.cy - p.cy) < 3)) return;
        const [x, z] = m.canvasToPlane(p.cx - rect.left, p.cy - rect.top);
        chosen.push({ name: `picture's ${name}`, x, z, cx: p.cx, cy: p.cy });
      };
      const extreme = (list: { cx: number; cy: number }[], by: (p: { cx: number; cy: number }) => number) =>
        list.reduce<{ cx: number; cy: number } | undefined>((best, p) => (best === undefined || by(p) < by(best) ? p : best), undefined);
      const STRIPS = 8;
      for (let s = 0; s < STRIPS; s += 1) {
        const strip = found.filter((p) => Math.min(STRIPS - 1, Math.floor(((p.cx - x0) / (x1 - x0 + 1)) * STRIPS)) === s);
        take(`top, ${s + 1}/${STRIPS} across`, extreme(strip, (p) => p.cy));
        take(`bottom, ${s + 1}/${STRIPS} across`, extreme(strip, (p) => -p.cy));
      }
      const BANDS = 6;
      for (let b = 0; b < BANDS; b += 1) {
        const band = found.filter((p) => Math.min(BANDS - 1, Math.floor(((p.cy - y0) / (y1 - y0 + 1)) * BANDS)) === b);
        take(`left edge, ${b + 1}/${BANDS} down`, extreme(band, (p) => p.cx));
        take(`right edge, ${b + 1}/${BANDS} down`, extreme(band, (p) => -p.cx));
      }
      const mx = found.reduce((sum, p) => sum + p.cx, 0) / found.length;
      const my = found.reduce((sum, p) => sum + p.cy, 0) / found.length;
      take('middle', extreme(found, (p) => Math.hypot(p.cx - mx, p.cy - my)));
      return chosen;
    };
  });
  // A few seconds of play first: her companions hop out and fall in behind her.
  await runWorld(page, 3);
  const boot = await page.evaluate(() => {
    const w = window as unknown as { game: Any; __parkBounds: unknown; __playBoundsHere(): unknown };
    const g = w.game;
    w.__parkBounds = w.__playBoundsHere();
    const gate = g.world.openAreaAt(0, 0)[0];
    const seen = (id: string) => {
      const zone = g.currentZones().find((each: Any) => each.id === id);
      return zone ? { x: zone.x, z: zone.z, pickRadius: zone.pickRadius, standX: zone.standX, standZ: zone.standZ } : null;
    };
    return {
      zones: { castleDoor: seen('frontDoor'), keyringRack: seen('stall:keychain') },
      space: (window as unknown as Any).__here(),
      gate: { x: gate.x, z: gate.z },
      pets: g.parade.members.filter((member: Any) => member.root.visible).length,
      programs: Array.isArray(g.engine.renderer.info.programs) ? g.engine.renderer.info.programs.length : -1,
    };
  });
  if (first) {
    say(`check:map-indoors — park seed ${SEED}; destination the gate's arrival (${boot.gate.x.toFixed(1)}, ${boot.gate.z.toFixed(1)}); ${boot.pets} companion(s) out`);
    if (PART) say(`  part ${PART}: ${inThisRun.length} of ${CASES.length} cases${PART === 'rest' ? ', and the taps from the park' : ''}`);
    if (PROVE) say(`  PROVING RED: ${PROVE}`);
  } else {
    say('  (a fresh page for the next case)');
  }
  if (boot.space !== 'garden') fail(`the park boot left her in ${boot.space}, not the garden`);
  if (boot.pets < 1) fail('no companion is out, so "her pets come with her" asserts nothing');
  if (!boot.zones.castleDoor) fail("the park offers no castle door zone ('frontDoor') from outside, so the own-door case asserts nothing");
  if (!boot.zones.keyringRack) fail("the park offers no keyring rack ('stall:keychain'), so the attraction case asserts nothing");
  // A count that cannot move asserts nothing: the park on screen has made programs.
  if (boot.programs <= 0) fail(`the renderer reports ${boot.programs} shader programs on a drawn park, so "none made mid-walk" asserts nothing`);

  if (PROVE) {
    await page.evaluate((prove) => {
      const g = (window as unknown as { game: Any }).game;
      if (prove === 'no-space-switch') {
        // The map's way out with the building's own change of space taken out:
        // straight to the door, the walk started, nothing else.
        g.leaveBuilding = (then: () => void) => {
          const out = g.world.buildingOf((window as unknown as Any).__here())?.wayOut();
          if (!out) return false;
          g.player.teleportTo(out.x, out.y, out.z, out.facing);
          then();
          return true;
        };
      }
      if (prove === 'no-building-ground') {
        g.parkMap.buildingTapped = () => null;
        g.parkMap.onBuildingGround = () => null;
      }
      if (prove === 'chip-over-iris') {
        const style = document.createElement('style');
        style.textContent = '.action-chips { visibility: visible !important; }';
        document.head.append(style);
      }
      if (prove === 'walk-behind-iris') {
        const transitions = g.transitions;
        const real = transitions.irisWipe.bind(transitions);
        transitions.irisWipe = (midpoint: () => void, opened?: () => void, ready?: unknown) =>
          real(() => {
            midpoint();
            opened?.();
          }, undefined, ready);
      }
      if (prove === 'attraction-walk-only') {
        g.selection.commitZone = (zone: Any) => g.tapNavigator.navigateTo(zone.standX, zone.y, zone.standZ);
      }
      if (prove === 'wrong-door' || prove === 'no-walk') {
        const real = g.leaveBuilding.bind(g);
        g.leaveBuilding = (then: () => void) =>
          real(() => {
            if (prove === 'wrong-door') g.player.teleportTo(g.player.position.x + 3, g.player.position.y, g.player.position.z, g.player.facing);
            else return;
            then();
          });
      }
    }, PROVE);
  }
  return { page, gate: boot.gate, pets: boot.pets, zones: boot.zones };
}

/** The cases this run measures: its part's, or all of them. */
const inThisRun = CASES.filter((each) => runsPart(each.part));

const ANCHOR_OF_STEM: Readonly<Record<string, string>> = { castle: 'building', hotel: 'hotel', library: 'library', reptileHouse: 'reptileHouse', arcade: 'arcade', planetarium: 'planetarium' };
let ownTapsRefused = 0;
let ownPictureTapsRefused = 0;

/**
 * **From inside, a tap anywhere on the building she is in is refused** — the
 * middle, depths, corners and sides of its footprint as the map draws it.
 * Nothing may move her: a refusal shown, the map still open, no iris, still in
 * the same space. False (with a failure) the moment one is taken: she is then
 * on her way out, and the case cannot go on.
 */
async function refusedAcrossHerOwnBuilding(page: Page, visit: Case): Promise<boolean> {
  const id = ANCHOR_OF_STEM[visit.stem];
  const { ground, picture } = await page.evaluate((anchor) => {
    const w = window as unknown as Any;
    return { ground: w.__footprintPoints(anchor), picture: w.__picturePoints(anchor) };
  }, id);
  if (ground.length === 0) {
    fail(`${visit.name}: no footprint points for ${id}, so "a tap on her own building is refused" asserts nothing`);
    return true;
  }
  if (picture.length === 0) {
    fail(`${visit.name}: no point of ${id}'s picture is on show on the map, so "a tap on its picture is refused" asserts nothing`);
    return true;
  }
  const points = [...ground, ...picture];
  // **Every tap in one page task**, stopping at the first one taken: a round
  // trip to the page waits for a frame, and under CI's software renderer a
  // frame of a room is a second or more — thirteen taps a tap at a time put
  // shard 12 past its watchdog (run 46929595539). A refused tap changes
  // nothing, so the next is asked of the same state either way.
  const results = await page.evaluate((all) => {
    const w = window as unknown as Any;
    const g = w.game;
    const out: Any[] = [];
    for (const p of all) {
      const tap = w.__tapPoint(p);
      const after = { ...tap, map: g.parkMap.isOpen, wiping: g.transitions.wiping, space: w.__here() };
      out.push(after);
      if (!after.taken || !after.refusal || !after.map || after.wiping) break;
    }
    return out;
  }, points);
  for (const [i, after] of results.entries()) {
    const point = (points as TapPoint[])[i]!;
    const where = describeTap(point);
    if (!after.taken) {
      fail(`${visit.name}: could not tap ${where}: ${after.problem}`);
      return false;
    }
    if (!after.refusal || !after.map || after.wiping || after.space !== visit.space) {
      fail(`${visit.name}: a tap on ${where}, her own building, was taken (refusal ${after.refusal === null ? 'none' : `"${after.refusal}"`}, map open ${after.map}, iris ${after.wiping})`);
      return false;
    }
    ownTapsRefused += 1;
    if (point.cx !== undefined) ownPictureTapsRefused += 1;
  }
  return true;
}

/** A tap the check makes: a park point, or a screen point on a picture with the park point under it. */
interface TapPoint {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly cx?: number;
  readonly cy?: number;
}

function describeTap(point: TapPoint): string {
  const park = `(${point.x.toFixed(1)}, ${point.z.toFixed(1)})`;
  return point.cx === undefined
    ? `${point.name} of the building ${park}`
    : `the ${point.name} on the map (${point.cx}, ${point.cy}), over ${park}`;
}

let parkTapsToADoor = 0;
let parkTapsOnAnAttraction = 0;
let parkPictureTaps = 0;
let chipCasesArmed = 0;

/**
 * How far from a building's doormat (`wayOut`) its own entrance zone may stand
 * her: a tap the entrance picks walks her to the entrance's stand spot and in.
 * Measured on seed 5: the castle's front door 3.1 m, the hotel's 4.0, the
 * Reptile House's 4.4 (its tail 3.3), the Library's 6.5 (up its steps). The
 * building's middle is 9 m or more from it (the castle's 11.5), so a tap
 * walked to the point tapped cannot pass for one walked to the door.
 */
const ENTRANCE_STAND_REACH = 7;

/** How long, in world seconds, a case with `chipUp` waits for the room's chip to be drawn. */
const CHIP_WAIT_SECONDS = 8;

/**
 * **From the park, a tap anywhere on a building walks her to its door** — its
 * `wayOut()`, the doormat — never to the tapped point inside its shell, which
 * the router could only get her "close to", round the back (#810). Every
 * building, the same points as above; a point that is an attraction's own
 * (the castle's front door, its trampoline) is the attraction's, and counted
 * apart. Asked of the navigator's destination at the moment of the tap; then
 * one walk all the way, the castle's middle, which is where #810 was seen.
 */
async function eachBuildingTappedFromThePark(page: Page): Promise<void> {
  say('- from the park, a tap on each building');
  const here = await page.evaluate(() => (window as unknown as Any).__here());
  if (here !== 'garden') {
    fail(`from the park: she is in ${here}, not the park`);
    return;
  }
  for (const id of Object.values(ANCHOR_OF_STEM)) {
    const sweep = await page.evaluate((anchor) => {
      const w = window as unknown as Any;
      const g = w.game;
      const building = g.world.leavableBuildings.find((each: Any) => each.anchor === anchor)?.building;
      g.parkMap.openMap();
      const picture = g.parkMap.isOpen ? w.__picturePoints(anchor) : [];
      g.parkMap.close();
      return { ground: w.__footprintPoints(anchor), picture, out: building?.wayOut() ?? null };
    }, id);
    if (!sweep.out || sweep.ground.length === 0 || sweep.picture.length === 0) {
      fail(`from the park: no way out, no footprint or no picture on show for ${id} (${sweep.ground.length} ground and ${sweep.picture.length} picture points), so this asserts nothing`);
      continue;
    }
    const points: TapPoint[] = [...sweep.ground, ...sweep.picture];
    // All of a building's taps in one page task, for the reason given in
    // `refusedAcrossHerOwnBuilding`. The map is opened for each by its own
    // `openMap` (the M key opens it the same way, and every case presses
    // that), the navigator's destination read at the moment of the tap, and
    // the walk then dropped so the next tap starts from the same spot.
    const results = await page.evaluate((all) => {
      const w = window as unknown as Any;
      const g = w.game;
      const out: Any[] = [];
      for (const p of all) {
        // Whether an attraction — the building's own entrance, mostly — owns
        // this point: then she may be walked to its stand spot, by the door.
        // Either way she ends at the building's door; an attraction anywhere
        // else (behind the building, under the tip of its picture) is not it.
        // The ground there as the MAP reads it (`ParkMap.floorAt`, the one owner: the physics world's floor under the tap from a
        // step over the terrain): this ran `groundNear` — a node-side import — inside `page.evaluate`, a ReferenceError in the browser
        // that failed every park tap, and then her own `groundSampler`, which is the terrain's height, not the map's: it asked the hotel's
        // whole-tower entrance at the wrong height on 3 of 8 taps along its picture's top and called them 'not an attraction' (9 Dec 2026, seed 5).
        const attraction = g.attractionNear(p.x, g.parkMap.floorAt(p.x, p.z, g.player.position.y), p.z) !== null;
        g.parkMap.openMap();
        const tap = w.__tapPoint(p);
        const target = g.tapNavigator.target;
        out.push({ ...tap, attraction, map: g.parkMap.isOpen, navigating: g.tapNavigator.isNavigating, tx: target.x, tz: target.z });
        g.tapNavigator.cancel();
        if (g.parkMap.isOpen) g.parkMap.close();
      }
      return out;
    }, points);
    for (const [i, after] of results.entries()) {
      const point = points[i]!;
      const attraction = after.attraction as boolean;
      const where = `${id}: ${describeTap(point)}`;
      if (!after.taken) {
        fail(`from the park: could not tap ${where}: ${after.problem}`);
        continue;
      }
      // A refusal is its chip. The map stays open after a pick as well now
      // (Jim, 16 Dec 2026: "clicking on the map shouldn't close it any more"),
      // so whether it shut says nothing about whether the tap was taken.
      if (after.refusal !== null) {
        fail(`from the park: a tap on ${where} was refused ("${after.refusal}") — it should walk her to the door`);
        continue;
      }
      if (!after.map) {
        fail(`from the park: a tap on ${where} shut the map — a pick leaves it open`);
        continue;
      }
      const off = Math.hypot(after.tx - sweep.out.x, after.tz - sweep.out.z);
      const reach = attraction ? ENTRANCE_STAND_REACH : ON_THE_DOOR;
      if (!after.navigating || off > reach) {
        fail(
          `from the park: a tap on ${where}${attraction ? ', an attraction there,' : ''} sends her to ` +
            `(${after.tx.toFixed(1)}, ${after.tz.toFixed(1)}), ${off.toFixed(1)} m from its door (${sweep.out.x.toFixed(1)}, ${sweep.out.z.toFixed(1)}) — more than ${reach} m`,
        );
        continue;
      }
      if (off <= ON_THE_DOOR) parkTapsToADoor += 1;
      else parkTapsOnAnAttraction += 1;
      if (point.cx !== undefined) parkPictureTaps += 1;
    }
  }

  // One walked all the way: the castle's middle.
  const castle = await page.evaluate(() => {
    const w = window as unknown as Any;
    return { middle: w.__footprintPoints('building')[0], out: w.game.world.building.wayOut() };
  });
  await page.keyboard.press('KeyM');
  await page.waitForFunction(() => (window as unknown as { game: Any }).game.parkMap.isOpen, undefined, { timeout: 10_000 });
  const tapped = await page.evaluate((p) => (window as unknown as Any).__tapMap(p.x, p.z), castle.middle);
  if (!tapped.taken) {
    fail(`from the park: could not tap the castle's middle: ${tapped.problem}`);
    return;
  }
  let walked = 0;
  while (walked < WALK_WORLD_SECONDS) {
    await runWorld(page, WALK_SAMPLE_SECONDS);
    walked += WALK_SAMPLE_SECONDS;
    if (!(await page.evaluate(() => (window as unknown as { game: Any }).game.tapNavigator.isNavigating))) break;
  }
  const end = await page.evaluate(() => {
    const w = window as unknown as Any;
    return { x: w.game.player.position.x, z: w.game.player.position.z, space: w.__here() };
  });
  const short = Math.hypot(end.x - castle.out.x, end.z - castle.out.z);
  await page.screenshot({ path: `${SHOT_DIR}/from-the-park-the-castle-tapped-in-its-middle.png` });
  if (short > ARRIVED_WITHIN || end.space !== 'garden') {
    fail(`from the park: a tap on the castle's middle ended her ${short.toFixed(1)} m from its door, in ${end.space}`);
  }
  say(
    `    ${parkTapsToADoor} tap(s) across the ${Object.keys(ANCHOR_OF_STEM).length} buildings each sent her to that building's doormat; ` +
      `${parkTapsOnAnAttraction} landed on its entrance and sent her to its stand spot, within ${ENTRANCE_STAND_REACH} m of the doormat ` +
      `(${parkPictureTaps} of all those on its picture, read off its pixels); ` +
      `the castle's middle walked: ended ${short.toFixed(2)} m from its door, in ${end.space}`,
  );
}

/** One building space: in by the game's own way in, the map, a far pick, out of the door, the walk. */
async function visitCase(park: Park, visit: Case): Promise<void> {
  const { page } = park;
  let pick: Pick = visit.pick ?? 'gate';
  if (visit.entry.kind === 'adopt') {
    // The hotel's interior is a lazy part, and a save restored into one of its
    // rooms has it preloaded (`interiorsToPreload`). On a page that has not
    // been in the hotel yet, the lobby's own link loads it first. Asked of the
    // hotel itself: until the interior exists, `World.openAreaAt` has no open
    // area in a room to give (an answer it no longer keeps, since #794's review).
    const built = await page.evaluate(() => (window as unknown as { game: Any }).game.world.hotel.interior !== null);
    if (!built) {
      await page.evaluate(() => (window as unknown as { game: Any }).game.miniGames.boardRide('hotelLobby'));
      await settleIn(page, 'hotel.lobby');
    }
  }
  const entered = await page.evaluate((entry) => {
    const g = (window as unknown as { game: Any }).game;
    if (entry.kind === 'castle') return g.enterCastleSpawn(entry.deck);
    if (entry.kind === 'ride') return g.miniGames.boardRide(entry.stallId);
    if (entry.kind === 'library') return g.enterLibrarySpawn();
    if (entry.kind === 'reptileHouse') return g.enterReptileSpawn();
    if (entry.kind === 'arcade') return g.enterArcadeSpawn();
    if (entry.kind === 'planetarium') return g.enterPlanetariumSpawn();
    // The hotel's restore-a-save adoption, in `Game`'s own order — the one
    // way into a room with no door from the park and no link.
    const door = g.world.openAreaAt(entry.originX, entry.originZ)[0];
    g.player.position.set(door.x, 0, door.z);
    g.player.previousPosition.copy(g.player.position);
    g.world.hotel.adoptRestoredPlayer();
    g.player.teleportTo(door.x, 0, door.z, Math.PI / 2);
    g.camera.snapTo(g.player.position);
    return true;
  }, visit.entry);
  if (!entered) {
    fail(`${visit.name}: the game's own way in refused`);
    return;
  }
  await settleIn(page, visit.space);
  // A drawn frame, so `World.update` has said which spaces are drawn.
  await runWorld(page, 0);
  const inside = await page.evaluate((stem) => {
    const g = (window as unknown as { game: Any }).game;
    const building = g.world.buildingOf((window as unknown as Any).__here());
    const out = building?.wayOut() ?? null;
    const rows = g.world.drawnSpaces.census();
    return {
      space: (window as unknown as Any).__here(),
      out,
      drawn: rows.some((row: Any) => row.space === stem && row.attached),
      riding: g.player.riding,
    };
  }, visit.stem);
  if (inside.space !== visit.space) fail(`${visit.name}: she is in ${inside.space}, not ${visit.space}`);
  if (!inside.drawn) fail(`${visit.name}: she is in but no ${visit.stem} root is drawn — not really inside`);
  if (inside.riding) fail(`${visit.name}: she is riding something, so the map would be refused`);
  if (!inside.out) {
    fail(`${visit.name}: the building she is in has no way out into the park (World.buildingOf / wayOut)`);
    return;
  }
  const out = inside.out as { x: number; y: number; z: number; facing: number };
  // **A building beside the gate picks the keyring rack instead**: on park 5
  // since 25 Dec 2026 the Library's door is 13.8 m from the gate's arrival, no
  // walk across the park. Said, and held to the same distance below.
  if (visit.pick === undefined && Math.hypot(out.x - park.gate.x, out.z - park.gate.z) < FAR_METRES) {
    pick = 'keyring-rack';
    say(`    its door is only ${Math.hypot(out.x - park.gate.x, out.z - park.gate.z).toFixed(1)} m from the gate, so she picks the keyring rack`);
  }

  // Where the finger goes, and where her walk must end.
  let tap: { x: number; z: number };
  let destination: { x: number; z: number };
  if (pick === 'own-door') {
    const door = park.zones.castleDoor;
    if (!door) return;
    // From the door's spot outside in through its zone's own point, on into the castle.
    const inX = door.x - out.x;
    const inZ = door.z - out.z;
    const inLength = Math.hypot(inX, inZ);
    tap = { x: door.x + (inX / inLength) * INTO_THE_CASTLE, z: door.z + (inZ / inLength) * INTO_THE_CASTLE };
    destination = tap;
    // The control: from outside, this tap is the castle's door zone's.
    const reach = Math.hypot(tap.x - door.x, tap.z - door.z);
    if (reach >= door.pickRadius) fail(`${visit.name}: the tap is ${reach.toFixed(2)} m from the door zone — outside its ${door.pickRadius} m reach, so this asserts nothing`);
  } else if (pick === 'keyring-rack') {
    const rack = park.zones.keyringRack;
    if (!rack) return;
    tap = { x: rack.x, z: rack.z };
    destination = { x: rack.standX, z: rack.standZ };
  } else if (pick === 'repick') {
    const rack = park.zones.keyringRack;
    if (!rack) return;
    tap = { x: rack.x, z: rack.z };
    destination = park.gate;
  } else {
    tap = park.gate;
    destination = park.gate;
  }
  const far = Math.hypot(out.x - destination.x, out.z - destination.z);
  if (pick !== 'own-door' && far < FAR_METRES) fail(`${visit.name}: the door is only ${far.toFixed(1)} m from the destination — not a far pick`);

  if (visit.chipUp) {
    const zone = await page.evaluate(() => {
      const w = window as unknown as Any;
      const g = w.game;
      const p = g.player.position;
      const here = w.__here();
      let best: Any = null;
      let bestDistance = Infinity;
      for (const each of g.currentZones()) {
        if ((each.actions?.() ?? []).length === 0) continue;
        if (w.__spaces.spaceAt(each.standX, each.standZ) !== here) continue;
        const distance = Math.hypot(each.standX - p.x, each.standZ - p.z);
        if (distance < bestDistance) {
          best = each;
          bestDistance = distance;
        }
      }
      if (!best) return null;
      g.player.teleportTo(best.standX, best.y, best.standZ, g.player.facing);
      return best.id as string;
    });
    // Up to a few seconds: a greeting can hold the label space first (the
    // hotel's receptionist says good morning, and the chip waits its turn).
    let chip: string | null = null;
    for (let waited = 0; zone && chip === null && waited < CHIP_WAIT_SECONDS; waited += 0.5) {
      await runWorld(page, 0.5);
      chip = await page.evaluate(() => {
        const chips = document.querySelector<HTMLElement>('.action-chips');
        return chips?.dataset.show === 'true' ? (chips.textContent ?? '') : null;
      });
    }
    if (!zone || !chip) fail(`${visit.name}: no action chip could be put up in the room (zone ${zone ?? 'none'}), so "hidden behind the iris" asserts nothing here`);
    else say(`    stood at ${zone}: its chip "${chip}" is up`);
    await page.screenshot({ path: `${SHOT_DIR}/${visit.name.replace(/[^a-z0-9]+/gi, '-')}-chip-up.png` });
  }

  // The map, opened as she would: the M key.
  await page.keyboard.press('KeyM');
  await page.waitForFunction(() => (window as unknown as { game: Any }).game.parkMap.isOpen, undefined, { timeout: 10_000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOT_DIR}/${visit.name.replace(/[^a-z0-9]+/gi, '-')}-map.png` });
  if (!(await refusedAcrossHerOwnBuilding(page, visit))) return;
  // The first frame she is seen on: when the iris starts to open onto the park.
  await page.evaluate((repick) => {
    const w = window as unknown as Any;
    const g = w.game;
    w.__atReveal = null;
    w.__secondPick = null;
    const iris: HTMLElement = g.transitions.iris;
    // **The room's action chip, while the iris is shut** (#794 re-QA: "Check
    // in here!" and "Hop on!" showed over the closing iris for about 0.3 s).
    // Sampled on every change to the iris or the chips while it is shut: a
    // chip the game still wants (`data-show`) is `armed`, and one that is
    // also not hidden is `seen` — what a child would see over the iris.
    const chips = document.querySelector<HTMLElement>('.action-chips');
    w.__chipsShut = { armed: 0, seen: 0, label: '' };
    const sampleChips = (): void => {
      if (!chips || iris.dataset.closed !== 'true') return;
      if (chips.dataset.show !== 'true') return;
      w.__chipsShut.armed += 1;
      const style = getComputedStyle(chips);
      if (style.visibility !== 'hidden' && style.display !== 'none') {
        w.__chipsShut.seen += 1;
        w.__chipsShut.label = chips.textContent ?? '';
      }
    };
    const chipWatch = new MutationObserver(sampleChips);
    chipWatch.observe(iris, { attributes: true, attributeFilter: ['data-closed'] });
    if (chips) chipWatch.observe(chips, { attributes: true, attributeFilter: ['data-show'] });
    w.__chipWatch = chipWatch;
    const observer = new MutationObserver(() => {
      if (iris.dataset.closed !== 'false' || w.__atReveal || w.__here() !== 'garden') return;
      w.__atReveal = { navigating: g.tapNavigator.isNavigating, x: g.player.position.x, z: g.player.position.z };
      observer.disconnect();
      // The second pick, made **here**, in the same task that began to open
      // the iris — so it lands before the first pick's walk is let go however
      // slow the machine is. A Playwright click made after this callback
      // raced the iris's 0.42 s, and under CI's software renderer it lost
      // (run 46913238025). Through the canvas's own pointer handlers, the
      // ones a finger drives, at the pixel the map draws the gate at.
      if (repick) {
        g.parkMap.openMap();
        const gate = repick;
        const at = g.parkMap.clientPointOf(gate.x, gate.z);
        const canvas: HTMLCanvasElement = g.parkMap.canvas;
        const init = { pointerId: 79, pointerType: 'mouse', isPrimary: true, clientX: at.x, clientY: at.y, bubbles: true };
        canvas.dispatchEvent(new PointerEvent('pointerdown', init));
        canvas.dispatchEvent(new PointerEvent('pointerup', init));
        w.__secondPick = { wiping: g.transitions.wiping, navigating: g.tapNavigator.isNavigating, map: g.parkMap.isOpen };
      }
    });
    observer.observe(iris, { attributes: true, attributeFilter: ['data-closed'] });
    w.__revealObserver = observer;
  }, pick === 'repick' ? park.gate : null);
  // Where the put-down rule will set her down at the door spot, asked now: nothing moves between here and the put-down (see `putDownAtDoor`).
  const atDoor = await putDownAtDoor(page, out);
  const stillOff = Math.hypot(atDoor.still.x - out.x, atDoor.still.z - out.z);
  if (!atDoor.still.found || stillOff > ON_THE_DOOR) {
    fail(`${visit.name}: with nobody about, the put-down rule sets her ${stillOff.toFixed(3)} m from the door spot (found ${atDoor.still.found}): the door spot is not somewhere she can stand`);
  }
  const putAt = { x: atDoor.crowd.x, z: atDoor.crowd.z };
  const crowdOff = Math.hypot(putAt.x - out.x, putAt.z - out.z);
  if (crowdOff > ON_THE_DOOR) {
    process.stderr.write(
      `check:map-indoors: ${visit.name}: a park child at the door spot has the put-down rule set her ${crowdOff.toFixed(3)} m aside, at (${putAt.x.toFixed(2)}, ${putAt.z.toFixed(2)}); she is held to that spot, and the door spot itself to the rule with nobody about\n`,
    );
  }
  const tapped = await page.evaluate((p) => (window as unknown as Any).__tapMap(p.x, p.z), tap);
  if (!tapped.taken) {
    fail(`${visit.name}: could not tap the destination: ${tapped.problem}`);
    await page.evaluate(() => {
      const w = window as unknown as Any;
      w.__revealObserver.disconnect();
      w.__chipWatch.disconnect();
    });
    return;
  }
  if (pick === 'own-door') {
    // Refused, there and then, and nothing moves her: no iris, the map stays
    // open, and a second of world time later she is still on the roof.
    const refused = await page.evaluate(() => {
      const g = (window as unknown as { game: Any }).game;
      return { wiping: g.transitions.wiping, changing: g.world.building.spaces?.isChanging ?? false };
    });
    await runWorld(page, 1);
    const after = await page.evaluate(() => ({ space: (window as unknown as Any).__here(), map: (window as unknown as { game: Any }).game.parkMap.isOpen }));
    if (!tapped.refusal) fail(`${visit.name}: no refusal was shown for a tap on the castle she is in`);
    if (refused.wiping || refused.changing) fail(`${visit.name}: the tap on her own castle started a change of space`);
    if (after.space !== visit.space) fail(`${visit.name}: the tap on her own castle moved her to ${after.space}`);
    if (!after.map) fail(`${visit.name}: the map closed on a refused tap`);
    if (after.map) {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !(window as unknown as { game: Any }).game.parkMap.isOpen, undefined, { timeout: 10_000 });
    }
    await page.evaluate(() => {
      const w = window as unknown as Any;
      w.__revealObserver.disconnect();
      w.__chipWatch.disconnect();
    });
    say(`    tapped (${tap.x.toFixed(1)}, ${tap.z.toFixed(1)}), in the castle door zone's reach: refused ("${tapped.refusal ?? ''}"), still in ${after.space}`);
    // Out through the castle's own door, so the next case starts in the park as every other does.
    await page.evaluate(() => (window as unknown as { game: Any }).game.world.building.leaveNow(() => {}));
    await settleIn(page, 'garden');
    covered += 1;
    return;
  }
  if (pick === 'repick') {
    await page.waitForFunction(() => (window as unknown as Any).__secondPick !== null, undefined, { timeout: SPACE_TIMEOUT_MS });
    const second = await page.evaluate(() => (window as unknown as Any).__secondPick as { wiping: boolean; navigating: boolean; map: boolean });
    // The control: the second pick must land while the first is still held.
    if (!second.wiping) fail(`${visit.name}: the second pick landed after the iris had opened, so "the later pick wins" asserts nothing`);
    if (!second.navigating) fail(`${visit.name}: the second pick, from the park, was not taken (walking ${second.navigating}, map open ${second.map})`);
    if (!second.map) fail(`${visit.name}: the second pick shut the map — a pick leaves it open`);
  }
  const programsBefore = await page.evaluate(() => (window as unknown as { game: Any }).game.engine.renderer.info.programs?.length ?? 0);
  try {
    await settleIn(page, 'garden');
  } catch {
    const where = await page.evaluate(() => {
      const g = (window as unknown as { game: Any }).game;
      return { space: (window as unknown as Any).__here(), map: g.parkMap.isOpen, wiping: g.transitions.wiping };
    });
    fail(`${visit.name}: the pick never took her out — still in ${where.space} (map open ${where.map}, iris ${where.wiping})`);
    return;
  }

  const revealed = await page.evaluate(() => {
    const w = window as unknown as Any;
    w.__revealObserver.disconnect();
    return w.__atReveal as { navigating: boolean; x: number; z: number } | null;
  });
  const chipsShut = await page.evaluate(() => {
    const w = window as unknown as Any;
    w.__chipWatch.disconnect();
    return w.__chipsShut as { armed: number; seen: number; label: string };
  });
  if (chipsShut.armed > 0) chipCasesArmed += 1;
  if (chipsShut.seen > 0) fail(`${visit.name}: the room's action chip ("${chipsShut.label}") showed while the iris was shut, ${chipsShut.seen} time(s) sampled`);
  if (!revealed) fail(`${visit.name}: the iris never opened onto the park, so her first visible frame is unmeasured`);
  else {
    const offAtReveal = Math.hypot(revealed.x - putAt.x, revealed.z - putAt.z);
    if (revealed.navigating) fail(`${visit.name}: her walk had already started when the iris began to open — the first frame she is seen on is not the door`);
    if (offAtReveal > ON_THE_DOOR) fail(`${visit.name}: as the iris began to open she was ${offAtReveal.toFixed(3)} m from the door spot`);
  }
  const programsLanded = await page.evaluate(() => (window as unknown as { game: Any }).game.engine.renderer.info.programs?.length ?? 0);
  // The world is held at the moment the iris opened.
  const landed = await page.evaluate(
    ({ radius, height, libraryX, libraryZ }) => {
      const w = window as unknown as { game: Any; __parkBounds: unknown; __bounds: Any; __playBoundsHere(): unknown };
      const g = w.game;
      const p = g.player.position;
      // **Is she inside anything?** A body of her size at her feet, asked of
      // the physics world, her companions and the people about not counted
      // (`people: false`, which also leaves out her own body). With its
      // control: the same body half a metre *under* her floor is in the floor,
      // and must be refused, or "clear" here says nothing.
      const shape = { radius, height };
      const clearHere = g.world.physics.standsClear(shape, p.x, p.y, p.z, { people: false });
      const clearBuried = g.world.physics.standsClear(shape, p.x, p.y - 0.5, p.z, { people: false });
      g.saveSystem.flush();
      // Out with her means **out of her backpack**, not finished popping: a
      // companion that waited in it (#891: after a teleport, until there is
      // room) is put down beside her as she lands and pops up over the next
      // third of a second, so at the iris's first frame it can be in the world
      // and not yet drawn. One still waiting in her backpack is not out.
      const pets = g.parade.members
        .filter((member: Any) => member.root.visible || !member.waiting)
        .map((member: Any) => ({
          d: Math.hypot(member.root.position.x - p.x, member.root.position.z - p.z),
          space: (window as unknown as Any).__spaces.spaceAt(member.root.position.x, member.root.position.z),
        }));
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        facing: g.player.facing,
        clearHere,
        clearBuried,
        // The control for the bounds: the library's edge is not the park's.
        roomEdgeIsPark: w.__bounds.playBoundsAt(libraryX, libraryZ) === w.__parkBounds,
        space: (window as unknown as Any).__here(),
        parkBounds: w.__playBoundsHere() === w.__parkBounds,
        saved: g.saveSystem.goodSpace,
        mapOpen: g.parkMap.isOpen,
        pets,
      };
    },
    { radius: PLAYER_RADIUS, height: KID_HEIGHT, libraryX: LIBRARY_ORIGIN_X, libraryZ: LIBRARY_ORIGIN_Z },
  );
  const offDoor = Math.hypot(landed.x - putAt.x, landed.z - putAt.z);
  const turned = Math.abs(Math.atan2(Math.sin(landed.facing - out.facing), Math.cos(landed.facing - out.facing)));
  if (offDoor > ON_THE_DOOR) fail(`${visit.name}: she landed ${offDoor.toFixed(3)} m from the door spot (${putAt.x.toFixed(2)}, ${putAt.z.toFixed(2)}), at (${landed.x.toFixed(2)}, ${landed.z.toFixed(2)})`);
  if (turned > 0.05) fail(`${visit.name}: she faces ${turned.toFixed(2)} rad off the door's way out`);
  if (landed.clearBuried) fail(`${visit.name}: control — a body of her size half a metre under the door spot's floor reads clear, so "she is not inside a collider" asserts nothing`);
  if (!landed.clearHere) fail(`${visit.name}: the door spot is inside a collider — a body of her size there (radius ${PLAYER_RADIUS}, height ${KID_HEIGHT}) is not clear of everything`);
  if (landed.roomEdgeIsPark) fail(`${visit.name}: control — the library's edge is the park's own, so "the play bounds are the park's" asserts nothing`);
  if (landed.space !== 'garden') fail(`${visit.name}: out of the door she is in ${landed.space}, not the park`);
  if (!landed.parkBounds) fail(`${visit.name}: the play bounds are not the park's own — the space switch did not happen`);
  if (landed.saved !== 'garden') fail(`${visit.name}: the save would record ${String(landed.saved)}, not the park`);
  // Out of the door and in the park, the map she picked on is still beside
  // her (Jim, 16 Dec 2026: a pick no longer shuts it; leaving a building does
  // not either — only going into one does).
  if (!landed.mapOpen) fail(`${visit.name}: the map shut on the pick or on the way out — it stays open`);
  const strays = landed.pets.filter((pet: { d: number; space: string }) => pet.d > PET_WITHIN || pet.space !== 'garden');
  // Against the count she started with, not just the ones still drawn: a pet
  // left behind and hidden would otherwise drop out of the count, not fail it.
  if (landed.pets.length < park.pets) fail(`${visit.name}: only ${landed.pets.length} of her ${park.pets} companions are out with her`);
  if (strays.length > 0) fail(`${visit.name}: ${strays.length} companion(s) left behind: ${strays.map((pet: { d: number; space: string }) => `${pet.d.toFixed(1)} m, ${pet.space}`).join('; ')}`);

  // One drawn frame on, still held: is the interior gone and the park back?
  await runWorld(page, 0);
  const drawn = await page.evaluate(() => {
    const g = (window as unknown as { game: Any }).game;
    const rows = g.world.drawnSpaces.census();
    return {
      interiors: rows.filter((row: Any) => row.space !== 'garden' && (row.attached || row.drawn)).map((row: Any) => `${row.space}/${row.name}`),
      park: g.world.parkDrawn,
    };
  });
  if (drawn.interiors.length > 0) fail(`${visit.name}: still drawn after she left: ${drawn.interiors.join(', ')}`);
  if (!drawn.park) fail(`${visit.name}: the park is not drawn after she came out into it`);
  await page.screenshot({ path: `${SHOT_DIR}/${visit.name.replace(/[^a-z0-9]+/gi, '-')}-outside.png` });

  // Now the walk — sampled every half second of world time, so a jump
  // (a teleport dressed as a walk) would show as one enormous stride.
  let walked = 0;
  let travelled = 0;
  let longestHalfSecond = 0;
  let state = { navigating: true, x: landed.x, z: landed.z };
  while (walked < WALK_WORLD_SECONDS) {
    await runWorld(page, WALK_SAMPLE_SECONDS);
    walked += WALK_SAMPLE_SECONDS;
    const next = await page.evaluate(() => {
      const g = (window as unknown as { game: Any }).game;
      return { navigating: g.tapNavigator.isNavigating, x: g.player.position.x, z: g.player.position.z };
    });
    if (PROVE === 'midwalk-program' && walked === WALK_SAMPLE_SECONDS) {
      // Something new to draw beside her, mid-walk, whose program nothing has made.
      await page.evaluate(() => {
        const g = (window as unknown as { game: Any }).game;
        let source: Any = null;
        g.engine.scene.traverse((node: Any) => {
          if (!source && node.isMesh && node.visible && node.material && !Array.isArray(node.material)) source = node;
        });
        const mesh = source.clone();
        mesh.material = source.material.clone();
        mesh.material.defines = { ...(mesh.material.defines ?? {}), MAP_INDOORS_PROVE: 1 };
        mesh.material.needsUpdate = true;
        mesh.position.copy(g.player.position);
        g.engine.scene.add(mesh);
      });
    }
    const stride = Math.hypot(next.x - state.x, next.z - state.z);
    travelled += stride;
    longestHalfSecond = Math.max(longestHalfSecond, stride);
    state = next;
    if (!state.navigating) break;
  }
  if (longestHalfSecond > mostInHalfSecond(travelled)) {
    fail(`${visit.name}: she covered ${longestHalfSecond.toFixed(1)} m in half a second of a ${travelled.toFixed(0)} m walk — faster than its dash (${mostInHalfSecond(travelled).toFixed(1)} m), so not a walk`);
  }
  const short = Math.hypot(state.x - destination.x, state.z - destination.z);
  const programsAfter = await page.evaluate(() => (window as unknown as { game: Any }).game.engine.renderer.info.programs?.length ?? 0);
  if (programsAfter > programsLanded) {
    fail(`${visit.name}: ${programsAfter - programsLanded} shader program(s) made during the walk — a mid-walk link`);
  }
  if (state.navigating) fail(`${visit.name}: still walking after ${WALK_WORLD_SECONDS} world seconds, ${short.toFixed(1)} m short`);
  // An attraction's arrival is its use, below: `Selection.advancePending` runs
  // the action only once she is within the zone's reach of its stand spot, and
  // the rack's view then stands her at the rack itself (3.5 m on, measured the
  // same from outdoors), in the same frame the walk ends.
  else if (pick !== 'keyring-rack' && short > ARRIVED_WITHIN) fail(`${visit.name}: her walk ended ${short.toFixed(2)} m from the destination`);
  if (pick === 'repick') {
    await runWorld(page, 1);
    const rackOpen = await page.evaluate(() => (window as unknown as { game: Any }).game.world.keychainShop.viewOpen);
    if (rackOpen) fail(`${visit.name}: the keyring rack was used — the first pick's walk replaced the later one`);
    else say('    the later pick won: she walked to the gate, and the keyring rack was not used');
  }
  if (pick === 'keyring-rack') {
    // Arrived, the rack is used: the pick's own action, run by `Selection` on arrival.
    await runWorld(page, 1);
    const used = await page.evaluate(() => (window as unknown as { game: Any }).game.world.keychainShop.viewOpen);
    if (!used) fail(`${visit.name}: her walk ended ${short.toFixed(2)} m from the keyring rack's stand spot and the rack was not used — its view is shut`);
    else say('    the keyring rack was used on arrival: its view is open');
    await page.screenshot({ path: `${SHOT_DIR}/${visit.name.replace(/[^a-z0-9]+/gi, '-')}-arrived.png` });
    await page.evaluate(() => (window as unknown as { game: Any }).game.world.keychainShop.closeView());
    await runWorld(page, 0.5);
  }
  say(
    `    door (${out.x.toFixed(1)}, ${out.z.toFixed(1)}) ${far.toFixed(0)} m from the destination; ` +
      `as the iris opened ${revealed ? `${Math.hypot(revealed.x - putAt.x, revealed.z - putAt.z).toFixed(3)} m off it, ${revealed.navigating ? 'already walking' : 'not yet walking'}` : 'unmeasured'}; landed ${offDoor.toFixed(3)} m off it, ` +
      `${landed.pets.length} companion(s) beside her; walked ${travelled.toFixed(0)} m in ${walked} world s ` +
      `(fastest half second ${longestHalfSecond.toFixed(1)} m), ended ${short.toFixed(2)} m from it; ` +
      `shader programs made by the exit ${programsLanded - programsBefore}, during the walk ${programsAfter - programsLanded}`,
  );
  covered += 1;
}

try {
  let park = await openPark(true);
  for (const each of CASES) {
    if (!runsPart(each.part)) continue;
    if (ONLY.length > 0 && !ONLY.includes(each.space)) continue;
    say(`- ${each.name}`);
    const before = failures.length;
    try {
      await visitCase(park, each);
    } catch (error) {
      fail(`${each.name}: ${String(error).split('\n')[0]}`);
    }
    if (failures.length > before) {
      await park.page.context().close();
      park = await openPark(false);
    }
  }

  // The taps from the park are the `rest` part's.
  if (ONLY.length === 0 && runsPart('rest')) {
    try {
      await eachBuildingTappedFromThePark(park.page);
    } catch (error) {
      fail(`from the park: ${String(error).split('\n')[0]}`);
    }
    if (parkTapsToADoor === 0) fail('from the park: no tap on any building was measured, so "it goes to the door" asserts nothing');
    if (parkPictureTaps === 0) fail('from the park: no tap on any building\'s picture was measured, so "its picture goes to the door" asserts nothing');
  }
  say(`  ${ownTapsRefused} tap(s) on the building she was in, across its footprint and its picture (${ownPictureTapsRefused} on the picture), each refused`);
  if (ONLY.length === 0 && ownPictureTapsRefused === 0) fail('no tap on her own building\'s picture was measured, so "its picture is refused" asserts nothing');
  say(`  ${chipCasesArmed} case(s) had a room's action chip wanted while the exit iris was shut, and it was hidden in each`);
  if (ONLY.length === 0 && chipCasesArmed === 0) fail('no case had an action chip up as the iris shut, so "the chip is hidden behind the iris" asserts nothing');

  // Every space a building owns was visited — read from the owners, so a
  // space added later without a case here fails rather than going unmeasured.
  const owned = [...CASTLE_FLOORS.map((floor) => floor.space), ...HOTEL_ROOM_Z.map(([space]) => space), SPACE_LIBRARY, SPACE_REPTILE_HOUSE, SPACE_ARCADE, SPACE_PLANETARIUM];
  const visited = new Set(CASES.map((visit) => visit.space));
  for (const space of owned) if (!visited.has(space)) fail(`no case visits ${space} — a building's space this check does not measure`);

  const wrongSeed = seedsSeen.filter((seed) => seed !== SEED);
  if (seedsSeen.length === 0) fail(`the page never reported its park seed, so the pin to ${SEED} is unproven`);
  else if (wrongSeed.length > 0) fail(`asked for park seed ${SEED}, the page built ${wrongSeed.join(', ')}`);
  for (const error of pageErrors) fail(`page: ${error}`);
  if (covered < inThisRun.length && failures.length === 0) {
    fail(`only ${covered} of ${inThisRun.length} cases were measured${ONLY.length > 0 ? ` (MAP_INDOORS_ONLY=${ONLY.join(',')})` : ''}`);
  }
  // The parts are a partition: every case in exactly one, and each part
  // non-empty, so the two runs are the whole check.
  for (const part of PARTS) {
    if (!CASES.some((each) => each.part === part)) fail(`part ${part} has no case, so its runner asserts nothing`);
  }
} finally {
  await browser.close();
}

notes.push('every seed\'s door spots are the procgen invariant\'s (test/procgen): this check drives the map on one park');
if (PART) notes.push(`this run is part ${PART} only (MAP_INDOORS_PART): the other part's ${CASES.length - inThisRun.length} case(s) are measured by their own run`);
for (const note of notes) process.stderr.write(`check:map-indoors: note — ${note}\n`);
if (failures.length > 0) {
  say(`\ncheck:map-indoors FAILED — ${failures.length} problem(s) over ${covered} of ${inThisRun.length} case(s)${PART ? ` (part ${PART})` : ''}${PROVE ? ` (MAP_INDOORS_PROVE=${PROVE})` : ''}`);
  process.exit(1);
}
say(
  PART === 'rooms'
    ? `\ncheck:map-indoors passed — part rooms, ${covered} of ${inThisRun.length} cases (every castle floor and hotel room), park seed ${SEED}; screenshots in ${SHOT_DIR}`
    : PART === 'rest'
      ? `\ncheck:map-indoors passed — part rest, ${covered} of ${inThisRun.length} cases (the Library and its den, the Reptile House, the arcade, an attraction pick, a tap on her own castle, a pick overtaken by a later one) and the taps from the park, park seed ${SEED}; screenshots in ${SHOT_DIR}`
      : `\ncheck:map-indoors passed — ${covered} of ${CASES.length} cases (every building space, an attraction pick, a tap on her own castle, and a pick overtaken by a later one), park seed ${SEED}; screenshots in ${SHOT_DIR}`,
);
