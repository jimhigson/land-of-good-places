import { expect, test } from 'vitest';
import { bridgeShellModel } from '../src/art/models/bridgeShell.ts';

test("the bridge is still one closed skin with corners put in at its joints", () => {
  const model = bridgeShellModel();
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
