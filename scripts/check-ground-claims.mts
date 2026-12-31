/**
 * **The road's claim is the road.**
 *
 * Stage 3, step 1 of the round-robin rework makes the entrance road the first
 * production placer: `boot/parkGeneration.ts` creates the park's one
 * {@link GroundClaims} registry, a `roadCorridor` task claims the road's
 * corridor into it during the round-robin, and `World` takes that same registry
 * out of `boot/groundClaimsPrewarm.ts`'s letterbox and re-commits the road once
 * the paths it is measured against exist.
 *
 * Three things can go silently wrong with that, and each has a probe here:
 *
 * 1. **Two registries.** If `World` made its own instead of taking the
 *    generator's, everything would still work and every claim the round-robin
 *    negotiated would be thrown away — invisibly, because the registry a check
 *    reads would be full and correct. Probe 3 asserts object identity.
 * 2. **The claim drifts from the road.** The whole design exists to stop the
 *    corridor being written down twice; a claim built by re-typing what
 *    `Entrance.ts` draws would read correctly and be wrong the first time
 *    either moved. Probe 4 compares the registry against
 *    `entranceRoadClaims()` with **no tolerance at all**, and probe 5 compares
 *    it against the ribbon actually in the scene.
 * 3. **The registry is empty.** A claim nobody commits is the check-that-cannot
 *    -fail in its purest form. Probe 2 counts what is actually in there.
 *
 * This drives a **real** `ParkGeneration` to completion and then builds a
 * **real** `World`, in that order and in one process, which is exactly the
 * order the game does it in — the letterbox hand-over is the thing under test,
 * so a harness that skipped the generator would prove nothing about it.
 *
 * `headless-canvas.mjs` must be imported before anything that paints.
 */
import './headless-canvas.mjs';
import { ParkGeneration, GENERATION_BUDGET_MS } from '../src/boot/parkGeneration.ts';
import {
  ROAD_FEATURE,
  entranceRoadClaims,
  entranceRoadSegments,
} from '../src/world/entrance/roadCorridor.ts';
import { RAIL_RACE_FEATURE } from '../src/world/railRace/feature.ts';
import { CRUISER_WALK_FEATURE } from '../src/world/coaster/stationPlot.ts';
import { ROAD_HALF_WIDTH } from '../src/world/entrance/road.ts';
import type { Capsule, Claim } from '../src/boot/groundClaims.ts';
import { FLOAT32_SLACK, collectRoadRibbons, measureRoadRibbons } from './road-ribbon-measure.mts';

const fouls: string[] = [];
const said: string[] = [];

const nextFrame = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

// ---------------------------------------------------------------------------
// Generate the park exactly as the ride loop does.
// ---------------------------------------------------------------------------
const generation = new ParkGeneration();
/**
 * A hang-catcher, not a budget. Each frame spends `GENERATION_BUDGET_MS` of
 * WALL clock, so how many frames a park takes depends on how loaded the machine
 * is as much as on the park — 6000 was enough for the canonical seed and not
 * for seed 0 at its recorded restart on a busy box (measured: "never finished in
 * 6000 frames"), which made this check's verdict a function of load. What it
 * asserts is the registry hand-over, not how fast a park solves; the solver
 * terminates by its own rules (`parkSolve.ts` throws on exhaustion, and that
 * lands in `generation.failed` below). So this only has to be far above any
 * real park — `check:park-boot` owns the generator's cost.
 */
const MAX_FRAMES = 200_000;
let frames = 0;
while (!generation.ready && generation.failed === null && frames < MAX_FRAMES) {
  generation.advance(GENERATION_BUDGET_MS);
  frames += 1;
  await nextFrame();
}
if (generation.failed !== null) {
  console.error(`check:ground-claims: generation failed: ${generation.failed.message}`);
  process.exit(1);
}
if (!generation.ready) {
  console.error(`check:ground-claims: generation never finished in ${MAX_FRAMES} frames`);
  process.exit(1);
}
said.push(`park generated in ${frames} frames`);

const generatorRegistry = generation.groundClaims;

