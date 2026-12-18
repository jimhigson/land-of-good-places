import { beforeAll, describe, expect, it } from 'vitest';

/**
 * **The Rail Race's plan refuses where it used to accept a failure, and its
 * world-phase builder refuses where it used to throw.** Each was a generator
 * quietly keeping a result it had just found wrong — the arch on the station's
 * bearing with nowhere clear, the exit at its nearest unclear try — or a
 * refusal by the road turned into a crash. These hold each answer to the
 * refusal, on a real planned park (seed 12, restart 3: given explicitly, so no
 * acceptance loop runs).
 *
 * Seed 12 restart 3, not seed 15 restart 0: only the plan is solved here, and
 * seed 15 restart 0's plan redraws its layout 34 times on the way (~540 s,
 * over the 240 s hook timeout), while seed 12 restart 3's redraws it once
 * (~20 s). Every clause below asks only a solved plan — its booth, its rings,
 * its road — so any seed whose plan solves exercises the same code; this is
 * just the cheapest one measured (fix/sb-rrtest).
 */
// Seed 3 restart 7 since the Library's plot (#716): the shipped park with the
// fastest plan at that source (35.1 s searched on CI, run 38558411242; seed
// 10 restart 0, the pin before it, now plans in ~290 s, over the 240 s hook).
// Pinned parks go stale when the park changes — see
// `railRaceRoadBounded.test.ts` for how to re-pick one.
//
// Seed 10 restart 4 since the arcade (#791, PR #792). Its plot moved every
// layout, and seed 3 restart 7 stopped being a shipped park: seed 3 ships
// restart 0. Its plan, solved live as vitest does, spent the solver's
// 40,000,000-step pieces budget, with the train still searching (CI run
// 46939609020). Seed 10 restart 4 is the shipped park with the fastest plan at
// this source (3.2 s searched, under load). It is also the pin
// `railRaceRoadBounded.test.ts` measured best: 26 turns, 0 decision-zero, 3.0 s.
//
// Seed 1 restart 5 since the planet's warp (Decision 13, PR #921): bending the
// castle moved seed 10 restart 4's live plan, and this file went from 94 s to
// 221 s on CI (run 49536333631, 19 s under the hook). Seed 1 restart 5 is
// `railRaceRoadBounded.test.ts`'s new pin: 7 tests in 10 s, locally.
process.env['LGP_SEED'] = '1';
process.env['LGP_PARK_RESTART'] = '5';
// Through a variable, as the other tests reach Node-only scripts, so the test
// project's typecheck does not follow it (`test/node-env.d.ts`).
const HEADLESS_CANVAS = '../scripts/headless-canvas.mjs';
await import(/* @vite-ignore */ HEADLESS_CANVAS);
// The park is solved here, in tooling: the solver lives in procgen/ (#705).
await import('../procgen/install.ts');
const { solveParkPlanNow } = await import('../src/world/parkPlan');
const { archStation, planExit } = await import('../procgen/world/railRace/plan');
const { RAIL_RACE_PLAN } = await import('../src/world/railRace/plan');
const { barSlotWithNoSupportRoom, TrestleRefusal } = await import('../procgen/world/railRace/trestleSearch');
const { HAZARD_LAYOUT } = await import('../src/world/railRace/simulate');
const { entranceRoadClaims } = await import('../src/world/entrance/roadCorridor');
const { railRaceBuilder } = await import('../procgen/world/worldPhaseSolver');
const { GroundClaims } = await import('../src/boot/groundClaims');

beforeAll(() => {
  solveParkPlanNow();
});

describe('the finish arch', () => {
  it('stands at a clear station on the planned park (the control)', () => {
    expect(archStation({ x: RAIL_RACE_PLAN.exitX, z: RAIL_RACE_PLAN.exitZ }, [], 0).at).not.toBeNull();
  });

  it('refuses — no station, naming who refused — when nothing on the ring is clear', () => {
    const everywhere = { x: 0, z: 0, radius: 1e5, owner: 'cruiser' };
    const arch = archStation({ x: RAIL_RACE_PLAN.exitX, z: RAIL_RACE_PLAN.exitZ }, [everywhere], 0);
    expect(arch.at).toBeNull();
    expect(arch.decidedBy).toEqual(['layout', 'cruiser']);
  });
});

describe('the exit', () => {
  it('takes the foot of the station\'s stairs on the planned park (the control)', () => {
    expect('exitX' in planExit()).toBe(true);
  });

  it('refuses when the foot of the stairs is refused, instead of handing it back anyway', () => {
    const exit = planExit(() => true);
    expect('refused' in exit).toBe(true);
  });
});

describe('trestle room for every duck bar', () => {
  it('is there on both rings of the planned park, the walk-past one against the real road', () => {
    const road = entranceRoadClaims().filter((claim) => claim.kind === 'corridor');
    expect(barSlotWithNoSupportRoom(RAIL_RACE_PLAN.walkPastRing, HAZARD_LAYOUT, road)).toBeNull();
    expect(barSlotWithNoSupportRoom(RAIL_RACE_PLAN.raceRing, HAZARD_LAYOUT, [])).toBeNull();
  });
});

describe("the world phase's rail race builder", () => {
  it('refuses a support refused by the road alone, naming the road, rather than throwing', () => {
    const builder = railRaceBuilder(
      null as never,
      new GroundClaims(),
      () => {},
      () => {
        throw new TrestleRefusal(['road'], [], 'no support can stand for the duck bar at slot 7');
      },
    );
    const step = builder.advance(0).next();
    expect(step.done).toBe(true);
    expect(step.value).toMatchObject({ refused: true, blockers: ['road'] });
  });

  it('still throws what is not a refusal', () => {
    const builder = railRaceBuilder(null as never, new GroundClaims(), () => {}, () => {
      throw new TypeError('a bug');
    });
    expect(() => builder.advance(0).next()).toThrow(TypeError);
  });
});
