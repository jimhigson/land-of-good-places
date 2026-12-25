import {
  PARK_SEED_KEY,
  activeSlot,
  parkSeedKeyFor,
  readActiveSlot,
  saveKeyFor,
  type SaveSlot,
} from '../state/slots';
import { SUPPORTED_PARK_SEEDS } from './prebuilt/parkFileName';
// Re-exported: its owner is the dependency-free `parkFileName.ts`.
export { SUPPORTED_PARK_SEEDS };

/**
 * **Which park a child gets, and where that number comes from.**
 *
 * Jim, 31 August 2026 (issue #426):
 *
 * > *"There should now be a non-fixed seed for the park — each park should be
 * > generated from a new seed. To make this work, let's have 16 seeds that are
 * > pre-confirmed as conforming to invariants, and choose from the 16, that's
 * > enough for now but we might change the number later."*
 *
 * Until this file existed every child got the same park, for ever. Now a new
 * game draws one of {@link PARK_SEED_POOL}, and the one she draws is a park
 * somebody has proved is sound.
 *
 * ## A pool, not a free random number
 *
 * A seed off the top of `Math.random()` is a park nobody has ever built, and
 * measured on this branch **only about one candidate in thirty** passes both
 * gates a park has to pass. The other twenty-nine strand waypoints, put a duck
 * bar where it slows the Rail Race down, run a street off the lattice, fail to
 * grow a railway loop at all, or (seed 2, issue #429) admit no railway bridge
 * anywhere. Those are the parks a free seed would have handed a six-year-old.
 *
 * So the pool is a list of seeds that have each been through `check:park` and
 * the full procgen invariant suite, with the ratchet enforced, by
 * `scripts/vet-seed-pool.mts`. See {@link PARK_SEED_POOL} for how to change it.
 *
 * ## What vetting does *not* prove
 *
 * It proves the park **works** (everything routes from the entrance, every
 * waypoint is connected, the boot asserts pass) and that its furniture is
 * **placed sanely** (no wall through a wall, no lamp inside anything, every
 * path lit). It does not prove the park is *nice*: nothing here can tell that
 * one seed puts the ice cream a long dull walk from the gate, or that another
 * clumps every stall on one side. A pool seed can still carry every fault the
 * checks cannot see — this week alone those included a fire 300 m from its
 * fireplace and a grown-up 589 m from the slide she was meant to ride. The
 * pool raises the floor; it does not raise the ceiling.
 */

/**
 * **The default park: seed 5.** The seed Node resolves to when nothing pins
 * one — so it is the park `check:park` and every other single-seed check
 * measures — and `test/procgen`'s default regression seed. A child never gets
 * it by default; she draws from {@link PARK_SEED_POOL}.
 *
 * **It was 20260728 until 24 September 2026**, when Jim ruled *"we only
 * support seeds 0..15, no others"* (#705, prebuilt parks). 20260728 is
 * retired with the rest of the old pool. Seed 5 was chosen because, at the base
 * the ruling landed on, it is one of the two seeds of 0..15 that pass both
 * `check:park` and every procgen invariant (2 and 5; `vet:seeds` over 0..15),
 * and of those two the cheaper to solve (2.8 s of plan search on an M-series
 * Mac against seed 2's 6.8 s) — which every check that builds the default park
 * pays on every run.
 */
export const CANONICAL_PARK_SEED = 5;