// ---------------------------------------------------------------------------
// Probe 1: the round-robin claimed the road, during generation, before any
// World existed. If this is empty the task never ran and every probe below
// would be measuring only the re-commit World makes.
// ---------------------------------------------------------------------------
const claimedDuringGeneration = generatorRegistry.claimsOf(ROAD_FEATURE);
if (claimedDuringGeneration.length === 0) {
  fouls.push(
    `nothing was claimed under the feature "${ROAD_FEATURE}" during generation — the ` +
      'roadCorridor scheduler task never committed, so the road takes no part in the ' +
      'round-robin and every probe below is only measuring World',
  );
} else {
  said.push(
    `the round-robin claimed ${claimedDuringGeneration.length} corridor run(s) for ` +
      `"${ROAD_FEATURE}" before any World existed`,
  );
}

// ---------------------------------------------------------------------------
// Now the World. It must take the generator's registry out of the letterbox.
// ---------------------------------------------------------------------------
const { buildHeadlessPark } = await import('./park-harness.mts');
const park = buildHeadlessPark();
const worldRegistry = park.world.groundClaims;

// ---------------------------------------------------------------------------
// Probe 2: only declared production placers have claimed ground, in the order
// they are declared to commit in, and every claim the road made is a corridor.
//
// **What this covers, honestly**: the list below is the whole roster of
// placers. Step 1 asserted `[road]` alone; step 2 widened it to `[road,
// railRace]`; the backtracking rework widened it to all fourteen. The next
// placer widens it again the same way, by hand — a check that quietly accepts
// more than it was written for is how the next agent inherits a false belief.
//
// Proved red both ways at the commit that widened it, against the canonical
// seed's registry `[layout, cruiser, train, slide, crossings, pathGraph, road,
// fountain, walls, trees, bushes, lamps, railRace]`: dropping `'lamps'` from
// the roster fouls it as an undeclared placer, and swapping `'walls'` and
// `'trees'` in the roster fouls `trees` as committing out of order.
//
// Re-proved the same two ways when `'stalls'` was added: dropping it fouls
// `stalls` as an undeclared placer, and moving it after `'fountain'` fouls it
// as committing out of order. This probe caught the stalls feature the first
// time it was ever able to run — it had been blocked by the `railRace/hazards.ts`
// module-scope TDZ until #682 — which is the whole argument for a roster
// written out by hand.
// ---------------------------------------------------------------------------
// One rail race at two scales is one feature — see `src/world/railRace/feature.ts`.
//
// **Widened for the backtracking rework**, which is what a "later step has
// added a placer" looks like. Every park feature now decides through a
// `FeatureBuilder` in one of two `ParkSolve` drivers, and each of them claims
// ground: the plan solve (`world/parkPlan.ts`) runs during generation, then the
// world solve (`world/worldPhase.ts`) runs inside the `World` constructor. So
// the list below is those two drivers' build orders, concatenated — written out
// by hand, deliberately, rather than read back off either driver, because a
// probe that asks the code under test what to expect cannot fail.
//
// **Why this is a subsequence test and not an equality test, and what that
// costs.** A placer that legitimately places *nothing* commits nothing and so
// does not appear: on the canonical seed `fairyLights` builds 0 poles, because
// the fairy ring (radius 13.5 round the plaza) lands exactly on the main loop,
// so every pole is "on a path" and skipped. That is pre-existing and true on
// the base too. Asserting exact equality would therefore fail on a seed for a
// reason that is not a fault, and asserting nothing would accept a stranger.
// So: **no feature may appear that is not on the list, and the ones that do
// appear must be in the list's order** — an unknown placer and a placer
// committing out of order are both still fouls. The price is that this probe
// cannot see a placer that has silently stopped claiming anything at all, so it
// says on every run which declared placers committed nothing, by name.
const EXPECTED_FEATURES = [
  // world/parkPlan.ts's coarse builders, in order.
  'layout',
  'cruiser',
  'train',
  // **Siblings: one tier, any order among themselves.** All three depend only
  // on layout/cruiser/train and on none of each other, and the solver is
  // round-robin: a sibling refused on its first draws lets the others commit
  // first. This list once fixed them as slide, crossings, railRaceBars — what
  // the canonical seed happened to do because railRaceBars was refused for its
  // first seven draws there — and the next park on which railRaceBars placed
  // first time (#708, seed 5 restart 1) "committed out of order" with nothing
  // wrong. Committing ahead of an earlier *tier* is still a foul.
  'railRaceBars',
  'slide',
  'crossings',
  'pathGraph',
  ROAD_FEATURE,
  // `World` claims her walk from the end of the Sky Cruiser's path to its
  // station's stairs as soon as the coaster is built — before the world phase
  // plants anything, so the scenery keeps off it as off any walkable claim.
  CRUISER_WALK_FEATURE,
  // `World` claims the rollercoaster's and the log flume's plots (#1073) just
  // before the world phase, so nothing is planted on them.
  'thrillRides',
  // world/worldPhase.ts's builders, in order.
  //
  // **`stalls` is first, and it is new.** Until the stalls feature builder
  // (`world/stallsFeature.ts`) landed, a booth was the one thing in the park
  // that put something on the ground without claiming it: its spot came from
  // the layout, its body became four wall colliders, and the registry never
  // heard of it — so nothing could ever name a stall as the thing in its way.
  // It claims now (four wall capsules per booth plus its stand spot), which is
  // exactly the "a later step has added a placer" this roster's own comment
  // asks to be widened by hand for.
  'stalls',
  'fountain',
  'walls',
  // The lawns kept for the balloon and the fireworks' picnic (`procgen/world/keptLawns.ts`).
  'hotAirBalloon',
  'fireworksPicnic',
  'trees',
  'bushes',
  'fairyLights',
  'lamps',
  RAIL_RACE_FEATURE,
  // `World` stands the statue's spotlights (`world/StatueLights.ts`) once all of
  // the above is there, where nothing else has claimed.
  'statueLights',
];
const features = worldRegistry.committedFeatures();
const strangers = features.filter((feature) => !EXPECTED_FEATURES.includes(feature));
if (strangers.length > 0) {
  fouls.push(
    `the registry on the built park holds feature(s) [${strangers.join(', ')}] that are not ` +
      `declared placers — the declared list, in commit order, is [${EXPECTED_FEATURES.join(', ')}]. ` +
      'If a later step has added a placer, widen this probe deliberately rather than deleting it',
  );
}
/** Features with no ordering among themselves (see the list above): each takes its tier's first index. */
const SIBLINGS: readonly (readonly string[])[] = [['railRaceBars', 'slide', 'crossings']];
const tierOf = (feature: string): number => {
  const group = SIBLINGS.find((siblings) => siblings.includes(feature));
  return Math.min(...(group ?? [feature]).map((name) => EXPECTED_FEATURES.indexOf(name)));
};
let previous = -1;
const outOfOrder: string[] = [];
for (const feature of features) {
  if (!EXPECTED_FEATURES.includes(feature)) continue;
  const at = tierOf(feature);
  if (at < previous) outOfOrder.push(feature);
  previous = Math.max(previous, at);
}
if (outOfOrder.length > 0) {
  fouls.push(
    `these placers committed out of the declared build order: [${outOfOrder.join(', ')}] — ` +
      `the registry holds [${features.join(', ')}] against a declared order of ` +
      `[${EXPECTED_FEATURES.join(', ')}]. Commit order is load-bearing: a feature that claims ` +
      'ground before the one it was meant to defer to has skipped the negotiation',
  );
}
// A placer that commits an empty list is in `committedFeatures()` and holds no
// ground: counted as covered until 26 Dec 2026, when the big rides' claims were
// taken out to see this check go red and it passed.
const silent = EXPECTED_FEATURES.filter((feature) => worldRegistry.claimsOf(feature).length === 0);
said.push(
  `${EXPECTED_FEATURES.length - silent.length} of ${EXPECTED_FEATURES.length} declared placers hold ground, in ` +
    `declared order` +
    (silent.length === 0
      ? ' — every declared placer is covered on this seed'
      : `; this probe asserts NOTHING about [${silent.join(', ')}], which claimed nothing at ` +
        'all on this seed (a placer that places nothing is indistinguishable here from one that ' +
        'has silently stopped claiming)'),
);

