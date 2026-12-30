import { execFile } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import { CANONICAL_PARK_SEED } from '../../src/world/parkSeedPool.ts';

/**
 * **Moving a path must not move scenery on the other side of the park.**
 *
 * The rest of this suite proves the park is *placed sanely*. This one proves it
 * is placed *stably*: that changing one thing changes one thing.
 *
 * ### The bug
 *
 * `Scenery`'s scatters are rejection samplers, and they used to draw from one
 * long-lived `Rng` each. A refused tree cost 2-3 draws and a planted one 10-20,
 * so the moment anything flipped a candidate from accepted to rejected, every
 * later object on that stream landed somewhere else. Pave a few extra metres of
 * lawn under one stall's spur and a garden wall lands across the *ferris wheel
 * kiosk's* line of sight, on the far side of the park, stranding its waypoint.
 *
 * It cost an engineer a sweep of all 344 legal positions for the rail-race
 * booth — every one of which stranded the same waypoint, at (20.9, 20.2) — plus
 * a rewrite of the spur router that turned out to be treating a symptom, before
 * the mechanism was found. `parkManifest.ts` carries the original note.
 *
 * ### Why this is not an ordinary invariant
 *
 * Every other check here reads one built park. This property is about the
 * *difference between two* parks, so it needs two — and `PARK_SEED` and
 * `SPUR_STRETCH` are read once at module load, so two parks means two module
 * registries, which means two processes. Hence `scripts/scatter-digest.mts`,
 * spawned rather than imported. Importing it would measure one park twice and
 * pass unconditionally, which is the same failure mode `vitest.config.ts`'s
 * `isolate: true` exists to prevent for the seed files.
 *
 * ### One file per park, every build at once
 *
 * The body lives here; each park has its own `scatterDecoupling-*.test.ts`.
 * As one file it built five parks back to back, 17-23 minutes on a CI runner,
 * which ran its procgen shard out of the 22m30s watchdog on `main` (7c8faaf0).
 * Split by park, and with a park's baseline and bowed builds spawned together
 * (each is one single-threaded process), the slowest file is one build long.
 */

const DIGEST_ARGS = [
  '--no-warnings',
  '--import',
  './scripts/ts-extension-resolver-register.mjs',
  'scripts/scatter-digest.mts',
];

interface Group {
  readonly count: number;
  readonly digest: string;
  readonly labels: readonly string[];
}

interface Digest {
  readonly seed: number;
  readonly restart: number;
  readonly plan: readonly string[];
  readonly paths: { readonly metres: number; readonly digest: string };
  readonly spur: { readonly name: string; readonly points: readonly (readonly [number, number])[] };
  /** The desire streets this park laid, each as its points (`scatter-digest.mts`). */
  readonly desire: readonly (readonly (readonly [number, number])[])[];
  /** The trees the climbable floor planted, as tree labels, and how many (`scatter-digest.mts`). */
  readonly floor: { readonly seen: boolean; readonly planted: number; readonly labels: readonly string[] };
  readonly trees: Group;
  readonly bushes: Group;
  readonly walls: Group;
  readonly all: string;
}

function buildDigest(env: Record<string, string>): Promise<Digest> {
  return new Promise((resolve, reject) => {
    execFile(
      'node',
      DIGEST_ARGS,
      {
        cwd: new URL('../..', import.meta.url).pathname,
        encoding: 'utf8',
        env: { ...process.env, ...env },
        maxBuffer: 256 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        // The child's trace, which `execFileSync` used to pass straight through.
        process.stderr.write(stderr);
        if (error !== null) reject(error);
        else resolve(JSON.parse(stdout) as Digest);
      },
    );
  });
}

/**
 * The restart the baseline will be built at, asked of the same resolver the
 * child uses (`test/setupDeterministicMath.ts` installs it here too), so the
 * bowed park can be pinned to it without waiting for the baseline to finish.
 * The first test below still asserts the two came out equal.
 */
function acceptedRestart(env: Record<string, string>): number {
  const seed = Number(env['LGP_SEED'] ?? CANONICAL_PARK_SEED);
  const resolve = (globalThis as { __LGP_RESOLVE_RESTART__?: (seed: number) => number }).__LGP_RESOLVE_RESTART__;
  if (typeof resolve !== 'function') throw new Error('no restart resolver installed — is the vitest setup file running?');
  return resolve(seed);
}