/**
 * **The parks this game has: those in `SUPPORTED_PARK_SEEDS`, exactly** — one
 * for now, see there. Every one of them ships as a
 * prebuilt park file (`pnpm run build:parks`, `docs/design/PREBUILT-PARKS.md`),
 * and any other seed is an error in the game, never a park solved on the
 * device; a `?seed=` off this list opens the default park ({@link urlPin}). Each is built at the restart the
 * root acceptance loop accepted for it (`acceptedRestarts.ts`): the first
 * start-again of the seed whose finished park passed every acceptance measure
 * (`parkRestart.ts`). Its park file carries that restart, and the boot applies
 * it before the park loads. What follows is the pool's history before that
 * ruling; the bar it describes — every invariant, every `check:park` key — is
 * now what the acceptance loop asks of each restart, and a seed is never
 * swapped out for failing it.
 *
 * **The vetted pool, as it was: sixteen.**
 *
 * Jim expects this number to move ("that's enough for now but we might change
 * the number later"), so there is no `16` anywhere in the code — the size of
 * the pool *is* `PARK_SEED_POOL.length`, and every consumer asks the array.
 *
 * **To change it:**
 *
 * 1. `pnpm run vet:seeds -- <from> <to>` to find candidates.
 * 2. Put the passers in this array.
 * 3. `pnpm run vet:seeds -- --list <the whole pool>` to confirm the pool as a
 *    whole, and update the note below with the date and commit.
 *
 * **Budget for a low hit rate.** Vetting candidates from 1-1400 at `101b5415`
 * tried **515 and kept 17 — about one in thirty.** Sixteen are here; 1102 and
 * 1104 are spares, recorded on the PR rather than used.
 *
 * That rate is a measurement of the generator's health rather than of the
 * search. Of the 498 rejected, about three quarters fail `check:park` — most
 * often waypoints with nowhere a child fits (`poi.stranded`, 100 seeds) or a
 * railway loop that will not solve at all (~96) — and the rest fail an
 * invariant, most often the Rail Race's duck bar standing where it slows the
 * ride (95), its camera running backwards (94), or the Sky Cruiser flying
 * through the castle (73).
 *
 * **Re-vet the whole pool whenever the generator changes.** A seed is not
 * sound in the abstract; it is sound against the code that builds it. #460 (a
 * hoppable wall's routing cost, 6.4 → 2.65) invalidated a whole vetting run of
 * these seeds mid-search by moving paths across the park — that is how quickly
 * it goes stale. **Three routing changes landed while this pool was being
 * found, and it was re-vetted against every one of them**: #460 (the hop
 * multiplier), #461 (long grass, and solid benches, planters and pavilion) and
 * #421 (paving preference in the router). All sixteen still pass after all
 * three, and not one seed that passed earlier fails now.
 * **Vetted at `fb8496a0`, 1 September 2026.**
 *
 * `check:seed-pool` guards the cheap half of this: that the pool is a set of
 * distinct positive integers containing {@link CANONICAL_PARK_SEED}. It cannot
 * guard the expensive half — that each one still builds a sound park — which
 * is what the re-vetting run above is for, and it says so on every run.
 *
 *
 * **5, 115, 225 and 346 retired, 6 September 2026 (#511's sphere).** All four
 * fail `check:park-pool` on the sphere ground — `poi.stranded` 28, 15, 73 and
 * 1, plus `poi.nospot: 2` on 346 — waypoints in a pocket nobody can walk to.
 *
 * **They are retired, not fixed, and that is a deliberate decision rather than
 * a finding going quiet.** Jim, 6 September 2026, on being shown seed 5's root
 * cause: *"I think this doesn't matter since we're replacing all the procgen
 * anyway — it is fine to reduce the pool of seeds until the new procgen
 * works."* The earlier ruling behind the other three is the same shape: *"I
 * don't care if any seeds don't work in the old procgen that is going away
 * anyway, just delete any such work"*, and *"the new proc gen should work for
 * 0..15 so forget they ever existed."* #589 retired 267 and 288 by exactly this
 * move; #584 takes the pool to 0..15.
 *
 * **The cause is known and written down**, so shrinking the pool costs no
 * knowledge. Measured before the decision: with `GROUND_SPHERE_RADIUS` raised
 * to 1200000 (flat) and nothing else changed, seeds 5, 115 and 225 all pass —
 * one cause, three seeds. It is a bridge's ramp-foot side wall,
 * `topIsAbsolute`-pinned to the local road surface, left standing 1.30 m over
 * ground the sphere dropped 0.93 m beneath it and walling off the path beside
 * it; `HANDOFF-no-hill-511.md` carries the full measurement. The **new**
 * generator has to get this right for 0..15, and that write-up is what it
 * should be checked against.
 *
 * **Seed 18 is deliberately absent**, and it is the reason a pool is not just
 * "the seeds `test/procgen` already uses": it is one of that suite's four
 * sweep seeds, green on all 80 invariants, and it fails `check:park` with
 * `route.crossesRail: 4` — four walks routed across the railway at grade,
 * 0.56 m above the rail where the deck they need is 4.06 m up. The seed goes,
 * not the assertion. Written up on #437.
 */
