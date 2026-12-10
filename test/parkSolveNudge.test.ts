import { describe, expect, it } from 'vitest';
import { NUDGE_LADDER, refusal, type Advance, type FeatureBuilder, type Nudge, type Refusal } from '../procgen/boot/featureBuilder';
import { GroundClaims } from '../src/boot/groundClaims';
import { DEFAULT_SOLVE_BUDGET, ParkSolve, ParkSolveExhausted } from '../procgen/boot/parkSolve';

/**
 * **Rung 0: a small move comes before a fresh draw** — Jim, 10 Dec 2026:
 * *"small adjustments can fix it as it goes"*. Pure and fast, no park: each
 * case is a synthetic set of builders whose refusal a nudge can answer (or
 * cannot), and asserts which rung answered it.
 *
 * Red proof, run against the driver before rung 0 (a3aa8a09's
 * `parkSolve.ts` with this file unchanged): 6 failed of 6. The first three
 * on behaviour — the refused candidate is retried at a new attempt, the root
 * is redrawn rather than moved, no step is ever passed; the last three only
 * because `stats.nudges` and its kin do not exist there ("expected undefined
 * to be +0").
 */

function drain(solve: ParkSolve): unknown {
  try {
    for (const _ of solve.run()) {
      // drained
    }
  } catch (error) {
    return error;
  }
  return null;
}

/** Places once; records the attempt and nudge step it was placed at; offers `offer(cause)` nudges. */
function nudgeable(
  name: string,
  deps: readonly string[],
  opts: { supply: number; offer: (cause: Refusal) => number; accept?: (attempt: number, nudge: Nudge | undefined) => boolean },
): FeatureBuilder & { placedAt: { attempt: number; step: number }[]; advances: number } {
  let placed = false;
  const builder = {
    name,
    deps,
    advances: 0,
    placedAt: [] as { attempt: number; step: number }[],
    *advance(attempt: number, nudge?: Nudge): Generator<number, Advance, void> {
      builder.advances += 1;
      if (placed) return 'done';
      if (opts.accept && !opts.accept(attempt, nudge)) {
        return refusal(`${name}: a seam ${nudge?.step ?? 0} steps out`, { at: { x: 0, z: 0 } });
      }
      placed = true;
      builder.placedAt.push({ attempt, step: nudge?.step ?? 0 });
      return { claims: [], label: `attempt=${attempt} step=${nudge?.step ?? 0}` };
    },
    back() {
      placed = false;
    },
    supply: () => opts.supply,
    nudges: (cause: Refusal) => opts.offer(cause),
    reset() {
      placed = false;
    },
  };
  return builder;
}

describe('a refusal a small move answers', () => {
  it('is answered by nudging the same candidate, before any retry', () => {
    // Refused until it has been moved three steps; plenty of attempts on offer.
    const s = nudgeable('S', [], { supply: 5, offer: () => 8, accept: (_a, n) => (n?.step ?? 0) >= 3 });
    const solve = new ParkSolve(1, [s], new GroundClaims());
    expect(drain(solve)).toBeNull();
    expect(s.placedAt).toEqual([{ attempt: 0, step: 3 }]);
    expect(solve.stats.retries).toBe(0);
    expect(solve.stats.nudges).toBe(3);
    expect(solve.stats.placedNudged).toBe(1);
    expect(solve.trace).toContain('placed S#0 attempt=0 nudge=3 attempt=0 step=3');
  });

  it('re-places the decision an unwind reaches nudged, before redrawing it — even decision zero', () => {
    // B blames the root until the root has been moved twice.
    const root = nudgeable('root', [], { supply: 100, offer: () => 8 });
    let rootStep = 0;
    const b: FeatureBuilder = {
      name: 'B',
      deps: ['root'],
      // eslint-disable-next-line require-yield
      *advance(): Generator<number, Advance, void> {
        rootStep = root.placedAt.at(-1)?.step ?? 0;
        if (rootStep < 2) return refusal('B: the root is a few mm off', { consumed: ['root'], at: { x: 1, z: 1 } });
        return 'done';
      },
      back() {},
      supply: () => 1,
      reset() {},
    };
    const solve = new ParkSolve(2, [root, b], new GroundClaims());
    expect(drain(solve)).toBeNull();
    // The same draw of the root (attempt 0), moved twice — never redrawn.
    expect(root.placedAt).toEqual([
      { attempt: 0, step: 0 },
      { attempt: 0, step: 1 },
      { attempt: 0, step: 2 },
    ]);
    expect(solve.stats.decisionZero).toBe(0);
    expect(solve.stats.decisionZeroNudges).toBe(2);
    expect(solve.trace.filter((line) => line.includes('DECISION-ZERO-NUDGE'))).toHaveLength(2);
  });

  it('the nudge each step asks is the ladder, centimetres first', () => {
    const seen: number[] = [];
    const s = nudgeable('S', [], {
      supply: 1,
      offer: () => 16,
      accept: (_a, n) => {
        if (n) seen.push(n.distance);
        return (n?.step ?? 0) >= 16;
      },
    });
    expect(drain(new ParkSolve(3, [s], new GroundClaims()))).toBeNull();
    expect(seen).toEqual(NUDGE_LADDER.slice(0, 16).map((m) => m.distance));
    expect(seen[0]).toBe(0.01);
    expect(seen.at(-1)).toBe(0.02);
  });
});

