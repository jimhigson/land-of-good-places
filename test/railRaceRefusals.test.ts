import { describe, expect, it } from 'vitest';
import { shippedPlan } from './shippedPlan';

/**
 * **The Rail Race's plan refuses where it used to accept a failure, and its
 * world-phase builder refuses where it used to throw.** Each was a generator
 * quietly keeping a result it had just found wrong — the arch on the station's
 * bearing with nowhere clear, the exit at its nearest unclear try — or a
 * refusal by the road turned into a crash. These hold each answer to the
 * refusal, on a real planned park: the shipped one, read from its file
 * (`shippedPlan.ts` says why it is not searched for). Every clause asks only a
 * solved plan — its booth, its rings, its road — so any shipped park will do.
 */
await shippedPlan(1);
const { archStation, planExit } = await import('../procgen/world/railRace/plan');
const { RAIL_RACE_PLAN } = await import('../src/world/railRace/plan');
const { barSlotWithNoSupportRoom, TrestleRefusal } = await import('../procgen/world/railRace/trestleSearch');
const { HAZARD_LAYOUT } = await import('../src/world/railRace/simulate');
const { entranceRoadClaims } = await import('../src/world/entrance/roadCorridor');
const { railRaceBuilder } = await import('../procgen/world/worldPhaseSolver');
const { GroundClaims } = await import('../src/boot/groundClaims');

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
