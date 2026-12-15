import { describe, expect, it } from 'vitest';

/**
 * **A road refusal nothing can answer ends the plan solve — red, named, and
 * soon — instead of hanging it.**
 *
 * The mutation: `barSlotWithNoSupportRoom` never finds room (it always names
 * slot 7), injected through `parkPlan.ts`'s test seam rather than by editing
 * `track.ts`. The road builder then refuses on every layout, naming
 * `railRaceBars`, and no redraw can answer it. Before the driver's budgets
 * that solve walked the product of every decision's supply: seed 15 restart 0
 * spent 480 s on 38 layout redraws and 18 identical road refusals and was
 * nowhere near an end (fix/sb-bounded handoff). This test is the red proof
 * `railRaceRefusals.test.ts` lacked: the same mutation, and the solve must
 * finish as a `ParkSolveExhausted` — a failed attempt the root loop restarts.
 *
 * The road's budget alone is tightened through the same seam — two unwinds,
 * then no decision-zero redraw — so the test costs one layout's refusals
 * (21 s measured) rather than the default's worst case; every other feature
 * keeps the defaults, so the organic redraws this park makes on its own are
 * untouched and the failure is the road's. With one escalation allowed the
 * same run redraws the layout for the road (`DECISION-ZERO (budget: road
 * spent its 2 unwinds)`), then nine more times organically before the road
 * refuses again and ends it: 128 s, measured, too dear for the suite; that
 * rung is proved without a park in `parkSolveBounded.test.ts`, which also
 * proves the defaults bound this shape of failure.
 *
 * Red, measured (fix/sb-bounded): this file with the budget replaced by the
 * old driver's semantics (no per-feature or decision-zero cap) was still
 * solving at 436 s, past vitest's 240 s timeout — which cannot interrupt a
 * synchronous solve, so it had to be killed by hand. With the budget: 21 s,
 * 43 turns, 3 road refusals. The pinned restart is given explicitly, so no
 * acceptance loop runs: a park the accept loop ships, whose mutated solve
 * asks the road on its **first** layout — no organic decision-zero redraw
 * before the road's refusals end it.
 *
 * **This pin goes stale whenever the park changes**, and has four times: on
 * #708 (seed 12 restart 3, then seed 12 restart 2, then seed 1 restart 3,
 * each over vitest's 240 s once the park moved), and with the Library's plot
 * (#716), when seed 10 restart 0 — the pin since #708's band fix — went from
 * 43 turns to 179 (20 unwinds, 11 decision-zero redraws): 228 s on building's
 * CI (run 38569170320, under the 240 s by luck) and 398 s on the Library PR's
 * (run 38580957653, red). Re-picked at that source by **measuring the mutated
 * solve itself**, not the plain plan's search time, which is only a proxy:
 * the seven shipped parks with the fastest plans in that run's Parks logs,
 * run side by side locally — seed 3 restart 7: 61 turns, 0 decision-zero,
 * 25.2 s; seed 8 restart 1: 100 turns, 4, 31.4 s; seed 2 restart 3 (the
 * fastest plain plan, 55.2 s on CI): 47 turns, 2, 37.3 s; seed 10 restart 9:
 * 76 turns, 3, 54.0 s; seed 7 restart 5: 130 turns, 6, 57.7 s; seed 13
 * restart 6: 111 turns, 3, 67.5 s; seed 10 restart 0 (the control): 179 turns,
 * 11, 168.3 s. When it next times out, do the same: measure the candidates'
 * stderr lines below and take the one with the fewest decision-zero redraws.
 * `railRaceRefusals.test.ts` is pinned to the same park, for the same reason.
 *
 * **Re-picked for the arcade (#791, PR #792)**, the fifth time the pin has gone
 * stale. The arcade's plot moved every layout, and seed 3 restart 7 is no
 * longer a park this source ships: seed 3 ships restart 0. Its mutated solve
 * spent the solver's 40,000,000-step pieces budget before the road could end
 * it (`pieces: 40000000 steps without finishing`, CI run 46939609020). The
 * same way as before, the mutated solve was measured live on the shipped parks
 * with the fastest plans. Live means with no park file offered, as vitest
 * offers none. The results (turns, decision-zero, s):
 *   - seed 10 restart 4: 26, 0, 3.0
 *   - seed 0 restart 3: 42, 0, 3.9
 *   - seed 1 restart 5: 31, 0, 7.6
 *   - seed 8 restart 1: 77, 4, 12.3
 *   - seed 12 restart 5: 62, 2, 16.5
 *   - seed 3 restart 0: 52, 2, 17.2
 *   - seed 2 restart 3: 56, 2, 25.0
 * Seed 10 restart 4 has the fewest decision-zero redraws and is the cheapest.
 *
 * **Re-picked for the planet's warp (Decision 13, PR #921)**, the sixth time.
 * Bending the castle onto the planet moved seed 10 restart 4's live solve: its
 * mutated solve went from 113 turns (12 unwinds, 0 decision-zero; 104 s on a
 * sibling PR's CI, run 49533627678) to 242 (21, 3; 254 s on #921's, run
 * 49536333631, red at the 240 s timeout). Measured the same way, live, on the
 * shipped parks (turns, decision-zero, s, locally):
 *   - seed 1 restart 5: 31, 0, 13
 *   - seed 8 restart 1: 115, 3, 35
 *   - seed 14 restart 0: 65, 2, 48
 *   - seed 3 restart 2: 216, 2, 113
 *   - seed 0 restart 4: spent the train's 24,000,000-step pieces budget, 131
 * Seed 1 restart 5 has the fewest decision-zero redraws and is the cheapest —
 * 31 turns, as it was for the arcade: the warp did not move its solve.
 */
