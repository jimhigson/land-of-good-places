import { describe, expect, it } from 'vitest';
import type { FeatureBuilder } from '../procgen/boot/featureBuilder';
import { shippedPlan } from './shippedPlan';

/**
 * **A road refusal nothing can answer ends the plan solve — red, named, and
 * soon — instead of hanging it.**
 *
 * The mutation: `barSlotWithNoSupportRoom` never finds room (it always names
 * slot 7), injected through `planSolver.ts`'s test seam. The road builder then
 * refuses on every layout, naming `railRaceBars`, and no redraw can answer it.
 * Before the driver's budgets that solve walked the product of every
 * decision's supply: seed 15 restart 0 spent 480 s on 38 layout redraws and 18
 * identical road refusals and was nowhere near an end (fix/sb-bounded).
 *
 * The driver, its budgets, the duck-bar builder and the road builder are the
 * real ones, on a real shipped park. Everything else is **replayed** from the
 * park file rather than searched: each offers as many attempts as the real
 * builder starts with, and every attempt is the shipped decision. So the
 * search for a railway cannot spend the time, or the step budget, before the
 * road is asked — which is what made this test go stale six times, the last
 * on 25 Dec 2026 (seed 1 restart 5: 24,000,000 train and slide steps, 548 s).
 *
 * The road's budget is tightened to two unwinds and one decision-zero redraw.
 * `parkSolveBounded.test.ts` proves the default budgets, without a park.
 */
await shippedPlan(1);
const { createPlanSolver, setParkPlanSeams, parkSolveStats, parkSolveTrace } = await import('../procgen/world/planSolver');
const { ParkSolveExhausted } = await import('../procgen/boot/parkSolve');

/** Unwinds the road may cause before its next refusal goes to decision zero. */
const ROAD_UNWINDS = 2;
/** Decision-zero redraws the road may then cause before the attempt fails. */
const ROAD_ESCALATIONS = 1;
/** The builders this test is about; the rest are replayed. */
const REAL = new Set(['railRaceBars', 'road']);

/** `real`, answering at once with the decision the park file already holds. */
function replayed(real: FeatureBuilder): FeatureBuilder {
  const supply = real.supply();
  let placed = false;
  const undo = (): void => {
    placed = false;
  };
  return {
    name: real.name,
    deps: real.deps,
    // eslint-disable-next-line require-yield -- a builder is a generator; this one has nothing to search
    *advance() {
      if (placed) return 'done';
      placed = true;
      return { claims: [], label: 'replayed' };
    },
    back: undo,
    reset: undo,
    supply: () => supply,
  };
}

describe('the plan solve, with no duck bar ever finding trestle room', () => {
  it('ends as a failed attempt within its budget, the road having spent its unwinds', () => {
    let asked = 0;
    setParkPlanSeams({
      barSlotWithNoSupportRoom: () => {
        asked += 1;
        return 7;
      },
      budget: { byFeature: { road: { unwindsPerFeature: ROAD_UNWINDS, decisionZeroPerFeature: ROAD_ESCALATIONS } } },
      builders: (real) => real.map((builder) => (REAL.has(builder.name) ? builder : replayed(builder))),
    });
    let thrown: unknown = null;
    try {
      const run = createPlanSolver().run();
      while (!run.next().done);
    } catch (error) {
      thrown = error;
    } finally {
      setParkPlanSeams(undefined);
    }
    const stats = parkSolveStats();
    const trace = parkSolveTrace();
    process.stderr.write(
      `railRaceRoadBounded: exhausted=${stats?.exhausted?.split(' — ')[0] ?? 'null'} turns=${stats?.turns} ` +
        `unwinds=${stats?.unwinds} decision-zero=${stats?.decisionZero} road-unwinds=${stats?.unwindsByFeature['road']} ` +
        `road-refusals=${trace.filter((line) => line.startsWith('refused road#')).length}\n`,
    );

    // Red, not hung and not a crash: the driver's own exhaustion.
    expect(thrown).toBeInstanceOf(ParkSolveExhausted);
    expect(stats?.exhausted).toMatch(
      new RegExp(`^decision-zero-per-feature: road still refuses after its ${ROAD_UNWINDS} unwinds and ${ROAD_ESCALATIONS} decision-zero redraws`),
    );
    // The real road builder asked, and refused naming the bars, until its budget ended the attempt.
    const roadRefusals = trace.filter((line) => line.startsWith('refused road#0') && line.includes('consumed=railRaceBars'));
    expect(roadRefusals.length).toBe(asked);
    expect(stats?.unwindsByFeature['road']).toBe(ROAD_UNWINDS);
    expect(trace.filter((line) => line.startsWith('unwind to railRaceBars#0') && line.includes('for road:')).length).toBe(ROAD_UNWINDS);
    expect(trace.filter((line) => line.includes('DECISION-ZERO') && line.includes('road spent')).length).toBe(ROAD_ESCALATIONS);
  });
});