/**
 * How far from the perturbed paving a change is still allowed to be.
 *
 * Not a tolerance to be widened when a seed complains — it is the reach of the
 * one cascade that survives index-locking, and it is derived rather than tuned.
 * Refusing a candidate can legitimately let a *different* candidate take its
 * place, because the samplers keep sequential conflict state. The longest that
 * reaches is in the wall maze: `MAZE_PIECE_GAP + 12` = 19 m separates corners,
 * so refusing one corner can free another 19 m away, and that corner's arms run
 * up to 8.5 m further. 30 m rounds that up with a little room.
 *
 * It has real teeth at that size: the park is only ~55 m in radius, and on
 * `origin/main` this same 2 m perturbation moved trees **62.5 m** away — five
 * of the nine changed trees sat 53 m or further from the spur that moved. A
 * limit of 30 m fails that park comfortably.
 */
const LOCALITY_LIMIT = 30;

/** The bow, in metres. Small on purpose — see the assertion on `paths`. */
const BOW = 2;

function distanceToSpur(
  point: readonly [number, number],
  ribbons: readonly (readonly (readonly [number, number])[])[],
): number {
  let best = Infinity;
  for (const points of ribbons) {
    for (let i = 0; i < points.length - 1; i += 1) {
      const [ax, az] = points[i]!;
      const [bx, bz] = points[i + 1]!;
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      const t =
        lengthSq > 0
          ? Math.max(0, Math.min(1, ((point[0] - ax) * dx + (point[1] - az) * dz) / lengthSq))
          : 0;
      best = Math.min(best, Math.hypot(point[0] - (ax + dx * t), point[1] - (az + dz * t)));
    }
  }
  return best;
}

/** Pulls the planar position back out of a digest label. */
function positionOf(label: string): readonly [number, number] {
  const parts = label.split(' ');
  if (parts[0] === 'wall') {
    return [
      (Number(parts[2]) + Number(parts[4])) / 2,
      (Number(parts[3]) + Number(parts[5])) / 2,
    ];
  }
  return [Number(parts[1]), Number(parts[2])];
}

/**
 * A park the property is proved on. Two are, each by its own test file
 * (`scatterDecoupling-canonical.test.ts`, and `scatterDecoupling-seed15.test.ts` until park 15 left on 25 Dec 2026, to come back with it). The canonical seed, because it is the
 * park everyone looks at; and a second, because a property proved on one seed
 * is a property of that seed.
 *
 * The second was seed 12, the one that caught the last coupling: the scatter
 * planted to a park-wide count of 72 trees, so the three trees its bowed spur
 * cost were replaced 31 m and 43.6 m away. On the combined layout (#946: the
 * Spooky House, both stations, the ferris booth, the multilevel paths) its
 * bowed park no longer solves — the bow is a park-changing switch, so the
 * bowed park is solved live at the shipped restart, and seed 12's spent the
 * 24 M pieces budget with the train searching, 53 railway loops refused over
 * fifteen restarts (procgen shard 3, CI run 50453706106). Seed 15's solves at
 * its shipped restart, 0, in 237 s locally, on the same decisions. It loses no
 * tree to the bow, so like the canonical seed it cannot see the climbable
 * floor's coupling seed 12 saw; the locality test says so on every run (its
 * "floor tree(s) in one park only" line), and a seed that both solves bowed
 * and loses a tree to the bow is the better second park when one is found.
 */
export interface ScatterPark {
  readonly label: string;
  readonly env: Record<string, string>;
}

/**
 * Builds `park` twice — as accepted, and with one spur bowed — and registers
 * the locality tests on the pair. With `control`, also builds a different
 * seed's park and registers the test that the digest can tell them apart.
 * Await it at a test file's top level: the builds run at collection, where no
 * hook timeout applies, exactly as the single file's `execFileSync` did.
 */
