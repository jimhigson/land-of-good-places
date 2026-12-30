import { expect, test } from 'vitest';
import { stones } from '../scripts/lib/lateModels.mts';
import { bridgeShellModel } from '../src/art/models/bridgeShell.ts';
import { shippedPlan } from './shippedPlan.ts';

test("the bridge is still one closed skin with corners put in at its joints", () => {
  const model = bridgeShellModel(stones());
  const at = model.getAttribute('position');
  const index = model.getIndex()!.array;
  const side = (i: number, j: number): number => Math.hypot(at.getX(i) - at.getX(j), at.getY(i) - at.getY(j), at.getZ(i) - at.getZ(j));
  const edges = new Map<string, number>();
  const key = (i: number): string => [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 2000)).join();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
    expect(Math.min(side(a, b), side(b, c), side(c, a))).toBeGreaterThan(0);
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const edge = `${key(p)}>${key(q)}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  // Still one closed skin: every edge is met once, from the other side.
  for (const [edge, times] of edges) expect(times === 1 && edges.get(edge.split('>').reverse().join('>')) === 1, edge).toBe(true);
});

test('bent a bit at a time it is the same bridge, and no bit is much of it', async () => {
  await shippedPlan();
  const { bendGeometry, bendInSlices, bridgeBend } = await import('../src/world/train/bridgeDeform.ts');
  const { canonicalShape } = await import('../src/world/train/bridgeCanonical.ts');
  const bend = bridgeBend(canonicalShape());
  const work = bendInSlices(bridgeShellModel(stones()).clone(), bend);
  let bits = 1;
  let step = work.next();
  for (; !step.done; step = work.next()) bits += 1;
  const whole = bendGeometry(bridgeShellModel(stones()), bend);
  for (const name of ['position', 'normal']) expect(step.value.getAttribute(name).array).toEqual(whole.getAttribute(name).array);
  // A step for every 256 corners in each of three rounds, and every 256 faces.
  expect(bits).toBeGreaterThan(250);
});