describe('a refusal a small move cannot answer', () => {
  it('the control: a builder offering no nudge for this cause goes straight to retry', () => {
    const s = nudgeable('S', [], { supply: 5, offer: () => 0, accept: (attempt) => attempt >= 2 });
    const solve = new ParkSolve(4, [s], new GroundClaims());
    expect(drain(solve)).toBeNull();
    expect(s.placedAt).toEqual([{ attempt: 2, step: 0 }]);
    expect(solve.stats.nudges).toBe(0);
    expect(solve.stats.retries).toBe(2);
  });

  it('walks the offered steps once per attempt, then retries — nudges are bounded per attempt', () => {
    const s = nudgeable('S', [], { supply: 3, offer: () => 4, accept: (attempt) => attempt >= 2 });
    const solve = new ParkSolve(5, [s], new GroundClaims());
    expect(drain(solve)).toBeNull();
    expect(s.placedAt).toEqual([{ attempt: 2, step: 0 }]);
    // Four steps on attempt 0, four on attempt 1, then attempt 2 places un-nudged.
    expect(solve.stats.nudges).toBe(8);
    // 5 + 5 refused, 1 placed, 1 'done'.
    expect(s.advances).toBe(12);
  });

  it('still ends: a refusal no nudge or redraw answers spends the same budgets and is named', () => {
    const root = nudgeable('root', [], { supply: 1_000_000, offer: () => NUDGE_LADDER.length });
    const b: FeatureBuilder = {
      name: 'B',
      deps: ['root'],
      // eslint-disable-next-line require-yield
      *advance(): Generator<number, Advance, void> {
        return refusal('B: never satisfied', { consumed: ['root'] });
      },
      back() {},
      supply: () => 1,
      reset() {},
    };
    const solve = new ParkSolve(6, [root, b], new GroundClaims());
    const error = drain(solve);
    expect(error).toBeInstanceOf(ParkSolveExhausted);
    expect((error as ParkSolveExhausted).budget).toBe('decision-zero-per-feature');
    // Every nudge of the root was an unwind charged to B, so B's budgets bound it exactly as before.
    expect(solve.stats.unwindsByFeature['B']).toBe(DEFAULT_SOLVE_BUDGET.unwindsPerFeature);
    expect(solve.stats.escalationsByFeature['B']).toBe(DEFAULT_SOLVE_BUDGET.decisionZeroPerFeature);
    // Each of B's unwinds re-placed the root nudged or redrew it; each escalation redrew it.
    expect(solve.stats.decisionZeroNudges + solve.stats.decisionZero).toBe(
      DEFAULT_SOLVE_BUDGET.unwindsPerFeature + DEFAULT_SOLVE_BUDGET.decisionZeroPerFeature,
    );
    expect(solve.stats.decisionZeroNudges).toBeGreaterThan(0);
  });
});