export const PARK_SEED_POOL: readonly number[] = SUPPORTED_PARK_SEEDS;

/**
 * **The seeds a multi-seed check script sweeps — THE one owner.**
 *
 * Before 2 Sep 2026 each sweeping script kept its own hand-typed list
 * (`CI_SEEDS = [PARK_SEED, 5, 11, 18, 24]` and variations), and when seed
 * 18 was retired (it structurally needs a level crossing, which no longer
 * exists — see `test/procgen/invariants.ts`'s header for the ruling) the
 * lists kept building it and CI went red on a seed the rules say does not
 * have to pass. A second hand-maintained list that can drift from the pool
 * is the two-definitions shape this repo keeps paying for, so the sweep
 * list now derives from the pool itself.
 *
 * **Seed 18 (and old seed 2) are not "missing" from this list — they are
 * out by ruling.** Do not add a non-pool seed back here: a seed that is
 * not in {@link PARK_SEED_POOL} is not a park a child can be given, and
 * the filter below throws rather than sweep one.
 *
 * The subset is **exactly the pool seeds with a checked-in invariant file**
 * (the deep sweep), not all sixteen — `vet:seeds` owns whole-pool coverage;
 * this keeps the blocking chain's cost where it was.
 *
 * That sentence was false when it was written: seed 131 had
 * `test/procgen/seed-131.test.ts` and was not in this list, so a comment
 * added to retire a hand-maintained list was itself describing a derivation
 * nobody performed. 131 is in the list now, and — because this module ships
 * to the browser and cannot read a directory — the agreement is enforced from
 * the outside instead of promised here:
 * `check:seed-pool` fails if the two sets ever differ, in either direction.
 * Add a per-seed file and it tells you to add the seed here; delete one and it
 * tells you to take it out. It is in the blocking chain, so neither drifts
 * silently again.
 *
 * ## What being in this list does NOT mean
 *
 * **Since 2 October 2026 every seed in this list is measured whole, once, by
 * its own `test/procgen/seed-N.test.ts`**: the invariants, `check:park` with
 * its ratchet, the walk in through the front gate and the fountain hop, all
 * asked of the one park that file builds, in the required `Procgen invariants`
 * job. They used to be three sweeps of their own (`sweep:park-pool`,
 * `sweep:gateway`, and `sweep:fountain-hop` in the `check` chain), each
 * building every park again; at sixteen seeds they outgrew their jobs. They
 * remain as hand-run scripts. `check:seed-coverage` asks vitest which tests
 * each seed file registers and fails if a pool seed's file is missing one, so
 * this paragraph is not the only thing that knows.
 *
 * **The trap that makes this easy to misread**: `check-park.mts` *does*
 * import something called `SEEDS` (line 72) and prints `N/M seeds placed`
 * and `N/M waypoints connected`. Those are `poiGraph`'s **waypoint** seeds —
 * points of interest a child can walk to — and have nothing whatever to do
 * with park seeds. Two different meanings of "seed", one of them in the
 * output of the very check people assume is sweeping the other. If you are
 * checking whether `check:park` covers a park seed, the question is whether
 * it imports **this** file; it does not.
 *
 * Measured 2 Sep 2026: seed 326 is in this list, went green through the whole
 * 58-step chain (60 steps as of #510 — the measurement is kept at the number it
 * was actually taken against, since a transcript rewritten to today's count is
 * no longer a measurement of anything), and was stranding 8 waypoints under
 * `check:park` the entire time. Seed 115 failed the other way round —
 * `check:park` green, three invariants red. Neither gate implies the other
 * (#437).
 *
 * **So when the generator's geometry changes, the tell is `pnpm run
 * vet:seeds` over the whole pool — not a green `check`, which by
 * construction cannot see a stale warp vector on ten of the sixteen seeds a
 * child can actually draw.** See `parkWarp.ts`'s `WARPS_BY_SEED` header.
 *
 * **Since 24 September 2026 this is the whole pool** — every supported seed
 * has its own invariant file (`test/procgen/seed-N.test.ts`), because
 * every one ships as a park a child can be given, and the bar Jim set is that
 * each builds and passes every invariant. The history above is kept because it
 * explains why the list and the files are held equal by `check:seed-pool`.
 */
export const CI_SWEEP_SEEDS: readonly number[] = [...PARK_SEED_POOL];