// Probe 2a: the rollercoaster and the log flume hold the plots the layout gave
// them, so nothing is planted there (#1073).
{
  const { PARK_LAYOUT } = await import('../src/world/parkLayout.ts');
  const held = worldRegistry.claimsOf('thrillRides');
  const plots = (['fastCoaster', 'logFlume'] as const).flatMap((id) => {
    const plot = PARK_LAYOUT.entries.get(id);
    return plot ? [{ id, plot }] : [];
  });
  for (const { id, plot } of plots) {
    const covered = held.some(({ shape: s }) => s.shape === 'disc' && Math.hypot(s.x - plot.x, s.z - plot.z) + plot.boundingRadius <= s.radius + 1e-6);
    if (!covered) {
      fouls.push(
        `${id} stands on a plot ${plot.boundingRadius.toFixed(1)} m round at (${plot.x.toFixed(1)}, ${plot.z.toFixed(1)}) and none of the ` +
          `${held.length} claim(s) under "thrillRides" covers it, so scenery may be planted on the ride`,
      );
    }
  }
  said.push(plots.length > 0 ? `the plots of ${plots.map(({ id }) => id).join(' and ')} are asked for in the registry` : 'this park has neither big ride: probe 2a asserts NOTHING');
}
const roadClaims = worldRegistry.claimsOf(ROAD_FEATURE);
const notCorridor = roadClaims.filter((claim) => claim.kind !== 'corridor');
if (notCorridor.length > 0) {
  fouls.push(
    `the road committed ${notCorridor.length} claim(s) that are not corridors ` +
      `(${notCorridor.map((c) => c.kind).join(', ')}) — a road is a thing that travels, so ` +
      'paths and stand spots must be welcome on it and only a declared crossing may cross it',
  );
}
said.push(
  `the built park's registry holds ${roadClaims.length} corridor run(s) for "${ROAD_FEATURE}" ` +
    '(one per pair of the arc\'s own stations, plus the gateway approach: a capsule is a ' +
    'straight segment, and the kerb is a curve)',
);

