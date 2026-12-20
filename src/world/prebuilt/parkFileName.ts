/**
 * **Where a prebuilt park lives, and which shape it is** — the dependency-free
 * half of `parkFile.ts`, so that `vite.config.ts` (which emits the files), the
 * boot (which fetches them) and `scripts/build-parks.mts` (which writes them)
 * all ask one owner rather than each spelling the path.
 *
 * See `docs/design/PREBUILT-PARKS.md`.
 */

/**
 * The shape of a park file. **Bump it on any change to what `parkFile.ts`
 * writes or reads**: a file of another format is refused (`ParkUnavailable`),
 * never half-read, so a bump can cost an error screen but never a wrong park.
 * `vite build` ships files and bundle together, so in a real build the two
 * always agree.
 *
 * 6: the park is planned on the sphere (sphere coordinates, stage 2): a
 * position is a park point, tagged `$p` (`geo/parkPoint.ts`), the boundary's
 * radii are walks from the centre along the ground, and its area is ground
 * area. A format-5 file's numbers mean plane metres and cannot be read as
 * these, so it is refused, not converted.
 *
 * 5: the Rail Race is a plan feature, `railRaceBars` (its arch station, exit
 * and duck-bar plan, decided where the bars fit — #706), no longer a `built`
 * decision.
 *
 * 4: each tree and bush carries its scatter `identity` (what a relocation is
 * keyed by), and `measures.bushGround` carries the solve's measurement of the
 * bush scatter's legal ground, for the acceptance measures of a hydrated park.
 *
 * 3: the file names its seed's accepted restart and carries the acceptance
 * loop's log (`restart`, `acceptance`).
 */
export const PARK_FILE_FORMAT = 6;

/**
 * **The seeds this game has: 0 to 15.** Jim, 24 September 2026: *"we only
 * support seeds 0..15, no others."* The one owner of that range —
 * `parkSeedPool.ts`'s `PARK_SEED_POOL` is this list, and `vite.config.ts`'s
 * dev park server reads it from here because this module imports nothing.
 */
export const SUPPORTED_PARK_SEEDS: readonly number[] = Array.from({ length: 16 }, (_, seed) => seed);

/** The directory park files are served from, relative to the site root. */
export const PARK_FILE_DIR = 'parks';

/** The path of one seed's park file, relative to the site root. */
export function parkFileName(seed: number): string {
  return `${PARK_FILE_DIR}/${seed}.json`;
}

/**
 * **Where the solved parks live, checked in** — `parks/<seed>.json` and
 * `parks/manifest.json`, relative to the repository root. `vite build` ships
 * them, the dev server serves them and every Node check hydrates from them;
 * nothing solves a park unless `pnpm run build:parks` is asked to
 * (`docs/design/PREBUILT-PARKS.md`, "Checked in").
 *
 * They are tracked (Jim, 13 November 2026: *"how about if we checked in the
 * result of the solve so we don't have to do it every time?"*). What keeps a
 * checked-in park honest is no longer "its source hash matches" but "this
 * source still accepts it": `pnpm run validate:parks`, which CI runs per seed.
 */
export const PREBUILT_PARKS_OUT = 'parks';

/** The manifest beside the park files — see {@link PrebuiltParksManifest}. */
export const PREBUILT_PARKS_MANIFEST = 'manifest.json';

/** What the manifest records about one checked-in park. */
export interface CheckedInPark {
  /** The seed's accepted restart — the restart its file was solved at. */
  readonly restart: number;
  /** sha256 of the park file's bytes: the manifest line is about exactly this file. */
  readonly file: string;
  /**
   * The placement digest of the park this file hydrates into
   * (`scripts/lib/parkLayoutDigest.mts`), as measured when the line was
   * stamped. `validate:parks` requires the current code to reproduce it, so
   * the same decisions cannot quietly become a different park.
   */
  readonly layout: string;
  /**
   * `scripts/lib/park-source-hash.mjs` of the tree the park was **solved**
   * under. A note for people, never a gate: a park stays checked in for as
   * long as the current source accepts it, whatever it was solved under.
   */
  readonly solvedUnder: string;
}

/** The checked-in parks, one entry per seed (`scripts/lib/checked-in-parks.mjs` reads and writes it). */
export interface PrebuiltParksManifest {
  readonly format: number;
  readonly seeds: Readonly<Record<string, CheckedInPark>>;
}

/**
 * Every decision in a park file's `built` (`parkFile.ts`): bridge footprints, the
 * Sky Cruiser's pylons, the slide's legs, the rail race's exit and arch, the
 * ferris wheel's exit, and the park boundary's radii. A file missing any of
 * them cannot be used — the game would meet the gap mid-play.
 */
export const BUILT_DECISIONS = ['bridges', 'pylons', 'slideLegs', 'ferrisExit', 'boundary'] as const;

/**
 * Built decisions a file may lack because it was solved before they existed:
 * the desire streets (`procgen/world/desirePaths.ts`, 10 Dec 2026) and the
 * Sky Cruiser's station (`procgen/world/coaster/station.ts`, 16 Dec 2026). A file
 * without one was accepted without one, so it means "none" — see
 * `decideBuilt`'s `absent`. Every park solved since records it.
 */
export const LATER_BUILT_DECISIONS = ['desirePaths', 'cruiserStation'] as const;
export type BuiltDecision = (typeof BUILT_DECISIONS)[number] | (typeof LATER_BUILT_DECISIONS)[number];

/** The features a park file carries, in the driver's build order. */
export const PARK_FILE_FEATURES = ['layout', 'cruiser', 'train', 'railRaceBars', 'slide', 'crossings', 'pathGraph', 'world', 'built'] as const;
export type ParkFileFeature = (typeof PARK_FILE_FEATURES)[number];
