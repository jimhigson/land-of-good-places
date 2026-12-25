/**
 * `LGP_PROCS`' shared pool (`scripts/lib/parkFiles.mts`), with scripted
 * attempts (no park is built): several seeds through one pool get exactly the
 * sequential loop's answer and log, never more than `slots` attempts at once.
 */
import { describe, expect, it } from 'vitest';

const LOOP = '../../scripts/lib/acceptedPark.mts';
const FILES = '../../scripts/lib/parkFiles.mts';

type Attempt = (seed: number, restart: number, signal?: { readonly aborted: boolean }) => Promise<unknown>;
interface Modules {
  acceptPark(seed: number, options: { attempt: Attempt; lanes?: number }): Promise<{ restart: number; attempts: { restart: number }[] }>;
  pooled(slots: number, attempt: Attempt): Attempt;
}

/** The first restart each seed passes at; later ones pass too, and finish sooner. */
const ANSWERS: Readonly<Record<number, number>> = { 0: 0, 1: 7, 5: 20, 6: 3 };

const verdict = (seed: number, restart: number): unknown => {
  const passes = restart >= (ANSWERS[seed] ?? 0);
  return {
    seed,
    restart,
    built: true,
    accepted: passes,
    broken: null,
    failures: passes ? [] : [{ measure: 'm', count: 1, first: [`restart ${restart}`] }],
    measuresAsked: 1,
    cpuMs: { build: 0, invariants: 0, checks: 0, findings: 0 },
    wallMs: 0,
    backtracking: { plan: null, world: null },
  };
};

describe('one pool of attempts shared by every seed', () => {
  it('gives every seed the restart and the log the sequential loop gives it', async () => {
    const { acceptPark } = (await import(/* @vite-ignore */ LOOP)) as Modules;
    const { pooled } = (await import(/* @vite-ignore */ FILES)) as Modules;
    const seeds = Object.keys(ANSWERS).map(Number);
    let running = 0;
    let most = 0;
    let ran = 0;
    const attempt = pooled(3, async (seed, restart) => {
      running += 1;
      ran += 1;
      most = Math.max(most, running);
      // Later restarts finish first.
      for (let turn = 0; turn < 40 - restart; turn += 1) await Promise.resolve();
      running -= 1;
      return verdict(seed, restart);
    });
    const together = await Promise.all(seeds.map((seed) => acceptPark(seed, { attempt, lanes: 3 })));
    const alone = [];
    for (const seed of seeds) alone.push(await acceptPark(seed, { attempt: async (s, r) => verdict(s, r) }));
    const plain = (found: { restart: number; attempts: unknown[] }) => ({ restart: found.restart, attempts: found.attempts });
    expect(together.map(plain)).toEqual(alone.map(plain));
    expect(together.map((found) => found.restart)).toEqual(seeds.map((seed) => ANSWERS[seed]));
    expect(most).toBe(3);
    // Every attempt that had to run, and at most two past each answer.
    const needed = seeds.reduce((sum, seed) => sum + (ANSWERS[seed] ?? 0) + 1, 0);
    expect(ran).toBeGreaterThanOrEqual(needed);
    expect(ran).toBeLessThanOrEqual(needed + 2 * seeds.length);
  });

  it('lets an answered seed go at once, without waiting for a slot to turn its queued attempts away', async () => {
    const { acceptPark } = (await import(/* @vite-ignore */ LOOP)) as Modules;
    const { pooled } = (await import(/* @vite-ignore */ FILES)) as Modules;
    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const attempt = pooled(1, async (seed, restart) => {
      if (seed === 1) await held;
      return verdict(seed, seed === 1 ? 7 : restart);
    });
    // Seed 0's restart 0 has the only slot; its restart 1 and seed 1 wait.
    // Seed 1 gets the slot next and keeps it: seed 0 must not wait for that.
    const answered = acceptPark(0, { attempt, lanes: 2 });
    const slow = attempt(1, 0);
    expect((await answered).restart).toBe(0);
    release();
    await slow;
  }, 5_000);
});