export async function proveScatterDecoupled(park: ScatterPark, options: { readonly control: boolean }): Promise<void> {
  // **The same restart as the baseline, pinned.** LGP_SPUR_STRETCH is a
  // park-changing switch, so with the restart unset the resolver builds
  // restart 0 while the baseline is the accepted restart: two different
  // parks. On #705's CI seed 12 (accepted restart 2) failed exactly so:
  // layout attempt 5 against 4, trees "moved" 100 m.
  const restart = acceptedRestart(park.env);
  const seed = Number(park.env['LGP_SEED'] ?? CANONICAL_PARK_SEED);
  // The control: seed 10 (seed 0 when the park under test is seed 10 itself),
  // at the restart its checked-in park file ships, asked of the manifest
  // through the same resolver as the baseline. A shipped restart is hydrated
  // from its park file here (`scatter-digest.mts` runs under the `--import`
  // hook), so the control costs nothing to build. It was pinned by hand, and
  // the pin went stale twice: restart 4 stopped shipping at the 11 Dec 2026
  // re-solve (CI run 46939609020), then restart 0 at the 13 Dec ball-pit
  // re-solve, which ships restart 4 again — and an unshipped restart is solved
  // live, which spent the 24 M pieces budget with the cruiser still searching
  // (CI run 49069084053).
  // Asked only when the control runs: with no park file (parks 0 and 10 stopped
  // shipping on 25 Dec 2026) asking is a whole acceptance solve, 22 minutes of
  // procgen shard 1 without an answer.
  const otherSeed = seed === 10 ? 0 : 10;
  const [baseline, bowed, other] = await Promise.all([
    buildDigest({ ...park.env, LGP_PLAN_REPLAYED: '1', LGP_PARK_RESTART: String(restart) }),
    buildDigest({ ...park.env, LGP_PLAN_REPLAYED: '1', LGP_PARK_RESTART: String(restart), LGP_SPUR_STRETCH: String(BOW) }),
    // An explicit restart, the shipped one asked above: the child hydrates
    // that park file. Before parks were checked in, leaving it unset made the
    // resolver run the whole acceptance loop (442 s on #705's CI, over the
    // 240 s timeout), measuring nothing this test asks about.
    options.control
      ? buildDigest({ LGP_SEED: String(otherSeed), LGP_PARK_RESTART: String(acceptedRestart({ LGP_SEED: String(otherSeed) })) })
      : Promise.resolve(null),
  ]);

  describe('scenery scatter is decoupled from the paths', () => {
    describe(park.label, () => {
      it('built the bowed park at the baseline park\'s restart', () => {
        expect(bowed.restart).toBe(baseline.restart);
      });

      it('perturbed the park for real — otherwise everything below is vacuous', () => {
        // The load-bearing assertion. A knob that silently does nothing would make
        // every "unchanged" check below pass for the worst possible reason, and
        // that is not hypothetical: the first version of this hook extended the
        // ribbon backwards from its branch point onto ground that was already
        // paved, and moved nothing on `origin/main` at 1, 2, 3, 4, 6, 8, 10, 14, 18
        // or 24 m. A perturbation that cannot break the broken version cannot
        // validate the fixed one.
        expect(baseline.paths.digest).not.toBe(bowed.paths.digest);
        expect(baseline.spur.points.length).toBeGreaterThan(1);
        expect(Number.isFinite(baseline.paths.metres)).toBe(true);
        expect(Number.isFinite(bowed.paths.metres)).toBe(true);
        expect(bowed.paths.metres).not.toBeCloseTo(baseline.paths.metres, 3);
      });

      it('bowed one spur of the same park — the plan settled on the same decisions', () => {
        // Without this, the test below compares two different parks. On seed 5 a
        // whole-segment bow read as a street off the lattice, the plan refused the
        // paths and unwound to another layout, and "the scatter moved 52 m away"
        // was the castle, the walls and the fairy chains all being somewhere else.
        expect(baseline.plan.length).toBeGreaterThan(0);
        expect(
          bowed.plan,
          `bowing ${baseline.spur.name} by ${BOW} m changed the plan's decisions, so the two parks differ ` +
            `upstream of the scatter and the locality check below would measure that, not the scatter`,
        ).toEqual(baseline.plan);
      });

      it('measured a real park on both sides', () => {
        for (const park of [baseline, bowed]) {
          expect(park.trees.count).toBeGreaterThan(24);
          expect(park.bushes.count).toBeGreaterThan(107);
          expect(park.walls.count).toBeGreaterThan(0);
        }
      });

      it('leaves every tree, bush and wall away from the change exactly where it was', () => {
        // The bowed spur, and every desire street one park laid and the other
        // did not: those answer the whole park's walking, so a bow moves them
        // anywhere, and they are paths that moved (`scatter-digest.mts`).
        const keyOf = (points: readonly (readonly [number, number])[]): string =>
          points.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' ');
        const before = new Set(baseline.desire.map(keyOf));
        const after = new Set(bowed.desire.map(keyOf));
        const movedStreets = [
          ...baseline.desire.filter((points) => !after.has(keyOf(points))),
          ...bowed.desire.filter((points) => !before.has(keyOf(points))),
        ];
        process.stderr.write(
          `[scatter locality] ${park.label}: near the change = the bowed spur and ${movedStreets.length} desire ` +
            `street(s) laid by one park only (${baseline.desire.length} vs ${bowed.desire.length})\n`,
        );
        // And every tree the climbable floor planted in one park only. The
        // floor tops the park up to a park-wide count of trees a child can
        // climb (`treeBuilder`'s third pass, #891), so one climbable tree more
        // or less beside the bow is one floor tree less or more wherever the
        // floor's last one stood: seed 12's 8 m-pit park (#906) lost a floor
        // tree 36 m from the spur, and bushes grew into its place. Those are
        // trees a count moved, so they are near the change — but no more of
        // them than the floor's count moved by, or the floor itself is coupled.
        const bowedTrees = new Set(bowed.trees.labels);
        const baseTrees = new Set(baseline.trees.labels);
        const floorMoved = [
          ...baseline.floor.labels.filter((label) => !bowedTrees.has(label)),
          ...bowed.floor.labels.filter((label) => !baseTrees.has(label)),
        ];
        const floorBy = Math.abs(baseline.floor.planted - bowed.floor.planted);
        const farFloor = floorMoved.filter(
          (label) => distanceToSpur(positionOf(label), [baseline.spur.points, bowed.spur.points, ...movedStreets]) > LOCALITY_LIMIT,
        );
        process.stderr.write(
          `[scatter locality] ${park.label}: the climbable floor planted ${baseline.floor.planted} vs ${bowed.floor.planted}` +
            (baseline.floor.seen && bowed.floor.seen ? '' : ' (NOT SEEN: a park was built from its file, so no floor tree is told apart)') +
            `; ${floorMoved.length} floor tree(s) in one park only, ${farFloor.length} of them over ${LOCALITY_LIMIT} m from the spur, counted as moved\n`,
        );
        expect(
          farFloor.length,
          `the climbable floor moved ${farFloor.length} tree(s) over ${LOCALITY_LIMIT} m from the spur, but its count only ` +
            `moved by ${floorBy} (${baseline.floor.planted} vs ${bowed.floor.planted}), so the floor is coupled beyond its count:\n` +
            farFloor.join('\n'),
        ).toBeLessThanOrEqual(floorBy);
        const isFloorMoved = new Set(farFloor);
        const ribbons = [
          baseline.spur.points,
          bowed.spur.points,
          ...movedStreets,
          ...farFloor.map((label) => [positionOf(label), positionOf(label)] as const),
        ];
        const strays: string[] = [];
        for (const kind of ['trees', 'bushes', 'walls'] as const) {
          const before = new Set(baseline[kind].labels);
          const after = new Set(bowed[kind].labels);
          const changed = [
            ...[...before].filter((label) => !after.has(label)).map((l) => `gone: ${l}`),
            ...[...after].filter((label) => !before.has(label)).map((l) => `new:  ${l}`),
          ];
          for (const entry of changed) {
            if (kind === 'trees' && isFloorMoved.has(entry.slice(6))) continue;
            const distance = distanceToSpur(positionOf(entry.slice(6)), ribbons);
            if (distance > LOCALITY_LIMIT) {
              strays.push(`${entry} — ${distance.toFixed(1)} m from the spur that moved`);
            }
          }
        }
        expect(
          strays,
          `bowing ${baseline.spur.name} by ${BOW} m changed scenery more than ` +
            `${LOCALITY_LIMIT} m away, so the scatter is still coupled to the paths:\n` +
            strays.join('\n'),
        ).toHaveLength(0);
      });
    });

    if (other !== null) {
      it('can tell two parks apart at all', () => {
        // The control. Everything above is an assertion that digests *match*, and a
        // digest that always matched — one hashing a constant, say — would sail
        // through all of it. A different seed must produce a different scatter.
        //
        // Seed 5, not the seed 2 this control used since it was written: the
        // property is "two different parks differ", agnostic to WHICH other
        // park, and seed 2 cannot build a park at all since 2 Sep 2026 — it
        // proves zero bridge sites, which now fails the build loudly rather
        // than falling back to level crossings (it was retired from the sweep
        // for exactly this pathology, #429/seed-24.test.ts's header). Any pool
        // seed serves; 5 is the one the sweep already builds everywhere else.
        // Any supported seed other than the baseline's: the canonical seed became
        // 5 when the pool became 0..15, and a control that builds the baseline's
        // own park again cannot tell two parks apart.
        expect(other.seed).toBe(otherSeed);
        expect(other.all).not.toBe(baseline.all);
        expect(other.trees.digest).not.toBe(baseline.trees.digest);
        expect(other.bushes.digest).not.toBe(baseline.bushes.digest);
      });
    }
  });
}