/**
 * Where slot 1's drawn seed is remembered, so a reload is the same park. **Each
 * save slot has a park of its own** (`parkSeedKeyFor`), so five games are five
 * parks; the keys are `state/slots.ts`'s, and this is slot 1's, kept under the
 * name it always had.
 */
export { PARK_SEED_KEY };

/**
 * How this load got its seed. `startFresh` reads it: only a **remembered**
 * seed may be thrown away and redrawn, because a *pinned* one is a developer
 * asking for that exact park, a *drawn* one is already brand new, and a
 * *canonical* one was never anybody's choice to throw away — and redrawing any
 * of them would put `main.ts` in a reload loop.
 *
 * **`canonical` is its own value because the alternative was a lie.** The Node
 * branch of {@link resolveParkSeed} used to report `remembered`, on the path
 * every unpinned check run in CI takes — where there is no storage, no save and
 * nothing remembered. It is the *"Node never draws"* rule returning
 * {@link CANONICAL_PARK_SEED}, which is a different fact about the world, and
 * saying `remembered` made the one string whose entire job is to state
 * provenance state it falsely. That is the same disease as a check that reports
 * success about something it is not describing — #496's whole family — one
 * level down, and it was caught in review of the very PR that added a line to
 * print this. `check:seed-pool` had the tell already: a clause *named* "Node
 * gets the canonical seed" asserting `=== 'remembered'`.
 */
export type ParkSeedSource = 'pinned' | 'remembered' | 'drawn' | 'canonical';

let source: ParkSeedSource = 'pinned';

/** See {@link ParkSeedSource}. Meaningful only after {@link resolveParkSeed}. */
export function parkSeedSource(): ParkSeedSource {
  return source;
}

function storage(): Storage | null {
  try {
    const candidate = (globalThis as { localStorage?: Storage }).localStorage;
    if (!candidate) return null;
    // A storage that throws on touch (Safari private mode) is no storage —
    // the same guard `core/solveCache.ts` and `state/save.ts` already use.
    candidate.getItem(PARK_SEED_KEY);
    return candidate;
  } catch {
    return null;
  }
}