// ---------------------------------------------------------------------------
// Probe 2b: the re-commit is load-bearing, and this says by how much.
//
// The road's spur stops where the plaza's paving starts, and paving is
// published by `buildPaths()` INSIDE `new World(...)` — after every scheduler
// rung has run. So the round-robin's claim honestly runs the spur the whole way
// in, and `World` refines it once there is a park to measure against. If these
// two ever print the same number on every seed, the re-commit has become
// decorative and this probe is the thing that will say so.
// ---------------------------------------------------------------------------
{
  // Paired by the owner's own index rather than by guessing an axis off the
  // geometry: `entranceRoadSegments()` names the runs, and claim `i` is
  // segment `i` because `entranceRoadClaims()` maps one to one over it. A
  // geometric guess quietly stops finding the spur the moment anything moves,
  // which is exactly when this probe matters most.
  const spurIndex = entranceRoadSegments().findIndex((s) => s.name === 'entrance-gateway-path');
  const spurAtGeneration = claimedDuringGeneration[spurIndex]?.shape as Capsule | undefined;
  const spurAtBuild = roadClaims[spurIndex]?.shape as Capsule | undefined;
  if (!spurAtGeneration || !spurAtBuild) {
    fouls.push('no gateway spur was claimed at one of the two moments — nothing to compare');
  } else {
    said.push(
      `the gateway spur ran to z=${spurAtGeneration.z2.toFixed(2)} when the round-robin claimed ` +
        `it (no paving published yet) and to z=${spurAtBuild.z2.toFixed(2)} once Garden had ` +
        'drawn the paths — the re-commit is what makes the registry describe the drawn road',
    );
    if (spurAtBuild.z2 < spurAtGeneration.z2) {
      fouls.push(
        `the built road's spur (z=${spurAtBuild.z2.toFixed(2)}) reaches FURTHER in than the ` +
          `ground the round-robin claimed (z=${spurAtGeneration.z2.toFixed(2)}). The ` +
          'generation-time claim is meant to be the conservative one; a placer that negotiated ' +
          'against it could have taken ground the road then took back',
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Probe 3: ONE instance. World took the generator's registry; it did not make
// a second one.
// ---------------------------------------------------------------------------
if (worldRegistry !== generatorRegistry) {
  fouls.push(
    "the World's claims registry is NOT the object the generator claimed against — it made its " +
      'own, so everything the round-robin negotiated was silently discarded. Check that ' +
      "`groundClaimsPrewarm.ts`'s letterbox was filled before `new World(...)` and that nothing " +
      'took it first',
  );
} else {
  said.push("World's registry is identically the generator's (===), not a second instance");
}

// ---------------------------------------------------------------------------
// Probe 4: the claim IS the owner's output. No tolerance — byte equality of
// every number, because these must come from the same call, not from two
// calculations that agree to some number of places.
// ---------------------------------------------------------------------------
const asKey = (claim: Claim): string => {
  const s = claim.shape;
  if (s.shape !== 'capsule') return `${claim.kind}:disc(${s.x},${s.z},${s.radius})`;
  return `${claim.kind}:capsule(${s.x1},${s.z1},${s.x2},${s.z2},${s.halfWidth})`;
};
const fromOwner = entranceRoadClaims();
const ownerKeys = fromOwner.map(asKey);
const registryKeys = roadClaims.map(asKey);
if (ownerKeys.length !== registryKeys.length || ownerKeys.some((k, i) => k !== registryKeys[i])) {
  fouls.push(
    'the road corridor in the registry is NOT what `entranceRoadClaims()` returns:\n' +
      `    registry: ${registryKeys.join('  ')}\n` +
      `    owner:    ${ownerKeys.join('  ')}\n` +
      '    They must be the same call, not two definitions kept in step by hand',
  );
} else {
  // Summarised, not listed. The arc is sampled at its own station spacing, so
  // this is 143 capsules on the canonical seed; printing them all buried every
  // other line of this check's output. The equality above is over the whole
  // list — what is printed is evidence of the shape of it, not the comparison.
  said.push(
    `the registry's corridor is byte-identical to entranceRoadClaims(), all ${ownerKeys.length} ` +
      `run(s) — first ${ownerKeys[0]}, last ${ownerKeys[ownerKeys.length - 1]}`,
  );
}

// ---------------------------------------------------------------------------
// Probe 5: the owner's output IS the road that was drawn.
//
// Probe 4 proves the registry and the owner agree; on its own that would be
// satisfied by an owner nothing draws from. This measures the **ribbons in the
// scene**, vertex by vertex, against the claims' own geometry.
//
// **It used to be a bounding-box comparison, and #498's curve ended that.**
// When the road was two axis-aligned runs, "the claim is the ribbon" could be
// settled by comparing four numbers. The bounding box of an arc is mostly
// ground the arc does not hold, so on a curve that comparison measures a
// different shape — and it would have gone on passing while saying so. The
// measurement now lives in `road-ribbon-measure.mts`, shared with the procgen
// invariant that asks the same question on every other pool seed, and its
// header sets out why exactly one of the two directions is an equality.
// ---------------------------------------------------------------------------
park.scene.updateMatrixWorld(true);
const segments = entranceRoadSegments();
const ribbons = collectRoadRibbons(park.scene, segments);
const measurement = measureRoadRibbons(segments, roadClaims, ribbons);
fouls.push(...measurement.fouls);
if (measurement.verticesTested === 0) {
  fouls.push(
    'no ribbon vertices were tested at all, so probe 5 proved nothing — the road claims ground ' +
      'and nothing was found drawn on it',
  );
}
said.push(
  `${measurement.runsMeasured} of ${roadClaims.length} claimed runs are backed by a drawn ` +
    `ribbon, over ${ribbons.length} mesh(es) and ${measurement.verticesTested} vertices; the ` +
    `worst any drawn vertex lies outside every claim is ${measurement.worstOutside.toExponential(2)} m ` +
    `(${measurement.worstOutsideNote}) against a float32 slack of ${FLOAT32_SLACK}`,
);
said.push(
  `the claim reaches at most ${measurement.worstOvershoot.toFixed(3)} m past the ribbon at a run's ` +
    `own end (${measurement.worstOvershootNote}) — reported, not thresholded: the gateway ` +
    "approach's claim is deliberately the envelope round a staircase of trimmed columns",
);

// ---------------------------------------------------------------------------
for (const line of said) console.log(`  ${line}`);
if (fouls.length > 0) {
  console.error(`\ncheck:ground-claims FAILED — ${fouls.length} problem(s):`);
  for (const foul of fouls) console.error(`  - ${foul}`);
  process.exit(1);
}
console.log('\ncheck:ground-claims passed');