process.env['LGP_SEED'] = '1';
process.env['LGP_PARK_RESTART'] = '5';
// Through a variable, as the other tests reach Node-only scripts (`test/node-env.d.ts`).
const HEADLESS_CANVAS = '../scripts/headless-canvas.mjs';
await import(/* @vite-ignore */ HEADLESS_CANVAS);
// The park is solved here, in tooling: the solver and its seams live in procgen/ (#705).
await import('../procgen/install.ts');
const { solveParkPlanNow } = await import('../src/world/parkPlan');
const { setParkPlanSeams, parkSolveStats, parkSolveTrace } = await import('../procgen/world/planSolver');
const { ParkSolveExhausted } = await import('../procgen/boot/parkSolve');

/** Unwinds the road may cause before its next refusal goes to decision zero. */
const ROAD_UNWINDS = 2;
/** Decision-zero redraws the road may then cause before the attempt fails. */
const ROAD_ESCALATIONS = 0;

describe('the plan solve, with no duck bar ever finding trestle room', () => {
  it('ends as a failed attempt within its budget, the road having spent its unwinds', () => {
    setParkPlanSeams({
      barSlotWithNoSupportRoom: () => 7,
      budget: { byFeature: { road: { unwindsPerFeature: ROAD_UNWINDS, decisionZeroPerFeature: ROAD_ESCALATIONS } } },
    });
    let thrown: unknown = null;
    try {
      solveParkPlanNow();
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

    // Red, not hung and not a crash: the driver's own exhaustion, in the cause chain.
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).cause).toBeInstanceOf(ParkSolveExhausted);
    expect(stats?.exhausted).toMatch(
      new RegExp(`^decision-zero-per-feature: road still refuses after its ${ROAD_UNWINDS} unwinds and ${ROAD_ESCALATIONS} decision-zero redraws`),
    );
    // The road refused naming the bars, unwound them exactly its budget, and its next refusal ended the attempt.
    const roadRefusals = trace.filter((line) => line.startsWith('refused road#0') && line.includes('consumed=railRaceBars'));
    expect(roadRefusals.length).toBe(ROAD_UNWINDS + ROAD_ESCALATIONS + 1);
    expect(stats?.unwindsByFeature['road']).toBe(ROAD_UNWINDS);
    expect(trace.filter((line) => line.startsWith('unwind to railRaceBars#0') && line.includes('for road:')).length).toBe(ROAD_UNWINDS);
  });
});