function readSeed(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const parsed = Number(raw);
  // `>= 0`, not `> 0`: seed 0 is a seed. Until 6 Sep 2026 this rejected it,
  // so every `LGP_SEED=0` run — including check:every-seed-builds's "seed 0"
  // — quietly measured the canonical park instead. Found by the layout trace
  // printing `seed=20260728` for it.
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

/**
 * `LGP_SEED=n pnpm run check:park` — the Node-only pin every check script,
 * the sweep and the invariant suite steer by. It has to keep working: it is
 * how the whole fleet asks for one specific park, and `test/procgen`'s
 * per-seed files are nothing but this variable plus a fresh module registry.
 */
function envPin(): number | null {
  try {
    const nodeProcess = (globalThis as { process?: { env?: Record<string, string> } }).process;
    return readSeed(nodeProcess?.env?.['LGP_SEED']);
  } catch {
    return null;
  }
}

/**
 * `?seed=n` on any URL — the browser's equivalent, for reproducing the park in
 * a bug report. A developer's URL, never a button a child presses, exactly
 * like `/view` and `/spawn`.
 *
 * **Deliberately not remembered.** It pins this load only, so dropping the
 * parameter puts the profile straight back on its own park rather than
 * silently having moved it. The flip side, and the reason it is a developer's
 * tool: continuing a *save* under a `?seed=` pin restores a position measured
 * in a different park, so it is for looking, not for playing on.
 */
function urlPin(): number | null {
  try {
    const search = (globalThis as { location?: { search?: string } }).location?.search;
    if (!search) return null;
    const seed = readSeed(new URLSearchParams(search).get('seed'));
    // An older link to a park the game does not have (now, or any more) opens the default one.
    return seed === null || PARK_SEED_POOL.includes(seed) ? seed : CANONICAL_PARK_SEED;
  } catch {
    return null;
  }
}

/**
 * **Is this Node rather than a real browser?**
 *
 * Asked because {@link resolveParkSeed} must never draw a random park outside
 * a browser, and — issue #496 — it used to decide that by accident rather
 * than on purpose.
 *
 * The rule this file used to rely on was written in its own doc comment:
 * *"In Node, with nothing pinned, this is still `CANONICAL_PARK_SEED`,
 * because there is no `localStorage`."* That is an observation about a
 * runtime, not a mechanism, and it is exactly the "two definitions of one
 * thing, kept in step by hand" fault CLAUDE.md catalogues — the moment
 * anything supplied a `localStorage`, the invariant died silently.
 *
 * Something did. `scripts/headless-dom.mjs` has long carried
 * `globalThis.localStorage ??= { getItem: () => null, setItem() {}, … }`, and
 * which way the `??=` falls is decided by the Node version:
 *
 * - **Node 25 and earlier** ship their own `globalThis.localStorage`, so the
 *   shim is *not* installed; Node's own throws on `getItem` without
 *   `--localstorage-file`, {@link storage} catches that and returns `null`,
 *   and the canonical seed is reached. Deterministic, by luck.
 * - **Node 26** — the version this repo requires and CI pins — has no
 *   `globalThis.localStorage` at all, so the shim *is* installed, its
 *   `getItem` returns `null` without throwing, {@link storage} hands it back,
 *   and {@link resolveParkSeed} fell through to {@link drawFromPool} and
 *   `Math.random()`. Its `setItem` is a no-op, so nothing was ever
 *   remembered and **every run drew a different park**.
 *
 * Measured on `488605cd`, five consecutive runs of a script that imports
 * `headless-dom.mjs`: `PARK_SEED` came out 326, 326, 20260728, 274, 5 on
 * Node 26.7.0, and 20260728 every time on Node 25.6.1. That is why
 * `check:pet-slide` was flaky (#496) — it was not measuring one park.
 *
 * So the answer is now asked directly, of the runtime rather than of a DOM
 * global a harness can fake. `process.versions.node` is absent from the
 * browser bundle (there is no `process` shim — `vite.config.ts`'s `define`
 * block adds only `__APP_VERSION__`), so this is `false` in the game and
 * `true` in every check, test and script.
 */
function inNode(): boolean {
  const nodeProcess = (globalThis as { process?: { versions?: { node?: unknown } } }).process;
  return typeof nodeProcess?.versions?.node === 'string';
}

/** Is there a save in `slot` of `store` — i.e. is somebody already playing a park? */
function hasSave(store: Storage | null, slot: SaveSlot): boolean {
  try {
    return store?.getItem(saveKeyFor(slot)) != null;
  } catch {
    return false;
  }
}

/**
 * The one owner of "which park is this?".
 *
 * In order: a pin (`LGP_SEED`, then `?seed=`); the seed this profile already
 * drew; the canonical seed, for a profile that has a save from before the pool
 * existed — her park is that one, and moving her to another would strand every
 * position in her save; and only then a fresh draw from the pool.
 *
 * **Node, with nothing pinned, always lands on {@link CANONICAL_PARK_SEED}**,
 * and since issue #496 that is enforced by {@link inNode} rather than left to
 * depend on whether the runtime happens to have a `localStorage`. That is what
 * keeps every check script and the canonical test seed measuring exactly the
 * park they measured before this file existed.
 */
export function resolveParkSeed(): number {
  const pinned = envPin() ?? urlPin();
  if (pinned !== null) {
    source = 'pinned';
    return pinned;
  }

  // **Node never draws a park.** A random seed is a thing a *child* gets, once,
  // on a device that can remember it; a check script that drew one would be
  // measuring a different park on every run, which is issue #496 exactly. See
  // {@link inNode} for how that happened and why this is asked of the runtime
  // rather than of `localStorage`.
  if (inNode()) {
    // Not `remembered` — nothing was. See {@link ParkSeedSource}.
    source = 'canonical';
    return CANONICAL_PARK_SEED;
  }

  return parkSeedFor(storage(), activeSlot());
}

let asked: number | null = null;

/**
 * **This page's park, decided once** — {@link resolveParkSeed}, asked the
 * first time and remembered for the life of the page. `parkManifest.ts`'s
 * `PARK_SEED_ASKED` is this, and so is the seed the boot fetches a park file
 * for (`boot/prebuiltPark.ts`), which has to know it *before* the park's
 * modules load: the file says which restart to build, and the restart is read
 * at module load. Asking twice must not draw twice, nor see its own first
 * draw as "remembered".
 */
export function parkSeedAsked(): number {
  return (asked ??= resolveParkSeed());
}

/**
 * **What a browser profile holding `store` gets** — everything after the pins
 * and after {@link inNode}.
 *
 * Split out so `check:seed-pool` can exercise the browser's own path from
 * Node, which is the only runtime any check has. It used to do that by
 * assigning a fake `localStorage` onto `globalThis` and calling
 * {@link resolveParkSeed}, and that is no longer possible now that Node never
 * draws — nor should it be, because a check able to fake its way into the
 * browser path is a check that cannot notice Node taking it for real, which is
 * exactly how #496 hid.
 *
 * So the split is the point rather than a concession to testing: **which
 * storage this runtime has** is {@link resolveParkSeed}'s question, and
 * **what to do with one** is this function's, and a test can answer the second
 * honestly without being able to lie about the first.
 */
export function parkSeedFor(store: Storage | null, slot: SaveSlot = readActiveSlot(store)): number {
  seedSlot = slot;
  const remembered = readSeed(store?.getItem(parkSeedKeyFor(slot)));
  if (remembered !== null && PARK_SEED_POOL.includes(remembered)) {
    source = 'remembered';
    return remembered;
  }

  if (store === null) {
    source = 'remembered';
    return CANONICAL_PARK_SEED;
  }

  // **A profile whose park has been retired** — a remembered seed that has
  // left the pool, or a save from before the pool existed (whose park was
  // 20260728, retired on 24 September 2026; most of 0..15 went on 25 December
  // 2026, see `SUPPORTED_PARK_SEEDS`). Neither park can be built now. Both move to the
  // default park — the same one on every device she plays on, rather than a
  // fresh random draw each — and keep everything in the save except the spot
  // she was standing on, which was measured in a park that no longer exists
  // ({@link parkChangedUnderSave}: she starts on the plaza).
  // Reaching here with a save means her park is one of those two.
  const retired = hasSave(store, slot);
  const seed = retired ? CANONICAL_PARK_SEED : drawFromPool();
  source = retired ? 'remembered' : 'drawn';
  if (retired) parkChanged = true;
  try {
    store.setItem(parkSeedKeyFor(slot), String(seed));
  } catch {
    // Quota or private mode: she gets a park, it is simply a different one
    // next time. Not worth interrupting a six-year-old about.
  }
  return seed;
}

let parkChanged = false;

/** The save slot {@link parkSeedFor} last resolved a park for — on a page, the page's slot. */
let seedSlot: SaveSlot = 1;

/**
 * **Which slot's park this page built** — the one {@link parkSeedFor} chose
 * the seed for. `main.ts` asks when a new game is started in a slot: a park
 * drawn for one slot is not the park of another, so a new game anywhere else
 * reloads to draw its own. Meaningful only after {@link resolveParkSeed}, and
 * only when the seed came from a slot (`remembered` or `drawn`).
 */
export function parkSeedSlot(): SaveSlot {
  return seedSlot;
}

/**
 * **Did this load move a returning player to a different park?** True when her
 * remembered park was retired (see {@link parkSeedFor}). Her saved position
 * then belongs to a park that no longer exists, so a continued game must not
 * restore it — `main.ts` starts her at the gate instead, with everything else
 * in her save intact. Only a garden position: a room indoors is the same room
 * in every park, and she comes back to it (`placeIsInThisPark`).
 */
export function parkChangedUnderSave(): boolean {
  return parkChanged;
}

function drawFromPool(): number {
  const at = Math.floor(Math.random() * PARK_SEED_POOL.length);
  return PARK_SEED_POOL[Math.min(at, PARK_SEED_POOL.length - 1)] ?? CANONICAL_PARK_SEED;
}

/**
 * Forget a slot's remembered seed — this page's, unless another is named — so
 * the next game in it draws a new park.
 *
 * Called by a new game and by deleting a slot, and nowhere else —
 * deliberately **not** folded into `clearSave()`, which also runs on the boot
 * path of a brand-new profile whose seed was drawn a moment earlier:
 * forgetting it there would leave the child playing one park and every later
 * reload building another.
 */
export function forgetParkSeed(slot: SaveSlot = activeSlot()): void {
  try {
    storage()?.removeItem(parkSeedKeyFor(slot));
  } catch {
    // Nothing to do, and nothing that needs saying.
  }
}
